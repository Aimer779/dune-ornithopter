import test from 'node:test'
import assert from 'node:assert/strict'
import { Flight } from './flight.js'
import { createTerrainField } from './terrain-field.js'
const world = createTerrainField()
const plain = { height: () => 0, limit: 3500 }
function flightAt(frameRate) {
  const sim = new Flight(plain)
  sim.action('takeoff')
  for (let i = 0; i < frameRate * 12; i++) sim.advance(1 / frameRate, { forward: i >= frameRate * 7 ? 1 : 0 })
  return sim.state
}
function tick(sim, seconds, input = {}, fps = 60) {
  let rise = 0
  for (let i = 0; i < fps * seconds; i++) {
    const y = sim.state.y
    sim.advance(1 / fps, input)
    rise = Math.max(rise, Math.abs(sim.state.y - y))
    assert.ok(sim.state.agl >= 0)
  }
  return rise
}
test('flight pose and phase do not depend on display cadence', () => {
  const a = flightAt(30),
    b = flightAt(144)
  for (const name of ['phase', 'y', 'x', 'pitch', 'hz', 'speed', 'gear'])
    assert.ok(Math.abs(a[name] - b[name]) < 0.00001, name)
  assert.ok(a.airborne && a.speed > 45 && a.x < -150 && a.hz > 20)
})
test('preflight, idle, lift, brake, landing, idle-down and door interlocks', () => {
  const sim = new Flight(plain),
    s = sim.state
  sim.action('doors')
  sim.action('ramp')
  tick(sim, 2)
  assert.equal(s.hatchL, 1)
  assert.equal(s.ramp, 1)
  sim.action('power')
  tick(sim, 0.5)
  assert.equal(s.hz, 0)
  assert.equal(s.spread, 0)
  tick(sim, 5)
  assert.equal(s.hatchR, 0)
  assert.equal(s.ramp, 0)
  assert.equal(s.hz, 8.2)
  assert.equal(s.y, 0)
  sim.action('takeoff')
  tick(sim, 6)
  assert.equal(s.gear, 0)
  assert.ok(s.hz > 20)
  assert.ok(s.agl > 11)
  sim.action('power')
  sim.action('doors')
  tick(sim, 4, { forward: 1, boost: true })
  assert.equal(s.hatchL, 0)
  assert.equal(s.powered, true)
  sim.action('spread')
  tick(sim, 2, { forward: 1 })
  assert.ok(s.spread < 0.35 && s.hz < 3)
  sim.action('hover')
  tick(sim, 4)
  assert.ok(s.speed < 0.1 && s.spread > 0.99)
  sim.action('land')
  tick(sim, 9)
  assert.ok(!s.airborne && s.agl === 0 && s.gear === 1)
  sim.action('power')
  tick(sim, 5)
  assert.ok(!s.hz && !s.spread && !s.powered)
})
test('the flight corridor and remote runway are navigable and the wall approach is continuous', () => {
  const sim = new Flight(world),
    s = sim.state
  sim.action('takeoff')
  tick(sim, 7)
  const cruise = { forward: 1, boost: true }
  const a = tick(sim, 12, cruise)
  assert.ok(s.x < -820)
  const b = tick(sim, 2.2, { turn: -1, forward: 1 })
  const c = tick(sim, 18, cruise)
  assert.ok(Math.max(a, b, c) < 0.46, 'wall snap in m/frame ' + Math.max(a, b, c))
  sim.action('home')
  const d = tick(sim, 100)
  assert.ok(d < 0.46, 'autopilot snap ' + d)
  assert.ok(!s.airborne && Math.hypot(s.x, s.z) < 12, JSON.stringify(s))
  assert.equal(Math.abs(world.height(-1156, 0)), 0)
})
test('paused input freezes phase and integrates no elapsed time', () => {
  const sim = new Flight(plain)
  sim.action('takeoff')
  tick(sim, 10)
  sim.action('pause')
  const copy = { ...sim.state }
  tick(sim, 1, { forward: 1 })
  assert.deepEqual(sim.state, copy)
})

test('terrain following descends after a ridge and yields to hover or return', () => {
  const hill = { height: (x, z) => 17 * Math.exp(-(((x + 286) / 79) ** 2)), limit: 3500 }
  const sim = new Flight(hill),
    s = sim.state
  sim.action('takeoff')
  tick(sim, 8)
  const initial = s.y
  sim.action('contour')
  assert.ok(sim.terrainFollow)
  tick(sim, 6.8, { forward: 1 })
  assert.ok(s.y > initial + 11)
  tick(sim, 9, { forward: 1 })
  assert.ok(Math.abs(s.y - initial) < 1)
  tick(sim, 1, { vertical: 1 })
  assert.ok(sim.followHeight > 26)
  sim.action('hover')
  assert.ok(!sim.terrainFollow)
  sim.action('contour')
  sim.action('home')
  assert.ok(!sim.terrainFollow && sim.autoReturn)
})

test('fast approaches and turning for home over narrow crests do not snap to the terrain', () => {
  // The last two headings used to place a skid across a tall, narrow ridge
  // between probes. The previous one skimmed the hillside in a full-power pass.
  for (const heading of [7, 15, 18]) {
    const sim = new Flight(world),
      s = sim.state
    sim.action('takeoff')
    tick(sim, 8)
    s.yaw = (Math.PI * 2 * heading) / 24
    if (heading === 18) sim.action('contour')
    const climb = tick(sim, 45, { forward: 1, boost: true })
    sim.action('home')
    const descent = tick(sim, 160)
    assert.ok(!s.airborne && Math.hypot(s.x, s.z) < 7)
    assert.ok(Math.max(climb, descent) < 0.41, 'vertical jump at heading ' + heading)
  }
})

function incoming(height = 160, speed = 47, terrain = plain, heading = 0) {
  const f = new Flight(terrain)
  f.takeOver({
    ...f.state,
    y: height,
    agl: height,
    gear: 0,
    airborne: true,
    powered: true,
    speed,
    yaw: heading,
    vx: -speed * Math.cos(heading),
    vz: speed * Math.sin(heading),
    spread: 0.93,
    hz: 24,
    amplitude: 5,
  })
  f.advance(1 / 120, { forward: 1, boost: speed > 60 })
  return f
}

test('a dive carries speed from lost height, folds all the way and recovers without the forward key', () => {
  for (const hz of [30, 60, 120, 165]) {
    const f = incoming()
    const s = f.state
    f.action('dive')
    tick(f, 2, {}, hz)
    assert.equal(s.stage, 'diving')
    assert.ok(s.pitch < -0.78 && s.vy < -45 && s.speed > 56 && s.spread < 0.09 && s.hz === 0)
    const bottomSpeed = s.speed
    f.action('recover')
    tick(f, 0.5, {}, hz)
    assert.equal(s.stage, 'recovering')
    assert.ok(s.vy < -25 && s.vy > -34 && s.hz > 18)
    tick(f, 0.7, {}, hz)
    assert.ok(Math.abs(s.pitch) < 0.14 && Math.abs(s.vy) < 1 && s.speed > bottomSpeed)
    assert.ok(s.agl > 32 && s.agl < 37 && s.spread > 0.81 && s.hz > 20)
    tick(f, 6, {}, hz)
    assert.equal(s.stage, 'hovering')
    assert.ok(s.speed < 1)
  }
})

test('an ordinary descent, sideways drift and a low pass cannot accidentally start a dive', () => {
  const f = incoming(16)
  assert.equal(f.diveBlock, 'diveLow')
  f.action('dive')
  assert.equal(f.diving, false)
  tick(f, 2, { forward: 1, vertical: -1 })
  assert.ok(f.state.hz > 20 && f.state.pitch > -0.26)
  const drift = incoming()
  tick(drift, 6, { strafe: 1 })
  assert.equal(drift.diveBlock, 'diveSlow')
  drift.action('dive')
  assert.ok(!drift.diving)
  const held = incoming()
  held.action('home')
  held.action('dive')
  assert.equal(held.autoReturn, true)
  assert.equal(held.diving, false)
})

test('recovery anticipates a ridge and keeps the flight path continuous over real terrain', () => {
  const ridge = { limit: 3500, height: (x) => 95 * Math.exp(-(((x + 338) / 65) ** 2)) }
  for (const [t, alt, dir] of [
    [ridge, 220, 0],
    [world, 470, 27],
    [world, 245, 37],
    [world, 120, 15],
  ]) {
    const f = incoming(alt, 78, t, (dir * Math.PI) / 24)
    const s = f.state
    let min = Infinity,
      started = 0,
      flare = 0
    f.action('dive')
    assert.ok(f.diving)
    for (let i = 0; i < 1450; i++) {
      const y = s.y
      f.advance(1 / 120, { forward: 1 })
      if (f.diving) started++
      if (!flare && s.stage === 'recovering') flare = s.agl
      min = Math.min(min, s.agl)
      assert.ok(Math.abs(s.y - y - s.vy / 120) < 1e-7, 'vertical teleport')
      if (flare && s.stage !== 'recovering' && f.runout === 0) break
    }
    assert.ok(started > 20 && flare > min && min > 6, [dir, started, flare, min])
    if (t === ridge) assert.ok(flare > 105, 'must pull out before the crest, not just above it')
    assert.ok(!f.diving && s.hz > 19 && s.pitch > -0.26)
  }
})

test('pull up, brake, return and landing all interrupt a dive', () => {
  for (const action of ['vertical', 'hover', 'home', 'land']) {
    const f = incoming()
    f.action('dive')
    tick(f, 1)
    if (action !== 'vertical') f.action(action)
    tick(f, 1.5, action === 'vertical' ? { vertical: 1 } : {})
    assert.ok(!f.diving && !f.sailing && f.state.hz > 18)
    if (action === 'hover') assert.ok(f.state.speed < 2)
    if (action === 'land') assert.ok(f.landing)
    if (action === 'vertical') assert.ok(f.state.vy > 10)
  }
})
