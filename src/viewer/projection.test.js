import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, PerspectiveCamera, Vector3 } from 'three'
import { Director } from './views.js'
import { createProjection } from './projection.js'

function fixture() {
  const camera = new PerspectiveCamera(90, 1, 0.1, 100)
  const ship = new Group()
  const nodes = new Map()
  for (const name of [
    '02 • Flight deck shell',
    '03 • Dorsal cap',
    '09 • Oscillator LU1',
    '13 • Rail Fore L',
    '04 • Tail cassette',
    '12 • Feather LD1',
    '18 • Aft stair',
    '07 • Survey optics',
  ]) {
    const node = new Group()
    nodes.set(name, node)
    ship.add(node)
  }
  const world = { camera, plane: { parts: { nodes } } }
  const view = new Director(world)
  const projection = createProjection(world, view)
  function resize(width, height, zoom = 1) {
    camera.aspect = width / height
    camera.zoom = zoom
    camera.updateProjectionMatrix()
    projection.resize(width, height)
  }
  resize(800, 600)
  return { camera, ship, nodes, view, projection, resize }
}

function at(point, x, y) {
  assert.equal(point.inside, true)
  assert.ok(Math.abs(point.x - x) < 1e-6, 'x: ' + point.x)
  assert.ok(Math.abs(point.y - y) < 1e-6, 'y: ' + point.y)
}

test('gate projection follows CSS viewport changes and optical zoom in both orientations', () => {
  const { projection, resize } = fixture()
  for (const [width, height, zoom] of [
    [1600, 900, 1],
    [390, 844, 1],
    [390, 844, 2],
    [940, 530, 0.5],
  ]) {
    resize(width, height, zoom)
    const gate = projection.target([2, 1, -10])
    assert.equal(gate.width, width)
    assert.equal(gate.height, height)
    at(gate, width / 2 + 0.1 * height * zoom, height / 2 - 0.05 * height * zoom)
  }
})

test('arrows retain camera-space direction behind a rotated camera and at the eye plane', () => {
  const { camera, projection } = fixture()
  camera.position.set(90, 21, -300)
  camera.lookAt(100, 22, -310)
  camera.rotateZ(0.18)
  camera.updateMatrixWorld()
  const gate = (x, y, z) => projection.target(new Vector3(x, y, z).applyMatrix4(camera.matrixWorld).toArray())
  for (const x of [-25, 25]) {
    for (const z of [-10, -0.01, 0, 8]) {
      const point = gate(x, 0, z)
      assert.equal(point.left, x < 0)
      assert.equal(point.behind, z > -0.05)
      assert.equal(point.inside, false)
      assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y))
    }
  }
  assert.ok(gate(-25, 0, -10).x < 0)
  assert.ok(gate(25, 0, -10).x > 800)
  assert.equal(gate(0, 20, -10).inside, false)
  assert.equal(gate(0, 0, -0.08).inside, false)
  assert.equal(gate(0, 0, -110).inside, false)
  at(gate(0, 0, -10), 400, 300)
})

test('moving anchors and gate markers agree after transforms, even when HUD updates are skipped', () => {
  const { camera, ship, nodes, projection, view } = fixture()
  const root = nodes.get('09 • Oscillator LU1')
  ship.position.set(6, -2, -23)
  ship.rotation.y = -0.12
  root.position.set(-5, 0.7, -4)
  root.rotation.z = 0.31
  ship.updateMatrixWorld()
  const anchor = () => root.localToWorld(new Vector3(6.25, 5.06, 1.71))
  const frame = projection.parts()
  assert.equal(Object.keys(frame.points).length, 8)
  const expected = projection.target(anchor().toArray())
  at(frame.points.root, expected.x, expected.y)

  view.pan.set(1, 3, 2)
  view.zoom = 2
  projection.focus('root')
  assert.equal(view.pan.length(), 0)
  assert.equal(view.zoom, 1)
  assert.equal(view.focus.span, 6.7)
  assert.equal(projection.parts().focusId, 'root')
  // Simulate several draws with no parts() call, followed by restoring the HUD.
  for (let i = 0; i < 4; i++) {
    root.position.y += 1.5
    ship.updateMatrixWorld()
    view.lab({ spread: 0, explode: 1, y: 0 }, 0.5)
    camera.updateMatrixWorld()
    at(projection.target(anchor().toArray()), 400, 300)
  }
  at(projection.parts().points.root, 400, 300)
  view.reset()
  assert.equal(projection.parts().focusId, null)
  projection.focus('root')
  assert.equal(view.focus.time, 0)
  projection.focus(null)
  assert.equal(view.focus, null)
})
