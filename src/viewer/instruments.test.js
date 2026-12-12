import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bearing, relativeHome } from './instruments.js'

test('compass rounds at north and measures the shorter turn back to the landing pad', () => {
  const rad = Math.PI / 180
  assert.equal(bearing(0), 0)
  assert.equal(bearing(0.2 * rad), 0)
  assert.equal(bearing(-359.7 * rad), 0)
  assert.equal(bearing(0.7 * rad), 359)
  assert.equal(bearing(-90 * rad), 90)
  assert.ok(Math.abs(relativeHome(0, 1, -90 * rad)) < 1e-8)
  assert.ok(Math.abs(relativeHome(-1, 0, -179 * rad) - 1) < 1e-8)
  assert.ok(Math.abs(relativeHome(-1, 0, 179 * rad) + 1) < 1e-8)
  assert.ok(Math.abs(relativeHome(0, 1, 0) - 90) < 1e-8)
})
