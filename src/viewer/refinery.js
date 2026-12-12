import * as T from 'three'
import { random } from './terrain-field.js'

const cx = -425,
  cz = -74
const steel = 0x817361,
  tar = 0x151616,
  iron = 0x38322e,
  oxide = 0x603827,
  umber = 0x594638,
  earth = 0x766149,
  ochre = 0x9b6f3a,
  alloy = 0xae9679,
  chalk = 0xbab19a,
  pane = 0x152327
const quarter = Math.PI / 2
const up = new T.Vector3(0, 1, 0)
const sides = [-1, 1]

function coating(grain) {
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0.53 })
  m.customProgramCacheKey = () => 'dredger-dry-iron'
  m.onBeforeCompile = (shader) => {
    shader.uniforms.dryNoise = grain
    shader.vertexShader =
      'varying vec3 casing;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          casing=(instanceMatrix*vec4(transformed,1.)).xyz;
        #else
          casing=transformed;
        #endif`,
      )
    shader.fragmentShader =
      'varying vec3 casing; uniform sampler2D dryNoise;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 sheet=vec2(casing.x+.61*casing.z,casing.y+.43*casing.z-.19*casing.x);
        vec4 film=texture2D(dryNoise,sheet*.032);
        vec4 runoff=texture2D(dryNoise,vec2(sheet.x*.1,sheet.y*.009));
        vec4 grit=texture2D(dryNoise,sheet*.203);
        float scab=smoothstep(.42,.76,.53*film.a+.28*runoff.b+.19*grit.g);
        float oil=smoothstep(.4,.79,.76*runoff.r+.24*film.b);
        float under=1.-smoothstep(3.,12.,casing.y);
        float side=1.-smoothstep(10.2,15.,abs(casing.z));
        float recess=1.-.51*under*side-.24*under;
        float grime=.74+.37*film.r+.26*grit.g-.38*oil;
        float overhang=smoothstep(5.9,8.25,casing.y)*(1.-smoothstep(8.22,8.68,casing.y));
        float stack=length(vec2(casing.x-14.,abs(casing.z)-5.27));
        float soot=(1.-smoothstep(3.,6.,stack))*smoothstep(16.7,20.7,casing.y);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.185,.108,.053),.31*scab);
        diffuseColor.rgb*=grime*recess*(1.-.29*overhang)*(1.-.38*soot);
        `,
      )
  }
  return m
}

// Physical-size beacons share a single draw. The soft halo stays local to
// the bulbs, so dunes and the passing aircraft still occlude them.
function beacons(points, clock) {
  const g = new T.BufferGeometry()
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      points.flatMap((p) => p.slice(0, 3)),
      3,
    ),
  )
  g.setAttribute(
    'lightSpec',
    new T.Float32BufferAttribute(
      points.flatMap((p) => p.slice(3)),
      2,
    ),
  )
  const m = new T.ShaderMaterial({
    uniforms: { time: clock },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      attribute vec2 lightSpec;
      uniform float time;
      varying vec3 glow;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        p.z+=.12;
        float pulse=pow(max(0.,cos(5.18*time+lightSpec.y)),8.);
        glow=lightSpec.y<0.?vec3(.9,.74,.51):vec3(1.,.41,.075)*(.65+.8*pulse);
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(1890.*projectionMatrix[1][1]*lightSpec.x/max(1.,-p.z),1.,46.);
      }`,
    fragmentShader: `
      varying vec3 glow;
      void main(){
        float d=length(2.*gl_PointCoord-1.);
        float bulb=1.-smoothstep(.12,.26,d);
        gl_FragColor=vec4(glow,bulb+.58*exp(-3.9*d)*max(0.,1.-d));
      }`,
  })
  const lights = new T.Points(g, m)
  lights.name = 'Refinery · signal lamps'
  return lights
}

// A low, ribbed processing hull. Each station gives X, keel height, crown
// height and half-width. The chamfers continue through all the stations,
// including the skewed roofs, instead of leaving intersecting box corners.
function plating() {
  const positions = [],
    colors = []
  function triangle(a, b, c, finish) {
    positions.push(...a, ...b, ...c)
    for (let i = 0; i < 3; i++) colors.push(finish.r, finish.g, finish.b)
  }
  function shell(color, rows, z = 0) {
    const paint = new T.Color(color)
    let previous
    for (const [x, bottom, top, w] of rows) {
      const h = top - bottom
      const section = [
        [x, bottom, z - 0.78 * w],
        [x, bottom, z + 0.78 * w],
        [x, bottom + 0.23 * h, z + w],
        [x, bottom + 0.71 * h, z + w],
        [x, top, z + 0.69 * w],
        [x, top, z - 0.69 * w],
        [x, bottom + 0.71 * h, z - w],
        [x, bottom + 0.23 * h, z - w],
      ]
      if (previous) {
        for (let i = 0; i < 8; i++) {
          const j = (i + 1) % 8
          triangle(previous[i], section[i], previous[j], paint)
          triangle(previous[j], section[i], section[j], paint)
        }
      } else {
        for (let i = 2; i < 8; i++) triangle(section[0], section[i - 1], section[i], paint)
      }
      previous = section
    }
    for (let i = 2; i < 8; i++) triangle(previous[0], previous[i], previous[i - 1], paint)
  }
  function geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    g.computeVertexNormals()
    return g
  }
  return { shell, geometry }
}

export function machine(field, grain) {
  const rig = new T.Group()
  const base = field.height(cx, cz)
  const floor = (x, z) => field.height(cx + x, cz + z) - base
  rig.position.set(cx, base, cz)
  rig.name = 'Dredger · Lark'
  const rnd = random(7061)
  const plate = coating(grain)
  const body = plating()
  const { shell } = body
  const boxes = [],
    pipes = [],
    rollers = [],
    lamps = []
  const work = new T.Object3D()
  let local = null
  function save(arr, color) {
    work.updateMatrix()
    const m = work.matrix.clone()
    if (local) m.premultiply(local)
    arr.push([m, new T.Color(color).multiplyScalar(0.85 + rnd() * 0.26)])
  }
  function box(color, x, y, z, a, b, c, rx = 0, ry = 0, rz = 0) {
    work.position.set(x, y, z)
    work.scale.set(a, b, c)
    work.rotation.set(rx, ry, rz)
    save(boxes, color)
  }
  function cylinder(color, x, y, z, diameter, length, rx = 0, rz = 0) {
    work.position.set(x, y, z)
    work.scale.set(diameter, length, diameter)
    work.rotation.set(rx, 0, rz)
    save(pipes, color)
  }
  function pipe(color, points, diameter) {
    let a = new T.Vector3(...points[0])
    for (let i = 1; i < points.length; i++) {
      const b = new T.Vector3(...points[i])
      const d = b.clone().sub(a)
      work.position.lerpVectors(a, b, 0.5)
      work.scale.set(diameter, d.length() + diameter * 0.34, diameter)
      work.quaternion.setFromUnitVectors(up, d.normalize())
      save(pipes, color)
      a = b
    }
  }
  const lamp = (x, y, z, size, phase = -1) => lamps.push([x, y, z, size, phase])

  // Fit each crawler to a local tangent plane; the two banks sit more than
  // five metres apart vertically. Seat the entire belt below the sand surface.
  function crawler(x, z, side) {
    const dx = (floor(x + 6, z) - floor(x - 6, z)) / 12
    const dz = (floor(x, z + 2.6) - floor(x, z - 2.6)) / 5.2
    const right = new T.Vector3(1, dx, 0).normalize()
    const normal = new T.Vector3(0, dz, 1).cross(right).normalize()
    const across = new T.Vector3().crossVectors(right, normal)
    local = new T.Matrix4().makeBasis(right, normal, across)
    let seat = Infinity
    for (let j = -6; j <= 6; j++) {
      for (const k of [-2.65, 0, 2.65]) {
        const p = new T.Vector3(j, 0, k).applyMatrix4(local)
        seat = Math.min(seat, floor(x + p.x, z + p.z) - p.y)
      }
    }
    local.setPosition(x, seat - 0.31, z)
    box(tar, 0, 2.23, 0, 11.74, 4.34, 5.03)
    for (const end of sides) {
      const axle = end * 5.84
      cylinder(tar, axle, 2.25, 0, 4.38, 5.03, quarter)
      cylinder(iron, axle, 2.25, side * 2.48, 3.66, 0.26, quarter)
      cylinder(umber, axle, 2.25, side * 2.64, 2.47, 0.18, quarter)
      cylinder(tar, axle, 2.25, side * 2.77, 1.65, 0.13, quarter)
      cylinder(steel, axle, 2.25, side * 2.85, 0.92, 0.19, quarter)
      for (let j = -4; j <= 4; j++) {
        const a = (j * Math.PI) / 10
        box(
          iron,
          axle + end * 2.23 * Math.cos(a),
          2.25 + 2.23 * Math.sin(a),
          0,
          0.22,
          0.52,
          5.33,
          0,
          0,
          end * a,
        )
      }
    }
    for (let j = -7; j <= 7; j++) {
      const px = 0.78 * j
      box(iron, px, 4.48, 0, 0.56, 0.21, 5.33)
      box(iron, px, 0.15, 0, 0.56, 0.31, 5.33)
    }
    box(iron, 0, 2.9, side * 2.65, 9.75, 2.14, 0.48)
    for (let j = -2; j <= 2; j++) {
      const px = 1.77 * j
      box(j % 2 ? umber : earth, px, 2.63, side * 2.96, 1.61, 2.21, 0.23, 0, 0, -0.125)
      box(iron, px, 3.19, side * 3.08, 1.15, 0.21, 0.11)
      box(steel, px, 1.55, side * 3.06, 1.37, 0.16, 0.17)
    }
    box(umber, 0, 4.98, 0, 12.3, 0.65, 5.2)
    for (const end of sides) {
      box(iron, end * 5.37, 5.38, 0, 1.32, 0.24, 5.27)
      box(ochre, end * 5.37, 5, side * 2.65, 0.54, 0.51, 0.12)
    }
    const attach = local.clone()
    local = null
    const top = new T.Vector3(0, 4.68, 0).applyMatrix4(attach)
    box(iron, x, (top.y + 8.2) * 0.5, z - side, 5.8, 8.9 - top.y, 3.65)
    for (const end of sides) {
      const foot = new T.Vector3(end * 4.7, 4.9, side * 1.22).applyMatrix4(attach)
      const deck = new T.Vector3(x + end * 1.6, 8.56, z - side * 0.75)
      const join = foot.clone().lerp(deck, 0.41)
      pipe(steel, [foot.toArray(), join.toArray()], 0.61)
      pipe(iron, [join.toArray(), deck.toArray()], 0.91)
      cylinder(umber, foot.x, foot.y, foot.z, 1.24, 1.17, quarter)
      const bearing = new T.Vector3(end * 2.93, 5.12, side * 2.37).applyMatrix4(attach)
      const arch = new T.Vector3(x + end * 4.85, 8.32, side * 14.17)
      const collar = bearing.clone().lerp(arch, 0.51)
      pipe(alloy, [bearing.toArray(), arch.toArray()], 0.49)
      pipe(iron, [bearing.toArray(), collar.toArray()], 0.86)
      cylinder(steel, bearing.x, bearing.y, bearing.z, 1.12, 1.03, quarter)
      cylinder(tar, bearing.x, bearing.y, bearing.z + side * 0.56, 0.6, 0.18, quarter)
      cylinder(umber, arch.x, arch.y, arch.z, 1.14, 1.28, quarter)
    }
  }
  for (const side of sides) {
    for (const x of [-18.3, 0, 18.3]) crawler(x, side * 12.2, side)
  }

  // The intake drum spans the trench. Offset teeth on adjoining sectors
  // feed material inward under the angled hood.
  const mouthY = (floor(-31, -12) + floor(-31, 12)) / 2 + 2.72
  const bank = -Math.atan2(floor(-31, 12) - floor(-31, -12), 24)
  local = new T.Matrix4().makeRotationX(bank).setPosition(-31, mouthY, 0)
  cylinder(tar, 0, 0, 0, 5.93, 26, quarter)
  for (let i = -6; i <= 6; i++) cylinder(iron, 0, 0, 2.02 * i, 6.38, 0.25, quarter)
  for (const side of sides) {
    cylinder(iron, 0, 0, side * 13.17, 5.68, 0.84, quarter)
    cylinder(umber, 0, 0, side * 13.62, 4.51, 0.36, quarter)
    cylinder(steel, 0, 0, side * 13.89, 3.09, 0.23, quarter)
    cylinder(tar, 0, 0, side * 14.07, 2.17, 0.35, quarter)
    cylinder(ochre, 0, 0, side * 14.27, 1.35, 0.2, quarter)
    box(iron, 0, 3.41, side * 12.92, 6.61, 0.52, 2.6)
  }
  local = null
  for (let k = -6; k < 6; k++) {
    for (let i = 0; i < 9; i++) {
      const z = 2.02 * (k + 0.5)
      const a = (i * Math.PI * 2) / 9 + 0.17 * Math.abs(k + 0.5)
      work.position.set(Math.cos(a) * 3.22, Math.sin(a) * 3.22, z)
      work.scale.set(0.69, 0.49, 1.77)
      work.rotation.set(0, z < 0 ? -0.18 : 0.18, a + 0.28, 'ZYX')
      save(rollers, i % 3 ? umber : steel)
    }
  }
  const drive = new T.Group()
  drive.name = 'Intake · drive axis'
  drive.position.set(-31, mouthY, 0)
  drive.rotation.x = bank
  rig.add(drive)
  const hub = (z) => mouthY - z * Math.sin(bank)
  for (const side of sides) {
    const z = side * 13.83
    const y = hub(z)
    pipe(
      iron,
      [
        [-31, y, z],
        [-25.1, 7.85, z],
        [-19, 8.1, side * 10.5],
      ],
      1.79,
    )
    pipe(
      steel,
      [
        [-31, y + 0.1, z + side * 0.35],
        [-27, 8.77, side * 12.9],
      ],
      0.57,
    )
    pipe(
      umber,
      [
        [-27, 8.77, side * 12.9],
        [-24.55, 10.45, side * 11.18],
      ],
      1.07,
    )
  }
  shell(iron, [
    [-33, 4.21, 6.24, 13.43],
    [-28, 3.7, 8.38, 13.12],
    [-20, 5.4, 10.7, 10.2],
  ])
  for (let j = -4; j <= 4; j++) {
    const z = 2.74 * j
    box(j % 2 ? umber : earth, -29.3, 7.82, z, 8.48, 0.4, 2.6, 0, 0, 0.38)
    box(iron, -32.8, 6.64, z, 1.13, 0.68, 2.68, 0, 0, 0.38)
    if (j % 2 === 0) lamp(-33.54, 6.55, z, 0.63)
  }

  // A walk-in service door and stencilled pump number set the scale between
  // the deep banks of louvres. Their fascias face the exterior gallery.
  function serviceDoor(x, y, z, side) {
    const face = (depth) => z + side * depth
    box(umber, x, y, face(1.64), 6.39, 2.43, 0.29)
    box(iron, x - 1.55, y - 0.34, face(1.81), 1.72, 3.21, 0.22)
    box(earth, x - 1.55, y - 0.34, face(1.95), 1.45, 2.98, 0.14)
    box(pane, x - 1.55, y + 0.49, face(2.04), 1.18, 0.71, 0.12)
    box(steel, x - 1.17, y - 0.47, face(2.13), 0.36, 0.12, 0.13)
    for (const h of [-1.99, -2.34]) box(steel, x - 1.55, y + h, face(2.14), 1.87, 0.15, 0.66)
    for (const dz of [-0.35, 0.35]) {
      const h = y + 0.51 + dz
      cylinder(iron, x + 1.35, h, face(1.94), 0.58, 2.89, 0, quarter)
      for (const end of sides) cylinder(steel, x + 1.35 + end, h, face(1.94), 0.65, 0.21, 0, quarter)
    }
    for (let j = 0; j < 6; j++)
      box(ochre, x + 0.16 + j * 0.45, y - 0.8, face(1.83), 0.19, 0.47, 0.14, 0, 0, 0.42)
    lamp(x - 1.56, y + 1.41, face(1.94), 0.42)
  }
  function pumpBay(x, y, z, side) {
    const face = (depth) => z + side * depth
    box(oxide, x, y, face(1.63), 6.37, 2.4, 0.27)
    box(iron, x - 1.75 * side, y, face(1.82), 2.48, 2.19, 0.25)
    for (let j = -2; j <= 2; j++) box(steel, x - 1.75 * side, y + j * 0.37, face(2.02), 2.16, 0.13, 0.31)
    for (const k of sides) {
      box(chalk, x + 0.52 * side + 0.46 * k, y, face(1.79), 0.19, 1.57, 0.063)
      box(chalk, x + 0.52 * side, y + 0.8 * k, face(1.79), 1.11, 0.18, 0.063)
    }
    box(chalk, x + 2.02 * side, y + 0.8, face(1.79), 1.19, 0.18, 0.063)
    box(chalk, x + 2.22 * side, y, face(1.79), 0.21, 1.77, 0.063, 0, 0, -0.37 * side)
  }

  // A continuous keel ties the suspension towers to a pair of arched
  // conveyors. The forward cabin is sunk into the port conveyor's shoulder.
  shell(iron, [
    [-28, 5.04, 8.9, 8.3],
    [-22, 3.55, 11.4, 11.25],
    [12.2, 3.48, 12.1, 11.83],
    [24.5, 4.83, 11.6, 11.5],
    [28.3, 6.47, 10.5, 8.9],
  ])
  shell(umber, [
    [-27.26, 7.1, 10.68, 10.62],
    [-17.3, 7.5, 14.21, 12.53],
    [3.6, 8.31, 14.33, 12.85],
    [17.06, 8.02, 14.06, 12.01],
    [26.38, 9.4, 12.4, 9.67],
  ])
  for (const side of sides) {
    const z = side * 5.27
    shell(
      earth,
      [
        [-26.8, 8.68, 10.77, 3.9],
        [-16.47, 10.17, 14.86, 5.25],
        [-3.1, 10.41, 17.13, 5.52],
        [5.2, 11.2, 17.24, 5.41],
        [11.6, 11.89, 15.41, 4.8],
        [23.28, 11.14, 14.82, 4.76],
        [26.21, 9.92, 12.7, 4.1],
      ],
      z,
    )
    for (let i = -2; i < 5; i++) {
      const x = 2.55 * i - 1.05
      const y = 17.2 + 0.163 * Math.min(0, x + 3.3) - 0.264 * Math.max(0, x - 5.1)
      box(iron, x, y + 0.01, z, 2.42, 0.43, 7.43)
      for (let j = -1; j <= 1; j++)
        box(i === 1 ? ochre : umber, x + j * 0.69, y + 0.33, z, 0.51, 0.37, 6.87, 0, 0, 0.22)
      box(steel, x - 1.11, y + 0.41, z, 0.1, 0.27, 7.67)
      box(iron, x, y - 0.49, z + side * 4.49, 1.97, 0.36, 2.51, side * 0.75)
    }
    // Deep ribbed heat exchanger banks with service openings between them.
    for (const x of [-15.82, -6.2, 3.42, 13.04, 22.66]) {
      const end = x > 20
      const h = end ? 11.26 : 11.48
      const edge = side * (end ? 11.74 : 12.18)
      shell(
        iron,
        [
          [x - 4.18, 8.67, 12.37, 1.34],
          [x - 3.64, 8.59, h + 2.14, 1.52],
          [x + 3.26, 8.59, h + 2.18, 1.51],
          [x + 4.04, 8.93, h + 0.84, 1.18],
        ],
        edge,
      )
      box(tar, x, h, edge + side * 1.53, 6.41, 2.41, 0.15)
      if (x === -6.2) serviceDoor(x, h, edge, side)
      else if (x === 13.04) pumpBay(x, h, edge, side)
      else if (x === 3.42) {
        for (let j = -3; j <= 3; j++)
          box(umber, x, h + j * 0.33, edge + side * 1.76, 6.37, 0.18, 0.63, side * 0.4)
        for (const dx of [-2.3, 0, 2.3]) box(steel, x + dx, h, edge + side * 2.04, 0.16, 2.51, 0.19)
      } else {
        for (let j = -4; j <= 4; j++)
          box(steel, x + j * 0.68, h, edge + side * 1.69, 0.19, 2.32, 0.51, 0, -side * 0.52, -0.13)
      }
      for (const k of sides) {
        box(earth, x + k * 3.58, h - 0.23, edge + side * 1.62, 0.49, 3.43, 0.59, 0, 0, -0.13)
        box(steel, x, h + k * 1.25, edge + side * 1.63, 6.95, 0.14, 0.5)
      }
      box(umber, x + 4.47, 10.82, side * 12.66, 1.34, 4.41, 1.18)
      box(ochre, x + 4.45, 11.81, side * 13.35, 0.45, 1.37, 0.41)
      box(tar, x + 4.45, 10.29, side * 13.57, 0.87, 0.52, 0.28)
      lamp(x + 4.47, 10.29, side * 13.76, 0.54, 1.85 + x * 0.083)
    }
    // A walkable outside gallery, handrails, triangular bracing and ladder.
    box(iron, 1.3, 8.61, side * 12.79, 49.48, 0.47, 3.71)
    box(steel, 1.25, 8.8, side * 14.57, 49.26, 0.16, 0.27)
    for (let k = 0; k < 20; k++) {
      const x = -23.22 + 2.57 * k
      box(steel, x, 9.37, side * 14.52, 0.086, 1.18, 0.094)
      if (k % 2 === 0)
        pipe(
          umber,
          [
            [x, 7.17, 11.4 * side],
            [x, 8.43, 14.42 * side],
          ],
          0.33,
        )
    }
    for (const h of [9.41, 9.94]) box(steel, 1.3, h, side * 14.52, 49.2, 0.083, 0.095)
    for (const x of [-20.64, 25.41]) {
      for (const k of sides) box(steel, x + k * 0.44, 11.31, side * 14.39, 0.078, 5.36, 0.176)
      for (let j = 0; j < 12; j++) box(steel, x, 9.11 + j * 0.407, side * 14.48, 0.88, 0.062, 0.08)
    }

    // Return manifolds follow the hump, then enter the dust separators.
    const outer = side * 10.57
    pipe(
      iron,
      [
        [-22.7, 10.53, outer],
        [-17.12, 14.56, outer],
        [-5.22, 15.65, outer],
        [5.2, 15.65, outer],
        [12.85, 16.48, side * 9.11],
        [14, 17.92, z],
      ],
      1.56,
    )
    pipe(
      oxide,
      [
        [-19, 11.06, side * 11.4],
        [-14, 14.24, side * 11.35],
        [8.6, 14.78, side * 11.35],
        [13.55, 13.63, side * 10.73],
        [22.8, 13.63, side * 10.73],
      ],
      0.78,
    )
    for (const x of [-15, -12.3, -9.6, -6.9, -3.2, 0, 3.2, 6.4]) {
      cylinder(steel, x, 15.65 + Math.min(0, x + 5.22) * 0.092, outer, 1.77, 0.25, 0, quarter)
    }
    // Pair of cyclones with a broad conical intake and louvred discharge.
    cylinder(iron, 14, 15, z, 8.7, 3.4)
    cylinder(oxide, 14, 17.88, z, 7.5, 3.12)
    for (const h of [16.45, 17.78, 19.34]) cylinder(umber, 14, h, z, 7.96, 0.28)
    cylinder(tar, 14, 20, z, 5.38, 1.64)
    for (const h of [19.67, 20.13, 20.59]) cylinder(steel, 14, h, z, 5.99, 0.15)
    cylinder(tar, 14, 20.82, z, 5.36, 0.23)
    cylinder(iron, 14, 19.81, side * 9.25, 0.32, 1.16)
    lamp(14, 20.56, side * 9.25, 0.62, side + 2)
    for (let j = 0; j < 10; j++) {
      const a = (j * Math.PI) / 5
      box(iron, 14 + 3.81 * Math.cos(a), 17.83, z + 3.81 * Math.sin(a), 0.33, 2.81, 0.42, 0, -a)
    }
    pipe(
      umber,
      [
        [17, 17.93, z],
        [21.27, 17.93, z],
        [24.66, 14.41, z],
      ],
      2.29,
    )
    for (const x of [18.52, 20.44]) cylinder(iron, x, 17.92, z, 2.54, 0.27, 0, quarter)

    // Inclined rear radiator and rear service gallery.
    shell(
      iron,
      [
        [19.1, 6.1, 14.32, 4.1],
        [23.45, 5.89, 15.43, 5.33],
        [26.6, 5.86, 14.93, 5.17],
        [28.84, 6.38, 11.02, 4.06],
      ],
      z,
    )
    box(tar, 28.3, 11.05, z, 1.51, 7.86, 7.31, 0, 0, 0.35)
    for (let j = -5; j <= 5; j++)
      box(j % 2 ? iron : umber, 29.18 - j * 0.238, 11.13 + j * 0.669, z, 0.89, 0.35, 7.53, 0, 0, 0.59)
    box(iron, 29.53, 11.13, z, 0.33, 8.42, 0.32, 0, 0, 0.35)
    for (const k of sides) box(steel, 29.27, 11.13, z + k * 3.88, 0.41, 8.42, 0.29, 0, 0, 0.35)
    box(iron, 27.17, 15.13, z, 1.24, 0.67, 8.26)
    box(ochre, 27.67, 15.15, z, 0.71, 0.32, 5.38)
    lamp(27.99, 15.25, z + 3.17 * side, 0.67, 2.8)
    lamp(30.89, 7.53, z + 3.22 * side, 0.44, 0.7)
  }
  box(iron, 29.16, 9.93, 0, 2.32, 7.72, 2.47)
  for (let j = 0; j < 12; j++) box(steel, 30.56, 7.21 + j * 0.47, 0, 0.34, 0.07, 1.13)
  for (const side of sides) box(steel, 30.58, 9.8, side * 0.56, 0.1, 5.99, 0.1)

  // The control room straddles the feed throat. Set the visor into the
  // sloping sides and stagger the roof equipment to give the crew access.
  shell(
    umber,
    [
      [-25.3, 9.81, 11.42, 6.47],
      [-19.67, 10.33, 16.39, 7.37],
      [-10.2, 10.75, 17.9, 7.12],
      [-5.9, 11.61, 15.84, 5.36],
    ],
    1.54,
  )
  shell(
    iron,
    [
      [-23.62, 13.6, 15.32, 3.85],
      [-20.53, 13.8, 17.45, 6.87],
      [-10.31, 15.5, 18.47, 6.43],
      [-7.57, 15.56, 17.58, 4.95],
    ],
    1.54,
  )
  shell(
    pane,
    [
      [-23.45, 15.11, 16.33, 3.79],
      [-20.14, 16.16, 18.58, 6.65],
      [-12, 16.67, 19.05, 6.37],
      [-9.72, 17.1, 18.6, 5.66],
    ],
    1.54,
  )
  shell(
    earth,
    [
      [-23.68, 16.09, 16.59, 4.1],
      [-20.3, 18.02, 19.53, 7.15],
      [-12, 18.43, 19.91, 6.82],
      [-7.97, 17.36, 18.46, 6],
    ],
    1.54,
  )
  for (const side of sides) {
    for (let i = 0; i <= 5; i++)
      box(
        iron,
        -20.33 + i * 1.77,
        17.12 + 0.15 * i,
        1.54 + side * (6.68 - 0.06 * i),
        0.23,
        2.33,
        0.26,
        0,
        0,
        -0.21,
      )
    box(ochre, -16.28, 16.45, 1.54 + side * 6.88, 9.56, 0.24, 0.21, 0, 0, 0.08)
    lamp(-21.33, 17.71, 1.54 + side * 6.74, 0.66)
    const x = side > 0 ? -12.57 : -17.13
    cylinder(iron, x, 20.46, 1.54 + 3.32 * side, 1.32, 1.89)
    cylinder(steel, x, 21.56, 1.54 + 3.32 * side, 0.22, 1.19)
    lamp(x, 22.28, 1.54 + 3.32 * side, 0.73, side + 1.5)
  }
  for (let i = -2; i <= 2; i++) box(iron, -23.48, 15.83, 1.54 + i * 1.47, 0.31, 1.49, 0.14)
  for (let i = -3; i <= 3; i++) box(umber, -15.4 + 0.85 * i, 19.87, 1.24, 0.56, 0.51, 4.5)
  // A raised duct along the centreline joins the feed and separation stages.
  cylinder(iron, 1.4, 17.08, 0, 2.54, 19.26, 0, quarter)
  for (let j = -3; j <= 4; j++) cylinder(steel, 1.45 + 2.29 * j, 17.08, 0, 2.87, 0.28, 0, quarter)

  const unit = new T.BoxGeometry()
  const tube = new T.CylinderGeometry(0.5, 0.5, 1, 12)
  for (const shape of [unit, tube]) {
    const colors = new Float32Array(shape.attributes.position.count * 3).fill(1)
    shape.setAttribute('color', new T.BufferAttribute(colors, 3))
  }
  function batch(name, parts, geometry, parent = rig) {
    const mesh = new T.InstancedMesh(geometry, plate, parts.length)
    mesh.name = name
    parts.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, color)
    })
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    parent.add(mesh)
    return mesh
  }
  const hull = new T.Mesh(body.geometry(), plate)
  hull.name = 'Refinery · monocoque'
  hull.receiveShadow = true
  rig.add(hull)
  batch('Refinery · treads and gallery', boxes, unit)
  batch('Refinery · dampers and cyclones', pipes, tube)
  const belt = batch('Intake · paddles', rollers, unit, drive)
  const time = { value: 0 }
  rig.add(beacons(lamps, time))
  rig.userData.update = (t) => {
    time.value = t
    belt.rotation.z = -0.68 * t
  }
  return rig
}
