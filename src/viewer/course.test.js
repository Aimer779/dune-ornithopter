import test from 'node:test'
import assert from 'node:assert/strict'
import { Flight, clamp } from './flight.js'
import { Trial, penalty, radius, checkpoints } from './course.js'
import { createTerrainField } from './terrain-field.js'
import { GameSession } from './session.js'

const flat = { height: () => 0, limit: 3500 }
const world = createTerrainField()

// Use real flight inputs. The boosted sideways run is faster on the clock
// but misses every gate, so its penalized total is worse than flying straight.
const straight = () => ({ forward: 1 })
const sideways = (t) => ({ forward: 1, strafe: 1, boost: t < 2 })
function flyGates(session, input, rate = 60, count = checkpoints.length) {
  const events = []
  for (let n = 0; n < 60 * rate && events.length < count; n++) {
    const frame = session.advance(1 / rate, input(n / rate))
    for (const event of frame.events) {
      events.push(event)
      assert.equal(event.gate, events.length)
      assert.equal(frame.race.delta, event.delta)
      assert.equal(session.read().race.delta, event.delta)
      assert.deepEqual(session.read().events, [])
    }
  }
  assert.equal(events.length, count)
  return events
}

test('a saved total and partial retries provide no splits, and switching modes preserves the reference', () => {
  const session = new GameSession(flat, 35)
  assert.equal(session.send({ type: 'mode', mode: 'course' }).race.delta, null)
  const partial = flyGates(session, sideways, 60, 3)
  assert.ok(partial.every((event) => event.delta === null))
  session.send({ type: 'retry' })
  const first = flyGates(session, straight)
  assert.ok(first.every((event) => event.delta === null && !event.record))
  assert.equal(session.read().race.best, 35)

  session.send({ type: 'retry' })
  const partialAgain = flyGates(session, sideways, 60, 2)
  assert.equal(session.advance(0.125).race.delta, partialAgain.at(-1).delta)
  const before = session.read().race
  assert.ok(before.delta > 0)
  session.send({ type: 'mode', mode: 'flight' })
  session.advance(0.125)
  assert.deepEqual(session.send({ type: 'mode', mode: 'course' }).race, before)
  assert.deepEqual(session.advance(0).events, [])
  assert.equal(session.send({ type: 'retry' }).race.delta, null)
  // A good opening split from a slower finish must not leak into the reference.
  const earlyLead = flyGates(session, (t) => ({ forward: 1, boost: t < 2, strafe: t >= 5 ? 1 : 0 }))
  assert.ok(earlyLead[0].delta < 0 && earlyLead.at(-1).delta > 0)
  session.send({ type: 'retry' })
  const repeat = flyGates(session, straight)
  assert.ok(repeat.every((event) => event.delta === 0 && !event.record))
  assert.equal(session.read().race.best, 35)
})

test('only a better penalized finish replaces all reference splits at any display cadence', () => {
  function compare(rate) {
    const session = new GameSession(flat)
    session.send({ type: 'mode', mode: 'course' })
    const first = flyGates(session, sideways, rate)
    session.send({ type: 'retry' })
    const faster = flyGates(session, straight, rate)
    assert.ok(faster.at(-1).time > first.at(-1).time)
    assert.ok(faster.at(-1).delta < 0)
    let faults = 0
    for (const [i, event] of faster.entries()) {
      faults += event.penalty - first[i].penalty
      const expected = event.time - first[i].time + faults
      assert.ok(Math.abs(event.delta - expected) < 1e-10)
    }
    assert.equal(session.advance(0.125).race.delta, faster.at(-1).delta)
    assert.deepEqual(session.advance(0.125).events, [])
    session.send({ type: 'retry' })
    const slower = flyGates(session, sideways, rate)
    for (const [i, event] of slower.entries()) assert.equal(event.delta, -faster[i].delta)
    session.send({ type: 'retry' })
    const tied = flyGates(session, straight, rate)
    assert.ok(tied.every((event) => event.delta === 0))
    const events = [...first, ...faster, ...slower, ...tied]
    assert.equal(new Set(events.map((event) => event.id)).size, events.length)
    assert.deepEqual(events.filter((event) => event.record), [first.at(-1), faster.at(-1)])
    return events
  }
  const expected = compare(60)
  for (const rate of [30, 120, 165]) assert.deepEqual(compare(rate), expected)
})

test('time excludes waiting and pause, completion brakes even with held thrust, faults count once', () => {
  const trial = new Trial(new Flight(flat))
  const forward = { forward: 1 }
  for (let i = 0; i < 350; i++) trial.advance(1 / 60, {})
  assert.equal(trial.state, 'ready')
  trial.advance(0.125, forward)
  assert.ok(Math.abs(trial.time - 0.125) < 1e-8)
  const elapsed = trial.time
  trial.sim.action('pause')
  trial.advance(0.125, forward)
  assert.equal(trial.time, elapsed)
  trial.sim.action('pause')
  const events = []
  for (let i = 0; i < 600 && trial.state !== 'complete'; i++) {
    const event = trial.advance(0.125, forward)
    if (event) events.push(event)
  }
  assert.equal(trial.state, 'complete')
  assert.equal(events.length, checkpoints.length)
  assert.equal(events.at(-1).type, 'finish')
  assert.equal(events.filter((e) => e.type === 'finish').length, 1)
  assert.equal(events.at(-1).time, trial.time)
  assert.equal(
    events.reduce((total, e) => total + e.penalty, 0),
    trial.fault,
  )
  assert.equal(trial.fault, trial.results.filter((hit) => !hit).length * penalty)
  assert.ok(trial.fault > 0)
  const best = trial.time + trial.fault
  const first = trial.read()
  assert.ok(trial.sim.braking)
  for (let i = 0; i < 40; i++) assert.equal(trial.advance(0.125, forward), undefined)
  assert.ok(trial.sim.state.speed < 0.001)
  assert.equal(trial.time + trial.fault, best)
  assert.equal(forward.forward, 1)
  trial.reset()
  assert.equal(trial.count, 0)
  assert.equal(trial.best, best)
  assert.equal(first.results.length, checkpoints.length)
})

test('gentle start and first gate grazing the rim agree at 30, 60, 120 and 165 display Hz', () => {
  const elapsed = []
  for (const rate of [30, 60, 120, 165]) {
    const trial = new Trial(new Flight(world))
    for (let i = 0; i < 60 * rate && trial.state !== 'complete'; i++)
      trial.advance(1 / rate, { forward: i < rate ? 0.06 : 1 })
    elapsed.push(trial.time)
    assert.equal(trial.state, 'complete')
    trial.reset()
    // This trace used to miss by a fraction of a millimetre at 30 Hz.
    for (let i = 0; i < 6 * rate && !trial.count; i++)
      trial.advance(1 / rate, { forward: 1, strafe: i < rate ? 0 : 0.799739 })
    assert.equal(trial.hits, 1, 'first gate at ' + rate)
    assert.equal(trial.fault, 0)
  }
  assert.equal(new Set(elapsed).size, 1)
  assert.ok(Math.abs(elapsed[0] - 53.36757074) < 1e-6)
})

test('all rings clear the terrain and a pilot can complete the course with thrust and lateral input', () => {
  for (const [x, y, z] of checkpoints) {
    for (let i = 0; i < 180; i++) {
      const angle = (Math.PI * i) / 90
      assert.ok(y + radius * Math.cos(angle) > world.height(x, z + radius * Math.sin(angle)), String(x))
    }
  }
  const run = new Trial(new Flight(world))
  const s = run.sim.state
  for (let i = 0; i < 4100 && run.next; i++) {
    const [x, y, z] = run.next
    const vz = ((z - s.z) * s.speed) / Math.max(16, s.x - x)
    const strafe = clamp((-vz - 1.1 * (vz - s.vz)) / 21, -1, 1)
    const vertical = clamp((y - run.sim.altitude) * 0.09, -1, 1)
    run.advance(1 / 60, { forward: 1, strafe, vertical })
    assert.ok(s.agl > 6)
  }
  assert.equal(run.state, 'complete')
  assert.equal(run.hits, checkpoints.length)
  assert.ok(run.time > 50 && run.time < 57)
})
