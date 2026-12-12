import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { createWings } from './wings.js'
import { flightBatches } from './batches.js'
import { finish, markSkin } from './surface.js'
import { createHardware } from './hardware.js'
import { createLandingGear } from './landing.js'
const DEG = Math.PI / 180
const identity = new T.Quaternion()

async function asset(name) {
  const tag = document.getElementById(name)
  const buffer = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(tag.textContent)
    : Uint8Array.from(atob(tag.textContent), (c) => c.charCodeAt(0))
  tag.remove()
  const input = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))
  return (await new GLTFLoader().parseAsync(await new Response(input).arrayBuffer(), '')).scene
}

export function skyReflections(renderer) {
  // Broad rectangular highlights on the glazing and on the brush-polished leading edges.
  const room = new RoomEnvironment(),
    pmrem = new T.PMREMGenerator(renderer)
  const map = pmrem.fromScene(room, 0.052).texture
  room.dispose()
  pmrem.dispose()
  return map
}
export function articulations(ship) {
  const nodes = new Map(),
    slides = [],
    meshes = [],
    mats = new Set()
  ship.traverse((o) => {
    const data = o.userData,
      name = data.name || o.name
    nodes.set(name, o)
    if (data.offset && !name.startsWith('13 • Rail '))
      slides.push({
        o,
        home: o.position.clone(),
        delta: new T.Vector3(...data.offset),
        retract: new T.Vector3(...data.retract),
      })
    if (o.isMesh) {
      markSkin(name, o.geometry)
      meshes.push({ o, name, base: o.geometry, hi: null })
      o.castShadow = !o.material.transparent
      o.receiveShadow = true
      if (!mats.has(o.material)) {
        mats.add(o.material)
        finish(o.material)
      }
    }
  })
  const gear = createLandingGear(nodes)
  const hardware = createHardware(nodes)
  for (const item of meshes) item.o.geometry = item.base = hardware(item.name, item.base, false)
  const batches = flightBatches(ship, meshes, finish)
  const wings = createWings(ship)
  const door = ['L', 'R'].map((side) => {
    const o = nodes.get('05 • Gullwing ' + side)
    return { o, open: new T.Quaternion(...o.userData.open), key: 'hatch' + side }
  })
  let hiOn = false,
    loaded = false,
    previousWire = false
  function geometry(detail) {
    const next = loaded && detail
    if (next === hiOn) return
    hiOn = next
    for (const item of meshes) item.o.geometry = next ? item.hi : item.base
  }
  async function preload() {
    const map = new Map()
    const hi = await asset('detail')
    hi.traverse((o) => {
      if (o.isMesh) map.set(o.userData.name || o.name, o.geometry)
    })
    for (const item of meshes) {
      item.hi = map.get(item.name)
      if (!item.hi) throw new Error('Missing LOD: ' + item.name)
      markSkin(item.name, item.hi)
      item.hi = hardware(item.name, item.hi, true)
    }
    loaded = true
  }
  function update(s, dt, q) {
    for (const { o, home, delta, retract } of slides)
      o.position
        .copy(home)
        .addScaledVector(delta, s.explode)
        .addScaledVector(retract, 1 - s.gear)
    const extension = gear(s)
    for (const { o, open, key } of door) o.quaternion.slerpQuaternions(identity, open, s[key])
    nodes.get('18 • Aft stair').rotation.z = 0.084 - 0.362526 * s.ramp * s.gear
    nodes.get('07 • Survey optics').rotation.y = 39 * DEG * s.gimbal
    nodes.get('Gyro • bank').rotation.x = -32 * DEG * s.vector
    for (const side of ['L', 'R']) nodes.get('Trim vane • ' + side).rotation.z = -17 * DEG * s.vector
    batches(!hiOn && !s.wire && s.mode !== 'lab' && s.explode === 0, s.gear, extension)
    if (s.wire !== previousWire) {
      previousWire = s.wire
      for (const m of mats) m.wireframe = !!s.wire
    }
    wings.update(s, dt, q)
  }
  return {
    update,
    nodes,
    preload,
    geometry,
    wings,
    get detail() {
      return hiOn
    },
    get loaded() {
      return loaded
    },
  }
}

export async function loadAirframe() {
  const ship = await asset('lite')
  const group = new T.Group()
  group.add(ship)
  ship.position.x = -7.25
  const parts = articulations(ship)
  return { ship, group, parts }
}
