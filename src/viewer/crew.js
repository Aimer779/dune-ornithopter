import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// The exterior seat and its grips belong to the exported crew module. Local
// +Y is up, the pilot faces -X and the left arm is on +Z.
const both = [-1, 1]
const up = new T.Vector3(0, 1, 0)
const neck = new T.Vector3(2.451, 3.205, 0)
const cloth = 0x896e4d,
  canvas = 0xb09364,
  webbing = 0x493a2f,
  rubber = 0x201d1a,
  lining = 0x564838,
  shell = 0xc4ab7d,
  brass = 0xad8251

// Bake the same vertex format as the aircraft. Only the helmet needs a
// separate transform; even the visor uses the existing airframe program.
function tailor(material) {
  const pieces = []
  function add(g, shade, metal = 0.08, roughness = 0.71) {
    g.deleteAttribute('uv')
    const n = g.attributes.position.count
    const color = new T.Color(shade)
    const tones = new Float32Array(n * 3)
    const finish = new Uint8Array(n * 4)
    for (let i = 0; i < n; i++) {
      color.toArray(tones, 3 * i)
      finish[4 * i] = Math.round(255 * metal)
      finish[4 * i + 1] = Math.round(255 * roughness)
    }
    g.setAttribute('color', new T.BufferAttribute(tones, 3))
    g.setAttribute('_surface', new T.BufferAttribute(finish, 4, true))
    pieces.push(g)
  }
  function oval(c, x, y, z, a, b, d, metal, roughness) {
    const g = new T.SphereGeometry(1, 14, 9)
    add(g.scale(a, b, d).translate(x, y, z), c, metal, roughness)
  }
  function pipe(c, a, b, radius, end = radius, metal = 0.08) {
    const p = new T.Vector3(...a)
    const v = new T.Vector3(...b).sub(p)
    p.addScaledVector(v, 0.5)
    const g = new T.CylinderGeometry(end, radius, v.length(), 10)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, v.normalize()))
    add(g.translate(p.x, p.y, p.z), c, metal, metal > 0.4 ? 0.32 : 0.65)
  }
  function pad(c, x, y, z, width, height, depth, slope = 0) {
    add(new T.BoxGeometry(width, height, depth).rotateZ(slope).translate(x, y, z), c)
  }
  function drape(c, from, to, radii) {
    const begin = new T.Vector3(...from)
    const axis = new T.Vector3(...to).sub(begin)
    const step = axis.length() / (radii.length - 1)
    const rings = radii.map((radius, i) => new T.Vector2(radius, step * i))
    const g = new T.LatheGeometry(rings, 10)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, axis.normalize()))
    add(g.translate(...from), c)
  }
  function wrap(c, x, profile, depth, rake) {
    const g = new T.LatheGeometry(
      profile.map(([h, r]) => new T.Vector2(r, h)),
      18,
    )
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      p.setX(i, p.getX(i) * depth + x + (p.getY(i) - profile[0][0]) * rake)
    }
    g.computeVertexNormals()
    add(g, c)
  }
  function finish(name) {
    const mesh = new T.Mesh(mergeGeometries(pieces.splice(0)), material)
    mesh.name = name
    mesh.receiveShadow = true
    return mesh
  }
  return { oval, pipe, pad, drape, wrap, add, finish }
}

function pilot(seat) {
  const { oval, pipe, pad, drape, wrap, add, finish } = tailor(seat.material)
  // Seat cushion top 2.574 m. The knees clear the forward binnacle and
  // the soles lie on the first step of the terraced deck.
  oval(lining, 2.431, 2.672, 0, 0.139, 0.108, 0.179)
  wrap(
    cloth,
    2.434,
    [
      [2.671, 0.149],
      [2.717, 0.171],
      [2.802, 0.155],
      [2.946, 0.174],
      [3.031, 0.199],
      [3.125, 0.208],
      [3.171, 0.149],
      [3.186, 0.096],
    ],
    0.678,
    0.101,
  )
  wrap(
    webbing,
    2.45,
    [
      [2.742, 0.17],
      [2.761, 0.173],
      [2.807, 0.166],
    ],
    0.718,
    0,
  )
  for (const s of both) {
    drape(
      lining,
      [2.434, 2.669, s * 0.092],
      [2.011, 2.647, s * 0.131],
      [0.095, 0.107, 0.101, 0.108, 0.098, 0.095, 0.086, 0.089, 0.079],
    )
    pad(webbing, 2.215, 2.66, s * 0.201, 0.149, 0.122, 0.038, 0.087)
    pad(cloth, 2.215, 2.697, s * 0.221, 0.144, 0.051, 0.016, 0.087)
    pipe(webbing, [2.153, 2.654, s * 0.12], [2.117, 2.652, s * 0.124], 0.096)
    oval(lining, 2.012, 2.641, s * 0.13, 0.092, 0.095, 0.089)
    oval(0x393532, 1.952, 2.623, s * 0.132, 0.057, 0.091, 0.084)
    drape(
      lining,
      [2.018, 2.633, s * 0.13],
      [1.84, 2.182, s * 0.151],
      [0.073, 0.083, 0.079, 0.088, 0.075, 0.082, 0.083, 0.071, 0.063],
    )
    pipe(webbing, [1.979, 2.537, s * 0.136], [1.963, 2.49, s * 0.139], 0.087, 0.093)
    pipe(cloth, [1.932, 2.409, s * 0.143], [1.921, 2.379, s * 0.144], 0.085, 0.083)
    pipe(rubber, [1.886, 2.297, s * 0.149], [1.805, 2.093, s * 0.151], 0.077, 0.069)
    oval(webbing, 1.75, 2.078, s * 0.149, 0.142, 0.062, 0.073)
    // Shoulder yoke, sleeve, elbow and cuff follow the original seat's armrest.
    oval(canvas, 2.464, 3.111, s * 0.196, 0.102, 0.094, 0.078)
    drape(
      cloth,
      [2.472, 3.119, s * 0.193],
      [2.57, 2.94, s * 0.276],
      [0.072, 0.086, 0.081, 0.064, 0.071, 0.059, 0.061],
    )
    pipe(lining, [2.495, 3.076, s * 0.215], [2.515, 3.043, s * 0.228], 0.084, 0.08)
    oval(webbing, 2.559, 2.948, s * 0.276, 0.068, 0.059, 0.064)
    drape(
      canvas,
      [2.553, 2.948, s * 0.277],
      [2.371, 2.996, s * 0.256],
      [0.06, 0.071, 0.061, 0.065, 0.052, 0.057, 0.048],
    )
    pipe(rubber, [2.408, 2.986, s * 0.26], [2.355, 3.006, s * 0.255], 0.055, 0.05)
    oval(webbing, 2.324, 3.008, s * 0.253, 0.061, 0.057, 0.048)
    for (let i = 0; i < 3; i++)
      pipe(rubber, [2.285, 2.98 + i * 0.021, s * 0.275], [2.299, 2.986 + i * 0.021, s * 0.221], 0.013)
    // The lap and shoulder straps pass over the jacket into the waist buckle.
    pipe(webbing, [2.375, 3.163, s * 0.131], [2.331, 3.02, s * 0.114], 0.033)
    pipe(webbing, [2.331, 3.02, s * 0.114], [2.325, 2.783, s * 0.044], 0.026)
    pad(brass, 2.307, 2.958, s * 0.095, 0.028, 0.048, 0.062)
  }
  pad(rubber, 2.31, 2.782, 0, 0.041, 0.071, 0.091)
  wrap(
    rubber,
    2.456,
    [
      [3.136, 0.13],
      [3.179, 0.143],
      [3.251, 0.101],
    ],
    1.08,
    0,
  )
  wrap(
    canvas,
    2.451,
    [
      [3.151, 0.142],
      [3.191, 0.162],
      [3.24, 0.148],
    ],
    1.09,
    0,
  )
  const line = new T.CatmullRomCurve3([
    new T.Vector3(2.253, 3.299, 0),
    new T.Vector3(2.197, 3.17, 0.029),
    new T.Vector3(2.222, 3.066, 0.056),
    new T.Vector3(2.35, 3.021, 0.068),
  ])
  add(new T.TubeGeometry(line, 14, 0.019, 7), rubber)
  const body = finish('Flight crew · suit')

  // Sand hood, dark eye seal, amber mirrored faceplate and a chin respirator.
  wrap(
    shell,
    2.424,
    [
      [3.213, 0.1],
      [3.255, 0.139],
      [3.352, 0.155],
      [3.413, 0.158],
      [3.463, 0.142],
      [3.509, 0.106],
      [3.535, 0.057],
      [3.542, 0],
    ],
    1.11,
    0.054,
  )
  oval(rubber, 2.332, 3.387, 0, 0.139, 0.096, 0.161)
  oval(0x925628, 2.313, 3.394, 0, 0.137, 0.073, 0.154, 0.86, 0.16)
  oval(webbing, 2.268, 3.29, 0, 0.084, 0.077, 0.106)
  pipe(rubber, [2.241, 3.292, 0], [2.177, 3.293, 0], 0.064, 0.047)
  pipe(brass, [2.186, 3.293, 0], [2.175, 3.293, 0], 0.051, 0.045, 0.62)
  pipe(rubber, [2.177, 3.293, 0], [2.17, 3.293, 0], 0.038, 0.036)
  for (const s of both) {
    pipe(lining, [2.428, 3.36, s * 0.118], [2.428, 3.36, s * 0.17], 0.081, 0.071)
    pipe(canvas, [2.428, 3.36, s * 0.164], [2.428, 3.36, s * 0.179], 0.062, 0.057)
    pipe(rubber, [2.428, 3.36, s * 0.178], [2.428, 3.36, s * 0.186], 0.031, 0.029)
    pipe(brass, [2.403, 3.35, s * 0.159], [2.285, 3.282, s * 0.09], 0.016, 0.014, 0.7)
  }
  const head = finish('Flight crew · helmet')
  head.geometry.translate(-neck.x, -neck.y, -neck.z)
  head.position.copy(neck)
  body.add(head)
  body.visible = false
  seat.parent.add(body)
  return { body, head }
}

export function createCrew(ship) {
  let crew
  return (state, inside) => {
    if (state.mode !== 'show' || inside || state.explode > 0) {
      if (crew) crew.body.visible = false
      return
    }
    if (!crew) {
      let seat
      ship.traverse((o) => {
        if (o.userData.name === 'Crew cradle • 01') seat = o
      })
      crew = pilot(seat)
    }
    const { body, head } = crew
    body.visible = true
    const { t = 0, roll = 0, pitch = 0 } = state
    const turn = state.controls?.turn || 0
    const check = 1 - T.MathUtils.smoothstep(t, 3.05, 5.7)
    head.rotation.set(
      T.MathUtils.clamp(-0.16 * roll, -0.13, 0.13),
      T.MathUtils.clamp(0.19 * roll + 0.1 * turn + 0.016 * Math.sin(t * 0.73), -0.26, 0.26),
      0.025 + check * 0.108 - pitch * 0.103 + 0.012 * Math.sin(t * 1.33),
      'YZX',
    )
  }
}
