import test from 'node:test'
import assert from 'node:assert/strict'
import { Flight, pose, tau } from './flight.js'
import { sampleDemo, shots, showDuration } from './demo.js'
import { createTerrainField } from './terrain-field.js'

const plain = { height: () => 0, limit: 3500 }

test('cuts start at u=0 and the final pose is reachable by scrubbing', () => {
  const s = pose('show')
  s.paused = true
  assert.equal(showDuration, 65)
  assert.equal(shots.length, 19)
  for (const [index, [start, id]] of shots.entries()) {
    const end = shots[index + 1]?.[0] ?? showDuration
    const shot = { index, id, inside: id === 'cockpit' || id === 'diveCabin', u: 0 }
    assert.deepEqual(sampleDemo(s, start, plain), shot)
    assert.deepEqual(sampleDemo(s, (start + end) / 2, plain), { ...shot, u: 0.5 })
    assert.equal(s.paused, true)
  }
  assert.equal(sampleDemo(s, showDuration, plain).u, 1)
  assert.deepEqual([s.x, s.y, s.z, s.yaw], [0, 0, 0, Math.PI])
  assert.ok(!s.airborne && s.gear === 1 && s.agl === 0)
  assert.ok(Math.abs(s.hz - 8.2) < 1e-4)
  sampleDemo(s, 0, plain)
  assert.equal(s.hz, 0)
  assert.equal(s.hatchL, 1)
})

test('seeking preserves the flight path and integrated phase through spool and braking', () => {
  const s = pose('show')
  const dt = 1e-4
  for (const t of [41.7, 8.5, 26, 10.1, 40.55, 16, 23.9, 43.08, 64.4, 34.8, 36.6, 49.5, 50.5, 58]) {
    const fresh = pose('show')
    sampleDemo(fresh, t, plain)
    sampleDemo(s, t - dt, plain)
    const before = { ...s }
    sampleDemo(s, t + dt, plain)
    const advance = (s.phase - before.phase + tau) % tau
    for (const axis of ['x', 'y', 'z']) {
      assert.ok(Math.abs((s[axis] - before[axis]) / (2 * dt) - fresh['v' + axis]) < 1e-6)
    }
    sampleDemo(s, t, plain)
    assert.deepEqual(s, fresh)
    assert.ok(Math.abs(advance / (2 * dt * tau) - s.hz) < 1e-6)
  }
})

test('taking over any chapter keeps position, motion and wing phase independent of the demo', () => {
  const sim = new Flight(plain)
  const s = pose('show')
  s.paused = true
  for (let t = 0; t <= showDuration; t += 0.5) {
    sampleDemo(s, t, plain)
    sim.takeOver(s)
    const a = sim.state
    assert.equal(a.paused, false)
    assert.equal(a.mode, 'flight')
    assert.notEqual(a.controls, s.controls)
    assert.deepEqual(a.controls, s.controls)
    for (const field of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'roll', 'pitch', 'yaw', 'phase', 'hz', 'gear']) {
      assert.equal(a[field], s[field], field + ' at ' + t)
    }
    sim.advance(1 / 60, {})
    assert.ok(
      Math.hypot(a.x - s.x, a.y - s.y, a.z - s.z) < Math.hypot(s.speed, s.vy) / 60 + 0.02,
      'jump at ' + t,
    )
  }
})

test('the dive folds and stops the wings, then recovers above the valley and returns to the pad', () => {
  const field = createTerrainField()
  const s = pose('show')
  sampleDemo(s, 36, field)
  assert.equal(s.y, 430)
  const { inside } = sampleDemo(s, 41.5, field)
  assert.ok(inside && s.pitch < -0.94 && s.vy === -65 && s.spread === 0.07 && s.hz === 0)
  assert.equal(s.stage, 'diving')
  sampleDemo(s, 44.6, field)
  assert.ok(s.spread > 0.8 && s.hz > 28 && s.speed > 83 && Math.abs(s.vy) < 1e-9)
  for (let frame = 18 * 60; frame < 61 * 60; frame++) {
    sampleDemo(s, frame / 60, field)
    assert.ok(s.agl > 2, 'clearance at ' + s.t)
  }
})

test('taking over a dive releases into controlled recovery, carrying forward speed as the wings reopen', () => {
  const field = createTerrainField()
  const sim = new Flight(field)
  for (const t of [36.5, 38.75, 40.62, 42.5, 43.1, 43.9, 44.5]) {
    const s = pose('show')
    sampleDemo(s, t, field)
    sim.takeOver(s)
    const a = sim.state
    sim.advance(1 / 60)
    assert.equal(a.stage, 'recovering')
    assert.ok(Math.abs(a.speed - s.speed) < 0.02)
    assert.ok(Math.abs(a.vy - s.vy) <= 1.0, 'unbounded input at ' + t)
    for (let i = 0; i < 90; i++) {
      sim.advance(1 / 60)
      assert.ok(a.agl > 2, 'recovery clearance at ' + t)
    }
    assert.ok(a.hz > 20 && a.spread > 0.8 && a.stage !== 'recovering')
  }
})
