import { pose } from './flight.js'

// Each gate is a projection on a plane normal to the canyon's north axis.
// Centre positions are world coordinates, not altitudes above the shifting sand.
export const checkpoints = Object.freeze(
  [
    [-150, 30, 0],
    [-354, 31, 1],
    [-565, 25, 54],
    [-755, 27, 41],
    [-947, 29, -40],
    [-1156, 44, -58],
    [-1372, 57, 8],
    [-1572, 63, 71],
    [-1778, 47, 35],
    [-1996, 43, -52],
    [-2207, 26, -72],
    [-2430, 20, 22],
  ].map(Object.freeze),
)
export const radius = 37
export const penalty = 4

const coast = Object.freeze({})
export class Trial {
  constructor(sim, best = 0) {
    this.sim = sim
    this.best = Number.isFinite(best) && best > 0 ? best : 0
    this.reset()
  }
  reset() {
    this.sim.takeOver({
      ...pose(),
      y: 29,
      agl: 29,
      gear: 0,
      powered: true,
      airborne: true,
      spread: 1,
      hz: 20.6,
      thrust: 0.9,
      amplitude: 6.02,
      stage: 'hovering',
    })
    this.count = this.hits = this.time = this.start = 0
    this.state = 'ready'
    this.results = Object.freeze([])
    this.#splits = []
    this.#delta = null
    this.#event = undefined
    this.record = false
    this.from = { x: 0, y: 29, z: 0, t: 0 }
  }
  get fault() {
    return penalty * (this.count - this.hits)
  }
  get next() {
    return checkpoints[this.count]
  }
  // Saved records contain only the final score. Only a completed run in
  // this session can supply the cumulative times for all twelve gates.
  #reference = null
  #splits
  #delta
  // A frame can contain zero or several fixed steps. The shortest distance
  // between gates is 190 m, well beyond the maximum travel in one advance.
  #event
  #sequence = 0
  advance(dt, axes) {
    this.#event = undefined
    this.sim.advance(dt, this.state === 'complete' ? coast : axes, this.#judge)
    return this.#event
  }
  read(out = {}) {
    out.state = this.state
    out.time = this.time
    out.count = this.count
    out.hits = this.hits
    out.results = this.results
    out.fault = this.fault
    out.record = this.record
    out.best = this.best
    out.delta = this.#delta
    return out
  }
  #judge = () => {
    const s = this.sim.state,
      a = this.from
    if (this.state === 'complete') return
    if (this.state === 'ready') {
      if (Math.abs(s.x) + Math.abs(s.z) + Math.abs(s.y - 29) < 0.001) {
        a.t = s.t
        return
      }
      this.start = a.t
      this.state = 'running'
    }
    this.time = s.t - this.start
    const [x, y, z] = this.next
    if (s.x <= x && a.x > x) {
      // Intersect the swept segment, not a single display frame. A fast or
      // oblique pass at any screen refresh rate has the same hit boundary.
      const u = (x - a.x) / (s.x - a.x)
      const distance = Math.hypot(a.y + (s.y - a.y) * u - y, a.z + (s.z - a.z) * u - z)
      const hit = distance <= radius
      this.results = Object.freeze([...this.results, hit])
      this.count++
      if (hit) this.hits++
      // Record the crossing before any remaining substeps advance the race clock.
      const time = a.t + u * (s.t - a.t) - this.start
      const score = time + this.fault
      this.#splits.push(score)
      // Keep the finish delta against the previous reference even when this run wins.
      this.#delta = this.#reference ? score - this.#reference[this.count - 1] : null
      const finish = !this.next
      if (finish) {
        this.time = time
        this.state = 'complete'
        if (!this.#reference || score < this.#reference.at(-1)) this.#reference = this.#splits
        if (this.best === 0 || score < this.best) {
          this.best = score
          this.record = true
        }
        // Start braking on the very substep that crossed the finish plane.
        // Suppress any held thrust for the remaining steps of this frame.
        this.sim.action('hover')
      }
      this.#event = Object.freeze({
        id: ++this.#sequence,
        type: finish ? 'finish' : hit ? 'passed' : 'missed',
        time,
        gate: this.count,
        hit,
        penalty: hit ? 0 : penalty,
        delta: this.#delta,
        record: this.record,
        best: this.best,
      })
      if (finish) return coast
    }
    a.x = s.x
    a.y = s.y
    a.z = s.z
    a.t = s.t
  }
}
