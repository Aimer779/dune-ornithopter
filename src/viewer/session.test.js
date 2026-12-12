import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GameSession } from './session.js'
import { createTerrainField } from './terrain-field.js'

const flat = { height: () => 0, limit: 3500 }
function seconds(session, duration, input = {}, rate = 60) {
  for (let n = 0; n < duration * rate; n++) session.advance(1 / rate, input)
  return session.read()
}

test('switching mode retains independent positions, throttle, and exact immutable snapshots', () => {
  const g = new GameSession(flat)
  assert.equal(g.read().flight.primary, 'power')
  g.send({ type: 'takeoff' })
  seconds(g, 8)
  g.send({ type: 'cruise' })
  const flying = seconds(g, 3)
  assert.ok(flying.pose.x < -70 && flying.pose.hz > 20)
  assert.throws(() => {
    flying.pose.controls.forward = 0
  }, TypeError)
  assert.throws(() => {
    flying.pose.phase = 0
  }, TypeError)
  assert.equal(g.send({ type: 'mode', mode: 'course' }).pose.x, 0)
  g.send({ type: 'slow' })
  assert.equal(g.read().pose.slow, false)
  g.send({ type: 'primary' })
  const racing = seconds(g, 5)
  assert.equal(racing.race.hits, 1)
  assert.throws(() => racing.race.results.push(false), TypeError)
  assert.equal(g.send({ type: 'mode', mode: 'flight' }).pose.x, flying.pose.x)
  assert.equal(g.read().flight.cruise, true)
  seconds(g, 1, { forward: -1 })
  assert.equal(g.read().flight.cruise, false)
  assert.equal(g.send({ type: 'mode', mode: 'course' }).race.time, racing.race.time)
  assert.equal(g.read().pose.x, racing.pose.x)
  assert.equal(g.send({ type: 'retry' }).race.count, 0)
  assert.equal(racing.race.hits, 1)
})

test('suspension reasons do not cancel each other or the pilot pause', () => {
  const g = new GameSession(flat)
  g.send({ type: 'takeoff' })
  const takeoff = seconds(g, 8)
  const hold = (reason, active) => g.send({ type: 'suspend', reason, active })
  hold('help', true)
  assert.equal(g.read().userPaused, false)
  assert.equal(seconds(g, 1, { forward: 1 }).pose.t, takeoff.pose.t)
  hold('help', false)
  assert.ok(!g.read().paused)
  g.send({ type: 'pause' })
  hold('help', true)
  hold('context', true)
  hold('help', false)
  assert.ok(g.read().paused && g.read().userPaused)
  hold('context', false)
  assert.equal(seconds(g, 1).pose.t, takeoff.pose.t)
  assert.ok(!g.send({ type: 'pause' }).paused)
  hold('blur', true)
  hold('hidden', true)
  hold('blur', false)
  g.send({ type: 'pause' })
  assert.ok(g.read().paused)
  assert.ok(!hold('hidden', false).paused)
  g.send({ type: 'pause' })
  g.send({ type: 'reset' })
  assert.equal(g.read().pose.t, 0)
  assert.equal(g.read().paused, false)
})

test('demo seek and takeover work in the same tick with no rendered frames or localized labels', () => {
  const g = new GameSession(flat)
  g.send({ type: 'mode', mode: 'show' })
  const shot = g.send({ type: 'seek', time: 24 })
  assert.ok(shot.shot.inside && shot.paused)
  const flight = g.send({ type: 'takeOver' })
  assert.equal(flight.mode, 'flight')
  assert.equal(flight.paused, false)
  for (const key of ['x', 'z', 'y', 'phase', 'yaw', 'pitch', 'speed', 'hz'])
    assert.equal(flight.pose[key], shot.pose[key])
  assert.equal(flight.flight.note, 'takeover')
  assert.ok(g.advance(1 / 60).pose.speed > 0)
})

test('laboratory actions interlock the ramp, select a wing and scrub while the flight is frozen', () => {
  const g = new GameSession(flat)
  g.send({ type: 'mode', mode: 'lab' })
  g.send({ type: 'selectWing', id: 'LU2' })
  g.send({ type: 'adjust', name: 'hz', value: 99 })
  g.send({ type: 'phase', value: 90 })
  assert.equal(g.read().pose.hz, 32)
  assert.equal(g.read().pose.selectedWing, 'LU2')
  const step = g.send({ type: 'stepPhase', value: 1 })
  assert.ok(step.paused)
  assert.ok(Math.abs(step.pose.phase - (105 * Math.PI) / 180) < 1e-10)
  assert.equal(g.advance(0.1).pose.phase, step.pose.phase)
  g.send({ type: 'labPanel', panel: 'mech' })
  g.send({ type: 'adjust', name: 'gear', value: 0 })
  assert.equal(g.send({ type: 'adjust', name: 'ramp', value: 1 }).lab.targets.gear, 1)
  assert.equal(g.send({ type: 'adjust', name: 'gear', value: 0.5 }).lab.targets.ramp, 0)
  g.send({ type: 'pause' })
  assert.equal(g.read().lab.cycling, true)
  assert.equal(seconds(g, 12).lab.cycling, false)
  g.send({ type: 'labPanel', panel: 'split' })
  assert.equal(seconds(g, 3).pose.explode, 1)
  g.send({ type: 'pause' })
  assert.equal(seconds(g, 3).pose.explode, 0)
})

test('the presentation never contributes phase prediction back into the flight', () => {
  const slow = new GameSession(flat),
    fast = new GameSession(flat)
  for (const g of [slow, fast]) g.send({ type: 'takeoff' })
  const a = seconds(slow, 10, {}, 30),
    b = seconds(fast, 10, {}, 165)
  assert.ok(Math.abs(a.pose.phase - b.pose.phase) < 1e-8)
  assert.ok(Math.abs(a.pose.t - b.pose.t) < 1e-8)
  const view = fast.advance(0.002)
  assert.equal(view.pose.t, b.pose.t)
  assert.ok(view.pose.phase > b.pose.phase)
  assert.equal(fast.advance(0).pose.phase, view.pose.phase)
})

test('the same pilot commands work from a button, a key or climb assistance with no interface', () => {
  const key = new GameSession(flat),
    button = new GameSession(flat),
    guide = new GameSession(flat)
  button.send({ type: 'primary' })
  button.send({ type: 'primary' })
  key.send({ type: 'takeoff' })
  guide.send({ type: 'rise' })
  const airborne = seconds(key, 8)
  assert.deepEqual(seconds(button, 8), airborne)
  assert.deepEqual(seconds(guide, 8), airborne)
  guide.send({ type: 'rise' })
  const climbed = seconds(guide, 5)
  assert.ok(Math.abs(climbed.pose.agl - airborne.pose.agl - 10) < 0.2)
  guide.send({ type: 'contour' })
  const target = guide.read().flight.followHeight
  guide.send({ type: 'rise' })
  assert.equal(guide.read().flight.followHeight, target + 10)
  guide.send({ type: 'cruise' })
  const stopped = guide.send({ type: 'disconnect' })
  assert.equal(stopped.flight.cruise, false)
  assert.ok(stopped.userPaused)
})

// Each change falls on a multiple of eight 120 Hz ticks, so all four
// presentation rates sample exactly the same commands at those boundaries.
const trace = [
  [960, 1224, -1],
  [1568, 1640, 1],
  [1984, 2464, 1],
  [2656, 2760, 1],
  [2896, 3056, 0, 1],
  [3096, 3480, -1],
  [3648, 4000, -1],
  [4168, 4392, 1],
  [4664, 5160, 1],
  [5224, 5352, 0, -1],
  [5400, 5504, 1],
  [5632, 6184, -1],
]
function replay(terrain, rate) {
  const g = new GameSession(terrain)
  g.send({ type: 'mode', mode: 'course' })
  g.send({ type: 'cruise' })
  const events = []
  for (let n = 0; n < 60 * rate; n++) {
    const tick = (n * 120) / rate
    const command = trace.find(([start, end]) => tick >= start && tick < end)
    const frame = g.advance(1 / rate, { strafe: command?.[2], vertical: command?.[3] })
    events.push(...frame.events)
    assert.equal(g.read().events.length, 0)
  }
  const final = g.read()
  assert.ok(!final.flight.cruise && final.pose.speed < 0.001)
  assert.equal(g.send({ type: 'retry' }).race.best, final.race.time)
  return { events, race: final.race }
}
test('real terrain replay at 30, 60, 120 and 165 Hz scores and stops identically without DOM, storage or renderer', () => {
  const terrain = createTerrainField()
  const all = replay(terrain, 60)
  for (const rate of [30, 120, 165]) assert.deepEqual(replay(terrain, rate), all)
  const { events, race } = all
  assert.equal(events.length, 12)
  assert.equal(new Set(events.map((e) => e.id)).size, 12)
  assert.deepEqual(
    events.map((e) => e.gate),
    Array.from({ length: 12 }, (_, i) => i + 1),
  )
  assert.equal(events.at(-1).type, 'finish')
  assert.ok(events.at(-1).record)
  assert.equal(race.state, 'complete')
  assert.equal(race.hits, 12)
  assert.ok(Math.abs(race.time - 52.4442374) < 0.000001)
  assert.equal(race.fault, 0)
})

test('full-power exits in 24 compass directions return to the pad using only pilot input', () => {
  const field = createTerrainField()
  const dt = 1 / 60
  const range = (pose) => Math.hypot(pose.x, pose.z)
  for (let i = 0; i < 24; i++) {
    const session = new GameSession(field)
    let highestStep = 0
    function advance(axes) {
      const previous = session.read().pose
      const { pose } = session.advance(dt, axes)
      highestStep = Math.max(highestStep, Math.abs(pose.y - previous.y))
      return pose
    }
    session.send({ type: 'takeoff' })
    for (let n = 0; n < 8 * 60; n++) advance()
    // At hover the heading response integrates a stick pulse at 0.94 rad/s.
    // Include the fractional last frame and let the yaw rate settle.
    const target = ((i > 12 ? 24 - i : -i) * Math.PI) / 12
    const frames = Math.abs(target) / (0.94 * dt)
    for (let n = 0; n < frames; n++) advance({ turn: Math.sign(target) * Math.min(1, frames - n) })
    for (let n = 0; n < 6 * 60; n++) advance()
    const error = session.read().pose.yaw - target
    assert.ok(Math.cos(error) > Math.cos((0.01 * Math.PI) / 180), 'heading ' + i * 15)
    for (let n = 0; n < 45 * 60; n++) advance({ forward: 1, boost: true })
    const outbound = session.read()
    assert.ok(outbound.pose.airborne && range(outbound.pose) > 3000)
    assert.ok(session.send({ type: 'home' }).flight.autoReturn)
    for (let n = 0; n < 160 * 60; n++) advance()
    const end = session.read().pose
    assert.ok(!end.airborne && range(end) < 7, 'landing at ' + i * 15)
    assert.ok(highestStep < 0.41, 'vertical discontinuity at ' + i * 15)
  }
})

test('dive is free-flight only and releases on interruptions even without a UI', () => {
  for (const reason of ['blur', 'hidden', 'context', 'help', 'pause', 'mode', 'disconnect']) {
    const g = new GameSession(flat)
    g.send({ type: 'takeoff' })
    seconds(g, 8)
    seconds(g, 7, { forward: 1, vertical: 1 })
    seconds(g, 1, { forward: 1 })
    assert.equal(g.send({ type: 'dive' }).flight.diving, true)
    const before = seconds(g, 1)
    if (reason === 'mode') {
      g.send({ type: 'mode', mode: 'lab' })
      g.send({ type: 'mode', mode: 'flight' })
    } else if (reason === 'pause' || reason === 'disconnect') g.send({ type: reason })
    else {
      g.send({ type: 'suspend', reason, active: true })
      assert.ok(!g.send({ type: 'dive' }).flight.diving)
      g.send({ type: 'suspend', reason, active: false })
    }
    assert.ok(!g.read().flight.diving)
    assert.equal(before.pose.t, g.read().pose.t)
    if (g.read().paused) g.send({ type: 'pause' })
    assert.equal(seconds(g, 0.25).pose.stage, 'recovering')
    g.send({ type: 'mode', mode: 'course' })
    g.send({ type: 'cruise' })
    seconds(g, 6)
    assert.equal(g.send({ type: 'dive' }).flight.note, 'courseDive')
    assert.ok(!seconds(g, 1).flight.diving)
  }
})
test('three controls suffice on the original canyon and a dive command cannot change its score', () => {
  const g = new GameSession(createTerrainField())
  g.send({ type: 'mode', mode: 'course' })
  g.send({ type: 'cruise' })
  for (let tick = 0; tick < 7200; tick += 2) {
    const cmd = trace.find(([a, b]) => a <= tick && tick < b)
    if (tick === 1200) g.send({ type: 'dive' })
    g.advance(1 / 60, { strafe: cmd?.[2] ?? 0 })
  }
  const { race } = g.read()
  assert.equal(race.state, 'complete')
  assert.equal(race.hits, 12)
  assert.equal(race.fault, 0)
  assert.ok(Math.abs(race.time - 52.4442374) < 1e-6)
})

test('the available airframe controls reflect the same interlocks as direct pilot input', () => {
  const g = new GameSession(flat)
  const snapshot = () => {
    const f = g.read().flight
    return [f.canOpen, f.canMoveWings, f.canMoveGear]
  }
  assert.deepEqual(snapshot(), [true, true, false])
  g.send({ type: 'takeoff' })
  seconds(g, 8)
  assert.deepEqual(snapshot(), [false, false, true])
  assert.equal(g.send({ type: 'spread' }).flight.note, 'tooSlow')
  seconds(g, 6, { vertical: 1, forward: 1 })
  seconds(g, 1, { forward: 1 })
  assert.deepEqual(snapshot(), [false, true, true])
  g.send({ type: 'dive' })
  seconds(g, 1)
  assert.deepEqual(snapshot(), [false, false, false])
  assert.equal(g.send({ type: 'gear' }).flight.note, 'waitLevel')
  assert.equal(g.send({ type: 'spread' }).flight.note, 'waitLevel')
  assert.equal(g.read().flight.diving, true)
  g.send({ type: 'recover' })
  seconds(g, 1.3)
  assert.deepEqual(snapshot(), [false, true, true])
  g.send({ type: 'home' })
  assert.equal(g.read().flight.canMoveWings, false)
  assert.equal(g.send({ type: 'spread' }).flight.note, 'manualWings')
  assert.ok(!g.read().flight.sailing)
})
