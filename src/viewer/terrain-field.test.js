import test from 'node:test'
import assert from 'node:assert/strict'
import { createTerrainField } from './terrain-field.js'

const terrain = createTerrainField()

test('the sampled field covers the flight area and retains the canyon lighting', () => {
  const { width, step, limit, elevations, light } = terrain
  assert.equal(limit, 3500)
  assert.equal(width, 1153)
  assert.equal(step, 8)
  assert.ok(((width - 1) * step) / 2 >= limit + 2 * step)
  assert.ok(elevations instanceof Float32Array)
  assert.ok(light instanceof Uint8Array)
  assert.equal(elevations.length, width * width)
  assert.equal(light.length, 4 * width * width)
  // The home deck lies above sand. The northern mesa is partly in shadow.
  for (const [x, z, h, channels] of [
    [0, 0, -0.43, [128, 128, 255, 0]],
    [-120, 40, -9.083342, [103, 151, 255, 0]],
    [-656, -336, 99.286346, [116, 160, 217, 255]],
  ]) {
    const i = (width * width - 1) / 2 + (z / step) * width + x / step
    assert.ok(Math.abs(elevations[i] - h) < 1e-5)
    assert.deepEqual(Array.from(light.subarray(4 * i, 4 * i + 4)), channels)
  }
})

test('both landing surfaces are level and the deck ends at the sand rim', () => {
  for (let x = -32; x <= 32; x++)
    for (let z = -32; z <= 32; z++) {
      if (x * x + z * z <= 32 * 32) assert.equal(Math.abs(terrain.height(x, z)), 0)
      assert.equal(Math.abs(terrain.height(-1156 + x, z)), 0)
    }
  assert.equal(terrain.height(34.499, 0), 0)
  assert.ok(Math.abs(terrain.height(34.5, 0) + 0.43) < 1e-6)
})

test('contact height matches the two triangles of each ground grid cell, including the diagonal', () => {
  const { elevations, width, step } = terrain
  for (const [x, z] of [
    [-117.125, 46.25],
    [-290, -108],
    [-958, 43],
    [-1169, 0],
    [-1305, -41],
    [-2203, 58],
    [2289, -2286],
    [843, 3149],
  ]) {
    const i = width * Math.floor(z / step) + Math.floor(x / step) + (width * width - 1) / 2
    const u = x / step - Math.floor(x / step),
      v = z / step - Math.floor(z / step)
    const gpuHeight =
      Math.abs(1 - u - v) * elevations[u + v < 1 ? i : i + width + 1] +
      Math.min(u, 1 - v) * elevations[i + 1] +
      Math.min(v, 1 - u) * elevations[i + width]
    assert.ok(Math.abs(terrain.height(x, z) - gpuHeight) < 1e-6)
  }
})

test('crest query bounds the footprint while the landing query uses the exact surface', () => {
  // This approach crosses a steep ledge between the skid probes.
  assert.ok(Math.abs(terrain.height(-9, -1823) - 126.906865) < 1e-5)
  assert.ok(Math.abs(terrain.crest(-9, -1823) - 194.253311) < 1e-5)
  for (const [x, z] of [
    [2289, -2286],
    [-9, -1823],
    [843, 3147],
    [-155, 29],
    [34.5, 0],
    [0, 0],
  ]) {
    const top = terrain.crest(x, z)
    for (let i = -8; i <= 8; i += 2)
      for (let j = -8; j <= 8; j += 2) {
        assert.ok(top >= terrain.height(x + i, z + j) - 0.0001)
      }
  }
})
