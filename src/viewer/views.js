import * as T from 'three'
import { smooth, clamp, damp } from './flight.js'
const D = Math.PI / 180
const orbit = (a, b, d) =>
  new T.Vector3(-Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)).multiplyScalar(d)
const delta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
const up = new T.Vector3(0, 1, 0)
const aim = (x, y, z) => new T.Vector3(x, y, z)

// The deck positions the camera after the aircraft transform is applied in world.draw.
function cockpitCamera(camera) {
  if (camera.near === 0.046) return
  camera.near = 0.046
  camera.updateProjectionMatrix()
}

export class Director {
  constructor(world) {
    this.w = world
    this.reset()
  }
  reset(view = 'orbit') {
    this.auto = false
    this.autoTime = 0
    this.view = view
    this.focus = null
    this.lookX = 0
    this.lookY = 0
    this.zoom = 1
    this.angle = 0
    this.el = 0
    this.position = null
    this.target = null
    this.orbitAngle = null
    this.diveView = 0
    this.tower = null
    this.labView = 'angle'
    this.pan = aim(0, 0, 0)
  }
  follow() {
    this.view = 'chase'
    this.auto = true
    this.autoTime = 0
    this.angle = 0
    this.el = 0
    this.zoom = 1
  }
  cycle(airborne, advanced = false) {
    if (!advanced) {
      const outside = airborne ? 'chase' : 'orbit'
      return this.reset(this.view === 'inside' ? outside : 'inside')
    }
    const order = airborne
      ? ['orbit', 'chase', 'inside', 'wing', 'tower']
      : ['orbit', 'inside', 'wing', 'tower', 'chase']
    this.reset(order[(order.indexOf(this.view) + 1) % order.length])
  }
  drag(x, y, lab = false, pan = false) {
    if (this.view === 'inside' && !lab) {
      this.lookX = clamp(this.lookX - x * 0.005, -1.55, 1.55)
      this.lookY = clamp(this.lookY + y * 0.005, -0.83, 1.04)
      return
    }
    if (pan && lab) {
      const matrix = this.w.camera.matrixWorld
      this.pan.addScaledVector(new T.Vector3().setFromMatrixColumn(matrix, 0), -x * 0.023 * this.zoom)
      this.pan.addScaledVector(new T.Vector3().setFromMatrixColumn(matrix, 1), y * 0.023 * this.zoom)
    } else {
      this.angle -= x * 0.0055
      this.el = clamp(this.el + y * 0.0045, -Math.PI, Math.PI)
    }
  }
  wheel(d) {
    if (this.view === 'inside') return
    this.zoom = clamp(this.zoom * Math.exp(d * 0.001), 0.091, 3.2)
  }
  camera(pos, to, fov, bank = 0, near = 0.121) {
    const cam = this.w.camera
    if (cam.fov !== fov || cam.near !== near) {
      cam.near = near
      cam.fov = fov
      cam.updateProjectionMatrix()
    }
    cam.position.copy(pos)
    cam.lookAt(to)
    cam.rotateZ(bank)
  }
  frame(span, min, fov, aspect = this.w.camera.aspect) {
    return Math.max(min, span / (2 * Math.tan(0.5 * fov * D) * aspect))
  }
  lab(s, dt) {
    const expanded = s.spread,
      explode = s.explode
    let base = [
      51 - 21 * expanded,
      14,
      34 + expanded * 29 + explode * 11,
      29 + expanded * 6,
      5.04 - 1.84 * expanded + 1.14 * explode,
      2.68,
    ]
    switch (this.labView) {
      case 'front':
        base = [0, 5, 18 + 42 * expanded + explode * 13, 33, 1, 2.77]
        break
      case 'side':
        base = [90, 3, 38 - 7 * expanded + explode * 8, 25, 8.07 - 3.91 * expanded, 2.8]
        break
      case 'top':
        base = [0, 89.98, 33 + 28 * expanded + 7 * explode, 67 - 11 * expanded, 8 - 3.73 * expanded, 3]
        break
      case 'root':
        base = [53, 17, 7.6, 8.9, 0, 4.26]
        break
    }
    let [angle, el, width, min, cx, cy] = base
    const to = aim(cx, cy + s.y, this.labView === 'root' ? 1.59 + 3 * explode : 0)
    if (this.labView === 'root' && s.selectedWing !== 'all') {
      const pivot = this.w.plane.parts.wings.pivots.get(s.selectedWing)
      to.set(pivot.position.x + this.w.plane.ship.position.x, pivot.position.y + s.y, pivot.position.z)
      angle = 53 * Math.sign(pivot.position.z)
    }
    let distance = this.frame(width, min, 33)
    if (this.focus) {
      const f = this.focus
      f.time = clamp(f.time + dt * 2.27)
      const k = smooth(f.time)
      to.lerp(f.point, k)
      distance += (this.frame(f.span, f.span * 0.92, 33) - distance) * k
    }
    to.add(this.pan)
    const radius = distance * this.zoom
    const pos = orbit(angle * D + this.angle, clamp(el * D + this.el, -1.566, 1.5707), radius).add(to)
    this.camera(pos, to, 33, 0, 0.026)
  }
  flight(s, dt, racing = false) {
    const c = this.w.camera
    if (this.view === 'inside') return cockpitCamera(c)
    if (!s.airborne) this.tower = null
    const span = smooth(s.spread),
      chase = this.view === 'chase'
    // Steer toward the flight path, not the nose. Leave the projected exit
    // above the aircraft. Orbit drag takes precedence over automatic framing.
    const slope = Math.atan2(-s.vy, Math.max(24, s.speed))
    const tracking = chase && !racing && s.airborne
    const dive = tracking && (s.stage === 'diving' || s.stage === 'recovering')
    const handsOff = 1 - smooth((Math.abs(this.angle) + Math.abs(this.el)) / 0.52)
    const intensity = dive ? smooth(clamp(slope / 0.64)) * handsOff : 0
    this.diveView = this.position ? damp(this.diveView, intensity, 6.8, dt) : intensity
    const focus = this.diveView
    const rush = s.stable ? 0 : focus
    const pitch = tracking ? handsOff * clamp(slope, -0.42, 0.79) : 0
    const offset = racing ? 0 : 0.085 + 0.355 * rush
    let angle = chase ? Math.PI - offset : 51.9 * D * (1 - 0.62 * span)
    const el = chase ? 0.173 + pitch * (s.stable ? 0.62 : dive ? 0.73 : 0.24) : 0.154 + 0.054 * span
    const fov = chase ? (s.stable ? 42 : 39.4 + 4.4 * clamp(s.speed / 72) + 9 * rush) : 32.5
    const min = chase ? (racing ? 32 : 35 + 4 * focus) : 27 + span * 8
    const narrow = clamp((1.24 - c.aspect) * 1.65)
    let dist = this.frame(34.9 + span * 32.6 + narrow * (1 - span) + 10 * rush, min, fov)
    let to = aim(
      chase ? -2.12 - 5.6 * focus : 4.61 - 2.1 * span + 2.65 * narrow * (1 - span),
      chase ? 2.76 + 1.1 * focus : 2.71 + 0.35 * span,
      0,
    )
    if (this.view === 'wing') {
      dist = 10.54
      angle = 48 * D
      to = aim(-0.259, 4.05, 1.86)
    }
    to.applyAxisAngle(up, s.yaw).add(aim(s.x, s.y, s.z))
    if (this.orbitAngle == null) this.orbitAngle = angle + s.yaw
    this.autoTime += dt
    const turnRate = this.auto ? 1.3 + 3.3 * smooth(this.autoTime / 2) : chase ? 4.6 : 6.7
    this.orbitAngle += delta(this.orbitAngle, angle + s.yaw) * (1 - Math.exp(-dt * turnRate))
    let pos = orbit(this.orbitAngle + this.angle, clamp(el + this.el, -1.5, 1.556), dist * this.zoom).add(to)
    if (this.view === 'tower') {
      if (!this.tower || this.tower.distanceTo(to) > 222) {
        this.tower = aim(-36, 5.8, 38)
          .applyAxisAngle(up, s.yaw)
          .add(aim(s.x, s.y * 0.28, s.z))
      }
      pos = this.tower.clone()
    }
    const response = 1 - Math.exp(-dt * (chase ? 6.6 : 12))
    if (!this.position) {
      this.position = pos
      this.target = to
    }
    this.position.lerp(pos, response)
    this.target.lerp(to, Math.min(1, response * 1.8))
    // Keep a headroom margin even with the chase camera outside the valley.
    this.position.y = Math.max(this.position.y, this.w.land.height(this.position.x, this.position.z) + 1.18)
    this.camera(
      this.position,
      this.target,
      fov * (this.view === 'tower' ? clamp(this.zoom * 0.72, 0.4, 1.4) : 1),
      chase && !s.stable ? -s.roll * 0.19 : 0,
    )
  }
}

// [eye xyz, aim xyz, vertical FOV, optional bank]. Positions in metres,
// angles in degrees. Track the heading with a level camera carrier. The
// camera stays on the +Z bank through the turn, then crosses the nose in
// hover for a reverse angle on touchdown.
const framing = {
  inspection: (u) => [
    -1.97 - 2.85 * u,
    5.81 - 0.63 * u,
    6.85 + 2.65 * u,
    -0.7 - 0.48 * u,
    4.53 - 0.4 * u,
    1.5,
    31,
  ],
  canopy: (u) => [-9.31 - 2.56 * u, 5.48 - 1.37 * u, 7.15 - 1.31 * u, -5.08, 3.16 - 0.29 * u, 0.62, 33],
  deploy: (u) => [-8 - 30 * u, 61 - 8 * u, 4.4 - 4.2 * u, 7.4 - 4.8 * smooth(u), 3.2, 0, 36],
  spool: (u) => [-57 + 8 * u, 2.35 - 1.25 * u, 7 - 5.8 * u, 0.65, 4.81, 0, 37],
  liftoff: (u, s) => [-21 + 8 * u, 1.55 - s.y * 0.77, 29 + 3 * u, 0.41, 3.43 - 0.052 * s.y, 0, 32],
  gear: (u) => [-10 + 12 * u, -3.5 - 2.4 * u, 14.3 + 1.07 * u, -3.3 + 1.14 * u, 1.51, 0.39, 32],
  cruise: (u) => [52 - 16 * u, 26 - 18 * u, 31 + 22 * u, -7 + 2 * u, 2 - 3 * u, 0, 36, -2.8 + 2.2 * u],

  climb: (u, s) => [-38 + 51 * u, 18 - 30 * u - 0.18 * s.vy, 86 - 35 * u, -8 + 9 * u, 7 - 5 * u, 0, 33, -2],
  crest: (u) => [2.4, 87 - 11 * u, 14 - 4 * u, -2.5 + 3.8 * u, 3.2, 0, 38, 1.6 - 3.6 * u],
  breakover: (u) => [-27 + 17 * u, -2 + 13 * u, -86 + 29 * u, 1.5 + 5.2 * u, 4.55, 0, 36, 1.4],
  dive: (u) => [-7 - 13 * u, 47 + u, -22 - 10 * u, 9.1 - 0.6 * u, 3.5, 0, 44 - 4 * u, 2.5 - 4 * u],
  pullout: (u, s) => {
    // The camera levels off on its own arc before the wings fully open.
    const altitude = 4 + 27 * (1 - u) ** 3
    return [-27 + 46 * u, altitude - s.y, -64 + 7 * u, 1.32 - 3.4 * u, 2.2, 0, 34, -2.8 + 2.8 * u]
  },
  flyby: (u) => {
    // Pan a little slower than the crossing and keep the harvester below
    // the aircraft. The first three numbers locate the tripod on the dune.
    const lag = -17 + 36 * smooth((u - 0.274) / 0.655)
    const pass = (u - 0.6) / 0.22
    return [-409, 2.5, 71, lag, 3.3 - 5.7 * Math.exp(-pass * pass), 0, 35]
  },
  skim: (u) => [-22 - 11 * u, 5.5 - 5.7 * u, -47 + 29 * u, -2.72, 3.34, 0, 33, 1.4],
  approach: (u) => [54 + 4 * u, 20 + 14 * u, -29 + 14 * u, -6 + 6 * u, 1.91 + 1.4 * u, 0, 35],
  hover: (u) => [-29 - 3 * u, -2.7 - 4 * u, -23 + 27 * u, -2.5, 2.67, 0, 28],
  landing: (u, s) => [49 - 7 * u, 3.33 - s.y * 0.07, 29 + u, -3, 5.65, 6, 42],
}

const position = new T.Vector3()
const eye = new T.Vector3()
const target = new T.Vector3()
const attitude = new T.Euler()

// Check the sightline at 3 m intervals. A ridge a fraction p of the
// way from the subject requires lifting the eye by the excess divided by p.
function clearSightline(land, eye, subject) {
  const dx = eye.x - subject.x
  const dz = eye.z - subject.z
  const count = Math.ceil(Math.hypot(dx, dz) / 3)
  for (let i = 1; i <= count; i++) {
    const p = i / count
    const ground = land.height(subject.x + dx * p, subject.z + dz * p)
    eye.y = Math.max(eye.y, subject.y + (ground + 0.4 - subject.y) / p + 0.92)
  }
}

export function demoCamera(s, shot, w, view) {
  if (shot.inside) return cockpitCamera(w.camera)
  // Keep some travel through the cut. Full smoothstep would bring every
  // camera to rest at both ends and take all momentum out of the edit.
  const u = shot.id === 'landing' ? 1 - (1 - shot.u) ** 2 : 0.74 * shot.u + 0.26 * smooth(shot.u)
  const [x, y, z, tx, ty, tz, angle, roll = 0] = framing[shot.id](u, s)
  position.set(s.x, s.y, s.z)
  target
    .set(tx, ty, tz)
    .applyEuler(attitude.set(0, s.yaw, -s.pitch, 'YZX'))
    .add(position)

  // Keep the pilot's line of travel visible on a tall display. The narrow
  // silhouette of the dive needs less correction than a fully open span.
  const ratio = Math.max(1, 16 / 9 / w.camera.aspect)
  const vertical = shot.id === 'breakover' || shot.id === 'dive'
  const widen = shot.id === 'flyby' ? 0.76 : vertical ? 0.29 : 0.55
  const lens = (2 * Math.atan(Math.tan(angle * D * 0.5) * ratio ** widen)) / D
  if (shot.id === 'flyby') {
    // A real fixed ground station pans across the pass. Widen the lens on
    // portrait displays instead of relocating the camera as the craft flies.
    eye.set(x, y + w.land.height(x, z), z)
  } else {
    // The overhead camera holds a compass direction as the ship reverses.
    const yaw = shot.id === 'crest' ? 0 : s.yaw
    const narrow = smooth((1.45 - w.camera.aspect) / 1.03)
    eye.set(x, y, z)
    if (shot.id === 'spool') eye.z -= narrow * (3 + z)
    if (shot.id === 'landing') {
      eye.z -= 10 * narrow
      eye.x += 5 * narrow
    }
    eye.applyAxisAngle(up, yaw).add(position)
    const height = eye.y
    const reveal = shot.id === 'spool' || shot.id === 'landing'
    const retreat = reveal ? 0.47 : vertical ? 0.13 : 0.31
    eye
      .sub(target)
      .multiplyScalar(ratio ** retreat)
      .add(target)
    // Avoid pitching the dolly into the sand on a low-angle portrait shot.
    eye.y = height + (eye.y - height) * smooth((height - target.y) / 8)
    position.y += 2.8
    clearSightline(w.land, eye, position)
  }
  view.camera(eye, target, lens, s.stable ? 0 : roll * D)
}
