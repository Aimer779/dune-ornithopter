import test from 'node:test'
import assert from 'node:assert/strict'
import { Bindings, actions, brakeOnPress, readBindings, saveBindings } from './bindings.js'

test('conflicts swap atomically, presets stay independent, browser keys stay reserved', () => {
  const k = new Bindings()
  assert.equal(k.key('dive'), 'R')
  assert.equal(k.command('ShiftRight'), 'boost')
  assert.equal(k.command('ControlLeft'), undefined)
  const before = JSON.stringify(k)
  for (const code of ['Digit1', 'Enter', 'Slash', 'Escape', 'KeyX+KeyZ', 'MetaLeft', 'Tab', 'ControlLeft'])
    assert.equal(k.bind('dive', code), false)
  assert.equal(JSON.stringify(k), before)
  assert.equal(k.bind('dive', 'KeyD'), 'right')
  assert.equal(k.command('KeyR'), 'right')
  assert.equal(k.bind('dive', 'Mouse3'), true)
  assert.equal(k.key('dive'), '侧键 1')
  k.advanced = true
  assert.equal(k.command('KeyR'), 'spread')
  assert.equal(k.command('KeyJ'), 'dive')
  k.toggle = true
  const copy = new Bindings(JSON.parse(JSON.stringify(k)))
  assert.equal(copy.advanced, true)
  assert.equal(copy.toggle, true)
  copy.advanced = false
  assert.equal(copy.command('Mouse3'), 'dive')
  copy.restore()
  assert.equal(copy.command('KeyR'), 'dive')
  assert.equal(copy.command('KeyD'), 'right')
  assert.equal(new Set(Object.keys(actions).map((a) => copy.key(a))).size, Object.keys(actions).length)
})
test('invalid saved layouts cannot hide a flight command', () => {
  const bad = new Bindings()
  bad.simple.dive = bad.simple.takeoff
  bad.full.takeoff = 'Unidentified'
  const restored = new Bindings(bad)
  assert.equal(restored.command('Space'), 'takeoff')
  assert.equal(restored.command('KeyR'), 'dive')
  restored.advanced = true
  assert.equal(restored.command('Space'), 'takeoff')
  assert.equal(restored.command('KeyR'), 'spread')
})
test('pilot intent at rest differs from braking in motion, and simple takeoff starts from cold', () => {
  const k = new Bindings()
  const frame = { pose: { speed: 0, airborne: false }, flight: { primary: 'power' } }
  assert.equal(k.primary(frame), 'takeoff')
  k.advanced = true
  assert.equal(k.primary(frame), 'power')
  frame.pose.airborne = true
  assert.equal(brakeOnPress(frame), false)
  frame.pose.speed = 42
  assert.ok(brakeOnPress(frame))
  frame.pose.speed = 0.1
  frame.flight.diving = true
  assert.ok(brakeOnPress(frame))
  assert.equal(k.primary(frame), 'hover')
})

test('saving the two presets is atomic and denied storage leaves the active layout usable', (t) => {
  const native = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (native) Object.defineProperty(globalThis, 'localStorage', native)
    else delete globalThis.localStorage
  })
  const store = new Map()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => store.get(key),
      setItem: (key, val) => store.set(key, val),
    },
  })
  const input = readBindings()
  input.bind('dive', 'KeyI')
  input.advanced = true
  input.bind('down', 'ArrowDown')
  input.toggle = true
  assert.ok(saveBindings(input))
  assert.equal(store.size, 1)
  const saved = readBindings()
  assert.equal(saved.key('down'), '↓')
  assert.ok(saved.toggle)
  saved.advanced = false
  assert.equal(saved.command('KeyI'), 'dive')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw Error('Read/write denied')
    },
  })
  assert.ok(!saveBindings(saved))
  assert.equal(saved.command('KeyI'), 'dive')
  assert.equal(readBindings().command('KeyR'), 'dive')
})
