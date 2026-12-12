import * as T from 'three'
import { createDesert } from './terrain.js'
import { createCrew } from './crew.js'
import { createCockpit } from './cockpit.js'
import { loadAirframe, skyReflections } from './airframe.js'
import { createGates } from './gates.js'
import { createHarvest } from './harvest.js'

function studio() {
  const scene = new T.Scene()
  scene.background = new T.Color(0x14191d)
  function sun(at, power, color, cast = false) {
    const l = new T.DirectionalLight(color, power)
    l.position.set(...at)
    l.castShadow = cast
    if (cast) {
      Object.assign(l.shadow.camera, { left: -27, right: 27, bottom: -23, top: 23, near: 0.3, far: 92 })
      l.shadow.camera.updateProjectionMatrix()
      l.shadow.mapSize.set(1536, 1536)
      l.shadow.normalBias = 0.022
      l.shadow.bias = -0.00013
    }
    scene.add(l, l.target)
  }
  sun([-19, 29, 16], 2.224, 0xffe6cc, true)
  sun([8, 14, -19], 3.7, 0xffbc78)
  sun([2, 3, 19], 1.36, 0xbadcff)
  const shadow = new T.Mesh(new T.PlaneGeometry(155, 155), new T.ShadowMaterial({ opacity: 0.48 }))
  shadow.rotation.x = -Math.PI / 2
  shadow.position.set(0, -0.014, 0)
  scene.add(shadow)
  shadow.receiveShadow = true
  const grid = new T.Group()
  scene.add(grid)
  grid.position.x = 2.4
  for (const r of [8.2, 12.85, 13.07, 17.1]) {
    const ring = new T.Mesh(
      new T.RingGeometry(r, r + 0.015, 240),
      new T.MeshBasicMaterial({ color: 0xfed29b, transparent: true, opacity: 0.24, depthWrite: false }),
    )
    ring.rotation.x = -Math.PI / 2
    grid.add(ring)
  }
  const lines = []
  for (let i = 0; i < 144; i++) {
    const a = (i * Math.PI) / 72
    for (const r of [13.125, 13.23 + (i % 6 ? 0 : 0.34)]) lines.push(Math.sin(a) * r, 0, Math.cos(a) * r)
  }
  const geom = new T.BufferGeometry()
  geom.setAttribute('position', new T.Float32BufferAttribute(lines, 3))
  grid.add(
    new T.LineSegments(geom, new T.LineBasicMaterial({ transparent: true, color: 0xeac28e, opacity: 0.52 })),
  )
  return { scene, grid, shadow }
}

export async function makeWorld(host, field, cinematic = false) {
  const renderer = new T.WebGLRenderer({
    antialias: !cinematic,
    alpha: true,
    powerPreference: 'high-performance',
  })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  host.appendChild(renderer.domElement)
  const camera = new T.PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 14000)
  const desert = new T.Scene(),
    lab = studio()
  const plane = await loadAirframe()
  // Inflate the detailed mesh while creating terrain textures and lights.
  const loading = plane.parts.preload().then(
    () => true,
    (error) => {
      console.error(error)
      return false
    },
  )
  const land = createDesert(desert, field, cinematic)
  const gates = createGates(desert)
  let setPiece
  const { ship, group, parts } = plane
  const deck = createCockpit(ship, camera)
  const crew = createCrew(ship)
  desert.add(group)
  function reflections() {
    const env = skyReflections(renderer)
    desert.environment = env
    lab.scene.environment = env
  }
  reflections()
  desert.environmentIntensity = 0.535
  lab.scene.environmentIntensity = 0.925
  function resize(w, h, pixelRatio) {
    renderer.setPixelRatio(pixelRatio)
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  function stageShow(s) {
    if (s.mode === 'show' && !setPiece) {
      setPiece = createHarvest(field, land.uniforms)
      desert.add(setPiece.group)
    }
    setPiece?.update(s)
  }
  function draw(s, dt, quality, inside = false, lookX = 0, lookY = 0, close = false) {
    const bench = s.mode === 'lab'
    const scene = bench ? lab.scene : desert
    if (group.parent !== scene) scene.add(group)
    group.position.set(s.x, s.y, s.z)
    group.rotation.set(s.roll, s.yaw, -s.pitch, 'YZX')
    parts.geometry(quality > 0 && !s.wire && (quality === 2 || bench || inside || close))
    parts.update(s, dt, quality)
    deck.update(s, dt, inside)
    crew(s, inside)
    if (inside) deck.look(camera, lookX, lookY)
    if (bench) {
      lab.shadow.visible = !s.wire && camera.position.y > 0.01
      lab.grid.visible = camera.position.y > 0
    } else {
      land.update(camera, s, dt, quality)
      stageShow(s)
    }
    renderer.render(scene, camera)
  }
  return { renderer, land, camera, plane, deck, resize, stageShow, draw, gates, loading, reflections }
}
