import { Flight, pose, tau, clamp } from './flight.js'
import { Trial } from './course.js'
import { sampleDemo, showDuration } from './demo.js'
import { Laboratory } from './lab.js'

const silent = Object.freeze([])
const modes = ['flight', 'course', 'lab', 'show']

// Commands take effect even when time is paused. Only advance() can emit gate
// events; reading the state never consumes or repeats a sound or record update.
export class GameSession {
  #terrain
  #free
  #trial
  #lab = new Laboratory()
  #demo = pose('show')
  #shot = null
  #mode = 'flight'
  #holds = new Set()
  #frame

  constructor(terrain, best = 0) {
    this.#terrain = terrain
    this.#free = new Flight(terrain)
    this.#trial = new Trial(new Flight(terrain), best)
    this.#publish()
  }

  get #flight() {
    if (this.#mode === 'course') return this.#trial.sim
    if (this.#mode === 'flight') return this.#free
    return null
  }
  get #state() {
    return this.#flight?.state ?? (this.#mode === 'lab' ? this.#lab.state : this.#demo)
  }
  get #finished() {
    return this.#mode === 'course' && this.#trial.state === 'complete'
  }
  get #paused() {
    return this.#holds.size > 0 || this.#state.paused
  }
  get #primary() {
    const f = this.#flight
    if (!f || this.#finished) return null
    if (f.state.airborne) {
      if (f.landing || f.autoReturn || f.cruise) return 'hover'
      return this.#mode === 'course' ? 'cruise' : 'land'
    }
    if (!f.state.powered) return 'power'
    return f.lift ? 'hover' : 'takeoff'
  }
  #switch(mode) {
    if (!modes.includes(mode)) return
    this.#flight?.recover()
    this.#mode = mode
    if (mode === 'show') {
      this.#demo.paused = false
      this.#shot = sampleDemo(this.#demo, 0, this.#terrain)
    }
  }
  #suspend(reason, active) {
    // The guide, focus, tab and graphics context have independent lifetimes.
    if (!active) {
      this.#holds.delete(reason)
      return
    }
    this.#holds.add(reason)
    const f = this.#flight
    f?.recover()
    if (reason !== 'help' && f?.state.airborne && !this.#finished) f.state.paused = true
  }
  send(cmd) {
    const { type } = cmd
    if (type === 'mode') this.#switch(cmd.mode)
    else if (type === 'suspend') this.#suspend(cmd.reason, cmd.active)
    else if (type === 'takeOver' && this.#mode === 'show') {
      this.#free.takeOver(this.#demo)
      this.#free.message('takeover')
      this.#switch('flight')
    } else if (type === 'reset') {
      if (this.#mode === 'course') this.#retry()
      else {
        this.#switch('flight')
        this.#free.reset()
      }
    } else if (this.#mode === 'lab') this.#lab.action(cmd)
    else if (this.#mode === 'show') {
      if (type === 'pause') this.#demo.paused = !this.#demo.paused
      if (type === 'seek' && Number.isFinite(cmd.time)) {
        this.#demo.paused = cmd.play !== true
        this.#shot = sampleDemo(this.#demo, cmd.time, this.#terrain)
      }
    } else this.#pilot(type)
    return this.#publish()
  }
  #retry() {
    this.#trial.reset()
    this.#trial.sim.message('retry')
  }
  #pilot(type) {
    const f = this.#flight
    if (type === 'primary') type = this.#primary
    if (this.#mode === 'course' && (type === 'retry' || (type === 'takeoff' && this.#finished))) {
      this.#retry()
      return
    }
    if (this.#finished) return
    if (type === 'disconnect') {
      f.recover()
      f.cruise = false
      if (f.state.airborne) f.state.paused = true
      return
    }
    if (type === 'forwardIntent') {
      if (!f.state.airborne && !f.lift) f.message('groundForward')
      return
    }
    if (type === 'dive') {
      if (this.#paused) return
      if (this.#mode === 'course') return f.message('courseDive')
    }
    if (type === 'slow') {
      if (this.#mode === 'course') return f.message('realTime')
      f.action('slow')
      f.message(f.state.slow ? 'slow' : 'normal')
      return
    }
    f.action(type)
  }
  advance(dt, axes = {}) {
    let events = silent
    if (!this.#paused) {
      const seconds = clamp(dt, 0, 0.125)
      if (this.#mode === 'course') {
        const event = this.#trial.advance(seconds, axes)
        if (event) events = Object.freeze([event])
      } else if (this.#mode === 'flight') this.#free.advance(seconds, axes)
      else if (this.#mode === 'lab') this.#lab.advance(seconds)
      else this.#shot = sampleDemo(this.#demo, (this.#demo.t + seconds) % showDuration, this.#terrain)
    }
    return this.#publish(events)
  }

  #publish(events = silent) {
    const f = this.#flight,
      s = this.#state
    // Only scalar fields plus isolated controls cross to the presentation.
    // The physical phase is never edited for interpolation or postprocessing.
    const presented = Object.freeze({
      ...s,
      paused: this.#paused,
      phase: s.phase + (f ? f.acc * s.hz * tau : 0),
      controls: Object.freeze({ ...s.controls }),
    })
    const flight = f
      ? Object.freeze({
          primary: this.#primary,
          cruise: f.cruise,
          diving: f.diving,
          diveBlock: this.#mode === 'course' ? 'courseDive' : f.diveBlock,
          sailing: f.sailing,
          forceGear: f.forceGear,
          canOpen: !this.#finished && f.canOpen,
          canMoveWings: !this.#finished && !f.wingBlock,
          canMoveGear: !this.#finished && !f.gearBlock,
          lift: f.lift,
          landing: f.landing,
          autoReturn: f.autoReturn,
          terrainFollow: f.terrainFollow,
          followHeight: f.followHeight,
          note: f.expires > s.t ? f.note : '',
        })
      : null
    this.#frame = Object.freeze({
      mode: this.#mode,
      pose: presented,
      flight,
      userPaused: s.paused,
      paused: presented.paused,
      parked: f ? f.parked : this.#mode === 'lab' && this.#lab.parked,
      race: this.#mode === 'course' ? Object.freeze(this.#trial.read()) : null,
      lab: this.#mode === 'lab' ? this.#lab.read() : null,
      shot: this.#mode === 'show' ? Object.freeze(this.#shot) : null,
      events: silent,
    })
    return events.length ? Object.freeze({ ...this.#frame, events }) : this.#frame
  }
  read() {
    return this.#frame
  }
}
