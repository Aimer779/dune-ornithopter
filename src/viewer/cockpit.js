import * as T from 'three'
import { fitGauntlets } from './gauntlets.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const tau = 2 * Math.PI
const clamp = T.MathUtils.clamp
const width = 1152,
  height = 432,
  scale = 0.00066
const cx = 576,
  cy = 216
const dials = [
  [cx, cy, 153],
  [146, 111, 82],
  [146, 320, 82],
  [1006, 111, 82],
  [1006, 320, 82],
]
const white = '#f6efe0',
  gold = '#ffc477',
  blue = '#b8dce3'
const charcoal = 0x262620,
  iron = 0x55544c,
  rim = 0xaaa38d,
  brass = 0xa17a48,
  rubber = 0x101214
const axisY = new T.Vector3(0, 1, 0)

// Coordinates on the dials are shared by the drawn instruments and their 3D bezels.
function gauges() {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.minFilter = T.LinearFilter
  map.generateMipmaps = false
  const screen = new T.Mesh(
    new T.PlaneGeometry(width * scale, height * scale),
    new T.MeshBasicMaterial({ map, toneMapped: false, fog: false }),
  )
  const rad = Math.PI / 180
  const line = (x, y, X, Y, color, w = 2) => {
    ctx.strokeStyle = color
    ctx.lineWidth = w
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(X, Y)
    ctx.stroke()
  }
  const label = (text, x, y, size, col) => {
    ctx.font = '600 ' + size + 'px "Bahnschrift", "Consolas", monospace'
    ctx.fillStyle = col
    ctx.fillText(text, x, y)
  }
  const arc = (r, a, b, col, w) => {
    ctx.beginPath()
    ctx.lineWidth = w
    ctx.strokeStyle = col
    ctx.arc(0, 0, r, a, b)
    ctx.stroke()
  }
  const tick = (angle, inner, outer, color, weight) => {
    const x = Math.sin(angle),
      y = -Math.cos(angle)
    line(x * inner, y * inner, x * outer, y * outer, color, weight)
  }
  function scaleTape(x, value, title, unit, increment, warning = false) {
    const accent = warning ? '#ff9e50' : gold
    ctx.fillStyle = '#171a1c'
    ctx.fillRect(x - 58, 25, 116, 382)
    ctx.fillStyle = '#07090c'
    ctx.fillRect(x - 53, 30, 106, 372)
    label(title, x, 57, 33, warning ? accent : blue)
    label(unit, x, 379, 27, accent)
    ctx.save()
    ctx.beginPath()
    ctx.rect(x - 52, 80, 104, 273)
    ctx.clip()
    const index = Math.floor(value / increment)
    for (let i = index - 6; i <= index + 6; i++) {
      if (i < 0) continue
      const y = cy + (value / increment - i) * 27
      for (const d of [-1, 1]) line(x + d * 51, y, x + d * (i % 2 ? 42 : 31), y, blue, 2)
      // The scrolling tape moves behind a fixed readout. Keep clipped digits
      // out of the readout border and the two end caps.
      if (i % 2 === 0 && y >= 91 && y <= 342 && Math.abs(y - cy) > 37) {
        label(String(i * increment), x, y, 22, '#c1c3bf')
      }
    }
    ctx.restore()
    ctx.fillStyle = warning ? '#872e0c' : '#3f2c19'
    ctx.fillRect(x - 54, cy - 25, 108, 50)
    line(x - 54, cy - 25, x + 54, cy - 25, accent, 3)
    line(x - 54, cy + 25, x + 54, cy + 25, accent, 3)
    label(String(Math.round(value)).padStart(3, '0'), x, cy, 47, white)
  }
  function horizon(roll, pitch) {
    ctx.save()
    ctx.translate(cx, cy)
    ctx.beginPath()
    ctx.arc(0, 0, 154, 0, tau)
    ctx.clip()
    ctx.save()
    ctx.rotate(roll)
    const offset = clamp((pitch / rad) * 3.3, -210, 210)
    ctx.translate(0, offset)
    const bg = ctx.createLinearGradient(0, -155, 0, 155)
    bg.addColorStop(0, '#130f0d')
    bg.addColorStop(0.43, '#71451b')
    bg.addColorStop(0.496, '#ffa344')
    bg.addColorStop(0.51, '#2f4145')
    bg.addColorStop(0.59, '#1a292f')
    bg.addColorStop(1, '#09151e')
    ctx.fillStyle = bg
    ctx.fillRect(-160, -370, 320, 740)
    line(-160, 0, 160, 0, white, 5)
    for (let j = -8; j <= 8; j++) {
      if (!j) continue
      const y = j * 33
      if (Math.abs(offset + y) > 110) continue
      line(-35, y, 35, y, '#fff4dfad', 2)
      if (Math.abs(offset + y) < 91) {
        label(Math.abs(10 * j), -59, y, 20, '#fff4dfbc')
        label(Math.abs(10 * j), 59, y, 20, '#fff4dfbc')
      }
    }
    ctx.restore()
    for (let j = 0; j < 36; j++) tick((j * tau) / 36, j % 3 ? 135 : 122, 149, white, j % 3 ? 2 : 4)
    arc(117, 0, tau, '#a6b9b5b3', 1.5)
    ctx.rotate(roll)
    ctx.beginPath()
    ctx.moveTo(-10, -122)
    ctx.lineTo(0, -143)
    ctx.lineTo(10, -122)
    ctx.fillStyle = gold
    ctx.fill()
    ctx.rotate(-roll)
    for (const col of ['#0f1010', gold]) {
      const w = col === gold ? 5 : 10
      for (const s of [-1, 1]) {
        line(s * 99, 0, s * 39, 0, col, w)
        line(s * 39, 0, s * 16, 19, col, w)
        line(s * 16, 19, 0, 0, col, w)
      }
    }
    ctx.restore()
  }
  function instrument(i, amount, title, value, color) {
    const [x, y, r] = dials[i],
      start = -2.37,
      end = 2.37
    ctx.save()
    ctx.translate(x, y)
    arc(r - 12, start - tau / 4, end - tau / 4, '#464542', 7)
    arc(r - 12, start - tau / 4, start - tau / 4 + clamp(amount, 0, 1) * (end - start), color, 7)
    for (let k = 0; k <= 20; k++)
      tick(start + ((end - start) * k) / 20, k % 5 ? 55 : 48, 62, k % 5 ? '#b8b2a6' : white, k % 5 ? 2 : 4)
    label(title, 0, 41, 26, color)
    label(value, 0, -3, 41, white)
    ctx.restore()
  }
  function compass(angle) {
    ctx.save()
    ctx.translate(146, 111)
    ctx.rotate(angle)
    for (let i = 0; i < 36; i++) tick((i * tau) / 36, i % 9 ? 61 : 45, 76, i % 9 ? blue : gold, i % 9 ? 2 : 5)
    ctx.restore()
    label('HDG', 146, 142, 25, gold)
    const heading = Math.round(-angle / rad) % 360
    label(String((heading + 360) % 360).padStart(3, '0'), 146, 105, 41, white)
    line(146, 38, 146, 59, gold, 7)
  }
  function draw(state) {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#0f1011'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#050608'
    for (const [x, y, r] of dials) {
      ctx.beginPath()
      ctx.arc(x, y, r + 3, 0, tau)
      ctx.fill()
    }
    horizon(state.roll, state.pitch)
    if (state.stage === 'diving' || state.stage === 'recovering')
      label(state.stage === 'diving' ? 'DIVE' : 'PULL UP', cx, 50, 21, gold)
    compass(state.yaw)
    instrument(2, state.thrust, 'PWR', Math.round(state.thrust * 100) + '%', gold)
    instrument(3, state.hz / 32, 'Hz', state.hz.toFixed(1), gold)
    instrument(4, 0.5 + state.vy / 160, 'V/S', (state.vy >= 0.5 ? '+' : '') + Math.round(state.vy), blue)
    const skimming = state.airborne && state.agl < 14 && state.speed > 25
    scaleTape(315, Math.max(0, state.agl), 'AGL', 'M', 10, skimming)
    scaleTape(837, Math.max(0, state.speed), 'SPD', 'M/S', 5)
    const flags = [
      state.powered,
      state.spread > 0.985,
      state.gear > 0.985,
      state.ramp < 0.01,
      state.hatchL < 0.01 && state.hatchR < 0.01,
    ]
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = flags[i] ? gold : '#432f20'
      ctx.fillRect(489 + 36 * i, 20, 29, 9)
      ctx.fillStyle = i < Math.round(Math.abs(state.thrust) * 5) ? blue : '#243236'
      ctx.fillRect(489 + 36 * i, 403, 29, 9)
    }
    for (const [x, y, r] of dials) {
      const reflection = ctx.createRadialGradient(x - r * 0.35, y - r * 0.78, 0, x, y, r)
      reflection.addColorStop(0, '#ffe8c352')
      reflection.addColorStop(0.28, '#cee6f821')
      reflection.addColorStop(0.97, '#00030925')
      reflection.addColorStop(1, '#0003097d')
      ctx.fillStyle = reflection
      ctx.beginPath()
      ctx.arc(x, y, r, 0, tau)
      ctx.fill()
      ctx.save()
      ctx.translate(x, y)
      arc(r * 0.925, 3.78, 4.85, '#fff3cc78', 2)
      arc(r * 0.965, 0.47, 1.83, '#9abdf280', 3)
      ctx.restore()
    }
    screen.material.color.setScalar(state.powered || state.hz > 0 ? 0.98 : 0.58)
    map.needsUpdate = true
  }
  return { screen, draw }
}

// Static housings share one vertex-colour draw. Only the two hand controls move.
function castings(material) {
  const parts = []
  function add(geometry, x, y, z, tint) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    if (geometry !== g) geometry.dispose()
    g.deleteAttribute('uv')
    g.clearGroups()
    g.translate(x, y, z)
    const linear = new T.Color(tint)
    const colors = new Float32Array(g.attributes.position.count * 3)
    for (let j = 0; j < colors.length; j += 3) linear.toArray(colors, j)
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    parts.push(g)
  }
  function box(x, y, z, w, h, d, color, round = 0) {
    const g = round ? new RoundedBoxGeometry(w, h, d, 1, round) : new T.BoxGeometry(w, h, d)
    add(g, x, y, z, color)
  }
  function pipe(a, b, r, color, n = 12, rEnd = r) {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b)
    const axis = end.clone().sub(start)
    const cyl = new T.CylinderGeometry(rEnd, r, axis.length(), n)
    cyl.applyQuaternion(new T.Quaternion().setFromUnitVectors(axisY, axis.normalize()))
    const mid = start.lerp(end, 0.5)
    add(cyl, mid.x, mid.y, mid.z, color)
  }
  function ring(x, y, z, r, girth, color) {
    add(new T.TorusGeometry(r, girth, 8, 64), x, y, z, color)
  }
  function finish() {
    const geometry = mergeGeometries(parts)
    const position = geometry.attributes.position
    const uv = new Float32Array(2 * position.count)
    for (let j = 0; j < position.count; j++) {
      uv[j * 2] = 4 * position.getX(j) + 2 * position.getZ(j)
      uv[j * 2 + 1] = 4 * position.getY(j) + position.getZ(j)
    }
    geometry.setAttribute('uv', new T.BufferAttribute(uv, 2))
    const mesh = new T.Mesh(geometry, material)
    parts.forEach((g) => g.dispose())
    return mesh
  }
  return { box, pipe, ring, finish }
}

function wornMetal() {
  const side = 256
  const data = new Uint8Array(side * side * 4)
  let seed = 2048
  for (let k = 0; k < data.length; k += 4) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    const v = (seed & 127) === 0 ? 43 : 228 - (seed >>> 26)
    data[k] = data[k + 1] = data[k + 2] = v
    data[k + 3] = 255
  }
  const grain = new T.DataTexture(data, side, side)
  grain.generateMipmaps = true
  grain.wrapT = grain.wrapS = T.RepeatWrapping
  grain.minFilter = T.LinearMipmapLinearFilter
  grain.magFilter = T.LinearFilter
  grain.needsUpdate = true
  return new T.MeshStandardMaterial({
    vertexColors: true,
    map: grain,
    metalness: 0.59,
    roughness: 0.56,
    roughnessMap: grain,
  })
}

// The three facets in the nose have different inclinations. Each detail is
// projected onto its own gasket rather than painted on the screen.
function innerFrames(plate) {
  const folds = [
    [0.29, 3.825, 0.452],
    [0, 3.444, 0.382],
    [0.414, 2.62, 0.414],
    [1.26, 1.851, 0.465],
  ]
  for (let i = 1; i < folds.length; i++) {
    const [x0, y0, w0] = folds[i - 1],
      [x1, y1, w1] = folds[i]
    const len = Math.hypot(x1 - x0, y1 - y0)
    const nx = (y0 - y1) / len,
      ny = (x1 - x0) / len
    function point(t, across, depth = 0.081) {
      return [x0 + (x1 - x0) * t + nx * depth, y0 + (y1 - y0) * t + ny * depth, (w0 + (w1 - w0) * t) * across]
    }
    for (const s of [-1, 1]) {
      const slope = s * 0.853
      plate.pipe(point(0.08, slope), point(0.92, slope), 0.007, rubber, 8)
      plate.pipe(point(0.08, s * 0.783), point(0.92, s * 0.783), 0.003, iron, 8)
      for (let j = 0; j < 5; j++) {
        const t = 0.127 + j * 0.185
        plate.pipe(point(t, slope, 0.074), point(t, slope, 0.09), 0.019, charcoal, 10)
        plate.pipe(point(t, slope, 0.09), point(t, slope, 0.097), 0.012, rim, 6)
        plate.pipe(point(t, slope, 0.097), point(t, slope, 0.099), 0.006, rubber, 6)
      }
    }
    for (const t of [0.097, 0.903]) {
      plate.pipe(point(t, -0.826), point(t, 0.826), 0.005, iron, 8)
      for (let k = -2; k <= 2; k++) {
        plate.pipe(point(t, k * 0.303, 0.075), point(t, k * 0.303, 0.089), 0.011, charcoal, 8)
        plate.pipe(point(t, k * 0.303, 0.088), point(t, k * 0.303, 0.092), 0.007, rim, 6)
      }
    }
  }
}

function instruments() {
  const deck = new T.Group()
  deck.name = 'Pilot optics'
  const metal = wornMetal()
  const { screen, draw } = gauges()
  // Panel units in meters, X points to the pilot's right, Z towards the pilot.
  const rack = new T.Group()
  rack.position.set(1.531, 2.782, 0)
  rack.rotation.set(-0.364, Math.PI / 2, 0, 'YXZ')
  deck.add(rack)
  rack.add(screen)
  const p = castings(metal)
  p.box(0, 0, -0.079, 0.839, 0.348, 0.145, iron, 0.038)
  p.box(0, 0, -0.045, 0.813, 0.319, 0.084, charcoal, 0.021)
  p.box(0, 0, -0.01, 0.786, 0.301, 0.019, rubber, 0.009)
  p.box(0, 0.159, -0.045, 0.799, 0.017, 0.159, iron, 0.006)
  p.box(0, 0.157, 0.026, 0.766, 0.012, 0.024, rubber, 0.003)
  p.box(0, -0.149, -0.008, 0.75, 0.014, 0.041, charcoal, 0.003)
  for (const [x, y, r] of dials) {
    const dx = (x - cx) * scale,
      dy = (cy - y) * scale
    p.ring(dx, dy, 0.002, (r + 10) * scale, 0.0089, iron)
    p.ring(dx, dy, 0.007, (r + 4) * scale, 0.0032, brass)
    p.ring(dx, dy, 0.01, (r + 14) * scale, 0.0032, rubber)
    p.ring(dx, dy, 0.011, (r + 9) * scale, 0.001, rim)
    for (let i = 0; i < 4; i++) {
      const a = (tau * (i + 0.5)) / 4
      const xx = dx + Math.sin(a) * (r + 24) * scale,
        yy = dy + Math.cos(a) * (r + 24) * scale
      p.pipe([xx, yy, 0], [xx, yy, 0.006], 0.0043, rim, 8)
      p.box(xx, yy, 0.006, 0.005, 0.001, 0.001, rubber)
    }
  }
  const plate = castings(metal)
  innerFrames(plate)
  const grips = []
  for (const s of [-1, 1]) {
    p.box(s * 0.171, 0, -0.006, 0.093, 0.277, 0.006, iron, 0.002)
    for (const j of [-1, 1]) {
      p.box(s * 0.171 + j * 0.039, 0, 0.005, 0.006, 0.258, 0.012, iron, 0.002)
      p.box(s * 0.171, j * 0.129, 0.005, 0.084, 0.009, 0.012, charcoal, 0.003)
      p.box(s * 0.171, j * 0.017, 0.005, 0.079, 0.003, 0.008, brass)
    }
    p.box(s * 0.36, 0, 0.002, 0.039, 0.272, 0.019, iron, 0.007)
    for (let j = 0; j < 9; j++) {
      const y = 0.108 - j * 0.027
      p.pipe([s * 0.36, y, 0.011], [s * 0.36, y, 0.02], 0.0096, rubber, 10)
      p.pipe(
        [s * 0.36, y, 0.017],
        [s * 0.36, y, 0.026],
        0.0072,
        j === 0 ? brass : j === 8 ? 0x9e3215 : rim,
        10,
      )
      if (j > 0 && j < 8) p.box(s * 0.36, y, 0.026, 0.008, 0.002, 0.002, rubber)
    }
    p.box(s * 0.409, -0.024, -0.06, 0.045, 0.133, 0.089, charcoal, 0.015)
    for (let i = 0; i < 8; i++) p.box(s * 0.433, 0.028 - 0.015 * i, -0.06, 0.009, 0.007, 0.061, iron)
    p.box(s * 0.291, 0.175, -0.067, 0.13, 0.034, 0.094, charcoal, 0.007)
    for (let i = 0; i < 5; i++) p.box(s * 0.291, 0.193, -0.106 + i * 0.02, 0.108, 0.005, 0.009, iron)
    plate.pipe([1.44, 2.674, s * 0.314], [1.758, 2.084, s * 0.198], 0.033, iron)
    plate.pipe([1.527, 2.558, s * 0.315], [1.886, 2.046, s * 0.258], 0.012, brass, 8)
    plate.pipe([1.407, 2.757, s * 0.403], [1.844, 2.313, s * 0.614], 0.029, rubber, 10)
    plate.pipe([1.525, 2.68, s * 0.416], [2.074, 2.443, s * 0.624], 0.014, brass, 8)
    plate.pipe([1.511, 2.718, s * 0.423], [1.964, 2.4, s * 0.565], 0.018, iron)
    plate.box(1.909, 2.452, s * 0.409, 0.342, 0.164, 0.236, charcoal, 0.028)
    plate.pipe([1.909, 2.483, s * 0.409], [1.909, 2.612, s * 0.409], 0.072, rubber, 16, 0.037)
    plate.pipe([1.909, 2.588, s * 0.409], [1.909, 2.61, s * 0.409], 0.043, iron, 16)
    plate.pipe([1.909, 2.607, s * 0.409], [1.909, 2.651, s * 0.409], 0.034, rim, 16)
    const grip = castings(metal)
    grip.pipe([0, 0, 0], [-0.058, 0.202, 0], 0.023, iron, 16)
    grip.pipe([-0.031, 0.104, 0], [-0.07, 0.25, 0], 0.034, rubber, 16, 0.03)
    for (let i = 0; i < 9; i++) {
      const h = 0.119 + 0.012 * i
      grip.pipe([-0.271 * h, h, 0], [-0.271 * h - 0.001, h + 0.004, 0], 0.034, charcoal, 16)
    }
    grip.box(-0.069, 0.237, 0, 0.078, 0.072, 0.077, iron, 0.021)
    grip.pipe([-0.069, 0.23, 0], [-0.069, 0.283, 0], 0.024, rubber, 16)
    grip.pipe([-0.069, 0.281, 0], [-0.069, 0.287, 0], 0.018, s < 0 ? 0x96220a : brass, 16)
    grip.box(-0.038, 0.248, -0.026 * s, 0.034, 0.037, 0.039, charcoal, 0.009)
    grip.pipe([-0.025, 0.251, -0.028 * s], [-0.018, 0.251, -0.028 * s], 0.014, brass, 12)
    grip.pipe([-0.018, 0.251, -0.028 * s], [-0.016, 0.251, -0.028 * s], 0.011, rubber, 12)
    for (let j = -2; j <= 2; j++) grip.box(-0.015, 0.251 + j * 0.0034, -0.028 * s, 0.002, 0.0014, 0.014, iron)
    grip.pipe([-0.083, 0.273, 0], [-0.083, 0.293, 0], 0.005, iron, 10)
    grip.pipe([-0.069, 0.277, 0], [-0.069, 0.279, 0], 0.025, iron, 16)
    grip.pipe([-0.069, 0.227, -0.036 * s], [-0.069, 0.227, -0.042 * s], 0.008, rubber, 10)
    grip.pipe([-0.069, 0.227, -0.042 * s], [-0.069, 0.227, -0.044 * s], 0.005, rim, 6)
    const stick = grip.finish()
    stick.name = s > 0 ? 'Collective' : 'Cyclic'
    stick.position.set(1.909, 2.618, s * 0.409)
    deck.add(stick)
    grips.push(stick)
  }
  rack.add(p.finish())
  deck.add(plate.finish())
  const sand = windblownSand()
  deck.add(sand)
  return { deck, grips, draw, sand }
}

// Short, world-space grain trails pass outside the windscreen at low altitude.
// Two vertices per particle, no recurrent CPU buffer updates or full-screen pass.
function windblownSand() {
  const count = 224
  const seeds = new Float32Array(count * 6)
  let seed = 4025
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let k = 0; k < seeds.length; k += 6) {
    seeds[k] = seeds[k + 3] = random() * 36
    seeds[k + 1] = seeds[k + 4] = 3.3 + (random() - 0.58) * 11
    seeds[k + 2] = seeds[k + 5] = (random() - 0.5) * 37
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(seeds, 3))
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { advance: { value: 0 }, pressure: { value: 0 } },
    vertexShader: `
      uniform float advance;
      uniform float pressure;
      varying float intensity;
      void main(){
        float front=mod(float(gl_VertexID),2.);
        float seed=fract(position.y*8.527+position.z*4.189);
        float u=mod(position.x+advance,36.);
        vec3 p=vec3(u-36.65+front*(.11+seed*.23)*pressure,
                    position.y+.15*sin(.4*u+seed*6.28),position.z);
        vec4 eye=modelViewMatrix*vec4(p,1.);
        float edge=smoothstep(.11,.38,abs(eye.x)/max(1.,-eye.z));
        intensity=pressure*edge*(.09+.24*seed)*(1.-.68*front)*smoothstep(0.,15.,u)*(1.-smoothstep(31.,36.,u));
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying float intensity;
      void main(){
        gl_FragColor=vec4(1.,.865,.612,intensity);
        #include <colorspace_fragment>
      }`,
  })
  const lines = new T.LineSegments(geometry, material)
  lines.name = 'Slipstream grains'
  lines.frustumCulled = false
  lines.visible = false
  return lines
}

// One shared inner coating. A thin translucent pane keeps the horizon visible and
// the tiny imperfections stick to the glass when the pilot looks to either side.
function coating() {
  const w = 512
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = w
  const c = canvas.getContext('2d')
  let seed = 614
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return (seed >>> 0) / 4294967296
  }
  c.fillStyle = '#243023'
  c.fillRect(0, 0, w, w)
  for (let i = 0; i < 976; i++) {
    const x = random() * w,
      y = random() * w
    c.globalAlpha = 0.18 + 0.62 * random()
    c.fillStyle = i % 2 ? '#fcdfb3' : '#181511'
    c.beginPath()
    c.arc(x, y, random() ** 3 * 1.37 + 0.16, 0, tau)
    c.fill()
  }
  c.strokeStyle = '#f7d59b'
  c.lineWidth = 0.45
  for (let i = 0; i < 116; i++) {
    const x = random() * w,
      y = random() * w
    c.globalAlpha = 0.06 + random() * 0.2
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x + random() * 31, y + random() * 27)
    c.stroke()
  }
  const grime = new T.CanvasTexture(canvas)
  grime.wrapT = grime.wrapS = T.RepeatWrapping
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.FrontSide,
    uniforms: { grime: { value: grime } },
    vertexShader: `
      varying vec2 vField;
      varying float vEdge;
      void main() {
        vec4 p=modelViewMatrix*vec4(position,1.);
        vField=vec2(position.z+position.x,position.y-.67*position.x);
        vec3 n=normalize(normalMatrix*normal);
        float f=1.-abs(dot(n,normalize(p.xyz)));
        vEdge=f*f;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      uniform sampler2D grime;
      varying vec2 vField;
      varying float vEdge;
      void main(){
        vec3 fleck=texture2D(grime,vField).rgb;
        float highlight=max(0.,fleck.r-.18);
        gl_FragColor=vec4(mix(vec3(.15,.167,.175),vec3(.95,.76,.53),highlight), .041+vEdge*.162+highlight*.294);
        #include <colorspace_fragment>
      }`,
  })
}

export function createCockpit(ship, camera) {
  const nodes = new Map()
  const panes = []
  ship.traverse((o) => {
    const name = o.userData.name || o.name.replaceAll('_', ' ')
    nodes.set(name, o)
    if (o.isMesh && (name.includes('optical glass') || o.material?.name?.includes('aluminosilicate')))
      panes.push(o)
  })
  const crew = nodes.get('06 • Crew module') || ship
  // The export combines both static control sticks with the front seat.
  // Hide that mesh in the cockpit so wider lenses show only the moving pair.
  const replaced = [
    nodes.get('Gyroscopic binnacle • support'),
    nodes.get('Gyro • bank'),
    nodes.get('Crew cradle • 01'),
  ].filter(Boolean)
  let kit = null,
    showHands,
    film = null,
    inside = false,
    readoutAge = 1
  const original = new Map()
  const position = new T.Vector3(),
    bank = new T.Quaternion(),
    local = new T.Quaternion(),
    lean = new T.Euler()
  const eye = new T.Vector3(2.484, 3.119, 0)
  let tremor = 0,
    shake = 0,
    rush = 0,
    speedFov = 0,
    dip = 0,
    gaze = 0,
    previousTime = -1
  function enter(on) {
    inside = on
    if (on) {
      if (!kit) {
        kit = instruments()
        showHands = fitGauntlets(kit.grips)
        film = coating()
      }
      crew.add(kit.deck)
      for (const o of replaced) {
        original.set(o, o.visible)
        o.visible = false
      }
      for (const o of panes) {
        original.set(o, o.material)
        o.material = film
      }
      readoutAge = 1
    } else {
      for (const o of replaced) o.visible = original.get(o)
      for (const o of panes) o.material = original.get(o)
      original.clear()
      crew.remove(kit.deck)
    }
    kit.deck.visible = on
  }
  function update(state, dt, active) {
    const entering = !!active && !inside
    if (!!active !== inside) enter(!!active)
    if (!inside) return
    const frame = state.paused ? 0 : dt
    const elapsed = frame * (state.slow ? 0.05 : 1)
    const scripted = state.mode === 'show'
    showHands(scripted)
    const snap = entering || scripted
    tremor = scripted ? state.t : tremor + elapsed
    readoutAge += frame
    if (entering || readoutAge >= 1 / 24 || ((scripted || state.paused) && previousTime !== state.t)) {
      kit.draw(state)
      readoutAge %= 1 / 24
    }
    previousTime = state.t

    // Pilot-left lever follows lift and yaw, pilot-right follows longitudinal
    // and lateral commands. Grip motion leads airframe inertia.
    const [right, left] = kit.grips
    const manual = (state.mode === 'flight' || scripted) && state.controls
    const response = snap ? 1 : 1 - Math.exp(-21 * frame)
    const forward = manual ? (state.stage === 'diving' ? 1 : manual.forward) : clamp(-state.pitch * 4, -1, 1)
    const strafe = manual ? manual.strafe : 0
    const turn = manual ? manual.turn : clamp(state.roll * 2, -1, 1)
    const vertical = manual
      ? state.stage === 'diving'
        ? -1
        : state.stage === 'recovering'
          ? 0.56
          : manual.vertical
      : clamp(state.vy / 15, -1, 1)
    right.rotation.x += (-0.266 * strafe - right.rotation.x) * response
    right.rotation.z += (0.288 * forward - right.rotation.z) * response
    left.rotation.x += (0.256 * turn - left.rotation.x) * response
    left.rotation.z += (-0.196 * vertical - left.rotation.z) * response
    left.position.y += (2.618 + 0.029 * vertical - left.position.y) * response

    const airspeed = T.MathUtils.smoothstep(state.speed, 9, 78)
    const low = 1 - T.MathUtils.smoothstep(state.agl, 6, 35)
    const along = -state.vx * Math.cos(state.yaw) + state.vz * Math.sin(state.yaw)
    const fast = state.airborne ? T.MathUtils.smoothstep(along, 17, 59) * low : 0
    // Re-entering a paused scene must not carry over another flight's speed effects.
    rush += (fast - rush) * (snap ? 1 : 1 - Math.exp(-4.1 * frame))
    const plunge = T.MathUtils.smoothstep(-state.vy, 18, 61)
    const widen = state.stable ? 0 : 3.95 * airspeed + 1.8 * rush + 4.2 * plunge
    speedFov += (widen - speedFov) * (snap || state.stable ? 1 : 1 - Math.exp(-3.5 * frame))
    const wind = kit.sand.material.uniforms
    wind.advance.value = scripted ? -state.x % 36 : (wind.advance.value + Math.max(0, along) * elapsed) % 36
    wind.pressure.value = rush
    kit.sand.visible = rush > 0.01
    // Inside a filmed dive the motor falls silent. Keep the much smaller
    // high-speed wind buffet and a little anticipatory head movement.
    shake = state.stable ? 0 : clamp(state.hz / 25, 0, 1) * 0.00086 + rush * 0.00083 + plunge * 0.00063
    const focus = scripted && !state.stable
    gaze = focus ? 0.017 * Math.sin(tremor * 1.73 + 0.73) + 0.012 * state.roll : 0
    dip = focus ? 0.009 * Math.sin(tremor * 2.89) - plunge * (0.021 + 0.009 * Math.cos(tremor * 3.11)) : 0
  }
  function look(cam = camera, yaw = 0, pitch = 0) {
    crew.updateWorldMatrix(true, false)
    const buffet = shake && rush * (Math.sin(tremor * 10.5) + 0.32 * Math.sin(tremor * 18.7))
    const bob = shake * (Math.sin(tremor * 34) + 0.433 * Math.sin(tremor * 69)) + 0.0018 * buffet
    position.copy(eye)
    position.y += bob
    position.z += shake * 0.61 * Math.sin(tremor * 46.7)
    cam.position.copy(position).applyMatrix4(crew.matrixWorld)
    bank.setFromRotationMatrix(crew.matrixWorld)
    lean.set(
      pitch + dip - 0.104 + 0.27 * bob,
      Math.PI / 2 + yaw + gaze,
      shake * Math.sin(tremor * 40) + 0.0012 * buffet,
      'YXZ',
    )
    cam.quaternion.copy(bank).multiply(local.setFromEuler(lean))
    // At portrait widths keep both side dials in view.
    const fit = 2 * T.MathUtils.radToDeg(Math.atan(0.47 / cam.aspect))
    const fov = clamp(Math.max(62 + (1.4 - cam.aspect) * 23, fit), 62, 106) + speedFov
    if (Math.abs(cam.fov - fov) > 0.001) {
      cam.fov = fov
      cam.updateProjectionMatrix()
    }
    cam.updateMatrixWorld()
  }
  return { update, look }
}
