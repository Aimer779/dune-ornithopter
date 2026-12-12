import { clamp, smooth, tau } from './flight.js'

export const showDuration = 65
export const shots = Object.freeze(
  [
    [0, 'inspection'],
    [3, 'canopy'],
    [5, 'deploy'],
    [8, 'spool'],
    [11, 'liftoff'],
    [15, 'gear'],
    [18, 'cruise'],
    [23, 'cockpit'],
    [27, 'climb'],
    [32, 'crest'],
    [36, 'breakover'],
    [38.5, 'dive'],
    [40.5, 'diveCabin'],
    [42.5, 'pullout'],
    [45, 'flyby'],
    [49, 'skim'],
    [54, 'approach'],
    [57, 'hover'],
    [60, 'landing'],
  ].map(Object.freeze),
)

// [seconds, metres, m/s, m/s²]. The high bank above the clearing at X=-1156
// reverses course, so the return pass and touchdown use the original pad.
const longitudinal = [
  [13.25, 0, 0, 0],
  [18, -103, -46, -8],
  [23, -413, -74, -3],
  [27, -720, -77, 1],
  [31, -1015, -64, 6],
  [33, -1128, -43, 16],
  [34.8, -1166, 0, 23],
  [36.5, -1140, 31, 14],
  [38.5, -1056, 50, 6],
  [42.5, -810, 73.5, 6],
  [44.6, -642, 84, 0],
  [47.6, -396.5, 77, -5],
  [50.5, -199.5, 57, -7.5],
  [54, -50, 28, -9],
  [58, 0, 0, 0],
]
const lateral = [
  [13.25, 0, 0, 0],
  [18, -7, -3, -0.85],
  [23, -34, -4, 1.2],
  [27, -50, -5, 0],
  [31, -69, -2, 3.5],
  [33, -60, 14, 12.5],
  [34.8, -12, 30, 0],
  [36.5, 32, 18, -11],
  [38.5, 49, 0, -6],
  [42.5, 26, -8, 1.5],
  [44.6, 16, -2, 3],
  [47.6, 26, 7, 0],
  [50.5, 32, -5, -3.5],
  [54, 9, -5, 1.4],
  [58, 0, 0, 0],
]
const altitude = [
  [10.65, 0, 0, 0],
  [13.9, 14, 7.2, 0],
  [18, 36, 2, -1.6],
  [23, 23, -2.3, 2.8],
  [26, 35, 13, 8],
  [28, 82, 37, 12],
  [32, 294, 60, -4],
  [34, 398, 37, -19],
  [36, 430, 0, 0],
  [38, 365, -65, 0],
  [42.5, 72.5, -65, 0],
  [44.6, 4.25, 0, 0],
  [47.1, 2.35, 0, 1.2],
  [49.35, 4.25, 2.15, 1.8],
  [51, 8, 3.5, 0],
  [54, 16, 0, -1],
  [58.5, 12, 0, 0],
  [60, 12, 0, 0],
  [64.25, 0, 0, 0],
]

// Quintic Hermite curves give continuous acceleration at each knot. Position,
// speed, heading and bank come from the same curve, including after a seek.
function curve(points) {
  const segments = points.slice(1).map(([end, p, v, a], i) => {
    const [start, p0, v0, a0] = points[i],
      dt = end - start
    const b = v0 * dt,
      c = (a0 * dt * dt) / 2
    const d = p - p0 - b - c,
      e = v * dt - b - 2 * c,
      f = a * dt * dt - 2 * c
    return {
      start,
      end,
      dt,
      p0,
      b,
      c,
      d: 10 * d - 4 * e + f / 2,
      e: -15 * d + 7 * e - f,
      f: 6 * d - 3 * e + f / 2,
    }
  })
  return (t) => {
    const seg = segments.find((s) => t <= s.end)
    if (!seg) return [points.at(-1)[1], 0]
    const { start, p0, dt, b, c, d, e, f } = seg
    const u = clamp((t - start) / dt)
    return [
      p0 + u * (b + u * (c + u * (d + u * (e + u * f)))),
      (b + u * (2 * c + u * (3 * d + u * (4 * e + 5 * u * f)))) / dt,
    ]
  }
}
const along = curve(longitudinal),
  across = curve(lateral),
  level = curve(altitude)

// [start, end, target Hz]. Integrate exactly so stowing the wings stops the
// physical phase, and the first recovery stroke is independent of playback FPS.
const rates = [
  [7.91, 11.04, 22.4],
  [15, 22, 26.7],
  [26, 31, 28],
  [33.2, 36, 23.9],
  [36.05, 37.1, 0],
  [42.5, 43.48, 28.2],
  [48, 53, 25.4],
  [53.4, 57.2, 20.6],
  [63.8, 64.95, 8.2],
]
function drive(s, t) {
  let cycles = 0,
    hz = 0
  for (const [a, b, target] of rates) {
    if (t <= a) break
    const u = clamp((t - a) / (b - a))
    const area = (b - a) * u ** 3 * (1 - u / 2) + Math.max(0, t - b)
    cycles += (target - hz) * area
    hz += (target - hz) * smooth(u)
  }
  s.hz = hz
  s.phase = tau * (cycles - Math.floor(cycles))
  s.thrust = clamp(hz / 23)
}

function stage(t) {
  if (t < 4.9) return 'parked'
  if (t < 8.16) return 'deploying'
  if (t < 10.65) return 'starting'
  if (t < 18) return 'climbing'
  if (t < 26) return 'cruising'
  if (t < 36) return 'climbing'
  if (t < 42.5) return 'diving'
  if (t < 44.65) return 'recovering'
  if (t < 57) return 'cruising'
  if (t < 60) return 'hovering'
  if (t < 64.25) return 'landing'
  return 'ready'
}

// No simulation history is required. Pause and playback rate belong to the caller.
export function sampleDemo(s, time, terrain) {
  const t = clamp(time, 0, showDuration)
  const index = shots.findLastIndex(([start]) => t >= start)
  const [start, id] = shots[index]
  const end = shots[index + 1]?.[0] ?? showDuration
  const f = (a, b) => smooth((t - a) / (b - a))
  const [x, vx] = along(t),
    [z, vz] = across(t),
    [y, vy] = level(t)
  const speed = Math.hypot(vx, vz)
  // Average lateral acceleration over the banking manoeuvre. A narrow peak
  // in path curvature should not snap the 52-metre wing span sideways.
  const ax = (along(t + 0.62)[1] - along(t - 0.62)[1]) / 1.24
  const az = (across(t + 0.62)[1] - across(t - 0.62)[1]) / 1.24
  const turn = (vz * ax - vx * az) / Math.max(100, speed * speed)
  const course = Math.atan2(vz, -vx)
  const heading = t < 34.8 ? course : course < 0 ? course + tau : course
  s.t = t
  s.x = x
  s.z = z
  s.y = y
  s.vx = vx
  s.vz = vz
  s.vy = vy
  s.speed = speed
  s.yaw = heading * f(13.25, 16) * (1 - f(54, 58)) + Math.PI * f(54, 58)
  s.agl = Math.max(0, y - terrain.height(x, z))
  s.airborne = s.agl > 0.002
  const plunge = f(35.8, 37.7) * (1 - f(42.5, 44.65))
  const climb = f(24, 29) * (1 - f(34.25, 36.5))
  const pull = f(42.55, 44.65) * (1 - f(44.65, 46.3))
  const brake = f(50.5, 54.6) * (1 - f(54.6, 58.35))
  s.pitch =
    -0.098 * smooth(speed / 60) +
    0.48 * climb -
    0.92 * plunge +
    0.31 * pull +
    0.16 * brake +
    0.024 * f(11, 15) * (1 - f(16, 21))
  s.roll = clamp(Math.atan2(turn * speed, 14 + 15 * f(42, 46)), -1.14, 1.14) * f(13.25, 17) * (1 - f(54, 58))
  s.vector = clamp(-s.pitch * 2.2 + turn * 0.4, -1, 1)
  s.gimbal = clamp(turn * 1.7, -1, 1)
  const folded = f(36.05, 37.65) * (1 - f(42.5, 43.62))
  const spread = 1 - 0.155 * smooth((speed - 30) / 52)
  s.spread = f(5, 8.16) * (spread * (1 - folded) + 0.07 * folded)
  s.hatchL = s.hatchR = 1 - f(3.17, 4.829)
  s.ramp = 1 - f(2, 4.75)
  s.powered = t >= 4.9
  s.gear = 1 - f(13.031, 16.459) + f(54.15, 57.4)
  drive(s, t)
  s.amplitude = (5.62 + 0.58 * smooth(s.agl / 9)) * smooth(s.hz / 20) * (1 - 0.26 * clamp(speed / 80))
  s.stage = stage(t)
  s.explode = 0
  Object.assign(s.controls, {
    forward: clamp(speed / 77) - 0.6 * brake,
    strafe: 0,
    turn: clamp(turn * 1.7, -1, 1),
    vertical: clamp(vy / 25, -1, 1),
  })
  return { index, id, inside: id === 'cockpit' || id === 'diveCabin', u: (t - start) / (end - start) }
}
