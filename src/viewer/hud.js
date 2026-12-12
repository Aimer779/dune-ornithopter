import { $, all, attr, flag, on, text, visible } from './dom.js'
import { stageLabels, notices, cameraNames } from './labels.js'
import { createRoute } from './route-ui.js'
import { createLabControls } from './lab-ui.js'
import { createInspection } from './inspection.js'
import { createInstruments } from './instruments.js'
import { createTransport } from './transport.js'

const captions = {
  cruise: '定速前进',
  power: '启动动力',
  takeoff: '垂直起飞',
  hover: '取消操作',
  land: '自动降落',
}

export function createHud({ keys, send, chooseView, resize, focus, request }) {
  const route = createRoute()
  const inspection = createInspection(focus, request)
  const lab = createLabControls({ send, chooseView, resize })

  const needles = createInstruments()
  const transport = createTransport(send)
  const primary = $('#primary'),
    place = $('#place'),
    body = document.body
  const actions = $('#flightControls')
  const summary = $('#checkToggle')
  const cabin = $('#checkCabin'),
    ramp = $('#checkRamp'),
    gear = $('#checkGear')
  let suggestDive = true
  let hidden = false,
    mouse = false,
    alertUntil = 0,
    message = '',
    fps = '— FPS'
  let nextStats = 0,
    nextClock = 0,
    lastResults,
    lastMode,
    cycling = false
  function hintText(code) {
    return (notices[code] ?? '').replace(/\{(\w+)\}/g, (_, id) => keys.key(id))
  }
  function alertPilot(value, seconds = 2.3) {
    if (hidden) return
    message = value
    alertUntil = performance.now() + seconds * 1000
    text('#message', message)
    request()
  }
  function setHidden(value) {
    hidden = value
    document.body.toggleAttribute('data-clean', hidden)
    visible($('#restore'), hidden)
    if (hidden) {
      alertUntil = 0
      route.clear()
    }
    resize()
  }
  function setMode(frame) {
    lastMode = frame.mode
    attr(body, 'data-mode', frame.pose.mode)
    if (!frame.flight)
      for (const tag of ['apron', 'airborne', 'cockpit', 'ready', 'tapes', 'complete'])
        flag(body, 'data-' + tag, false)
    const course = !!frame.race
    document.body.toggleAttribute('data-course', course)
    inspection.update(false, 0)
    $('#restart span').textContent = course ? '重新开始峡谷计时' : '重置飞行位置'
    text('#resetPause span', course ? '重新开始' : '返回起降坪')
    all('[data-tab]').forEach((el) => on(el, el.dataset.tab === frame.mode))
  }

  function check(el, pending, normal, other) {
    text(el, pending ? other : normal)
    flag(el, 'data-pending', pending)
  }
  function preflight(s, range) {
    const open = Math.max(s.hatchL, s.hatchR) > 0.002
    const lowered = s.ramp > 0.002
    const skids = s.gear >= 0.99
    const ready = s.powered && s.stage === 'ready'
    let status = '起飞就绪'
    // Power commands take effect before the next physics step updates stage.
    if (s.powered) {
      if (open || lowered) status = '正在关舱'
      else if (ready) status = '动力就绪'
      else if (s.stage === 'pressurizing' || s.stage === 'deploying') status = stageLabels[s.stage]
      else status = '正在启动'
    } else if (s.hz > 0) status = stageLabels.stopping
    else if (open && lowered) status = '舱门待关'
    else if (open) status = '舱窗开启'
    else if (lowered) status = '坡道放下'
    else if (!skids) status = '滑橇收放中'
    else if (s.stage === 'deployed') status = stageLabels.deployed
    text('#checkSummary', status)
    flag(summary, 'data-pending', open || lowered || !skids || (s.powered ? !ready : s.hz > 0))
    check(cabin, open, '关闭', s.powered ? '关闭中' : '开启')
    check(ramp, lowered, '收起', s.powered ? '收起中' : '放下')
    check(gear, !skids, '放下', '放下中')
    text('#runway', range < 36 ? '北部起降坪' : '野外着陆区')
    text(
      '#context',
      s.powered || s.hz > 0 ? (ready ? '怠速 ' : '振翅 ') + s.hz.toFixed(1) + ' Hz' : '自由飞行',
    )
  }
  function fly(frame, camera) {
    const { pose: s, flight, race } = frame
    const inside = camera === 'inside'
    const range = Math.hypot(s.x, s.z)
    const available = !race && range > 36 && s.airborne
    const airborne = s.airborne || !!race
    const ready = race?.state === 'ready'
    flag(body, 'data-apron', !airborne)
    flag(body, 'data-airborne', airborne)
    flag(body, 'data-cockpit', inside)
    flag(body, 'data-ready', ready)
    flag(body, 'data-complete', race?.state === 'complete')
    visible($('#steering'), mouse && !s.paused)
    if (!airborne) preflight(s, range)
    needles(s, { inside, race, available })
    flag(body, 'data-tapes', !$('#ladders').hidden)
    const { cruise, diving } = flight
    const action = keys.primary(frame)
    const dive = $('#dive')
    visible(dive, airborne && !race)
    if (airborne && !race) {
      const pulling = s.stage === 'recovering'
      on(dive, diving)
      flag(dive, 'data-ready', !flight.diveBlock)
      text(
        dive.querySelector('span'),
        diving ? (keys.toggle ? '拉平' : '松开拉平') : pulling ? '拉平中' : '俯冲',
      )
      attr(
        dive,
        'title',
        diving ? '结束俯冲' : flight.diveBlock ? hintText(flight.diveBlock) : '俯冲 · ' + keys.key('dive'),
      )
      const sink = $('#sink')
      visible(sink, !inside && (diving || pulling))
      if (!sink.hidden) text(sink, '↓ ' + Math.round(Math.max(0, -s.vy)) + ' m/s')
    }
    const stage = cruise && s.stage === 'cruising' ? '定速巡航' : stageLabels[s.stage]
    text(
      '#stage',
      (s.slow ? '慢速 · ' : '') +
        (flight.terrainFollow ? '跟随 ' + Math.round(flight.followHeight) + ' m · ' : '') +
        stage,
    )
    if (!race && s.airborne) {
      if (place.disabled === available) place.disabled = !available
      attr(place, 'title', available ? '自动返航 · ' + keys.key('home') : '距起降坪')
      text('#place b', range < 1000 ? Math.round(range) + ' m' : (range / 1000).toFixed(2) + ' km')
    }
    if (!inside || body.hasAttribute('data-cabin-hud')) {
      text('#speed', Math.round(s.speed))
      text('#alt', Math.round(s.agl))
      text('#freq', s.hz.toFixed(1))
    }
    visible(actions, !!action)
    if (action) {
      attr(primary, 'data-dim', (s.airborne && action !== 'cruise') || flight.lift)
      const label =
        action === 'takeoff' && !keys.advanced
          ? '一键起飞'
          : action === 'cruise' && ready
            ? '定速出发'
            : action === 'hover' && (cruise || diving)
              ? '减速悬停'
              : captions[action]
      text('#primary span', label)
      text(
        '#primary kbd',
        keys.key(!keys.advanced && action === 'hover' && (cruise || diving) ? 'back' : action),
      )
    }
    text('#camera span', cameraNames[camera])
    text('#cameraName', cameraNames[camera])
  }
  // Read current state on reveal. Only the advancing frame carries transient events.
  function update(frame, camera, labView, now, force = false) {
    if (hidden) return
    if (lastMode !== frame.mode) {
      setMode(frame)
      force = true
    }
    const { race } = frame
    const results = race?.results ?? null
    if (lastResults !== results) {
      lastResults = results
      route.setActive(race)
      force = true
    }

    if (frame.paused && force) route.clear()
    for (const e of frame.events) {
      alertUntil = 0
      if (e.type !== 'finish') route.notify(e)
    }
    if (race && (force || now >= nextClock)) {
      nextClock = now + 1000 / 30
      route.update(race)
    }
    if (!force && now < nextStats && cycling === !!frame.lab?.cycling) return
    nextStats = now + 50
    text('#fps', fps)
    const note = frame.flight?.note
    const warn = [
      'slope',
      'boundary',
      'stopFirst',
      'landFirst',
      'lowGear',
      'diveGround',
      'diveAuto',
      'diveLow',
      'diveSlow',
      'pullUp',
      'courseDive',
    ].includes(note)
    if (frame.flight?.diving) {
      suggestDive = false
      alertUntil = 0
    } else if (
      suggestDive &&
      !race &&
      frame.flight &&
      !frame.paused &&
      !note &&
      !frame.flight.diveBlock &&
      frame.pose.agl >= 78 &&
      frame.pose.vy < 4 &&
      camera === 'chase' &&
      now >= alertUntil
    ) {
      suggestDive = false
      const control = matchMedia('(pointer: coarse)').matches ? '俯冲按钮' : keys.key('dive')
      alertPilot(
        keys.toggle ? '按 ' + control + ' 俯冲，再按一次拉平' : '按住 ' + control + ' 俯冲，松开拉平',
      )
    }
    const cue = $('#message')
    attr(cue, 'data-level', warn ? 'warning' : 'normal')
    const stale = note === 'retry' && race?.state !== 'ready'
    const hint = note ? hintText(note) : ''
    text(cue, race?.state === 'complete' ? '' : now < alertUntil && !warn ? message : stale ? '' : hint)
    if (frame.flight) fly(frame, camera)
    else {
      visible($('#steering'), false)
      visible($('#compass'), false)
      visible($('#bank'), false)
      visible($('#ladders'), false)
      if (frame.shot) transport.update(frame)
      if (frame.lab && (force || frame.lab.cycling || cycling)) lab.sync(frame, labView)
    }
    cycling = !!frame.lab?.cycling
  }
  function status(value) {
    fps = value
    if (!hidden) text('#fps', value)
  }
  function steering(active, turn, vertical) {
    mouse = active
    if (!hidden)
      $('#steering i').style.transform =
        turn || vertical ? 'translate(' + -27 * turn + 'px,' + -27 * vertical + 'px)' : ''
  }
  return {
    update,
    alertPilot,
    setHidden,
    status,
    steering,
    inspection,
    projectGate: route.project,
    get hidden() {
      return hidden
    },
    get alertUntil() {
      return alertUntil
    },
  }
}
