import { $, all, on, use, text, attr, visible } from './dom.js'
import { clamp } from './flight.js'
import { FlightPad, touchSticks, axis } from './controls.js'
import { cameraNames } from './labels.js'
import { createFlightMenu } from './menu.js'
import { brakeOnPress } from './bindings.js'
import { createGuide } from './guide.js'

const axes = new Set(['forward', 'back', 'left', 'right', 'turnLeft', 'turnRight', 'down', 'boost'])
const cameraKeys = ['orbit', 'chase', 'inside', 'wing', 'tower']

export function bindInput({ keys, canvas, read, send, view, hud, sound, settings, request, refresh }) {
  const pad = new FlightPad()
  const held = new Set(),
    sticks = { forward: 0, strafe: 0, turn: 0, vertical: 0 }

  const pointers = new Map()
  const releaseSticks = touchSticks(all('.stick'), sticks, request)
  const help = $('#help'),
    picker = $('#cameraPick')
  const { alertPilot } = hud
  let muted = true,
    mouse = false,
    turn = 0,
    vertical = 0,
    brakeHeld = false,
    divePointer = null
  const diving = new Set()
  const mouseBindings = new Map()
  const menu = createFlightMenu({ read, send, hud, settings, reset })
  const guide = createGuide({ keys, read, send, reset, settings, menu, act, refresh })
  let fade
  function hideTools() {
    clearTimeout(fade)
    document.body.removeAttribute('data-reveal')
  }
  function reveal() {
    if (!read().flight || hud.hidden || menu.open || help.open) return
    document.body.toggleAttribute('data-reveal', true)
    clearTimeout(fade)
    fade = setTimeout(hideTools, 2650)
  }
  function center() {
    turn = vertical = 0
    hud.steering(mouse, turn, vertical)
  }
  function reset() {
    hideTools()
    held.clear()
    brakeHeld = false
    diving.clear()
    mouseBindings.clear()
    divePointer = null
    pointers.clear()
    pad.reset()
    releaseSticks()
    center()
    closePanels()
  }
  function dive(source, pressed) {
    if (!pressed) {
      if (diving.delete(source) && !diving.size && !keys.toggle && read().flight?.diving)
        send({ type: 'recover' })
      return
    }
    if (diving.has(source) || !read().flight || read().paused) return
    diving.add(source)
    send({ type: keys.toggle && read().flight.diving ? 'recover' : 'dive' })
  }
  function act(cmd) {
    if (cmd === 'takeoff' || cmd === 'camera' || cmd === 'clean') closePanels()
    if (cmd === 'help') return guide.open('learn')
    if (cmd === 'dive' || cmd === 'releaseDive') return dive('pad', cmd === 'dive')
    if (help.open) guide.dismiss()
    if (cmd === 'pause' && (read().flight || menu.open)) return menu.toggle()
    if (cmd === 'retry' && menu.open) return menu.restart()
    if (cmd === 'audio') {
      muted = !sound.toggle(muted)
      use($('#audio'), muted ? 'mute' : 'volume')
      on($('#audio'), !muted)
      $('#audio').setAttribute('aria-label', muted ? '开启声音' : '关闭声音')
    } else if (cmd === 'mouse') {
      mouse = !mouse
      center()
      on($('#mouse'), mouse)
      alertPilot(mouse ? '鼠标转向已开启 · 回到屏幕中央可稳定飞行' : '已恢复拖动环视')
    } else if (cmd === 'clean') {
      settings.close()
      hideTools()
      hud.setHidden(!hud.hidden)
      hud.steering(mouse, turn, vertical)
    } else if (cmd === 'camera') {
      const frame = read()
      if (frame.flight) {
        view.cycle(frame.pose.airborne, keys.advanced)
        center()
      }
    } else return send({ type: cmd })
    refresh()
    request()
  }

  const plunge = $('#dive')
  plunge.onpointerdown = (e) => {
    if (e.button !== 0 || divePointer !== null) return
    divePointer = e.pointerId
    plunge.setPointerCapture(e.pointerId)
    dive('touch', true)
  }
  plunge.onpointerup =
    plunge.onlostpointercapture =
    plunge.onpointercancel =
      (e) => {
        if (divePointer !== e.pointerId) return
        divePointer = null
        dive('touch', false)
        if (e.type === 'pointercancel' && read().flight?.diving) send({ type: 'recover' })
      }
  plunge.onclick = (e) => {
    // A keyboard or assistive click has no pointer-up event.
    if (e.detail === 0) send({ type: read().flight?.diving ? 'recover' : 'dive' })
  }

  // The checklist and camera picker are non-modal. Neither should wake the renderer.
  let opened = null
  function closePanels(restoreFocus = false) {
    if (!opened) return
    const { button, panel } = opened
    // Only keyboard navigation into a panel needs a return target. Focusing the
    // opener after a mouse click would turn the next Space into another click.
    const returnToButton = restoreFocus && panel.contains(document.activeElement)
    opened = null
    visible(panel, false)
    attr(button, 'aria-expanded', false)
    if (returnToButton) button.focus({ preventScroll: true })
  }
  function togglePanel(button, panel) {
    const closing = opened?.button === button
    closePanels()
    if (closing) return
    opened = { button, panel }
    attr(button, 'aria-expanded', true)
    visible(panel, true)
  }
  function closeOutside(e) {
    if (opened && !opened.panel.contains(e.target) && !opened.button.contains(e.target)) closePanels()
  }
  const checkToggle = $('#checkToggle')
  checkToggle.onclick = () => togglePanel(checkToggle, $('#checks'))
  document.addEventListener('focusin', closeOutside)
  function chooseCamera(camera, restoreFocus = false) {
    center()
    if (read().lab) hud.inspection.focus(null)
    view.reset(camera)
    closePanels(restoreFocus)
    request()
    refresh()
  }
  for (const [index, name] of cameraKeys.entries()) {
    const item = document.createElement('button')
    item.innerHTML = '<span>' + cameraNames[name] + '</span><kbd>' + (index + 1) + '</kbd>'
    item.dataset.camera = name
    item.onclick = (e) => chooseCamera(name, e.detail === 0)
    picker.append(item)
  }
  const choices = $('#camChoices')
  choices.onclick = (e) => {
    togglePanel(choices, picker)
    if (picker.hidden) return
    if (!read().pose.airborne) releaseSticks()
    for (const item of picker.children) on(item, view.view === item.dataset.camera)
    if (e.detail === 0) picker.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true })
  }
  picker.onkeydown = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.code)) return
    e.preventDefault()
    const items = [...picker.children]
    const delta = e.code === 'ArrowLeft' || e.code === 'ArrowUp' ? -1 : 1
    const next = (items.indexOf(e.target) + delta + items.length) % items.length
    items[e.code === 'Home' ? 0 : e.code === 'End' ? items.length - 1 : next].focus()
  }

  $('#primary').onclick = () => {
    const cmd = keys.primary(read())
    if (cmd) act(cmd)
  }
  $('#place').onclick = () => act('home')
  for (const cmd of ['camera', 'audio', 'mouse']) $('#' + cmd).onclick = () => act(cmd)
  $('#replay').onclick = () => act('retry')
  $('#minimal').onclick = () => {
    menu.leave()
    act('clean')
  }
  $('#restore').onclick = () => act('clean')
  $('#fullscreen').onclick = async () => {
    try {
      await (document.fullscreenElement
        ? document.exitFullscreen()
        : document.documentElement.requestFullscreen())
    } catch {
      alertPilot('浏览器未允许全屏')
    }
  }

  document.addEventListener('pointerdown', (e) => {
    closeOutside(e)
    if (menu.open || help.open) {
      $('#pauseBox').removeAttribute('data-pad')
      help.removeAttribute('data-pad')
    }
  })

  document.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'mouse' && !e.buttons && (!mouse || e.clientY > innerHeight * 0.77)) reveal()
    },
    { passive: true },
  )
  document.addEventListener('click', (e) => {
    if (e.detail > 0 && e.target.closest?.('#flightControls button, #checkToggle'))
      document.activeElement.blur()
  })

  function press(cmd) {
    if (held.has(cmd)) return
    held.add(cmd)
    const frame = read()
    if (cmd === 'dive') return dive('key', true)
    if (cmd === 'back' && !keys.advanced && brakeOnPress(frame)) {
      brakeHeld = true
      act('hover')
    } else if (!axes.has(cmd)) act(cmd)
    if (cmd === 'forward' && !frame.pose.airborne) act('forwardIntent')
    request()
  }
  function release(cmd) {
    if (!held.delete(cmd)) return
    if (cmd === 'dive') dive('key', false)
    if (cmd === 'back') brakeHeld = false
  }
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey || e.isComposing) return
    if (help.open) {
      if (guide.capturing) {
        e.preventDefault()
        if (!e.repeat) guide.assign(e.code)
      }
      return
    }
    if (e.target.matches?.('input[type=number],input[type=text],textarea,[contenteditable=true]')) return
    if (e.code === 'Escape') {
      e.preventDefault()
      if (e.repeat) return
      if (opened) closePanels(true)
      else if (settings.open) settings.close()
      else if (hud.hidden) act('clean')
      else menu.toggle()
      return
    }
    const frame = read()
    if (
      e.target.tagName === 'BUTTON' &&
      e.target.matches(':focus-visible') &&
      ['Enter', 'Space'].includes(e.code)
    )
      return
    if (e.target.matches?.('select,input') && e.code.startsWith('Arrow')) return
    if (!menu.open && frame.lab?.panel === 'foil' && ['Comma', 'Period'].includes(e.code)) {
      e.preventDefault()
      send({ type: 'stepPhase', value: e.code === 'Comma' ? -1 : 1 })
      return
    }
    if (!menu.open && frame.flight && /^Digit[1-5]$/.test(e.code)) {
      if (!e.repeat) chooseCamera(cameraKeys[+e.code.slice(-1) - 1])
      return
    }
    let cmd = keys.command(e.code)
    if (e.code === 'Slash') cmd = 'help'
    else if (e.code === 'Enter' && frame.race) cmd = 'retry'
    else if (!frame.flight) {
      // The editor's single-step and transport keys are independent of flight bindings.
      if (e.code === 'Space' || e.code === 'KeyP') cmd = 'pause'
      else if (frame.lab && e.code === 'KeyT') cmd = 'slow'
      else if (!['audio', 'clean'].includes(cmd)) return
    }
    if (!cmd || (menu.open && !['pause', 'audio', 'clean', 'mouse', 'retry', 'help'].includes(cmd))) return
    e.preventDefault()
    if (e.repeat) return
    if (e.target.tagName === 'BUTTON') e.target.blur()
    if (cmd === 'help' || cmd === 'retry' || cmd === 'pause') act(cmd)
    else press(cmd)
  })
  window.addEventListener('keyup', (e) => {
    const cmd = keys.command(e.code)
    if (cmd) release(cmd)
  })

  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onpointerdown = (e) => {
    if (read().shot) return
    const cmd = keys.command('Mouse' + e.button)
    if (cmd && read().flight) {
      e.preventDefault()
      mouseBindings.set(e.pointerId, cmd)
      canvas.setPointerCapture(e.pointerId)
      press(cmd)
      return
    }
    const steering = e.button === 2 && read().flight && !read().paused && !keys.advanced
    if (steering) center()
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, start: e.clientX, steering })
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointerup =
    canvas.onlostpointercapture =
    canvas.onpointercancel =
      (e) => {
        if (pointers.get(e.pointerId)?.steering) center()
        pointers.delete(e.pointerId)
        const cmd = mouseBindings.get(e.pointerId)
        if (cmd) {
          mouseBindings.delete(e.pointerId)
          e.preventDefault()
          release(cmd)
        }
      }
  canvas.onauxclick = (e) => {
    if (keys.command('Mouse' + e.button)) e.preventDefault()
  }

  canvas.onpointerleave = center
  canvas.onpointermove = (e) => {
    const frame = read()
    if (frame.shot) return
    if (mouse && frame.flight && !e.buttons && !frame.paused && !settings.open && !opened) {
      const dead = (x) => Math.sign(x) * clamp((Math.abs(x) - 0.14) * 1.15)
      turn = dead(1 - (2 * e.clientX) / innerWidth)
      vertical = dead(1 - (2 * e.clientY) / innerHeight)
      hud.steering(mouse, turn, vertical)
    }
    const p = pointers.get(e.pointerId)
    if (!p) return
    if (p.steering) {
      turn = axis((p.start - e.clientX) / Math.max(90, innerWidth * 0.14), 0.06)
      hud.steering(true, turn, 0)
    } else if (pointers.size === 2) {
      const other = [...pointers.values()].find((o) => o !== p)
      view.wheel(
        (Math.hypot(other.x - p.x, other.y - p.y) - Math.hypot(other.x - e.clientX, other.y - e.clientY)) * 4,
      )
    } else view.drag(e.clientX - p.x, e.clientY - p.y, !!frame.lab, e.buttons === 2)
    p.x = e.clientX
    p.y = e.clientY
    request()
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    if (!read().shot) {
      view.wheel(e.deltaY)
      request()
    }
  }

  canvas.ondblclick = () => {
    if (!read().shot) chooseCamera(view.view)
  }
  function connectGamepad(gamepad) {
    if (gamepad.mapping !== 'standard') return
    pad.index = gamepad.index
    pad.reset()
    // Polling needs a frame even when the HUD skips the connection message.
    request()
    alertPilot('已连接手柄 · A 起飞，右摇杆前进，Y 切换视角')
  }
  window.addEventListener('gamepadconnected', (e) => connectGamepad(e.gamepad))
  window.addEventListener('gamepaddisconnected', (e) => {
    if (e.gamepad.index !== pad.index) return
    pad.reset()
    pad.index = null

    send({ type: 'disconnect' })
    alertPilot('手柄已断开')
  })

  const navigation = []
  Object.assign(navigation, {
    0: 'accept',
    1: 'back',
    9: 'menu',
    12: 'prev',
    13: 'next',
    14: 'left',
    15: 'right',
  })
  function navigate(cmd) {
    if (guide.capturing) {
      if (cmd === 'back' || cmd === 'menu') guide.cancelCapture()
      return
    }
    if (cmd === 'menu') {
      if (help.open) guide.dismiss()
      else if (!hud.hidden || menu.open) menu.toggle()
      return
    }
    if (!menu.open && !help.open) return
    if (cmd === 'back') {
      if (help.open) guide.dismiss()
      else if (settings.open) {
        settings.close()
        $('#settings').focus()
      } else menu.leave()
      return
    }
    const sheet = help.open ? help : $('#pauseBox')
    sheet.setAttribute('data-pad', '')
    const scope = help.open ? help : settings.open ? $('#preferences') : $('#menuCard')
    const nodes = [...scope.querySelectorAll('button:not(:disabled),summary,input[type=range]')].filter(
      (el) => el.getClientRects().length,
    )
    if (!nodes.length) return
    const pos = nodes.indexOf(document.activeElement)
    const focus = nodes[pos]
    if (cmd === 'accept') {
      // Activate the focused native button, including the current guide or
      // settings option, without leaking A through to the flight controls.
      if (focus?.matches('button,summary')) focus.click()
      return
    }
    if (focus?.type === 'range' && (cmd === 'left' || cmd === 'right')) {
      if (cmd === 'left') focus.stepDown()
      else focus.stepUp()
      focus.dispatchEvent(new Event('input'))
      focus.dispatchEvent(new Event('change'))
      return
    }
    const direction = cmd === 'prev' || cmd === 'left' ? -1 : 1
    nodes[pos < 0 ? 0 : (pos + direction + nodes.length) % nodes.length].focus()
  }
  function poll() {
    if (pad.index == null || !document.hasFocus()) return
    const device = navigator.getGamepads()[pad.index]
    if (menu.open || help.open || !read().flight) {
      pad.poll(device, navigate, navigation)
    } else if (pad.poll(device, act)) request()
  }
  function sample() {
    const key = (k) => Number(held.has(k))
    const a = pad.axes
    return {
      forward: brakeHeld ? 0 : clamp(key('forward') - key('back') + sticks.forward + a.forward, -1, 1),
      strafe: brakeHeld ? 0 : clamp(key('right') - key('left') + sticks.strafe + a.strafe, -1, 1),
      turn: clamp(key('turnLeft') - key('turnRight') + sticks.turn + a.turn + turn, -1, 1),
      vertical: clamp(
        key('takeoff') - key('down') + sticks.vertical + a.vertical + (read().pose.airborne ? vertical : 0),
        -1,
        1,
      ),
      boost: a.boost || sticks.boost || held.has('boost'),
    }
  }
  return {
    reset,
    closePanels,
    syncMenu: menu.sync,
    poll,
    sample,
    get connected() {
      return pad.index != null
    },
  }
}
