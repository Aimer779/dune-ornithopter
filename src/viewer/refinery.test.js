import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createHarvest } from './harvest.js'
import { machine } from './refinery.js'
import { createTerrainField } from './terrain-field.js'

const field = createTerrainField()
const rig = machine(field, { value: null })
rig.updateMatrixWorld()

test('all six loaded track beds sit in the dunes across their width and length', () => {
  const ray = new T.Raycaster()
  const origin = new T.Vector3()
  const up = new T.Vector3(0, 1, 0)
  const surfaces = rig.children.filter((o) => o.isMesh)
  for (const side of [-1, 1]) {
    for (const center of [-18.3, 0, 18.3]) {
      for (const dx of [-5.5, -4, -2, 0, 2, 4, 5.5]) {
        for (const dz of [-2.1, 0, 2.1]) {
          const x = rig.position.x + center + dx
          const z = rig.position.z + side * 12.2 + dz
          const sand = field.height(x, z)
          ray.set(origin.set(x, sand - 10, z), up)
          const [bottom] = ray.intersectObjects(surfaces, false)
          assert.ok(bottom && bottom.point.y < sand, 'floating undercarriage at ' + x + ', ' + z)
          assert.ok(bottom.point.y > sand - 1, 'excessive penetration at ' + x + ', ' + z)
        }
      }
    }
  }
})

test('both discharge stacks meet the dust sources, and the intake roller follows absolute time', () => {
  const ray = new T.Raycaster()
  for (const side of [-1, 1]) {
    const point = rig.position.clone().add(new T.Vector3(14, 21, side * 5))
    ray.set(point, new T.Vector3(0, -1, 0))
    const [stack] = ray.intersectObjects(
      rig.children.filter((o) => o.isMesh),
      false,
    )
    assert.ok(stack && stack.distance < 0.5)
  }
  const roller = rig.getObjectByName('Intake · paddles')
  function seek(t) {
    rig.userData.update(t)
    rig.updateMatrixWorld()
    return roller.matrixWorld.toArray()
  }
  const initial = seek(22.1)
  assert.notDeepEqual(initial, seek(47.38))
  assert.deepEqual(initial, seek(22.1))
})

test('the static refinery never clips into the aircraft tracking shadow map', () => {
  rig.traverse((o) => {
    if (o.isMesh) assert.equal(o.castShadow, false, o.name)
  })
})

test('the pressure wave and convoy follow the show clock, including after a rewind or takeover', () => {
  const { group, update } = createHarvest(field, { grain: { value: null } })
  const ship = group.getObjectByName('Freight passage | slow carrier')
  const ridge = group.getObjectByName('Under the spice seam')
  const crest = group.getObjectByName('Buried pressure wave')
  const spray = group.getObjectByName('Buried surge · ejecta')
  const set = (t) => {
    update({ mode: 'show', t })
    group.updateMatrixWorld()
  }
  set(63.49)
  assert.ok(group.visible && ship.visible && !ridge.visible && !spray.visible)
  const before = ship.matrixWorld.toArray()
  set(43.95)
  assert.ok(!ship.visible && ridge.visible && crest.visible && spray.visible)
  assert.equal(ridge.material.uniforms.time.value, 43.95)
  set(21.5)
  assert.ok(!ship.visible && !ridge.visible && !crest.visible && !spray.visible)
  set(63.49)
  assert.deepEqual(ship.matrixWorld.toArray(), before)
  update({ mode: 'flight', t: 63.49 })
  assert.equal(group.visible, false)
})
