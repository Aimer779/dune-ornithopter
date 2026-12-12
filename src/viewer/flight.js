// Metres, seconds, radians. In the exported rig the nose points down -X.
// The pilot commands a flight controller, not a prescribed camera path.
export const tau = 2 * Math.PI
export const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(x, hi))
export const damp = (x, to, speed, dt) => x + (to - x) * -Math.expm1(-speed * dt)
export function smooth(x) {
  x = clamp(x)
  return x * x * (3 - 2 * x)
}
const move = (x, to, step) => x + clamp(to - x, -step, step)
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const step = 1 / 120
// Assisted recovery uses a bounded vertical acceleration. Predict its stopping
// distance with the same value that the integrator actually delivers.
const pullAcceleration = 58
const carrySeconds = 2.1
const stoppingDrop = (vy) => Math.min(0, vy) ** 2 / (2 * pullAcceleration)

export function pose(mode = 'flight') {
  return {
    mode,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    speed: 0,
    agl: 0,
    roll: 0,
    yaw: 0,
    pitch: 0,
    phase: 0,
    hz: 0,
    amplitude: 0,
    spread: 0,
    twist: 7,
    phaseLag: 1.12,
    thrust: 0,
    explode: 0,
    selectedWing: 'all',
    gear: 1,
    hatchL: 0,
    hatchR: 0,
    ramp: 0,
    vector: 0,
    gimbal: 0,
    controls: { forward: 0, strafe: 0, turn: 0, vertical: 0 },
    powered: false,
    slow: false,
    wire: false,
    paused: false,
    airborne: false,
    t: 0,
    stage: 'parked',
  }
}
export class Flight {
  constructor(terrain) {
    this.terrain = terrain
    this.state = pose()
    this.reset()
  }
  reset() {
    const s = this.state
    Object.assign(s, pose())
    this.targets = { spread: 0, hatchL: 0, hatchR: 0, ramp: 0, gear: 1 }
    this.tick = 0
    this.acc = 0
    this.turn = 0
    this.altitude = 0
    this.base = this.floor = 0
    this.lift = false
    this.landing = false
    this.braking = false
    this.cruise = false
    this.forceGear = false
    this.sailing = false
    this.diving = false
    this.recovery = 0
    this.runout = 0
    this.diveSpeed = 0
    this.limit = 100
    this.autoReturn = false
    this.assist = false
    this.terrainFollow = false
    this.followHeight = 18
    this.groundAhead = 0
    this.note = ''
    this.expires = 0
  }
  takeOver(p) {
    this.reset()
    const s = this.state
    Object.assign(s, p, {
      controls: { ...p.controls },
      mode: 'flight',
      powered: p.airborne || p.powered,
      paused: false,
    })
    this.altitude = p.airborne ? Math.max(p.y, p.y - p.agl + 6) : p.y
    this.base = this.floor = p.y - p.agl
    this.targets.spread = s.powered ? 1 : 0
    // Taking the controls counts as releasing the dive lever. Carry the
    // horizontal momentum through the same pullout used for a manual dive.
    if (s.stage === 'diving' || s.stage === 'recovering') {
      this.diveSpeed = s.speed
      this.#beginRecovery()
    }
    if (!s.powered) {
      this.targets.hatchL = this.targets.hatchR = s.hatchL > 0.5 ? 1 : 0
      this.targets.ramp = s.ramp > 0.5 ? 1 : 0
    }
  }
  message(code) {
    this.note = code
    this.expires = this.state.t + 2.8
  }
  start() {
    this.state.powered = true
    Object.assign(this.targets, { spread: 1, hatchL: 0, hatchR: 0, ramp: 0 })
    this.message('powerOn')
  }
  get parked() {
    const s = this.state
    if (s.airborne || s.hz > 0 || s.powered || s.t < this.expires) return false
    return Object.keys(this.targets).every((k) => Math.abs(this.targets[k] - s[k]) < 1e-4)
  }
  // Button availability and direct pilot commands share the same interlocks.
  get canOpen() {
    return !this.state.powered && this.state.hz <= 0.1
  }
  get gearBlock() {
    if (this.diving || this.recovery > 0) return 'waitLevel'
    return !this.state.airborne || this.state.agl < 4 || this.landing ? 'lowGear' : ''
  }
  get wingBlock() {
    const s = this.state
    if (!s.airborne) return s.powered ? 'engineFirst' : ''
    if (this.diving || this.recovery > 0) return 'waitLevel'
    if (this.autoReturn || this.landing) return 'manualWings'
    return !this.sailing && s.speed < 21 ? 'tooSlow' : ''
  }
  get diveBlock() {
    const s = this.state
    if (this.diving) return ''
    if (!s.airborne) return 'diveGround'
    if (this.landing || this.autoReturn) return 'diveAuto'
    if (this.recovery > 0) return 'recovering'
    const forwardSpeed = -s.vx * Math.cos(s.yaw) + s.vz * Math.sin(s.yaw)
    if (forwardSpeed < 21) return 'diveSlow'
    if (s.y - this.floor < 34 + stoppingDrop(s.vy)) return 'diveLow'
    if (Math.hypot(s.x, s.z) > this.terrain.limit - 245) return 'boundary'
    return ''
  }
  recover(automatic = false) {
    if (!this.diving) return
    this.diving = false
    if (this.state.stage !== 'diving') return
    this.#beginRecovery()
    if (automatic) this.message('pullUp')
  }
  #beginRecovery() {
    const s = this.state
    this.recovery = Math.max(0.72, -s.vy / pullAcceleration)
    this.runout = carrySeconds
    this.altitude = s.y - stoppingDrop(s.vy)
  }
  action(cmd) {
    const s = this.state,
      t = this.targets
    if (cmd === 'reset') {
      this.reset()
      return
    }
    if (cmd === 'slow') {
      s.slow = !s.slow
      return
    }
    if (cmd === 'pause') {
      this.recover()
      s.paused = !s.paused
      return
    }
    if (cmd === 'recover') return this.recover()
    if (s.paused) return
    if (cmd === 'hover' || cmd === 'home' || cmd === 'land') {
      this.recover()
      this.runout = 0
    }
    switch (cmd) {
      case 'dive': {
        if (this.diving) break
        const blocked = this.diveBlock
        if (blocked) return this.message(blocked)
        this.diving = true
        this.diveSpeed = s.speed
        this.braking = this.sailing = this.forceGear = this.terrainFollow = false
        this.expires = 0
        this.tick = 0
        break
      }
      case 'power':
        if (s.airborne || this.lift) {
          this.message('landFirst')
          return
        }
        if (!s.powered) this.start()
        else {
          s.powered = false
          t.spread = 0
          this.message('powerOff')
        }
        break
      case 'takeoff':
        if (s.airborne || this.lift) return
        if (!s.powered) this.start()
        this.lift = true
        this.landing = false
        this.braking = false
        this.altitude = Math.max(12 + this.base, this.altitude)
        this.message('preparing')
        break
      case 'rise':
        this.recover()
        if (!s.airborne) return this.action('takeoff')
        if (this.autoReturn || this.landing) this.action('hover')
        this.sailing = false
        if (this.terrainFollow) this.followHeight = clamp(this.followHeight + 10, 10, 190)
        else this.altitude = Math.min(600, s.y + 10)
        this.message('climbTen')
        break
      case 'cruise':
        if (!s.airborne) return this.message('cruiseGround')
        if (this.autoReturn || this.landing) this.action('hover')
        this.cruise = !this.cruise
        this.message(this.cruise ? 'cruiseOn' : 'cruiseOff')
        break
      case 'contour':
        this.recover()
        if (!s.airborne || this.landing || this.autoReturn) {
          this.message('manualOnly')
          return
        }
        this.terrainFollow = !this.terrainFollow
        this.followHeight = clamp(s.agl, 12, 170)
        this.altitude = s.y
        this.sailing = false
        this.message(this.terrainFollow ? 'followOn' : 'followOff')
        break
      case 'land':
        this.cruise = false
        this.terrainFollow = false
        if (!s.airborne) {
          this.lift = false
          this.altitude = this.base
          return
        }
        this.autoReturn = false
        this.landing = !this.landing
        this.sailing = false
        this.braking = true
        this.altitude = s.y
        this.message(this.landing ? 'landing' : 'cancelLanding')
        break
      case 'hover':
        this.cruise = false
        this.terrainFollow = false
        this.landing = false
        this.sailing = false
        this.lift = false
        this.braking = true
        this.autoReturn = false
        this.altitude = Math.max(s.y, this.floor + Number(s.airborne) * 3)
        this.message(s.airborne ? 'hover' : 'hold')
        break
      case 'home':
        this.cruise = false
        if (!s.airborne) {
          this.message('airborneOnly')
          return
        }
        this.terrainFollow = false
        this.autoReturn = !this.autoReturn
        this.braking = false
        this.landing = false
        this.sailing = false
        this.altitude = s.y
        this.message(this.autoReturn ? 'returning' : 'cancelReturn')
        break
      case 'spread':
        if (this.wingBlock) return this.message(this.wingBlock)
        if (s.airborne) {
          this.terrainFollow = false
          this.sailing = !this.sailing
          this.message(this.sailing ? 'glide' : 'spread')
        } else t.spread = 1 - t.spread
        break
      case 'gear':
        if (this.gearBlock) return this.message(this.gearBlock)
        this.forceGear = !this.forceGear
        this.message(this.forceGear ? 'gearDown' : 'gearAuto')
        break
      case 'doors':
      case 'ramp':
        if (!this.canOpen) {
          this.message('stopFirst')
          return
        }
        if (cmd === 'doors') t.hatchL = t.hatchR = 1 - t.hatchL
        else t.ramp = 1 - t.ramp
    }
  }
  // Run domain checks after each 120 Hz step, before the next input sample.
  // A check can replace the controls for the rest of this advance.
  advance(dt, input = {}, afterStep) {
    if (this.state.paused) return
    this.acc += clamp(dt, 0, 0.125) * (this.state.slow ? 0.05 : 1)
    while (this.acc >= step - 1e-10) {
      this.simulate(step, input)
      this.acc -= step
      if (afterStep) input = afterStep() ?? input
    }
  }
  terrainSample(s, cos, sin) {
    const h = this.terrain.height
    // Three wheel stations, two wing tips per side and forward terrain lookahead.
    const center = h(s.x, s.z)
    this.base = center
    for (const sign of [-1, 1]) {
      this.base = Math.max(
        this.base,
        h(s.x - 5.9 * cos - 2.5 * sign * sin, s.z + 5.9 * sin - 2.5 * sign * cos),
        h(s.x + 0.3 * cos - 1.9 * sign * sin, s.z - 0.3 * sin - 1.9 * sign * cos),
      )
    }
    this.floor = this.base
    this.limit = 100
    if (!s.airborne) return
    // Look ahead along inertia rather than heading. A steep wall calls for
    // braking as well as climbing, never teleporting up to a future elevation.
    // The tips are already opening during pullout. Probe the whole span
    // and reserve a forward corridor through the end of vertical braking.
    const maneuver = this.diving || this.recovery > 0
    const span = maneuver ? 26 : 25 * s.spread
    const reserve = maneuver ? 14 + s.speed * (0.16 + Math.max(0, -s.vy) / pullAcceleration) : 14
    const dx = s.speed > 0.08 ? s.vx / s.speed : -cos,
      dz = s.speed > 0.08 ? s.vz / s.speed : sin
    const travel = s.speed > 1.7 ? Math.min(215, 38 + s.speed * 2.5) : 0
    // Track a smooth ground reference ahead of the skids. The safety floor
    // still takes precedence if the next ridge needs a faster climb.
    this.groundAhead =
      this.base * 0.34 +
      0.4 * h(s.x + s.vx * 0.33, s.z + s.vz * 0.33) +
      0.26 * h(s.x + s.vx * 0.68, s.z + s.vz * 0.68)
    const probe = ((!this.landing || s.speed >= 3) && this.terrain.crest) || h
    const drift = Math.abs(s.roll) * span
    for (let d = 0; d <= travel; d += 6) {
      const x = s.x + d * dx,
        z = s.z + d * dz
      const peak = Math.max(
        probe(x, z),
        probe(x - sin * span, z - cos * span) + drift - 0.9,
        probe(x + sin * span, z + cos * span) + drift - 0.9,
        probe(x - sin * span * 0.5, z - cos * span * 0.5),
        probe(x + sin * span * 0.5, z + cos * span * 0.5),
      )
      // Establish the climb envelope now, reserving time for the vertical motor.
      const falloff = Math.max(0, d - reserve) * 0.205
      this.floor = Math.max(this.floor, peak - falloff)
      const rise = peak + 2.1 - s.y
      if (rise > 0 && d > 0) {
        const climbSpeed = d / (0.44 + rise / 22)
        this.limit = Math.min(this.limit, Math.hypot(climbSpeed, Math.max(0, d - 9) * 0.4))
      }
    }
    if (this.landing && s.speed < 2 && this.floor > this.base + 2.1) {
      this.landing = false
      this.braking = true
      this.altitude = Math.max(s.y, this.floor + 3)
      this.message('slope')
    }
  }
  simulate(dt, input) {
    const s = this.state,
      t = this.targets
    s.t += dt
    let { forward = 0, strafe = 0, turn = 0, vertical = 0, boost = false } = input
    if (forward < -0.08 || !s.airborne) this.cruise = false
    if (forward < -0.08) {
      this.recover()
      this.runout = 0
    }
    if (vertical > 0) this.recover()
    if (this.cruise) forward = 1
    if (vertical > 0 && !s.airborne && !this.lift) this.action('takeoff')
    if (vertical > 0 && this.landing) this.action('land')
    if (
      Math.abs(forward) + Math.abs(strafe) + Math.abs(turn) + Math.abs(vertical) > 0.08 &&
      this.autoReturn
    ) {
      this.autoReturn = false
      this.altitude = s.y
      this.message('manual')
    }
    if (s.airborne && vertical < 0 && s.agl < 2.35 && !this.landing) this.action('land')
    if (this.autoReturn) {
      const range = Math.hypot(s.x, s.z),
        err = wrap(Math.atan2(-s.z, s.x) - s.yaw)
      turn = clamp(err * 1.47, -1, 1)
      forward = clamp((range - 1.5) / 150) * Math.max(0, Math.cos(err)) ** 4
      this.altitude = clamp(1 + range * 0.26, 11, 72)
      if (range < 6) {
        this.action('land')
        this.message('atBase')
      }
    }
    if (this.landing) {
      forward = strafe = turn = 0
      boost = false
    }
    if (this.braking && Math.abs(forward) + Math.abs(strafe) > 0.1) this.braking = false
    const near = clamp(s.agl / 8)
    if (this.tick++ % 4 === 0) this.terrainSample(s, Math.cos(s.yaw), Math.sin(s.yaw))
    if (this.diving) {
      const margin = s.y - this.floor - stoppingDrop(s.vy)
      if (
        margin <= 14 + 0.075 * Math.max(0, -s.vy) ||
        s.speed < 16 ||
        Math.hypot(s.x, s.z) >= this.terrain.limit - 217
      )
        this.recover(true)
    }
    const maneuver = this.diving || this.recovery > 0
    if (maneuver) {
      turn *= 0.56
      strafe *= 0.53
      if (vertical < 0) vertical = 0
    }
    Object.assign(s.controls, { forward, strafe, turn, vertical })
    if (this.sailing && (s.speed < 17 || s.agl < 5 || vertical > 0)) this.sailing = false
    t.gear = !s.airborne || this.forceGear || this.landing || s.agl < 3.8 ? 1 : 0
    s.gear = move(s.gear, t.gear, dt * 0.84)
    for (const name of ['hatchL', 'hatchR', 'ramp']) s[name] = move(s[name], t[name], dt * 0.79)
    const closed = Math.max(s.hatchL, s.hatchR, s.ramp) < 0.01
    if (s.hz < 0.75 || s.powered) {
      const target = this.diving
        ? 0.07
        : this.sailing
          ? 0.24
          : s.airborne
            ? 1 - 0.184 * smooth((s.speed - 24) / 47)
            : t.spread
      if (!s.powered || closed)
        s.spread = move(s.spread, target, dt * (this.diving ? 1.12 : this.recovery > 0 ? 1.46 : 0.425))
    }
    const ready = closed && s.powered && (s.airborne || s.spread > 0.975)
    const load = clamp((s.speed / 70) * 0.81 + Math.max(0, vertical) * 0.4 + Math.abs(s.roll) * 0.32)
    const desired = ready
      ? this.diving
        ? 0
        : this.sailing
          ? 2.3
          : s.airborne
            ? 20.6 + 6.45 * load + (boost ? 1.2 : 0)
            : this.lift
              ? 22.9
              : 8.2
      : 0
    s.hz = move(s.hz, desired, (maneuver ? 41 : s.airborne ? 15.4 : 9.6) * dt)
    s.phase = (s.phase + tau * s.hz * dt) % tau
    s.amplitude = damp(
      s.amplitude,
      (s.hz > 0 ? 1 : 0) * (0.16 + smooth(s.hz / 19) * 5.86) * (1 - 0.27 * clamp(s.speed / 71)),
      6,
      dt,
    )
    s.thrust = clamp((s.hz / 22.9) ** 1.53)
    if (this.lift && !s.airborne && s.hz >= 19.3) {
      s.airborne = true
      this.lift = false
      this.altitude = this.base + 12
      this.message('airborne')
    }
    if (s.airborne) {
      const k = this.landing ? 0 : clamp(near + 0.11)
      this.turn = damp(this.turn, turn * (0.94 - 0.38 * clamp(s.speed / 65)), 3.72, dt)
      s.yaw = wrap(s.yaw + this.turn * dt)
      const cos = Math.cos(s.yaw),
        sin = Math.sin(s.yaw)
      let fwd = forward * (forward > 0 ? (boost ? 78 : 47) : 18) * k
      // Convert the height actually lost into a capped horizontal speed
      // reserve. Don't require forward input or grant a bonus on a tap.
      if (this.diving) {
        this.diveSpeed = Math.min(96, Math.sqrt(this.diveSpeed ** 2 + 2 * 9.81 * Math.max(0, -s.vy) * dt))
        fwd = this.diveSpeed
      } else if (this.runout > 0) {
        fwd = Math.max(fwd, this.diveSpeed * smooth(this.runout / carrySeconds))
        if (this.recovery <= 0) this.runout = Math.max(0, this.runout - dt)
      }
      const lateral = strafe * 21 * k
      const response = this.braking ? 2.6 : maneuver ? 4.8 : this.sailing ? 0.21 : 1.34
      s.vx = damp(s.vx, -fwd * cos - lateral * sin, response, dt)
      s.vz = damp(s.vz, fwd * sin - lateral * cos, response, dt)
      const lim = this.terrain.limit - 46
      const range = Math.hypot(s.x, s.z)
      if (range > lim - 92) {
        const strength = clamp((range - lim + 92) / 70)
        const radial = (s.x * s.vx + s.z * s.vz) / range
        if (radial > 0) {
          s.vx -= (s.x / range) * radial * strength
          s.vz -= (s.z / range) * radial * strength
        }
        if (this.expires < s.t) this.message('boundary')
      }
      const cap = this.limit / Math.max(0.01, Math.hypot(s.vx, s.vz))
      this.assist = cap < 0.99
      if (cap < 1) {
        s.vx *= cap
        s.vz *= cap
      }
      s.x += s.vx * dt
      s.z += s.vz * dt
      s.speed = Math.hypot(s.vx, s.vz)
      const clearance = this.floor + 2.55 + Math.min(10, s.speed * 0.29)
      if (this.diving) {
        this.altitude = s.y
      } else if (this.landing) {
        this.altitude = s.speed > 3 ? Math.max(this.base + 3, s.y) : this.base - 0.16
      } else {
        if (this.terrainFollow) {
          this.followHeight = clamp(this.followHeight + vertical * 16.8 * dt, 10, 190)
          this.altitude = damp(this.altitude, this.groundAhead + this.followHeight, 5.4, dt)
        } else {
          if (this.sailing) this.altitude -= 3.1 * dt
          this.altitude += vertical * 16.8 * dt
        }
        this.altitude = clamp(this.altitude, Math.max(clearance, this.base + 2.35), 600)
        // Continuing to hold descent near the surface engages the skids.
        if (vertical < 0 && s.speed < 3 && s.agl < 3.31) this.action('land')
      }
      const targetVy = clamp((this.altitude - s.y) * 1.84, this.landing ? -7.1 : -17, 24)
      if (this.diving) {
        s.vy = damp(s.vy, -Math.min(83, s.speed * 1.05), 3.4, dt)
      } else if (this.recovery > 0 && s.vy < 0) {
        s.vy = move(s.vy, 0, pullAcceleration * dt)
      } else {
        s.vy = damp(s.vy, targetVy, 4.9, dt)
      }
      s.y += s.vy * dt

      if (this.landing && s.y <= this.base + 0.012 && s.gear > 0.99) {
        s.airborne = false
        s.vy = s.vx = s.vz = s.speed = 0
        this.landing = false
        this.forceGear = false
        s.y = this.altitude = this.base
        this.braking = false
        this.message('touchdown')
      }
      s.y = Math.max(s.y, this.base)
      s.agl = s.y - this.base
      const bank = clamp((s.agl - 1.8) / 13)
      const along = -s.vx * cos + s.vz * sin
      s.roll = damp(s.roll, bank * (this.turn * Math.min(1, s.speed / 24) * 0.707 - strafe * 0.248), 4.6, dt)
      const trim = clamp((along - fwd) * 0.006 - along * 0.00146 + s.vy * 0.008, -0.253, 0.229) * near
      const path = Math.atan2(-s.vy, Math.max(21, s.speed))
      const nose = this.diving
        ? -Math.min(0.975, path + 0.14)
        : this.recovery > 0
          ? clamp(0.12 - path, -0.8, 0.12)
          : trim
      s.pitch = damp(s.pitch, nose, maneuver ? 6.5 : 3.2, dt)
      this.recovery = Math.max(0, this.recovery - dt)
      s.vector = clamp(-s.pitch * 3 + this.turn * 0.42, -1, 1)
      s.gimbal = clamp(this.turn, -1, 1)
    } else {
      s.controls.forward = s.controls.turn = s.controls.strafe = 0
      s.y = this.base
      s.agl = s.vy = s.vx = s.vz = s.speed = 0
      s.roll = damp(s.roll, 0, 6, dt)
      s.pitch = damp(s.pitch, 0, 6, dt)
      this.turn = 0
    }
    s.stage = this.#stage(closed, boost)
  }

  #stage(closed, boost) {
    const s = this.state
    if (!s.powered) return s.hz > 0 ? 'stopping' : s.spread > 0.01 ? 'deployed' : 'parked'
    if (!closed) return 'closing'
    if (this.diving) return 'diving'
    if (this.recovery > 0) return 'recovering'
    if (this.autoReturn) return 'returning'
    if (this.landing) return 'landing'
    if (this.sailing) return 'gliding'
    if (!s.airborne) {
      if (s.spread < 0.975) return 'deploying'
      if (this.lift) return 'pressurizing'
      return s.hz < 8 ? 'starting' : 'ready'
    }
    if (this.assist) return 'avoiding'
    if (s.speed < 1.2) return s.vy > 1 ? 'climbing' : s.vy < -1 ? 'descending' : 'hovering'
    return boost ? 'boosting' : 'cruising'
  }
}
