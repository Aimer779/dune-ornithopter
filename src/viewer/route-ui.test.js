import test from 'node:test'
import assert from 'node:assert/strict'
import { clock, gapText, gateLabel } from './route-ui.js'

test('the course clock rounds across minutes without changing the measured time', () => {
  assert.equal(clock(59.999), '01:00.00')
  assert.equal(clock(53.36757074), '00:53.37')
  assert.equal(clock(0), '00:00.00')
})

test('split comparisons require a reference and never display negative zero', () => {
  assert.equal(gapText(null), '')
  assert.equal(gapText(-1e-8), '与本次最佳持平')
  assert.equal(gapText(0.356), '落后 0.36 秒')
  assert.equal(gapText(-0.126), '领先 0.13 秒')
})

test('the next gate label clears real HUD bounds and points back from both screen edges', () => {
  const bounds = {
    half: 78,
    height: 52,
    top: [
      { left: 535, right: 905, bottom: 101 },
      { left: 48, right: 263, bottom: 146 },
    ],
    sides: [{ left: 85, right: 192, top: 240, bottom: 553 }],
  }
  const point = { width: 1440, height: 810, x: 440, y: 99, left: true, behind: false }
  assert.deepEqual(gateLabel(point, bounds), { x: 440, y: 99, edge: '' })
  assert.equal(gateLabel({ ...point, x: 715 }, bounds).y, 162)
  assert.equal(gateLabel({ ...point, x: 203 }, bounds).y, 207)
  const left = gateLabel({ ...point, x: -101, y: 353 }, bounds)
  assert.equal(left.edge, 'left')
  assert.ok(left.x >= bounds.half && left.y < bounds.sides[0].top)
  const right = gateLabel({ ...point, left: false, behind: true, y: 0 }, bounds)
  assert.equal(right.edge, 'right')
  assert.ok(right.x <= 1440 - bounds.half && right.y >= 52)
})
