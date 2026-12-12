import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { flightBatches } from './batches.js'

test('flight batches keep the animated joints separate and only group gear at either end of its travel', () => {
  const root = new T.Group(),
    material = new T.MeshStandardMaterial(),
    meshes = []
  root.position.set(1200, 80, -9)
  root.rotation.set(0.25, 0.2, -0.09)
  function component(name, x) {
    const parent = new T.Group()
    parent.userData.name = name
    parent.position.x = x
    root.add(parent)
    const base = new T.BoxGeometry()
    const o = new T.Mesh(base, material)
    parent.add(o)
    meshes.push({ o, base })
    return o
  }
  const hull = component('01 • Keel datum', 2)
  component('04 • Tail cassette', 16)
  const skid = component('13 • Rail Fore L', 5)
  const parts = [
    '10 • Sweep LU1',
    '07 • Survey optics',
    '18 • Aft stair',
    '05 • Gullwing R',
    'Gyro • bank',
    'Crew cradle • 01',
    'Trim vane • R',
  ].map((n) => component(n, 3))
  const change = flightBatches(root, meshes, () => {})
  change(true, 0)
  const combined = root.getObjectByName('Cruise • airframe')
  const raised = root.getObjectByName('Cruise • gear 0')
  assert.equal(raised.visible, true)
  assert.equal(combined.visible, true)
  assert.ok(!hull.visible && !skid.visible)
  assert.ok(parts.every((o) => o.visible))
  const attrs = combined.geometry.attributes
  assert.equal(attrs.position.count, attrs._rest.count)
  assert.equal(attrs.position.count, 2 * hull.geometry.attributes.position.count)
  assert.equal(attrs.position.getX(0) - attrs._rest.getX(0), 2)
  change(true, 0.45)
  assert.ok(!raised.visible && skid.visible && combined.visible)
  skid.parent.position.y = -2
  change(true, 1)
  const open = root.getObjectByName('Cruise • gear 1')
  assert.ok(open.visible && !skid.visible)
  assert.equal(open.geometry.attributes.position.getY(0) - raised.geometry.attributes.position.getY(0), -2)
  change(true, 1, 0.55)
  assert.ok(!open.visible && skid.visible)
  skid.parent.position.y -= 0.16
  change(true, 1, 1)
  const hanging = root.getObjectByName('Cruise • gear 2')
  assert.ok(hanging.visible && !open.visible && !skid.visible)
  assert.ok(hanging.geometry.attributes.position.getY(0) < open.geometry.attributes.position.getY(0))
  change(true, 1, 0)
  assert.ok(open.visible && !hanging.visible && !skid.visible)
  change(false, 1)
  assert.ok(!open.visible && !combined.visible && !raised.visible)
  assert.ok(meshes.every(({ o }) => o.visible))
  change(true, 0)
  assert.equal(root.getObjectByName('Cruise • gear 0'), raised)
  assert.ok(raised.visible && !open.visible)
})
