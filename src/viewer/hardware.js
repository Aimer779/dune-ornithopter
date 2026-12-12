import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Linear RGB, metalness and roughness, in the same units as the packed aircraft.
const iron = [0.047, 0.05, 0.049, 0.74, 0.38]
const seal = [0.011, 0.013, 0.014, 0.18, 0.64]
const titanium = [0.188, 0.174, 0.143, 0.8, 0.31]
const polished = [0.366, 0.351, 0.312, 0.91, 0.25]
const bronze = [0.296, 0.135, 0.042, 0.85, 0.36]
const X = new T.Vector3(1, 0, 0)
const Y = new T.Vector3(0, 1, 0)
const Z = new T.Vector3(0, 0, 1)

// Each lathe profile gives axial distance, radius and the finish of the
// following ring. Shared normals around each ring, sharp bevels across it.
function fittings() {
  const vertices = [],
    normals = [],
    colors = [],
    surfaces = [],
    indices = []
  const u = new T.Vector3(),
    v = new T.Vector3(),
    n = new T.Vector3()
  function turn(center, axis, profile, steps) {
    u.crossVectors(axis, Math.abs(axis.x) < 0.9 ? X : Y).normalize()
    v.crossVectors(axis, u)
    for (let i = 1; i < profile.length; i++) {
      const [a, r, material] = profile[i - 1]
      const [b, s] = profile[i]
      const [red, green, blue, metal, roughness] = material
      const first = vertices.length / 3
      for (let j = 0; j < steps; j++) {
        const theta = (j * Math.PI * 2) / steps
        n.copy(u).multiplyScalar(Math.cos(theta)).addScaledVector(v, Math.sin(theta))
        vertices.push(
          center.x + a * axis.x + r * n.x,
          center.y + a * axis.y + r * n.y,
          center.z + a * axis.z + r * n.z,
          center.x + b * axis.x + s * n.x,
          center.y + b * axis.y + s * n.y,
          center.z + b * axis.z + s * n.z,
        )
        n.multiplyScalar(b - a)
          .addScaledVector(axis, r - s)
          .normalize()
        normals.push(n.x, n.y, n.z, n.x, n.y, n.z)
        colors.push(red, green, blue, red, green, blue)
        for (let k = 0; k < 2; k++) surfaces.push(Math.round(metal * 255), Math.round(roughness * 255), 0, 0)
        const here = first + j * 2
        const next = j + 1 < steps ? here + 2 : first
        indices.push(here, next, here + 1, here + 1, next, next + 1)
      }
    }
  }
  function merge(original) {
    const g = new T.BufferGeometry()
    g.setIndex(indices)
    g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    g.setAttribute('_surface', new T.Uint8BufferAttribute(surfaces, 4, true))
    const combined = mergeGeometries([original, g])
    combined.computeBoundingBox()
    combined.computeBoundingSphere()
    return combined
  }
  return { turn, merge }
}

function shoulder(turn, pivot, name, socket, detail) {
  const upper = name[1] === 'U'
  const aft = name[2] === '2'
  const sign = Math.sign(pivot.z)
  const axis = new T.Vector3(0, upper ? 0.64 : -0.118, sign * (upper ? 0.768 : 0.993)).normalize()
  const center = new T.Vector3(
    pivot.x,
    upper ? 4.704 : 3.162,
    sign * ((upper ? 0.78 : 1.259) - (aft ? 0.095 : 0)),
  )
  const radius = upper ? 0.639 : 0.802
  if (socket) {
    // Concentric lip and shaft seal exposed when the oscillator separates.
    turn(
      center,
      axis,
      [
        [0.178, radius * 0.73, iron],
        [0.219, radius * 0.73, titanium],
        [0.232, radius * 0.7, iron],
        [0.232, radius * 0.63, seal],
        [0.216, radius * 0.61, polished],
        [0.216, radius * 0.53, titanium],
        [0.25, radius * 0.49, iron],
        [0.25, radius * 0.37, bronze],
        [0.235, radius * 0.35, seal],
        [0.177, radius * 0.35],
      ],
      32,
    )
    return
  }

  // Both tiers retain the outer seal. It surrounds the existing spindle,
  // whose axis is different for each of the eight shoulder positions.
  const joint = center.addScaledVector(axis, 0.31)
  const direction = pivot.clone().sub(joint).normalize()
  const end = pivot.clone().addScaledVector(direction, -0.325)
  turn(
    end,
    direction,
    [
      [0.032, 0.297, titanium],
      [0.05, 0.284, iron],
      [0.05, 0.244, bronze],
      [0.065, 0.235, seal],
      [0.065, 0.184],
    ],
    detail ? 28 : 16,
  )
  if (!detail) return
  const collar = joint.addScaledVector(direction, 0.213).lerp(end, 0.67)
  const r = radius * 0.711 * 0.33 + 0.287 * 0.67 + 0.023
  turn(
    collar,
    direction,
    [
      [-0.038, r - 0.015, iron],
      [-0.031, r + 0.013, titanium],
      [-0.023, r + 0.014, iron],
      [0.009, r + 0.002, titanium],
      [0.018, r, iron],
      [0.032, r - 0.048],
    ],
    32,
  )
  for (const side of [-1, 1]) {
    const pin = Y.clone().multiplyScalar(side)
    turn(
      pivot,
      pin,
      [
        [0.192, 0.149, iron],
        [0.2, 0.158, titanium],
        [0.216, 0.158, polished],
        [0.222, 0.145, iron],
        [0.222, 0.106, bronze],
        [0.216, 0.097],
      ],
      20,
    )
  }
}

function driveCoupler(turn, detail) {
  const origin = new T.Vector3()
  // This insert belongs to the moving fork, not the fixed shoulder bell.
  turn(
    origin,
    X,
    [
      [0.14, 0.109, iron],
      [0.157, 0.126, titanium],
      [0.19, 0.126, bronze],
      [0.197, 0.12, iron],
      [0.259, 0.12, polished],
      [0.269, 0.137, titanium],
      [0.309, 0.137],
    ],
    detail ? 20 : 10,
  )
  if (detail) {
    for (const start of [0.202, 0.222, 0.242])
      turn(
        origin,
        X,
        [
          [start, 0.119, seal],
          [start + 0.004, 0.132, iron],
          [start + 0.012, 0.132, seal],
          [start + 0.016, 0.119],
        ],
        16,
      )
  }
}

function legClamps(turn, front) {
  const length = front ? 4.764 : 2.524
  const size = front ? 1 : 0.678
  for (const side of [-1, 1]) {
    const a = new T.Vector3(-0.81 * length, -0.049 * size, side * 0.193 * size)
    const b = new T.Vector3(-0.257 * length, -0.088 * size, side * 0.217 * size)
    const axis = b.clone().sub(a).normalize()
    const center = a.lerp(b, 0.46)
    turn(
      center,
      axis,
      [
        [-0.086 * size, 0.044 * size, polished],
        [-0.062 * size, 0.059 * size, bronze],
        [-0.034 * size, 0.059 * size, iron],
        [-0.016 * size, 0.069 * size, titanium],
        [0.004 * size, 0.069 * size],
      ],
      12,
    )
    const pin = new T.Vector3(-0.225 * length, 0, 0.247 * side * size)
    turn(
      pin,
      Z.clone().multiplyScalar(side),
      [
        [0, 0.139 * size, iron],
        [0.01, 0.139 * size, titanium],
        [0.021, 0.132 * size, bronze],
        [0.021, 0.113 * size],
      ],
      16,
    )
  }
}

// The source skin spans the entire 14 m straight section in a single strip,
// while its nine inset panels already have independent edges. Split those
// long triangles at the panel boundaries so both follow the same flex curve.
function divideSkin(original) {
  const { position } = original.attributes
  const edges = original.index.array
  const stations = []
  const start = 6.806
  const end = original.boundingBox.max.x - 2.57
  for (let j = 1; j < 9; j++) stations.push(start + ((end - start) * j) / 9)
  const values = Object.entries(original.attributes).map(([name, attribute]) => ({
    name,
    attribute,
    data: Array.from(attribute.array),
  }))
  const indices = []
  let vertex = position.count
  function cut(a, b, x) {
    const t = (x - position.getX(a)) / (position.getX(b) - position.getX(a))
    for (const { attribute, data } of values) {
      const { itemSize, array } = attribute
      for (let k = 0; k < itemSize; k++) {
        const u = array[a * itemSize + k]
        const v = array[b * itemSize + k]
        data.push(u + t * (v - u))
      }
    }
    return vertex++
  }
  for (let i = 0; i < edges.length; i += 3) {
    let a = edges[i],
      b = edges[i + 1],
      c = edges[i + 2]
    const ax = position.getX(a),
      bx = position.getX(b),
      cx = position.getX(c)
    if (Math.min(ax, bx, cx) >= stations[0] || Math.max(ax, bx, cx) <= stations.at(-1)) {
      indices.push(a, b, c)
      continue
    }
    // Rotate the index triplet so a is the lone vertex at one end.
    const left = (x) => x < stations[0]
    if (left(ax) === left(bx)) [a, b, c] = [c, a, b]
    else if (left(ax) === left(cx)) [a, b, c] = [b, c, a]
    const forward = left(position.getX(a))
    let prevB = a,
      prevC = a
    for (let j = 0; j < stations.length; j++) {
      const x = forward ? stations[j] : stations[stations.length - j - 1]
      const nextB = cut(a, b, x)
      const nextC = cut(a, c, x)
      indices.push(prevB, nextB, nextC)
      if (j) indices.push(prevB, nextC, prevC)
      prevB = nextB
      prevC = nextC
    }
    indices.push(prevB, b, c, prevB, c, prevC)
  }
  const result = new T.BufferGeometry()
  result.setIndex(indices)
  for (const { name, attribute, data } of values) {
    const array = new attribute.array.constructor(data)
    result.setAttribute(name, new T.BufferAttribute(array, attribute.itemSize, attribute.normalized))
  }
  result.computeBoundingBox()
  result.computeBoundingSphere()
  return result
}

// Extend the named module itself, preserving articulation, shadows, wireframe,
// disassembly, and the original number of draw calls in both LODs.
export function createHardware(nodes) {
  const pivots = new Map()
  for (const [name, node] of nodes) {
    if (name.startsWith('10 • Sweep ')) pivots.set(name.slice(-3), node.position.clone())
  }
  return (name, original, detail) => {
    if (name.endsWith(' • composite skin')) return divideSkin(original)
    const bell = name.endsWith(' • nested bell and axle')
    const socket = detail && name.endsWith(' • socket plate')
    const fork = name.endsWith(' • laminated fork')
    const leg = detail && name.endsWith(' • boxed link')
    if (!bell && !socket && !fork && !leg) return original
    const { turn, merge } = fittings()
    if (bell || socket) shoulder(turn, pivots.get(name.slice(0, 3)), name, socket, detail)
    if (fork) driveCoupler(turn, detail)
    if (leg) legClamps(turn, name.startsWith('Fore'))
    return merge(original)
  }
}
