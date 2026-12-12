import { clamp } from './flight.js'

// Mode 2: left stick controls climb and heading, right stick horizontal travel.
const commands = [
  'takeoff',
  'land',
  'hover',
  'camera',
  'cruise',
  null,
  'dive',
  null,
  'home',
  'pause',
  'gear',
  'contour',
  'power',
  'spread',
  'hover',
  'slow',
]
const diveMask = 1 << commands.indexOf('dive')

export function axis(value, zone = 0.13) {
  const a = clamp((Math.abs(value) - zone) / (1 - zone))
  return a ? Math.sign(value) * a * (0.62 + 0.38 * a) : 0
}
function centered() {
  return { turn: 0, vertical: 0, forward: 0, strafe: 0, boost: false }
}
export class FlightPad {
  constructor() {
    this.index = null
    this.reset()
  }
  reset() {
    this.axes = centered()
    this.ready = false
    this.buttons = 0
  }
  poll(pad, command, bindings = commands) {
    if (!pad || pad.mapping !== 'standard' || pad.axes.length < 4) {
      if (bindings === commands && this.buttons & diveMask) command('releaseDive')
      if (this.ready) this.reset()
      return false
    }
    const a = this.axes
    // Neutral on connect avoids a button pressed to wake the device starting a flight.
    const mask = pad.buttons.reduce((bits, b, i) => (b.pressed ? bits | (1 << i) : bits), 0)
    if (!this.ready) {
      if (mask === 0 && pad.axes.slice(0, 4).every((n) => Math.abs(n) < 0.2)) this.ready = true
      return false
    }
    const [turn, lift, strafe, forward] = pad.axes
    a.turn = -axis(turn)
    a.vertical = -axis(lift)
    a.strafe = axis(strafe)
    a.forward = -axis(forward)
    a.boost = !!(mask & 32) || pad.buttons[7]?.value > 0.42
    const pressed = mask & ~this.buttons
    const released = this.buttons & ~mask
    this.buttons = mask
    if (bindings === commands && released & diveMask) command('releaseDive')
    for (let i = 0; i < bindings.length; i++) {
      if (bindings[i] && pressed & (1 << i)) command(bindings[i])
    }
    return !!(pressed || a.turn || a.strafe || a.forward || a.vertical)
  }
}

export function touchSticks(nodes, values, wake) {
  const centers = new Map()
  function release(el) {
    const left = !!el.dataset.left
    values[left ? 'turn' : 'strafe'] = 0
    values[left ? 'vertical' : 'forward'] = 0
    if (!left) values.boost = false
    el.querySelector('i').style.transform = ''
    centers.delete(el)
  }
  for (const el of nodes) {
    const left = !!el.dataset.left
    function handle(e) {
      const b = centers.get(el)
      if (!b || b.id !== e.pointerId) return
      const u = (e.clientX - b.x) / b.r,
        v = (e.clientY - b.y) / b.r
      const norm = Math.max(1, Math.hypot(u, v))
      const x = clamp(u / norm, -1, 1),
        y = clamp(v / norm, -1, 1)
      values[left ? 'turn' : 'strafe'] = axis(x, left ? 0.16 : 0.1) * (left ? -1 : 1)
      values[left ? 'vertical' : 'forward'] = -axis(y, 0.12)
      if (!left) values.boost = v < -1.16
      b.knob.style.transform = 'translate(' + x * 110 + '%,' + y * 110 + '%)'
      wake()
    }
    el.onpointerdown = (e) => {
      if (centers.has(el)) return
      el.setPointerCapture(e.pointerId)
      const r = el.getBoundingClientRect()
      centers.set(el, {
        id: e.pointerId,
        x: r.left + r.width * 0.5,
        y: r.top + r.height * 0.5,
        r: r.height * 0.5,
        knob: el.querySelector('i'),
      })
      handle(e)
    }
    el.onpointermove = handle
    el.onpointercancel =
      el.onpointerup =
      el.onlostpointercapture =
        (e) => {
          if (centers.get(el)?.id === e.pointerId) release(el)
        }
  }
  return () => {
    for (const el of nodes) release(el)
  }
}
