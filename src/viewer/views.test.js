import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { pose } from './flight.js'
import { sampleDemo, shots, showDuration } from './demo.js'
import { Director, demoCamera } from './views.js'
import { shotLabels } from './labels.js'
import { createTerrainField } from './terrain-field.js'

const land = createTerrainField()
function makeRig(aspect = 16 / 9) {
  const camera = new T.PerspectiveCamera(33, aspect, 0.1, 14000)
  const world = { land, camera }
  const view = new Director(world)
  const s = pose('show')
  const aircraft = new T.Object3D()
  function at(time) {
    const shot = sampleDemo(s, time, land)
    aircraft.position.set(s.x, s.y, s.z)
    aircraft.rotation.set(s.roll, s.yaw, -s.pitch, 'YZX')
    aircraft.updateMatrixWorld()
    demoCamera(s, shot, world, view)
    camera.updateMatrixWorld()
    return shot
  }
  const point = (x, y, z) => new T.Vector3(x, y, z).applyMatrix4(aircraft.matrixWorld)
  return { at, point, camera }
}

test('each travelling shot keeps its subject in view with a clear path over the actual dunes', () => {
  const details = { inspection: [-0.93, 4.57, 1.55], canopy: [-5, 3.1, 0.6], gear: [-3, 1.45, 0.65] }
  const reached = new Set()
  for (const aspect of [0.45, 1, 16 / 9, 2.4]) {
    const { at, point, camera } = makeRig(aspect)
    const path = new T.Vector3()
    const last = new T.Quaternion()
    let previous,
      lastRate = null
    const rate = 30
    for (let k = 0; k <= showDuration * rate; k++) {
      const t = k / rate
      const shot = at(t)
      const label = shot.id + ' at ' + t + 's, aspect ' + aspect
      reached.add(shot.id)
      if (shot.inside) {
        assert.equal(camera.near, 0.046)
        continue
      }
      assert.equal(camera.near, 0.121)
      const subject = point(...(details[shot.id] ?? [0, 3, 0]))
      const projection = subject.clone().project(camera)
      assert.ok(Math.abs(projection.x) < 0.6 && Math.abs(projection.y) < 0.6, label)
      assert.ok(projection.z > -1 && projection.z < 1, label)
      for (let i = 0; i < 32; i++) {
        path.lerpVectors(camera.position, subject, i / 32)
        assert.ok(path.y > land.height(path.x, path.z) + 1, label)
      }
      if (shot.id === previous) {
        const degreesPerSecond = T.MathUtils.radToDeg(last.angleTo(camera.quaternion)) * rate
        assert.ok(degreesPerSecond < 75, label)
        // A ground clamp in the recovery once jerked the optical axis up
        // even though average angular speed stayed low.
        if (lastRate !== null) assert.ok(Math.abs(degreesPerSecond - lastRate) * rate < 115, label)
        lastRate = degreesPerSecond
      } else lastRate = null
      previous = shot.id
      last.copy(camera.quaternion)
    }
  }
  assert.deepEqual(
    [...reached],
    shots.map(([, id]) => id),
  )
  assert.equal(new Set([...reached].map((id) => shotLabels[id]).filter(Boolean)).size, reached.size)
})

test('the dive keeps the folded wings clear of the nose and leaves room in front of the descent', () => {
  const { at, point, camera } = makeRig()
  for (let i = 0; i < 120; i++) {
    const shot = at(38.5 + i / 60)
    assert.equal(shot.id, 'dive')
    const nose = point(-7.2, 3, 0).project(camera)
    assert.ok(nose.y > -0.72 && nose.y < 0)
    // Aft upper tips, in metres on the stowed rig.
    for (const z of [-2.15, 2.15]) {
      const tip = point(25.04, 4.87, z).project(camera)
      assert.ok(Math.max(Math.abs(tip.x), Math.abs(tip.y)) < 0.96)
      assert.ok(tip.x < nose.x - 0.3 && tip.y > nose.y + 0.6)
    }
  }
})

test('the low pass pans from a fixed dune and seeking back reproduces the same composition', () => {
  const { at, camera, point } = makeRig()
  at(45)
  const tripod = camera.position.clone()
  const start = camera.quaternion.clone()
  at(47.4)
  const cabin = point(-5, 3.1, 0).project(camera)
  const roof = new T.Vector3(-425, land.height(-425, -74) + 16, -74).project(camera)
  assert.ok(Math.abs(roof.x) < 0.7 && roof.y > -0.7 && cabin.y > roof.y + 0.22)
  at(48.95)
  assert.ok(camera.position.equals(tripod))
  assert.ok(start.angleTo(camera.quaternion) > Math.PI / 2)
  for (const t of [1.2, 22, 34, 39, 43.5, 47.1, 62]) {
    at(t)
    const matrix = camera.matrixWorld.clone()
    const lens = camera.projectionMatrix.clone()
    at(41)
    at(0)
    at(t)
    assert.ok(camera.matrixWorld.equals(matrix) && camera.projectionMatrix.equals(lens))
  }
})

test('a direct seek to the cockpit uses free-flight clipping and leaves the eye to the deck', () => {
  const camera = new T.PerspectiveCamera(62, 0.55, 0.121, 14000)
  const world = { land: { height: () => 0 }, camera }
  const view = new Director(world)
  const s = pose('show')
  const shot = sampleDemo(s, 25, world.land)
  const expected = camera.clone()
  const free = new Director({ ...world, camera: expected })
  free.reset('inside')
  free.flight(s, 0)
  demoCamera(s, shot, world, view)
  assert.deepEqual(camera.projectionMatrix, expected.projectionMatrix)
  assert.ok(camera.position.equals(expected.position))
  assert.ok(camera.quaternion.equals(expected.quaternion))
})

test('the chase camera centers the course, then restores its free flight offset for the same pose', () => {
  const camera = new T.PerspectiveCamera(62, 1.6, 0.121, 14000)
  const view = new Director({ camera, land: { height: () => 0 } })
  const flight = Object.freeze({ ...pose(), airborne: true, y: 40, spread: 1 })
  function chase(racing) {
    view.reset('chase')
    view.flight(flight, 0, racing)
    return camera.position.clone()
  }
  const free = chase(false)
  assert.ok(Math.abs(free.z) > 1)
  assert.ok(Math.abs(chase(true).z) < 1e-8)
  assert.ok(chase(false).equals(free))
})

test('the chase follows the descent, frames the exit and returns to cruising across aspect ratios', () => {
  for (const aspect of [0.48, 1, 16 / 9, 2.4])
    for (const rate of [30, 60, 165]) {
      const camera = new T.PerspectiveCamera(40, aspect, 0.1, 14000)
      const view = new Director({ camera, land: { height: () => 0 } })
      view.reset('chase')
      const s = { ...pose(), airborne: true, y: 200, speed: 53, vx: -53, spread: 0.91 }
      const dir = new T.Vector3()
      const down = () => (-Math.asin(camera.getWorldDirection(dir).y) * 180) / Math.PI
      const run = () => {
        for (let n = 0; n < rate; n++) {
          s.x += s.vx / rate
          s.y += s.vy / rate
          view.flight(s, 1 / rate)
          camera.updateMatrixWorld()
          const aim = new T.Vector3(s.x, s.y + 2.8, 0).project(camera)
          assert.ok(Math.abs(aim.x) < 0.34 && Math.abs(aim.y) < 0.52 && camera.position.y > 0)
        }
      }
      run()
      const before = camera.fov
      Object.assign(s, { stage: 'diving', vy: -46, pitch: -0.82, spread: 0.07 })
      run()
      // Keep the nose below the tail without pointing the camera at the horizon.
      assert.ok(down() > 35 && down() < (-s.pitch * 180) / Math.PI)
      const ship = new T.Matrix4().makeRotationZ(-s.pitch).setPosition(s.x, s.y, 0)
      const nose = new T.Vector3(-7, 3, 0).applyMatrix4(ship).project(camera)
      const tail = new T.Vector3(15, 3, 0).applyMatrix4(ship).project(camera)
      assert.ok(nose.y < tail.y)
      assert.ok(camera.fov > before + 6)
      assert.ok(new T.Vector3(s.x, s.y + 2.8, 0).project(camera).y < 0)
      Object.assign(s, { stage: 'recovering', vy: -24, spread: 0.56 })
      run()
      assert.ok(down() > 25 && down() < 43)
      Object.assign(s, { stage: 'cruising', vy: 0, spread: 0.9 })
      run()
      assert.ok(down() < 12 && camera.fov < before + 0.25)
    }
})
test('simple camera switching, manual orbit and stable framing do not require cycling inspection views', () => {
  const camera = new T.PerspectiveCamera(40, 16 / 9, 0.1, 14000)
  const view = new Director({ camera, land: { height: () => 0 } })
  view.reset('chase')
  view.cycle(true)
  assert.equal(view.view, 'inside')
  view.cycle(true)
  assert.equal(view.view, 'chase')
  view.cycle(true, true)
  view.cycle(true, true)
  assert.equal(view.view, 'wing')
  const s = {
    ...pose(),
    y: 100,
    airborne: true,
    speed: 50,
    vy: -45,
    stage: 'diving',
    roll: 0.4,
    stable: true,
  }
  view.reset('chase')
  view.flight(s, 0)
  const fov = camera.fov
  const y = camera.position.y
  assert.ok(y > 120 && camera.up.y === 1)
  view.drag(0, -125)
  for (let i = 0; i < 60; i++) view.flight(s, 1 / 60)
  assert.ok(camera.position.y < y - 15)
  assert.equal(camera.fov, fov)
})
