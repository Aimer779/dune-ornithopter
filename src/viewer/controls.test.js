import test from 'node:test'
import assert from 'node:assert/strict'
import { FlightPad, axis } from './controls.js'
import { cycleRig } from './lab.js'

test('standard gamepad requires neutral, filters sensor drift, fires once, and clears axes on disconnect', () => {
  const input = new FlightPad()
  const pad = {
    axes: [0.01, -0.07, 0.12, -0.1],
    mapping: 'standard',
    buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
  }
  const commands = []
  const read = () => input.poll(pad, (c) => commands.push(c))
  pad.buttons[0].pressed = true
  read()
  assert.deepEqual(commands, [])
  pad.buttons[0].pressed = false
  read()
  assert.ok(!read())
  pad.axes = [-1, -1, 1, -1]
  pad.buttons[7].value = 0.9
  pad.buttons[3].pressed = true
  read()
  read()
  read()
  assert.deepEqual(input.axes, { turn: 1, vertical: 1, strafe: 1, forward: 1, boost: true })
  assert.deepEqual(commands, ['camera'])
  input.poll(null)
  assert.equal(input.axes.forward, 0)
  assert.equal(axis(0.13), 0)
})
test('automatic rig inspection never opens the ramp with retracted skids', () => {
  const p = {}
  for (let i = 0; i <= 1200; i++) {
    cycleRig(p, i * 0.01)
    if (p.gear < 0.999) assert.equal(p.ramp, 0)
    if (p.ramp > 0.001) assert.equal(p.gear, 1)
  }
  assert.equal(p.gear, 1)
  assert.equal(p.ramp, 0)
})

test('a button held while changing from flight to menu cannot trigger a second action', () => {
  const input = new FlightPad()
  const pad = {
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
  }
  const seen = []
  const hit = (command) => seen.push(command)
  input.poll(pad, hit)
  pad.buttons[0].pressed = true
  input.poll(pad, hit)
  input.poll(pad, hit, ['accept'])
  pad.buttons[0].pressed = false
  input.poll(pad, hit, ['accept'])
  pad.buttons[0].pressed = true
  input.poll(pad, hit, ['accept'])
  input.poll(pad, hit)
  assert.deepEqual(seen, ['takeoff', 'accept'])
})

test('the left trigger sends one dive and one release, and resets to neutral on disconnect', () => {
  const pad = {
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  }
  const input = new FlightPad()
  const calls = []
  const press = (value) => {
    pad.buttons[6].pressed = value
    input.poll(pad, (cmd) => calls.push(cmd))
  }
  press(true)
  press(false)
  press(true)
  press(true)
  press(false)
  press(false)
  assert.deepEqual(calls, ['dive', 'releaseDive'])
  press(true)
  input.poll(null, (cmd) => calls.push(cmd))
  assert.deepEqual(calls, ['dive', 'releaseDive', 'dive', 'releaseDive'])
})
