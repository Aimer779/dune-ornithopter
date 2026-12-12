import * as T from 'three'

const tau = Math.PI * 2
const up = new T.Vector3(0, 1, 0)
const across = new T.Vector3(0, 0, 1)
const leather = 0x4b392b,
  palmHide = 0x5d4734,
  reinforcement = 0x322a23,
  seal = 0x201e1a,
  canvas = 0x887052,
  piping = 0x765b3d,
  thread = 0xb39266,
  hardware = 0x79674d

function hide() {
  // Fine pebbling fixed to the glove, with a mip chain for narrower viewports.
  const rgba = new Uint8Array(256 * 256 * 4)
  let seed = 41783
  for (let i = 0; i < rgba.length; i += 4) {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    const v = 232 - (seed >>> 26) - ((seed & 31) === 0 ? 54 : 0)
    rgba[i] = rgba[i + 1] = rgba[i + 2] = v
    rgba[i + 3] = 255
  }
  const map = new T.DataTexture(rgba, 256, 256)
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.needsUpdate = true
  return new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.66,
    metalness: 0.055,
    map,
    bumpMap: map,
    bumpScale: 0.00052,
    envMapIntensity: 0.34,
  })
}

// Millimetres in the stick's inclined frame. +X faces the pilot, +Z is
// outboard on the left hand. The second hand mirrors the same fitted mesh.
function glove() {
  const vertices = [],
    colors = [],
    uvs = [],
    triangles = []
  const tint = new T.Color()
  function point(p, color, brightness = 1) {
    const i = vertices.length / 3
    vertices.push(p.x * 0.001, p.y * 0.001, p.z * 0.001)
    tint.setHex(color).multiplyScalar(brightness)
    colors.push(tint.r, tint.g, tint.b)
    // Project the grain across the exposed back of the hand and sleeve.
    uvs.push(0.0046 * (0.64 * p.x + 0.77 * p.z), 0.0046 * (p.y - 0.22 * p.x + 0.18 * p.z))
    return i
  }
  function connect(a, b, closed) {
    for (let j = 0; j < a.length - (closed ? 0 : 1); j++) {
      const k = (j + 1) % a.length
      triangles.push(a[j], a[k], b[j], b[j], a[k], b[k])
    }
  }

  // Elliptical sections follow a bent centreline. A common transverse
  // reference preserves the direction of the grain, pads and sewn seams.
  function tube(color, sections, ref = across, sides = 16, wrinkles = 0) {
    const centers = sections.map(([x, y, z]) => new T.Vector3(x, y, z))
    const rings = []
    let prev
    for (let i = 0; i < sections.length; i++) {
      const [, , , a, b = a] = sections[i]
      const center = centers[i]
      const tangent = new T.Vector3()
        .subVectors(centers[Math.min(i + 1, centers.length - 1)], centers[Math.max(0, i - 1)])
        .normalize()
      const u = ref.clone().addScaledVector(tangent, -ref.dot(tangent)).normalize()
      const v = new T.Vector3().crossVectors(tangent, u)
      const ring = [],
        ids = []
      for (let j = 0; j < sides; j++) {
        const angle = (j * tau) / sides
        const ripple = Math.sin(3 * angle + i * 0.8) + 0.42 * Math.cos(5 * angle - i)
        const fold = 1 + wrinkles * ripple
        const p = center
          .clone()
          .addScaledVector(u, a * Math.cos(angle) * fold)
          .addScaledVector(v, b * Math.sin(angle) * fold)
        ids.push(point(p, color, 1 + wrinkles * ripple))
        ring.push(p)
      }
      if (i) connect(prev, ids, true)
      if (i === 0 || i === sections.length - 1) {
        const c = point(center, color)
        for (let j = 0; j < sides; j++) {
          const k = (j + 1) % sides
          if (i === 0) triangles.push(c, ids[k], ids[j])
          else triangles.push(c, ids[j], ids[k])
        }
      }
      rings.push({ center, ring })
      prev = ids
    }
    return rings
  }
  function surface(rings, row, col, rise) {
    const { center, ring } = rings[row]
    const p = ring[(col + ring.length) % ring.length]
    return p.clone().addScaledVector(new T.Vector3().subVectors(p, center).normalize(), rise)
  }
  function patch(rings, from, to, lo, hi, color, rise = 1.45) {
    let prev
    for (let row = from; row <= to; row++) {
      const ids = []
      for (let col = lo; col <= hi; col++) {
        const edge = col === lo || col === hi || row === from || row === to
        ids.push(point(surface(rings, row, col, edge ? 0.55 : rise), color, edge ? 0.81 : 1))
      }
      if (prev) connect(prev, ids, false)
      prev = ids
    }
  }
  function seam(rings, from, to, col, offset = 1.4) {
    const path = []
    for (let row = from; row <= to; row++) path.push(surface(rings, row, col, offset))
    const curve = new T.CatmullRomCurve3(path)
    const steps = Math.ceil(curve.getLength() / 4.2)
    const axis = Math.abs(curve.getTangent(0).dot(across)) < 0.8 ? across : up
    for (let i = 0; i < steps; i++) {
      const a = curve.getPointAt((i + 0.12) / steps)
      const b = curve.getPointAt((i + 0.77) / steps)
      tube(
        thread,
        [
          [...a, 0.46],
          [...b, 0.46],
        ],
        axis,
        4,
      )
    }
  }

  // The rubber section has a 34 mm radius. Each finger curls from its
  // outside knuckle around the front to the inboard face, beneath the cap.
  const fingers = [
    [195, 13.1, -8, 155],
    [169, 13.2, -4, 162],
    [144, 12.3, -1, 151],
    [121, 10.8, 2, 136],
  ]
  for (const [height, width, drop, arc] of fingers) {
    const sections = []
    const widths = [0.98, 1.02, 1.06, 1, 0.95, 1.04, 1, 0.99, 0.94, 1, 0.99, 1, 0.96, 0.77, 0.36]
    for (let j = 0; j < widths.length; j++) {
      const f = j / (widths.length - 1)
      const a = T.MathUtils.degToRad(-15 + f * (15 + arc))
      const r = 33 + width * 0.88
      sections.push([
        -r * Math.sin(a),
        height + drop * f,
        r * Math.cos(a),
        width * widths[j],
        width * widths[j] * 1.07,
      ])
    }
    const finger = tube(leather, sections, up, 12)
    patch(finger, 1, 5, 5, 12, palmHide)
    patch(finger, 9, 13, 4, 12, reinforcement)
  }

  const palm = tube(
    palmHide,
    [
      [111, 102, 22, 35, 30],
      [96, 116, 22, 37, 32],
      [82, 132, 22, 40, 35],
      [69, 144, 23, 42, 40],
      [54, 154, 26, 41, 45],
      [40, 162, 31, 35, 47],
      [25, 166, 36, 28, 51],
      [11, 165, 41, 20, 47],
      [1, 163, 43, 13, 40],
    ],
    across,
    20,
    0.04,
  )
  patch(palm, 1, 7, -2, 5, leather, 2.4)
  seam(palm, 2, 7, 5)
  patch(palm, 3, 7, 6, 10, reinforcement, 2.1)

  // Thumb saddle and flexion creases sit behind the hat switch; both
  // the amber and red top buttons remain exposed from the design eye.
  const thumb = tube(
    leather,
    [
      [93, 133, 11, 20, 19],
      [84, 148, -2, 25, 22],
      [76, 164, -13, 25, 22],
      [68, 178, -20, 21, 20],
      [65, 189, -25, 17, 18],
      [66, 196, -28, 15.5, 15],
      [68, 203, -31, 16, 16],
      [70, 209, -34, 14.6, 14.2],
      [71, 214, -35, 16.4, 16.6],
      [71, 219, -35, 14.9, 14.8],
      [70, 224, -34, 14.3, 14.4],
      [66, 232, -31, 14.4, 14.6],
      [61, 241, -28, 12.8, 12.6],
      [58, 247, -27, 9, 9],
      [56, 250, -26, 4, 4],
    ],
    across,
    16,
    0.022,
  )
  patch(thumb, 1, 5, 2, 9, palmHide, 2.1)
  patch(thumb, 6, 9, 2, 7, leather, 1.2)
  patch(thumb, 10, 13, 2, 8, reinforcement, 1.6)
  seam(thumb, 2, 12, 7, 1.85)

  // A compressed canvas sleeve runs behind the camera crop. Its radius
  // grows towards the forearm; the gathered folds sit under the wrist seal.
  const sleeve = tube(
    canvas,
    [
      [122, 89, 18, 39, 32],
      [139, 78, 15, 43, 39],
      [149, 71, 14, 48, 43],
      [155, 67, 13, 51, 44],
      [163, 61, 12, 49, 41],
      [171, 56, 11, 54, 47],
      [179, 51, 10, 51, 42],
      [188, 45, 9, 55, 49],
      [202, 34, 7, 53, 47],
      [216, 24, 4, 60, 52],
      [230, 14, 2, 56, 47],
      [254, -6, -1, 63, 53],
      [282, -27, -6, 65, 54],
      [343, -82, -17, 70, 59],
      [430, -169, -36, 72, 63],
    ],
    across,
    20,
    0.058,
  )
  patch(sleeve, 2, 13, 9, 13, piping, 1.7)
  seam(sleeve, 4, 10, 13)
  const cuff = tube(
    reinforcement,
    [
      [84, 127, 22, 38, 33],
      [90, 122, 22, 41, 36],
      [96, 116, 22, 43, 38],
      [102, 110, 21, 41, 36],
      [111, 102, 20, 42, 37],
      [121, 94, 19, 44, 39],
      [130, 87, 17, 45, 41],
      [137, 82, 16, 47, 43],
      [143, 78, 15, 48, 43],
      [149, 74, 14, 45, 40],
    ],
    across,
    20,
    0.02,
  )
  patch(cuff, 2, 7, 0, 20, seal, 2.8)
  patch(cuff, 2, 7, 10, 17, leather, 4.1)
  seam(cuff, 2, 7, 16, 4.2)
  // Raised welt and a compact metal keeper on the wrist strap.
  for (const [row, color, radius, height] of [
    [1, piping, 1.3, 0.9],
    [8, leather, 1.6, 1],
    [5, hardware, 1.5, 4.6],
  ]) {
    const pts = []
    const a = row === 5 ? 11 : 0
    const b = row === 5 ? 16 : 20
    for (let k = a; k <= b; k++) pts.push([...surface(cuff, row, k, height), radius])
    tube(color, pts, new T.Vector3(0.78, -0.62, 0), 6)
  }
  const geometry = new T.BufferGeometry()
  geometry.setIndex(triangles)
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geometry.computeVertexNormals()
  geometry.rotateZ(Math.atan(0.271))
  geometry.computeBoundingSphere()
  return geometry
}

// Call with the exterior/interior state after the instruments have been
// assembled. Hidden for normal play; each grip carries its own gloved hand.
export function fitGauntlets(grips) {
  let hands
  return (visible) => {
    if (visible && !hands) {
      const geometry = glove()
      const material = hide()
      hands = grips.map((grip, i) => {
        const hand = new T.Mesh(geometry, material)
        hand.name = i === 0 ? 'Pilot · right glove' : 'Pilot · left glove'
        hand.scale.z = i === 0 ? -1 : 1
        hand.receiveShadow = true
        grip.add(hand)
        return hand
      })
    }
    if (hands) for (const hand of hands) hand.visible = visible
  }
}
