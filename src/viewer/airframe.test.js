import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createLandingGear } from './landing.js'
import { createHardware } from './hardware.js'
import { markSkin } from './surface.js'
import { createCrew } from './crew.js'

// Use the production pivots and the reference endpoints from flight_asset.py.
// No generated build directory or graphics context is required.
const bytes = readFileSync(new URL('../../model/Atreides.glb', import.meta.url))
const gltf = await new GLTFLoader().parseAsync(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  '',
)
const tracks = new Map(gltf.animations[0].tracks.map((track) => [track.name, track]))
const ids = ['Fore L', 'Fore R', 'Aft L', 'Aft R']

function rig() {
  const ship = gltf.scene.clone()
  const nodes = new Map()
  ship.traverse((o) => nodes.set(o.userData.name || o.name, o))
  for (const id of ids) {
    const rail = nodes.get('13 • Rail ' + id)
    const { values } = tracks.get(rail.name + '.position')
    const delta = (a, b) =>
      new T.Vector3()
        .fromArray(values, 3 * a)
        .sub(new T.Vector3().fromArray(values, 3 * b))
        .toArray()
    rail.userData.offset = delta(840, 768)
    rail.userData.retract = delta(408, 312)
    for (const prefix of ['14 • Outrigger ', '15 • Kneel ']) {
      const joint = nodes.get(prefix + id)
      const rotation = tracks.get(joint.name + '.quaternion')
      joint.userData.raised = rotation.values.slice(4 * 408, 4 * 409)
    }
  }
  const gear = createLandingGear(nodes)
  function move(value, agl = 0, explode = 0, mode = 'show') {
    const extension = gear({ gear: value, agl, explode, mode })
    ship.updateMatrixWorld()
    return extension
  }
  return { ship, nodes, move }
}

test('the four shoes stay level and the two damper halves overlap throughout their stroke', () => {
  const { nodes, move } = rig()
  const q = new T.Quaternion()
  const a = new T.Vector3()
  const b = new T.Vector3()
  const axis = new T.Vector3()
  for (let i = 0; i <= 80; i++) {
    move(i / 80, 4)
    for (const id of ids) {
      nodes.get('17 • Skid ' + id).getWorldQuaternion(q)
      assert.ok(1 - Math.abs(q.w) < 1e-6)
      const top = nodes.get('Cylinder pivot ' + id)
      const bottom = nodes.get('Skid pivot ' + id)
      top.getWorldPosition(a)
      bottom.getWorldPosition(b)
      const length = a.distanceTo(b)
      const sleeve = top.children[0]
      const piston = bottom.children[0]
      axis.set(0, 0, -1).applyQuaternion(sleeve.getWorldQuaternion(q))
      assert.ok(axis.dot(b.sub(a).normalize()) > 0.999999)
      axis.set(0, 0, -1).applyQuaternion(piston.getWorldQuaternion(q))
      assert.ok(axis.dot(b) < -0.999999)
      assert.ok(0.604 * (sleeve.scale.z + piston.scale.z) > length)
      assert.ok(0.604 * Math.max(sleeve.scale.z, piston.scale.z) < length)
    }
  }
})

test('spring load keeps the feet on the deck and remains deterministic when scrubbing', () => {
  const { nodes, move } = rig()
  const height = (id) => new T.Box3().setFromObject(nodes.get(id + ' • runner'), true).min.y
  assert.equal(move(1), 0)
  const rest = ids.map(height)
  for (const y of rest) assert.ok(Math.abs(y) < 0.001)
  for (const agl of [0.05, 0.24, 0.1, 0.025, 0]) {
    move(1, agl)
    for (const [i, id] of ids.entries()) {
      const freeTravel = id.startsWith('Fore') ? 0.16 : 0.16 * 0.678
      assert.ok(Math.abs(height(id) - rest[i] + Math.min(agl, freeTravel)) < 1e-5)
    }
  }
  move(0.4, 1)
  const before = ids.map(height)
  move(1, 0)
  move(0, 20)
  move(0.4, 1)
  assert.deepEqual(ids.map(height), before)
  assert.equal(move(1, 3.24, 1, 'lab'), 0)
})

function packedPart() {
  const g = new T.BoxGeometry()
  g.deleteAttribute('uv')
  const n = g.attributes.position.count
  g.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(n * 3), 3))
  g.setAttribute('_surface', new T.Uint8BufferAttribute(new Uint8Array(n * 4), 4, true))
  return g
}

test('lathed inserts retain indexed, outward-facing triangles and packed finishes on both tiers', () => {
  const { nodes } = rig()
  const fit = createHardware(nodes)
  const original = packedPart()
  const p = new T.Vector3(),
    a = new T.Vector3(),
    b = new T.Vector3(),
    n = new T.Vector3()
  for (const name of [
    'LU1 • nested bell and axle',
    'RD2 • nested bell and axle',
    'LD1 • socket plate',
    'RU2 • laminated fork',
    'Fore L • boxed link',
    'Aft R • boxed link',
  ]) {
    const lite = fit(name, original, false)
    const detail = fit(name, original, true)
    assert.ok(detail.index.count > lite.index.count)
    const { position, normal, _surface } = detail.attributes
    assert.equal(position.count, _surface.count)
    assert.ok(_surface.normalized)
    for (let j = original.index.count; j < detail.index.count; j += 3) {
      const [i0, i1, i2] = detail.index.array.subarray(j, j + 3)
      p.fromBufferAttribute(position, i0)
      a.fromBufferAttribute(position, i1).sub(p)
      b.fromBufferAttribute(position, i2).sub(p)
      n.fromBufferAttribute(normal, i0)
      assert.ok(a.cross(b).normalize().dot(n) > 0.92, name)
    }
  }
  markSkin('LU1 • socket plate', original)
  assert.equal(original.attributes._surface.getW(0), 0)
  markSkin('Pressure cheeks • R', original)
  assert.equal(original.attributes._surface.getW(0), 1)
})

test('flexing skins have a span station at every lamination without changing their rest area', () => {
  const fit = createHardware(new Map())
  const strip = packedPart().scale(14.6, 0.15, 1.2).translate(14, 0, 0)
  strip.computeBoundingBox()
  const skin = fit('LU1 • composite skin', strip, true)
  const { position } = skin.attributes
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3()
  let area = 0
  for (let i = 0; i < skin.index.count; i += 3) {
    a.fromBufferAttribute(position, skin.index.getX(i))
    b.fromBufferAttribute(position, skin.index.getX(i + 1))
    c.fromBufferAttribute(position, skin.index.getX(i + 2))
    assert.ok(Math.max(a.x, b.x, c.x) - Math.min(a.x, b.x, c.x) < 4)
    area += a.sub(c).cross(b.sub(c)).length() / 2
  }
  assert.ok(Math.abs(area - 2 * (14.6 * (0.15 + 1.2) + 1.2 * 0.15)) < 1e-4)
})

test('the exterior pilot follows the shot, even with the original seat batched away', () => {
  const deck = new T.Group()
  const seat = new T.Mesh(packedPart(), new T.MeshStandardMaterial({ vertexColors: true }))
  seat.userData.name = 'Crew cradle • 01'
  seat.visible = false
  deck.add(seat)
  const update = createCrew(deck)
  function visible(state, inside = false) {
    update(state, inside)
    const list = []
    deck.traverseVisible((o) => {
      if (o.isMesh) list.push(o)
    })
    return list
  }
  const pose = { mode: 'show', t: 49.75, pitch: 0.059, roll: 0.1 }
  const [body, helmet] = visible(pose)
  assert.equal(body.material, seat.material)
  assert.equal(helmet.material, seat.material)
  const gaze = helmet.quaternion.clone()
  assert.deepEqual(visible(pose, true), [])
  assert.deepEqual(visible({ mode: 'lab' }), [])
  assert.deepEqual(visible({ mode: 'flight' }), [])
  assert.deepEqual(visible({ ...pose, explode: 0.4 }), [])
  visible({ mode: 'show', t: 38, pitch: -0.96, roll: 0.045 })
  assert.ok(gaze.angleTo(helmet.quaternion) > 0.05)
  assert.equal(visible(pose).length, 2)
  assert.ok(gaze.equals(helmet.quaternion))
})
