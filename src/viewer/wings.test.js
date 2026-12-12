import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createWings } from './wings.js'

// Use the actual interchange geometry, not a mocked set of hinges.
const src = readFileSync(new URL('../../model/Atreides.glb', import.meta.url))
const gltf = await new GLTFLoader().parseAsync(
  src.buffer.slice(src.byteOffset, src.byteOffset + src.length),
  '',
)
const ship = gltf.scene
const tau = Math.PI * 2
const input = { phase: 0, hz: 21.5, spread: 1, twist: 7, amplitude: 5.9, phaseLag: 1.12, agl: 0 }
const hinge = (name, id) => ship.getObjectByName(name + '_' + id)
const blade = (id) => hinge('12_•_Feather', id)
const tip = (id) => {
  const mesh = blade(id).getObjectByProperty('isMesh', true)
  const shader = { uniforms: {}, vertexShader: T.ShaderLib.standard.vertexShader }
  mesh.material.onBeforeCompile(shader)
  const bend = shader.uniforms.wingFlex.value
  const end = mesh.geometry.boundingBox.max.x
  const p = new T.Vector3()
  return () => {
    const t = (end - 4) * bend.z
    const f = t * (0.81 + 0.19 * t)
    return p.set(end + bend.w * f, bend.x * f, bend.y * f).applyMatrix4(blade(id).matrixWorld)
  }
}

test('eight independent hinges retain bilateral symmetry, phase and physical stroke', (t) => {
  const controls = createWings(ship)
  t.after(() => controls.dispose())
  assert.equal(controls.pivots.size, 8)
  const L = tip('LU1'),
    R = tip('RU1')
  let ymin = Infinity,
    ymax = -Infinity,
    xmin = Infinity,
    xmax = -Infinity,
    first
  for (let i = 0; i <= 100; i++) {
    controls.update({ ...input, phase: (i * tau) / 100 }, i % 2 ? 0.01 : 0.033, 2)
    ship.updateMatrixWorld()
    assert.ok(L().distanceTo(R().multiply(new T.Vector3(1, 1, -1))) < 1e-6)
    if (!i) first = L().clone()
    ymin = Math.min(ymin, L().y)
    ymax = Math.max(ymax, L().y)
    xmin = Math.min(xmin, L().x)
    xmax = Math.max(xmax, L().x)
  }
  assert.ok(L().distanceTo(first) < 1e-5)
  assert.ok(ymax - ymin > 4.5 && ymax - ymin < 5.5)
  assert.ok(xmax - xmin > 0.44)
  controls.update({ ...input, phase: Math.PI / 2 }, 1 / 48, 2)
  const fore = hinge('11_•_Flap', 'LU1').rotation.z
  const rear = hinge('11_•_Flap', 'LU2').rotation.z
  assert.ok(fore > rear + 0.028)
})

test('ground clearance across the full sweep and independent maximum-amplitude strokes', (t) => {
  const controls = createWings(ship)
  t.after(() => controls.dispose())
  const tips = controls.ids.map(tip)
  let min = Infinity,
    pairGap = Infinity
  for (const selectedWing of ['all', 'LU1', 'LD2']) {
    for (const spread of [0, 0.25, 0.55, 0.63, 0.75, 0.92, 1]) {
      for (const agl of [0, 0.4, 6]) {
        for (let i = 0; i < 48; i++) {
          controls.update(
            {
              ...input,
              slow: true,
              spread,
              selectedWing,
              agl,
              twist: 20,
              amplitude: 9,
              phase: (tau * i) / 48,
            },
            1 / 60,
            2,
          )
          ship.updateMatrixWorld()
          const points = tips.map((get) => get())
          for (const v of points) min = Math.min(min, agl + v.y)
          for (const j of [0, 1, 4, 5]) pairGap = Math.min(pairGap, points[j].y - points[j + 2].y)
        }
      }
    }
  }
  assert.ok(min > 0.3, 'blade tip must stay above the landing deck')
  assert.ok(pairGap > 0.72, 'upper and lower tips must not exchange positions')
})

test('exposure proxies are limited to active wings, never shown in inspection, and fully released', () => {
  const mesh = blade('RD2').getObjectByProperty('isMesh', true)
  const original = mesh.material,
    originalDepth = mesh.customDepthMaterial
  const controls = createWings(ship)
  const layer = ship.getObjectByName('Exposure_RD2')
  for (const level of [0, 1, 2]) {
    controls.update({ ...input, selectedWing: 'RD2' }, 0.033, level)
    assert.equal(layer.visible, true)
    assert.equal(blade('RD2').visible, false)
    assert.equal(layer.geometry.instanceCount, [10, 16, 24][level])
    assert.equal(layer.castShadow, level > 0)
    assert.equal(ship.getObjectByName('Exposure_RU2').visible, false)
    assert.equal(blade('RU2').visible, true)
  }
  for (const overrides of [
    { wire: true },
    { paused: true },
    { slow: true },
    { hz: 0 },
    { spread: 0 },
    { amplitude: 0 },
    { blur: 0 },
  ]) {
    controls.update({ ...input, ...overrides }, 1 / 48, 2)
    assert.equal(layer.visible, false)
    assert.equal(blade('RD2').visible, true)
  }
  controls.dispose()
  assert.equal(ship.getObjectByName('Exposure_RD2'), undefined)
  assert.equal(mesh.material, original)
  assert.equal(mesh.customDepthMaterial, originalDepth)
})

test('deploys the front wrists before the rear pair, then settles each incidence angle', (t) => {
  const controls = createWings(ship)
  t.after(() => controls.dispose())
  const front = controls.pivots.get('LU1')
  const rear = controls.pivots.get('LU2')
  const at = (spread) => {
    controls.update({ ...input, hz: 0, spread }, 0, 2)
    return [front.rotation.y, rear.rotation.y, blade('LU1').rotation.x]
  }
  const parked = at(0),
    first = at(0.06),
    mid = at(0.6),
    final = at(1)
  assert.ok(Math.abs(first[0] - parked[0]) > 0.01)
  assert.equal(first[1], parked[1])
  assert.ok(Math.abs(mid[2] - parked[2]) > 0.25)
  assert.equal(final[2], parked[2])
  assert.ok(Math.abs(at(0.999)[1] - final[1]) < 0.00001)
  assert.deepEqual(at(0), parked)
})

test('shutter opens continuously through the former hard switch and does not retime the wing', (t) => {
  const controls = createWings(ship)
  t.after(() => controls.dispose())
  const exposure = ship.getObjectByName('Exposure_LU1')
  const mesh = blade('LU1').getObjectByProperty('isMesh', true)
  const get = tip('LU1')
  const at = (hz, blur, slow = false) => {
    controls.update({ ...input, phase: 1.76, hz, blur, slow }, 1 / 60, 2)
    ship.updateMatrixWorld()
    return {
      mix: exposure.visible ? exposure.material.uniforms.shutter.value.x : 0,
      real: blade('LU1').visible ? mesh.material.opacity : 0,
      width: exposure.visible ? exposure.material.uniforms.shutter.value.w : 0,
      end: get().clone(),
    }
  }
  let prior = at(0)
  for (let j = 1; j <= 120; j++) {
    const now = at(j / 10)
    assert.ok(now.mix >= prior.mix && now.mix - prior.mix < 0.035)
    assert.ok(now.real <= prior.real && prior.real - now.real < 0.04)
    prior = now
  }
  const low = at(4.49),
    high = at(4.51)
  assert.ok(low.mix > 0 && high.real > 0)
  assert.ok(Math.abs(low.mix - high.mix) < 0.005)
  const clear = at(21.5, 0),
    half = at(21.5, 0.5),
    normal = at(21.5),
    wide = at(21.5, 1.5)
  assert.ok(clear.width < half.width && half.width < normal.width && normal.width < wide.width)
  assert.equal(wide.width, at(21.5, 8).width)
  assert.deepEqual(clear, at(21.5, 1, true))
  assert.ok(clear.end.distanceTo(wide.end) < 1e-7)
})

test('tips reverse later than the wrist but never stretch out of the foil span', (t) => {
  const controls = createWings(ship)
  t.after(() => controls.dispose())
  const end = tip('LU1'),
    p = new T.Vector3()
  const flap = hinge('11_•_Flap', 'LU1')
  let highest = -Infinity,
    peak = -1,
    maxAngle = -Infinity,
    hingePeak = -1
  let longest = 0,
    shortest = Infinity
  for (let i = 0; i < 120; i++) {
    controls.update({ ...input, phase: (i * tau) / 120, slow: true }, 1 / 60, 2)
    ship.updateMatrixWorld()
    flap.getWorldPosition(p)
    const tipPosition = end()
    const distance = tipPosition.distanceTo(p)
    if (flap.rotation.z > maxAngle) {
      hingePeak = i
      maxAngle = flap.rotation.z
    }
    if (tipPosition.y > highest) {
      peak = i
      highest = tipPosition.y
    }
    longest = Math.max(longest, distance)
    shortest = Math.min(shortest, distance)
  }
  assert.ok(peak - hingePeak >= 8 && peak - hingePeak <= 14)
  assert.ok(longest - shortest < 0.001)
})

test('dive stow narrows the paired foils without crossing the tail or changing parked stow', (t) => {
  const controls = createWings(ship)
  t.after(() => controls.dispose())
  const tips = controls.ids.map(tip)
  function measure(stage, spread) {
    controls.update({ ...input, stage, spread, agl: 130, hz: 0 }, 1 / 60, 1)
    ship.updateMatrixWorld()
    return tips.map((tip) => tip().clone())
  }
  const parked = measure('parked', 0.07)
  const stowed = measure('diving', 0.07)
  const early = measure('recovering', 0.07)
  for (const [i, p] of stowed.entries()) {
    assert.ok(Math.abs(p.z) > 1.7 && Math.abs(p.z) < Math.abs(parked[i].z))
    assert.ok(p.equals(early[i]))
    for (const other of stowed.slice(i + 1)) assert.ok(p.distanceTo(other) > 1.7)
  }
  assert.deepEqual(measure('recovering', 0.42), measure('cruising', 0.42))
  assert.deepEqual(measure('parked', 0.07), parked)
})
