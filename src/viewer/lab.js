import { pose, clamp, smooth, damp, tau } from './flight.js'

export const wingIds = Object.freeze(['LU1', 'LU2', 'LD1', 'LD2', 'RU1', 'RU2', 'RD1', 'RD2'])

// Limits are in simulation units (ratios and radians where applicable).
const limits = {
  hz: [0, 32],
  amplitude: [0, 9],
  spread: [0, 1],
  phaseLag: [0, Math.PI],
  twist: [0, 20],
  hatchL: [0, 1],
  hatchR: [0, 1],
  gear: [0, 1],
  ramp: [0, 1],
  gimbal: [-1, 1],
  vector: [-1, 1],
  explode: [0, 1],
}
const channels = Object.keys(limits)
const presets = {
  foil: { hz: 21.5, spread: 1, explode: 0, gear: 1, ramp: 0, hatchL: 0, hatchR: 0 },
  mech: { hz: 0, spread: 0.11, explode: 0, gear: 1, ramp: 0, hatchL: 0, hatchR: 0 },
  split: { hz: 0, spread: 0, explode: 1, gear: 1, ramp: 1, hatchL: 0, hatchR: 0 },
}

// Demonstrate interlocked movement with the same sliders used by hand.
export function cycleRig(out, t) {
  const f = (a, b) => smooth((t - a) / (b - a))
  out.hatchL = f(0, 1.4) - f(3.4, 4.74)
  out.hatchR = f(0.43, 1.83) - f(3.78, 5.14)
  out.ramp = f(1.03, 2.6) - f(3.63, 5.58)
  out.gear = 1 - f(5.83, 7.5) + f(9.69, 11.46)
  out.vector = Math.sin(Math.PI * 2 * f(5.22, 11.32))
  out.gimbal = Math.sin(Math.PI * 2 * f(0.86, 7.6))
}

export class Laboratory {
  constructor() {
    this.reset()
  }
  reset() {
    this.state = Object.assign(pose('lab'), presets.foil, { amplitude: 5.9 })
    this.targets = Object.fromEntries(channels.map((k) => [k, this.state[k]]))
    this.selectPanel('foil')
  }
  selectPanel(panel) {
    if (!Object.hasOwn(presets, panel)) return
    this.panel = panel
    this.cycleTime = -1
    Object.assign(this.targets, presets[panel])
    if (panel === 'split') this.state.selectedWing = 'all'
    this.state.paused = false
  }
  adjust(name, value) {
    if (!Object.hasOwn(limits, name) || !Number.isFinite(value)) return
    this.cycleTime = -1
    const t = this.targets
    t[name] = clamp(value, ...limits[name])
    if (name === 'ramp' && t.ramp > 0) t.gear = 1
    if (name === 'gear' && t.gear < 1) t.ramp = 0
    if (this.state.paused) Object.assign(this.state, t)
  }
  action(cmd) {
    const s = this.state
    let type = cmd.type
    if (type === 'pause' && this.panel !== 'foil') type = this.panel === 'mech' ? 'cycle' : 'disassemble'
    switch (type) {
      case 'labReset':
        this.reset()
        break
      case 'labPanel':
        this.selectPanel(cmd.panel)
        break
      case 'adjust':
        this.adjust(cmd.name, cmd.value)
        break
      case 'selectWing':
        if (cmd.id === 'all' || wingIds.includes(cmd.id)) s.selectedWing = cmd.id
        break
      case 'phase':
      case 'stepPhase': {
        if (this.panel !== 'foil' || !Number.isFinite(cmd.value)) break
        const degrees =
          type === 'phase'
            ? clamp(cmd.value, 0, 360)
            : (Math.round((s.phase / tau) * 360) + Math.sign(cmd.value) * 15 + 360) % 360
        s.paused = true
        Object.assign(s, this.targets)
        s.phase = (degrees * tau) / 360
        break
      }
      case 'cycle':
        if (this.panel !== 'mech') break
        this.cycleTime = this.cycleTime < 0 ? 0 : -1
        s.paused = false
        break
      case 'disassemble':
        if (this.panel !== 'split') break
        this.targets.explode = this.targets.explode > 0.5 ? 0 : 1
        s.paused = false
        break
      case 'wire':
        s.wire = !s.wire
        break
      case 'slow':
        s.slow = !s.slow
        break
      case 'pause':
        s.paused = !s.paused
        if (s.paused) Object.assign(s, this.targets)
        break
    }
    this.updatePosition()
  }
  updatePosition() {
    const s = this.state
    s.thrust = clamp(s.hz / 26)
    s.powered = s.hz > 0
    s.y = s.agl = Math.max(s.explode * 3.24, (1 - s.gear) * 1.37)
  }
  advance(dt) {
    const s = this.state
    if (s.paused || dt <= 0) return
    if (this.cycleTime >= 0) {
      this.cycleTime += dt
      cycleRig(this.targets, this.cycleTime)
      if (this.cycleTime > 11.5) this.cycleTime = -1
    }
    for (const k of channels) {
      const target = this.targets[k]
      const x = damp(s[k], target, k === 'explode' || k === 'spread' ? 4.03 : 9.3, dt)
      s[k] = Math.abs(x - target) < 0.0001 ? target : x
    }
    s.phase = (s.phase + dt * tau * s.hz * (s.slow ? 0.05 : 1)) % tau
    this.updatePosition()
  }
  get parked() {
    return (
      this.cycleTime < 0 &&
      this.state.hz === 0 &&
      channels.every((k) => Math.abs(this.targets[k] - this.state[k]) < 1e-4)
    )
  }
  read() {
    return Object.freeze({
      panel: this.panel,
      cycling: this.cycleTime >= 0,
      targets: Object.freeze({ ...this.targets }),
    })
  }
}
