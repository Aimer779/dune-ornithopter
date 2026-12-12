import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createCockpit } from './cockpit.js'
import { pose } from './flight.js'
import { createSound } from './sound.js'

// No graphics device is needed to test the optical axis, instrument frustum
// or visibility transitions. Browser checks separately cover canvas / GLSL.
function flightDeck() {
  const scene = new T.Group(),
    ship = new T.Group()
  scene.add(ship)
  ship.position.x = -7.25
  const crew = new T.Group(),
    gyro = new T.Group()
  crew.userData.name = '06 • Crew module'
  gyro.userData.name = 'Gyro • bank'
  const front = new T.Group()
  front.userData.name = 'Crew cradle • 01'
  crew.add(gyro, front)
  ship.add(crew)
  const glass = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial())
  glass.userData.name = 'Nose bevel 2 • optical glass'
  ship.add(glass)
  const camera = new T.PerspectiveCamera(40, 16 / 9, 0.04, 4000)
  const deck = createCockpit(ship, camera)
  return { scene, crew, gyro, front, glass, camera, deck }
}

function mockCanvas(t) {
  const labels = []
  const gradient = { addColorStop() {} }
  const context = new Proxy(
    {
      fillText(text) {
        labels.push(text)
      },
      createLinearGradient() {
        return gradient
      },
      createRadialGradient() {
        return gradient
      },
    },
    { get: (target, key) => target[key] ?? (() => {}) },
  )
  const previous = globalThis.document
  globalThis.document = { createElement: () => ({ getContext: () => context }) }
  t.after(() => {
    if (previous === undefined) delete globalThis.document
    else globalThis.document = previous
  })

  return labels
}

test('instruments clear the bezels, fit portrait and landscape, and restore the exterior', (t) => {
  const labels = mockCanvas(t)
  const { scene, crew, gyro, front, glass, camera, deck } = flightDeck()
  const exterior = glass.material
  const state = { ...pose(), agl: 157, speed: 68, hz: 21.5, powered: true }
  deck.update(state, 0.016, true)
  assert.equal(gyro.visible, false)
  assert.equal(front.visible, false)
  assert.notEqual(glass.material, exterior)
  for (const value of ['157', '068', '21.5']) assert(labels.includes(value))

  const shell = crew.getObjectByName('Pilot optics')
  let gauge
  shell.traverse((o) => {
    if (o.material?.map?.isCanvasTexture) gauge = o
  })
  assert(gauge)
  const point = new T.Vector3()
  const rc = new T.Raycaster()
  scene.position.set(-1684, 85, 72)
  scene.rotation.set(0.016, 0.371, -0.15, 'YZX')
  scene.updateMatrixWorld()
  for (const ratio of [0.43, 0.56, 1, 16 / 9, 2.2]) {
    camera.aspect = ratio
    camera.updateProjectionMatrix()
    deck.look(camera, 0, 0)
    const positions = gauge.geometry.attributes.position
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(gauge.matrixWorld).project(camera)
      assert(Math.abs(point.x) < 0.97 && Math.abs(point.y) < 0.97)
    }
    // Left and right tapes are coplanar with the instrument face. Hardware
    // covers the outer edges only, so the centre of each tape must be exposed.
    for (const x of [-0.172, 0, 0.172]) {
      point.set(x, 0, 0).applyMatrix4(gauge.matrixWorld).project(camera)
      rc.setFromCamera(point, camera)
      assert.equal(rc.intersectObject(shell)[0].object.id, gauge.id)
    }
  }
  deck.update(state, 0.016, false)
  assert.equal(glass.material, exterior)
  assert.equal(gyro.visible, true)
  assert.equal(front.visible, true)
  assert.equal(crew.getObjectByName('Pilot optics'), undefined)
  deck.update(state, 0.016, true)
  assert.equal(crew.getObjectByName('Pilot optics'), shell)
  assert.equal(shell.visible, true)
})

test('control sticks respond before the ship banks; low passes widen the view only during motion', (t) => {
  mockCanvas(t)
  const { crew, camera, deck } = flightDeck()
  const s = pose()
  deck.update(s, 1 / 60, true)
  deck.look(camera)
  const fov = camera.fov
  const left = crew.getObjectByName('Collective')
  const right = crew.getObjectByName('Cyclic')
  const grains = crew.getObjectByName('Slipstream grains')
  assert(!grains.visible)
  Object.assign(s, { airborne: true, agl: 9, speed: 60, vx: -60 })
  Object.assign(s.controls, { forward: 1, strafe: -1 })
  deck.update(s, 1 / 60, true)
  assert(right.rotation.x > 0 && right.rotation.z > 0)
  assert.equal(left.rotation.x, 0)
  assert.equal(left.rotation.z, 0)
  Object.assign(s.controls, { turn: -1, vertical: 1 })
  for (let i = 0; i < 30; i++) deck.update(s, 1 / 60, true)
  deck.look(camera)
  assert(left.rotation.x < 0 && left.rotation.z < 0)
  assert(grains.visible)
  assert(camera.fov > fov + 3 && camera.fov < fov + 6)
  const view = camera.matrixWorld.clone()
  const rightPose = right.quaternion.clone()
  s.paused = true
  s.controls.forward = 0
  deck.update(s, 0.2, true)
  deck.look(camera)
  assert(camera.matrixWorld.equals(view))
  assert(right.quaternion.equals(rightPose))
  deck.update(s, 0, false)
  deck.update({ ...pose(), paused: true }, 0, true)
  deck.look(camera)
  assert(!grains.visible)
  assert(Math.abs(camera.fov - fov) < 0.1)
  assert.equal(right.rotation.z, 0)
  deck.update(s, 0, false)
  deck.update(s, 0, true)
  assert(grains.visible)
  Object.assign(s, { paused: false, agl: 105, speed: 0, vx: 0 })
  for (let i = 0; i < 100; i++) deck.update(s, 1 / 60, true)
  deck.look(camera)
  assert(!grains.visible)
  assert(Math.abs(camera.fov - fov) < 0.1)
})

test('audio is gesture gated, has an idle release, and cannot hold a tone after pause or blur', (t) => {
  // Exercise the actual lifecycle with a virtual clock. There is no real audio output in Node.
  const masterGains = [],
    voices = []
  class Param {
    constructor() {
      this.targets = []
    }
    setTargetAtTime(value, time) {
      this.targets.push([time, value])
    }
    cancelScheduledValues(time) {
      this.targets = this.targets.filter(([at]) => at < time)
    }
    setValueAtTime() {}
    exponentialRampToValueAtTime() {}
  }
  class AudioNode {
    gain = new Param()
    frequency = new Param()
    Q = {}
    pan = {}
    threshold = {}
    ratio = {}
    knee = {}
    release = {}
    attack = {}
    connect(other) {
      return other
    }
    setPeriodicWave() {}
    start() {}
    stop() {}
  }
  let ctx
  class Context {
    constructor() {
      ctx = this
    }
    currentTime = 0
    state = 'running'
    destination = new AudioNode()
    sampleRate = 8000
    createGain() {
      const n = new AudioNode()
      masterGains.push(n.gain)
      return n
    }
    createBuffer(_, n) {
      return { getChannelData: () => new Float32Array(n) }
    }
    createBufferSource() {
      return new AudioNode()
    }
    createBiquadFilter() {
      return new AudioNode()
    }
    createStereoPanner() {
      return new AudioNode()
    }
    createDynamicsCompressor() {
      return new AudioNode()
    }
    createPeriodicWave() {
      return {}
    }
    createOscillator() {
      const n = new AudioNode()
      voices.push(n)
      return n
    }
    suspend() {
      this.state = 'suspended'
    }
  }
  const hooks = {}
  const addEventListener = (key, cb) => {
    hooks[key] = cb
  }
  for (const [key, val] of Object.entries({
    AudioContext: Context,
    document: { addEventListener, hidden: false },
    addEventListener,
  })) {
    const previous = globalThis[key]
    globalThis[key] = val
    t.after(() => {
      if (previous === undefined) delete globalThis[key]
      else globalThis[key] = previous
    })
  }
  const sound = createSound()
  const s = { ...pose(), powered: true, hz: 21, spread: 1, amplitude: 6, thrust: 0.89 }
  assert.equal(sound.volume(), 0.65)
  assert.equal(sound.volume(1.5), 1)
  assert.equal(sound.volume(0.43), 0.43)
  sound.update(s, 0.02, false)
  sound.chime()
  assert.equal(ctx, undefined)
  assert(sound.toggle(true))
  sound.update(s, 0.02, false)
  const [master, gate] = masterGains
  assert.equal(master.targets.at(-1)[1], 0.43)
  assert.equal(gate.targets.at(-2)[1], 1)
  assert.equal(gate.targets.at(-1)[1], 0)
  assert(gate.targets.at(-1)[0] > 0.2)
  const count = voices.length
  sound.chime()
  assert.equal(voices.length, count + 2)
  sound.chime(true)
  assert.equal(voices.length, count + 6)
  ctx.currentTime = 0.1
  sound.update({ ...s, paused: true }, 0, false)
  assert.deepEqual(gate.targets.at(-1), [0.1, 0])
  sound.chime()
  assert.equal(voices.length, count + 6)
  ctx.currentTime = 0.2
  sound.update(s, 0.02, true)
  assert.deepEqual(gate.targets.at(-2), [0.2, 1])
  hooks.blur()
  ctx.currentTime = 0.3
  sound.update(s, 0.02, true)
  assert.deepEqual(gate.targets.at(-1), [0.2, 0])
  hooks.focus()
  sound.update(s, 0.02, true)
  assert.deepEqual(gate.targets.at(-2), [0.3, 1])
  assert.equal(sound.volume(-0.2), 0)
  assert.deepEqual(gate.targets.at(-1), [0.3, 0])
  sound.chime()
  assert.equal(voices.length, count + 6)
})

test('a full descent moves the cockpit sticks and stable framing disables zoom and shake', (t) => {
  mockCanvas(t)
  const { crew, camera, deck } = flightDeck()
  const s = {
    ...pose(),
    airborne: true,
    powered: true,
    stage: 'diving',
    speed: 74,
    vy: -64,
    agl: 82,
    pitch: -0.82,
  }
  deck.update(s, 1 / 60, true)
  deck.look(camera)
  const wide = camera.fov
  assert.ok(crew.getObjectByName('Cyclic').rotation.z > 0.2)
  assert.ok(crew.getObjectByName('Collective').rotation.z > 0.15)
  Object.assign(s, { stable: true, stage: 'recovering', hz: 19, agl: 12, vy: -19 })
  deck.update(s, 1 / 60, true)
  deck.look(camera)
  const frozen = camera.matrixWorld.clone()
  assert.ok(camera.fov < wide - 5)
  for (let i = 0; i < 45; i++) deck.update(s, 1 / 60, true)
  deck.look(camera)
  assert.ok(frozen.equals(camera.matrixWorld))
  assert.ok(crew.getObjectByName('Collective').rotation.z < 0)
})

test('the filmed cockpit can be scrubbed in either direction without carrying or duplicating a pose', (t) => {
  mockCanvas(t)
  const { crew, camera, deck } = flightDeck()
  const s = {
    ...pose('show'),
    airborne: true,
    paused: true,
    stage: 'diving',
    speed: 70,
    vy: -65,
    agl: 145,
    pitch: -0.96,
    t: 41,
  }
  const sample = () => {
    deck.update(s, 0, true)
    deck.look(camera)
    return [camera.matrixWorld.toArray(), camera.fov, crew.getObjectByName('Cyclic').rotation.z]
  }
  const reference = sample()
  const left = crew.getObjectByName('Pilot · left glove')
  const right = crew.getObjectByName('Pilot · right glove')
  assert.ok(left?.visible && right?.visible)
  assert.notEqual(left.parent, right.parent)
  s.t = 40.52
  assert.notDeepEqual(reference, sample())
  s.t = 41
  assert.deepEqual(reference, sample())
  assert.equal(crew.getObjectByName('Pilot · left glove'), left)
  s.mode = 'flight'
  sample()
  assert.ok(!left.visible && !right.visible)
  deck.update(s, 1 / 60, false)
  assert.equal(crew.getObjectByName('Pilot · right glove'), undefined)
})
