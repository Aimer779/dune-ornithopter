import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createTerrainField } from './terrain-field.js'
import { createDesert } from './terrain.js'
import { pose } from './flight.js'
import { sampleDemo } from './demo.js'

const scene = new T.Scene()
const field = createTerrainField()
const terrain = createDesert(scene, field)
const cam = new T.PerspectiveCamera(41, 16 / 9, 0.1, 14000)
cam.position.set(32, 9, 0)
cam.lookAt(0, 3, 0)
const ground = scene.getObjectByName('Erg | windward crests and stratified mesas')
const wash = scene.getObjectByName('Lift | rotor wash')
const towers = scene.getObjectByName('North rim | twin stacks')

test('rendering reuses the flight field and uploads both arrays without copying', () => {
  assert.equal(terrain.height, field.height)
  assert.equal(terrain.crest, field.crest)
  assert.equal(terrain.limit, field.limit)
  const { land, slopes } = ground.material.uniforms
  for (const [texture, data] of [
    [land.value, field.elevations],
    [slopes.value, field.light],
  ]) {
    assert.equal(texture.image.width, field.width)
    assert.equal(texture.image.height, field.width)
    assert.ok(texture.image.data === data, 'field buffer was copied or replaced')
  }
})

test('rock stacks sit beyond the playable area', () => {
  const bounds = new T.Box3().setFromObject(towers)
  assert.ok(bounds.max.x < -terrain.limit - 100)
})

test('downwash follows rotor speed and height, with equal integrated density across quality levels', () => {
  const s = pose()
  terrain.update(cam, s, 0, 1)
  assert.equal(wash.visible, false)
  Object.assign(s, { hz: 21, thrust: 0.94, agl: 12, y: 12 })
  for (let i = 0; i < 80; i++) terrain.update(cam, s, 1 / 60, 2)
  assert.ok(wash.visible)
  const { amount, seconds } = wash.material.uniforms
  const frames = seconds.value,
    high = wash.geometry.instanceCount,
    total = amount.value * high
  s.paused = true
  terrain.update(cam, s, 0.25, 0)
  assert.equal(seconds.value, frames)
  assert.ok(wash.geometry.instanceCount < high)
  assert.ok(Math.abs(amount.value * wash.geometry.instanceCount - total) < 0.00001)
  s.paused = false
  s.agl = s.y = 48
  for (let i = 0; i < 180; i++) terrain.update(cam, s, 1 / 60, 1)
  assert.equal(wash.visible, false)
})

test('scrubbing a paused flight selects the dust at that pose immediately', () => {
  const s = Object.assign(pose(), { hz: 21, thrust: 0.94, paused: true, t: 25, agl: 48, y: 48, vx: -80 })
  terrain.update(cam, s, 0, 1)
  assert.equal(wash.visible, false)
  Object.assign(s, { x: -1156, t: 40, agl: 1, y: 1, vx: 0 })
  terrain.update(cam, s, 0, 1)
  assert.ok(wash.visible)
  assert.equal(wash.material.uniforms.seconds.value, 40)
  assert.equal(wash.material.uniforms.trail.value.length(), 0)
  Object.assign(s, { t: 0, hz: 0, x: 0 })
  terrain.update(cam, s, 0, 1)
  assert.equal(wash.visible, false)
})

test('a low fast pass raises two trails even before the wing drive has fully spun up', () => {
  const s = { ...pose(), airborne: true, paused: true, t: 41, speed: 85, vx: -85, y: 16, agl: 16 }
  terrain.update(cam, s, 0, 1)
  assert.ok(wash.visible)
  const u = wash.material.uniforms
  assert.ok(u.amount.value > 0)
  terrain.update(cam, { ...s, t: 44, agl: 45, y: 45 }, 0, 1)
  assert.equal(wash.visible, false)
})

test('a low flyby leaves the same curved wake after continuous playback and any seek', () => {
  const aircraft = pose('show')
  const u = wash.material.uniforms
  function at(t, dt) {
    sampleDemo(aircraft, t, field)
    aircraft.paused = dt === 0
    terrain.update(cam, aircraft, dt, 2)
    assert.equal(u.seconds.value, t)
    return u.wake.value.map((v) => v.toArray())
  }
  const direct = at(47.9, 0)
  assert.ok(wash.visible)
  const earlier = pose('show')
  sampleDemo(earlier, 46.9, field)
  assert.deepEqual(direct[4].slice(0, 2), [earlier.x, earlier.z])
  assert.ok(Math.abs(direct[0][0] - earlier.x) > 65)
  at(36, 0)
  assert.equal(wash.visible, false)
  assert.equal(terrain.uniforms.showClearing.value, false)
  for (let i = 30; i; i--) at(47.9 - i / 30, 1 / 30)
  assert.deepEqual(at(47.9, 1 / 30), direct)
  at(64.5, 0)
  assert.deepEqual(at(47.9, 0), direct)
  terrain.update(cam, pose(), 0, 1)
  assert.equal(terrain.uniforms.showClearing.value, true)
})

test('the two moons keep their angular separation and distinct phases when the camera climbs', () => {
  const main = scene.getObjectByName('Sky | highland moon')
  const second = scene.getObjectByName('Sky | companion')
  const s = pose()
  const skyCam = cam.clone()
  const direction = (moon) => moon.position.clone().sub(skyCam.position).normalize()
  terrain.update(skyCam, s, 0, 2)
  const a = direction(main),
    b = direction(second)
  assert.ok(a.angleTo(b) > 0.16 && main.scale.x > second.scale.x)
  const sun = terrain.uniforms.sunlight.value
  assert.ok(b.dot(sun) - a.dot(sun) > 0.12)
  skyCam.position.set(-1130, 465, 46)
  terrain.update(skyCam, s, 0, 2)
  assert.ok(a.distanceTo(direction(main)) < 1e-12)
  assert.ok(b.distanceTo(direction(second)) < 1e-12)
  assert.ok(terrain.sun.shadow.camera.far > 92 + 515 / sun.y)
})

test('shale stays on gentle ground and out of both landing areas, and is skipped at low quality', () => {
  const chips = scene.getObjectByName('Canyon | fallen shale')
  const shade = scene.getObjectByName('Canyon | shale contact')
  const eye = new T.PerspectiveCamera(72, 16 / 9, 0.1, 14000)
  const stone = chips.geometry.getAttribute('stone')
  const s = pose()
  let seen = 0
  for (const x of [0, -330, -640, -920, -1156]) {
    eye.position.set(x, 276, 0)
    eye.lookAt(x, 0, 1)
    terrain.update(eye, s, 0, 2)
    assert.equal(chips.geometry.instanceCount, shade.geometry.instanceCount)
    for (let i = 0; i < chips.geometry.instanceCount; i++) {
      const px = stone.getX(i),
        pz = stone.getY(i)
      assert.ok(Math.hypot(px, pz) > 53 && Math.hypot(px + 1156, pz) > 55)
      if (Math.abs(pz) < 124 && px > -1400 && px < 240) assert.ok(stone.getW(i) < 0.151)
      const y = field.height(px, pz)
      for (const offset of [-5, 5]) {
        assert.ok(Math.abs(field.height(px + offset, pz) - y) < 2.201)
        assert.ok(Math.abs(field.height(px, pz + offset) - y) < 2.201)
      }
      seen++
    }
  }
  assert.ok(seen > 0)
  terrain.update(eye, s, 0, 0)
  assert.equal(chips.visible, false)
  assert.equal(shade.visible, false)
})

test('detail follows rock coverage, with the same collision data at all camera and quality settings', () => {
  const filmScene = new T.Scene()
  const film = createDesert(filmScene, field, true)
  const detail = filmScene.getObjectByName(ground.name).geometry
  const eye = new T.PerspectiveCamera(52, 16 / 9, 0.1, 14000)
  const aircraft = pose('show')
  sampleDemo(aircraft, 49.75, field)
  eye.position.set(-250, 8, 76)
  eye.lookAt(-440, 91, -284)
  assert.equal(film.height, terrain.height)
  assert.equal(film.crest, terrain.crest)
  function spacingAt(geometry, x, z) {
    const tiles = geometry.getAttribute('patchOrigin')
    assert.ok(geometry.instanceCount <= tiles.count)
    for (let i = 0; i < geometry.instanceCount; i++) {
      const dx = x - tiles.getX(i),
        dz = z - tiles.getY(i)
      if (Math.min(dx, dz) >= 0 && Math.max(dx, dz) < 16 * tiles.getZ(i)) return tiles.getZ(i)
    }
    assert.fail('missing terrain under the test sightline')
  }
  for (const quality of [0, 1, 2]) {
    terrain.update(eye, aircraft, 0, quality)
    film.update(eye, aircraft, 0, quality)
    // A crest crossing the horizon at 49.75 s and sand on the same sightline.
    assert.equal(spacingAt(ground.geometry, -440, -280), quality === 2 ? 4 : 8)
    assert.equal(spacingAt(detail, -440, -280), quality === 2 ? 1 : 8)
    assert.equal(spacingAt(detail, -283, 10), 8)
    if (quality < 2) assert.equal(detail.instanceCount, ground.geometry.instanceCount)
  }
  // The reflection cameras run between film samples and must not change the
  // next image's visible patches, even after moving to the opposite valley.
  const before = detail.getAttribute('patchOrigin').array.slice(0, detail.instanceCount * 3)
  film.update(cam, pose(), 0, 1)
  film.update(eye, aircraft, 0, 2)
  assert.deepEqual(detail.getAttribute('patchOrigin').array.subarray(0, detail.instanceCount * 3), before)
})
