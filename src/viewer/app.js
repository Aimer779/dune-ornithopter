import './flight.css'
import './instruments.css'
import './route.css'
import './menus.css'
import './transport.css'
import './lab.css'
import './guide.css'
import './apron.css'

import { Vector4 } from 'three'
import { createTerrainField } from './terrain-field.js'
import { makeWorld } from './world.js'
import { createSound } from './sound.js'
import { createProjection } from './projection.js'
import { GameSession } from './session.js'
import { loadBest, saveBest } from './records.js'
import { pose } from './flight.js'
import { sampleDemo, shots } from './demo.js'
import { Director, demoCamera } from './views.js'
import { createHud } from './hud.js'
import { createSettings } from './settings.js'
import { readBindings } from './bindings.js'
import { bindInput } from './input.js'
import { $, text } from './dom.js'

const nextFrame = () => new Promise(requestAnimationFrame)

async function prime(w, view, initial, quality) {
  // Warm both LODs, the wing exposure shader and the near cockpit once while
  // the load screen is visible. Keep the scratch viewport small on mobile.
  text('#loading span', '正在准备机体和驾驶舱')
  const detail = await w.loading
  w.resize(352, 198, 1)
  const cruise = {
    ...pose(),
    t: 5,
    y: 9,
    agl: 9,
    airborne: true,
    powered: true,
    speed: 54,
    vx: -54,
    spread: 1,
    thrust: 0.96,
    hz: 23.2,
    amplitude: 5.5,
    gear: 0,
  }
  view.reset('chase')
  view.flight(cruise, 0)
  w.gates({ count: 0 }, cruise)
  w.draw(cruise, 0, quality)
  w.gates(null)
  await nextFrame()
  view.reset('inside')
  view.flight(cruise, 0)
  w.draw(cruise, 0, quality, true)
  text('#loading span', '正在检查机翼和起落架')
  await nextFrame()
  view.reset()
  view.flight(initial, 0)
  w.draw(initial, 0, quality, false, 0, 0, true)
  await nextFrame()
  return detail
}

async function run() {
  await nextFrame()
  const host = $('#world')
  const field = createTerrainField()
  const w = await makeWorld(host, field)
  const canvas = w.renderer.domElement
  const view = new Director(w)
  const projection = createProjection(w, view)
  const sound = createSound()
  const game = new GameSession(field, loadBest())
  const read = () => game.read()
  const visual = pose()
  let last = 0,
    lastStats = 0,
    frames = 0,
    due = 0,
    wakeUntil = 0
  let dirty = true,
    asleep = false,
    scheduled = false,
    contextLost = false
  function schedule() {
    if (scheduled) return
    scheduled = true
    requestAnimationFrame(loop)
  }
  function request() {
    dirty = true
    wakeUntil = performance.now() + 2350
    if (asleep) schedule()
  }
  function viewport(width, height, ratio) {
    if (Math.abs(width / height - w.camera.aspect) > 0.07) view.position = null
    projection.resize(width, height)
    w.resize(width, height, ratio)
    return canvas
  }
  const settings = createSettings({ host, viewport, setVolume: sound.volume, request })
  const { resize } = settings
  const keys = readBindings()
  const hud = createHud({ keys, send, chooseView, resize, focus: projection.focus, request })
  const input = bindInput({ keys, canvas, read, send, view, hud, sound, settings, request, refresh })
  function refresh() {
    input.syncMenu()
    hud.update(read(), view.view, view.labView, performance.now(), true)
  }
  function chooseView(name) {
    hud.inspection.focus(null)
    view.reset()
    view.labView = name
    refresh()
    request()
  }
  let showReady = false
  // Some drivers defer pipeline creation until the first draw, even after
  // compileAsync. Exercise the actual materials on the default framebuffer,
  // with the same colour space as playback. Only the first show entry pays
  // this cost. The opening frame overwrites the tiny warm-up viewport.
  function prepareShow() {
    const { renderer } = w
    const rect = renderer.getViewport(new Vector4())
    const clip = renderer.getScissor(new Vector4())
    const scissor = renderer.getScissorTest()
    const s = pose('show')
    try {
      renderer.setViewport(0, 0, 48, 27)
      renderer.setScissor(0, 0, 48, 27)
      renderer.setScissorTest(true)
      for (const [start, id] of shots) {
        if (id !== 'cockpit' && id !== 'flyby' && id !== 'landing') continue
        const shot = sampleDemo(s, start + 2, field)
        demoCamera(s, shot, w, view)
        w.draw(s, 0, settings.quality, shot.inside)
      }
      const gl = renderer.getContext()
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
      showReady = true
    } finally {
      renderer.setViewport(rect)
      renderer.setScissor(clip)
      renderer.setScissorTest(scissor)
    }
  }

  function send(cmd) {
    const before = read()
    const frame = game.send(cmd)
    if (frame.paused !== before.paused) last = due = 0
    const { type } = cmd
    const change = before.mode !== frame.mode || type === 'mode'
    const restart = type === 'reset' || (frame.race && before.race?.results !== frame.race.results)
    if (change || restart) {
      input.reset()
      settings.close()
      const inside = type === 'takeOver' && before.shot?.inside
      view.reset(inside ? 'inside' : frame.flight && frame.pose.airborne ? 'chase' : 'orbit')
      if (before.race && !frame.race) w.gates(null)
      if (frame.shot && !showReady && !contextLost) {
        prepareShow()
        last = due = 0
      }
      hud.alertPilot('', 0)
    }
    if (frame.lab) {
      if (type === 'labPanel' || type === 'labReset') {
        hud.inspection.focus(null)
        view.reset()
        if (frame.lab.panel === 'mech') {
          view.zoom = 0.765
          view.pan.x = -4
        }
      } else if (frame.lab.panel === 'split' && before.lab?.targets.explode > 0 && !frame.lab.targets.explode)
        hud.inspection.focus(null)
    }
    refresh()
    if (change) resize()
    request()
  }

  function suspend(reason, active) {
    last = due = 0
    if (active) input.reset()
    send({ type: 'suspend', reason, active })
  }
  window.addEventListener('resize', resize)
  window.addEventListener('blur', () => suspend('blur', true))
  window.addEventListener('focus', () => suspend('blur', false))
  document.addEventListener('visibilitychange', () => suspend('hidden', document.hidden))
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    contextLost = true
    showReady = false
    suspend('context', true)
    text('#loading span', '图形设备已暂停 · 正在等待恢复')
    $('#loading').hidden = false
  })
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false
    w.reflections()
    $('#loading').hidden = true
    suspend('context', false)
    resize()
  })

  function draw(frame, wasAirborne, dt) {
    const s = Object.assign(visual, frame.pose)
    s.blur = settings.blur
    s.stable = settings.stable
    let inside = false,
      close = false
    if (frame.flight) {
      if (frame.race) w.gates(frame.race, s)
      if (s.airborne !== wasAirborne) input.closePanels()
      if (s.airborne && !wasAirborne && view.view === 'orbit' && Math.abs(view.angle) < 0.1) view.follow()
      if (!s.airborne && wasAirborne && view.view === 'chase') {
        view.view = 'orbit'
        view.autoTime = 0
      }
      view.flight(s, frame.paused && dirty ? 0.14 : dt, !!frame.race)
      inside = view.view === 'inside'
      close = view.view === 'wing' || view.zoom < 0.82 || !s.airborne
    } else if (frame.lab) view.lab(s, dt)
    else {
      demoCamera(s, frame.shot, w, view)
      inside = frame.shot.inside
      close = frame.shot.index < 2
    }
    sound.update(frame.pose, dt, inside)
    w.draw(s, dt, settings.quality, inside, view.lookX, view.lookY, close)
  }
  function overlay(frame, now) {
    if (hud.hidden) return
    hud.update(frame, view.view, view.labView, now, dirty)
    const { pose: s, race, lab } = frame
    // Project against the final camera, including the in-cockpit transform.
    if (race && race.state !== 'complete') hud.projectGate(race, s, projection.gate(race.count))
    if (lab) {
      const split = lab.panel === 'split'
      const anchors = split && hud.inspection.labels && s.explode >= 0.24 ? projection.parts() : null
      hud.inspection.update(split, s.explode, anchors)
    }
  }
  function loop(now) {
    scheduled = false
    if (document.hidden || contextLost) {
      asleep = true
      return
    }
    const cap = settings.cap
    if (cap && !asleep && !read().paused) {
      const period = 1000 / cap
      if (now + 0.5 < due) {
        schedule()
        return
      }
      // Accumulate against the target cadence so 60 on a 165 Hz monitor
      // alternates two and three refreshes without drifting down to 55 fps.
      due = (due && now - due < period ? due : now) + period
    }

    const interval = last ? Math.min((now - last) / 1000, 0.12) : 1 / 60
    last = now
    input.poll()
    const before = read()
    if (!dirty && (before.paused || (now > wakeUntil && now > hud.alertUntil && before.parked))) {
      if (!asleep) {
        asleep = true
        hud.status(before.paused ? '暂停' : '待机')
        refresh()
      }
      if (input.connected) schedule()
      return
    }
    const dt = before.paused ? 0 : asleep ? 1 / 60 : interval
    if (asleep) {
      asleep = false
      frames = 0
      lastStats = now
      hud.status('— FPS')
    }
    const frame = game.advance(dt, before.flight ? input.sample() : undefined)
    for (const event of frame.events) {
      if (event.type === 'finish') {
        input.reset()
        if (event.record) saveBest(event.best)
        sound.chime(true)
      } else if (event.type === 'passed') sound.chime()
    }
    draw(frame, before.pose.airborne, dt)
    overlay(frame, now)
    dirty = false
    frames++
    if (!lastStats) lastStats = now
    if (now - lastStats > 950) {
      const fps = (1000 * frames) / (now - lastStats)
      hud.status(Math.round(fps) + ' FPS')
      if (!frame.paused && now - lastStats < 1450) settings.adapt(fps)
      frames = 0
      lastStats = now
    }
    schedule()
  }

  const detail = await prime(w, view, read().pose, settings.quality)
  settings.loadSettings()
  refresh()
  if (!detail) hud.alertPilot('精细网格未载入，使用飞行模型')
  draw(read(), false, 0)
  await nextFrame()
  $('#loading').hidden = true
  schedule()
}
function failure(error) {
  $('#loading').hidden = false
  text(
    '#loading span',
    /webgl/i.test(error.message)
      ? '无法启用 WebGL 2。请打开浏览器图形加速，再重新载入。'
      : '加载失败 · ' + error.message,
  )
  console.error(error)
}
run().catch(failure)
