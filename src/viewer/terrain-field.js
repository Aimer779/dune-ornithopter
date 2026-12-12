// Flight terrain in metres. Positive Y is up, and the grid runs in increasing Z.
const CELLS = 1152,
  ROW = CELLS + 1,
  STEP = 8,
  RANGE = (STEP * CELLS) / 2
export const PAD = 34.5
export const sat = (x) => Math.max(0, Math.min(1, x))
export function smooth(a, b, x) {
  const t = sat((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export function random(seed) {
  let n = seed
  return () => (n = (Math.imul(1664525, n) + 1013904223) >>> 0) / 4294967296
}

// Seeded period-256 value noise. Used during setup only.
function noiseSource() {
  const rnd = random(993781)
  const table = Float32Array.from({ length: 65536 }, () => rnd() * 2 - 1)
  return (x, z) => {
    const ix = Math.floor(x),
      iz = Math.floor(z)
    let u = x - ix,
      v = z - iz
    u = u * u * (3 - 2 * u)
    v = v * v * (3 - 2 * v)
    const a = ix & 255,
      b = (ix + 1) & 255,
      c = (iz & 255) << 8,
      d = ((iz + 1) & 255) << 8
    return (
      (table[c + a] * (1 - u) + table[c + b] * u) * (1 - v) + (table[d + a] * (1 - u) + table[d + b] * u) * v
    )
  }
}

/**
 * Build one deterministic field for flight and rendering. All samples share the
 * same row-major elevations. Light stores encoded normal X/Z, sun visibility
 * and exposed rock. Treat both arrays as read-only after generation.
 */
export function createTerrainField() {
  const noise = noiseSource()
  const elevations = new Float32Array(ROW * ROW)
  const light = new Uint8Array(ROW * ROW * 4)
  const rnd = random(972046)
  const phase = 32768 / (2 * Math.PI)
  const wave = Float32Array.from({ length: 32768 }, (_, i) => Math.sin(i / phase))
  const sin = (a) => wave[Math.round(a * phase) & 32767]
  // Slip faces slope away from the sun. Transverse warping breaks up the crests.
  for (let j = 0; j < ROW; j++) {
    const z = j * STEP - RANGE
    for (let i = 0; i < ROW; i++) {
      const x = i * STEP - RANGE
      const a = x * 0.557 - z * 0.831,
        b = x * 0.831 + z * 0.557
      const broad = noise(x * 0.00128, z * 0.00128)
      const warp = noise(x * 0.0037 + 41, z * 0.0037 + 85)
      const lee = noise(a * 0.0062 + 100, b * 0.0046 + 191)
      // Vary the wind direction and sand supply. Smooth rounded ridges
      // retain their silhouettes as the terrain LOD decimates downwind.
      const gust = sin(0.0146 * b + 0.0039 * a + 1.7 * broad)
      const wind = 0.0257 * a + 1.78 * warp + 1.03 * lee + 1.21 * gust + 2.26 * sin(0.0036 * a + 0.0022 * b)
      const q = 0.5 + 0.5 * sin(wind - 0.255 * sin(wind + 1.100796))
      const face = q * q * (2 - q)
      const crossing = 0.5 + 0.5 * sin(0.0321 * a - 0.0205 * b + 1.64 * lee + 0.82 * gust)
      const supply = smooth(-0.87, 0.59, 0.76 * lee - 0.45 * warp + 0.7 * gust)
      const drifts = sin(0.062 * a + 0.018 * b + 2.17 * warp - 0.74 * gust)
      const dunes = face * (10 + 18 * supply) + crossing * crossing * (14 - 6 * supply) + 1.43 * drifts
      const blend = smooth(48, 158, Math.sqrt(x * x + z * z))
      let h = dunes + 21 * broad + 5 * warp + 0.44 * noise(x * 0.014, z * 0.014) - 18
      h *= 1 + 0.445 * smooth(220, 1600, Math.max(Math.abs(x), Math.abs(z)))
      elevations[j * ROW + i] = -0.43 + blend * h
    }
  }

  // Wind-cut sedimentary mesas. A broad apron of talus supports steeper ledges.
  function mesa(cx, cz, rx, rz, rise, heading) {
    const s = Math.sin(heading),
      c = Math.cos(heading)
    const wx = 1.63 * (Math.abs(c * rx) + Math.abs(s * rz))
    const wz = 1.63 * (Math.abs(s * rx) + Math.abs(c * rz))
    const x0 = Math.max(0, Math.floor((cx + RANGE - wx) / STEP))
    const x1 = Math.min(CELLS, Math.ceil((cx + RANGE + wx) / STEP))
    const z0 = Math.max(0, Math.floor((cz + RANGE - wz) / STEP))
    const z1 = Math.min(CELLS, Math.ceil((cz + RANGE + wz) / STEP))
    for (let j = z0; j <= z1; j++) {
      const z = j * STEP - RANGE
      for (let i = x0; i <= x1; i++) {
        const x = i * STEP - RANGE
        const dx = x - cx,
          dz = z - cz
        const nx = (dx * c + dz * s) / rx,
          nz = (dx * s - dz * c) / rz
        const dist = nx * nx * nx * nx + nz * nz * nz * nz
        if (dist > 6.8) continue
        const n0 = noise(0.009 * x + 0.25, 0.012 * z)
        const n1 = noise(0.023 * x, 0.021 * z + 48)
        const n2 = noise(0.066 * x, 0.066 * z)
        const margin = 1 - Math.sqrt(Math.sqrt(dist)) + 0.194 * n0 + 0.148 * n1 + 0.067 * n2
        if (margin < -0.395) continue
        const talus = smooth(-0.395, 0.17, margin)
        const ledges =
          0.416 * smooth(-0.013, 0.109, margin) +
          0.162 * smooth(0.181, 0.211, margin) +
          0.13 * smooth(0.294, 0.402, margin)
        const height = (0.292 * talus + ledges) * rise * (0.91 + 0.113 * n0 + 0.064 * n1 + 0.039 * n2)
        const id = j * ROW + i
        const street =
          x > 0 || Math.abs(z) > 208 ? 1 : 1 - (1 - smooth(75, 208, Math.abs(z))) * (1 - smooth(-250, 0, x))
        const value = height * street - 6 + talus * (11.4 * n1 + 3.9 * n2)
        const mask = smooth(0, 0.21, margin + 0.147) * street
        const blend = talus * street
        elevations[id] += blend * Math.max(0, value - elevations[id])
        light[id * 4 + 3] = Math.max(light[id * 4 + 3], Math.round(255 * mask))
      }
    }
  }

  for (let i = 0; i < 117; i++) {
    const x = (rnd() - 0.5) * 7980,
      z = (rnd() - 0.5) * 7980,
      d = Math.hypot(x, z)
    if (d < 1280 || (x < 0 && x > -2820 && Math.abs(z) < 820)) continue
    const wide = rnd()
    mesa(x, z, 175 + 277 * wide, 105 + 141 * rnd(), 74 + 182 * wide, rnd() * Math.PI)
  }
  for (let i = 0; i < 46; i++) {
    const a = (i * 2 * Math.PI) / 46,
      r = 3490 + 480 * rnd()
    mesa(Math.sin(a) * r, Math.cos(a) * r, 388 + 261 * rnd(), 227 + 180 * rnd(), 188 + 225 * rnd(), -a)
  }
  for (const p of [
    // Start: tiers and broken pinnacles framing a broad view to the horizon.
    [542, -153, 217, 94, 76, -0.27],
    [685, -276, 269, 153, 105, 0.09],
    [271, -194, 62, 47, 33, -0.05],
    [645, -1090, 266, 249, 156, 0.8],
    [23, -825, 247, 105, 128, -0.51],
    [122, -671, 131, 86, 59, -0.21],
    [725, 614, 317, 148, 102, 0.98],
    [-59, 580, 221, 109, 79, 0.67],
    [-167, 493, 104, 65, 44, 0.7],
    [-549, 848, 264, 147, 118, -0.49],
    [-982, -896, 349, 147, 167, 1.35],
    // North passage. Here, separate ledges overlap to leave a navigable gorge.
    [-654, -333, 257, 167, 114, 0.18],
    [-749, -242, 66, 78, 81, 0.24],
    [-1184, -491, 392, 184, 171, -0.61],
    [-1033, 375, 311, 226, 151, 0.24],
    [-886, 202, 141, 68, 82, 0.52],
    [-1432, 521, 258, 218, 202, 0.57],
    [-1643, 581, 209, 152, 109, -0.31],
    [-1634, -347, 294, 221, 146, 0.2],
    [-1658, -157, 83, 66, 73, 0.04],
    [-1976, 284, 302, 179, 137, -0.27],
    [-2503, -566, 187, 272, 135, 0.14],
    [-2667, 312, 266, 217, 161, 0.75],
    [-2991, -91, 123, 67, 86, -0.51],
  ])
    mesa(...p)

  for (let i = 0; i < ROW; i++) {
    const lip = 87 * smooth(2370, 3790, RANGE - i * STEP)
    if (lip > 0)
      for (let j = 0; j < ROW; j++) {
        elevations[j * ROW + i] += lip * (1 - smooth(69, 206, Math.abs(j * STEP - RANGE)))
      }
  }
  // A naturally level clearing in the north passage. Flatten the sampled grid
  // before baking normals, so the landing solver and visible sand stay aligned.
  for (let j = CELLS / 2 - 18; j <= CELLS / 2 + 18; j++) {
    const dz = Math.max(0, Math.abs(j * STEP - RANGE) - 26)
    const centre = (RANGE - 1156) / STEP
    for (let i = Math.floor(centre) - 18; i <= Math.ceil(centre) + 18; i++) {
      const dx = Math.max(0, Math.abs((i - centre) * STEP) - 26)
      const edge = smooth(17, 114, Math.hypot(dx, dz))
      elevations[j * ROW + i] *= edge
      light[4 * (j * ROW + i) + 3] *= edge
    }
  }
  // Bake sunlight occlusion by walking toward -Z, propagating the sun horizon
  // between adjacent rows. The small penumbra compensates for the 8 m samples.
  const shadow = new Float32Array(ROW)
  shadow.fill(-500)
  for (let j = 0; j < ROW; j++) {
    for (let i = 0; i < ROW; i++) {
      const k = j * ROW + i,
        h = elevations[k]
      const x = (elevations[k - (i > 0 ? 1 : 0)] - elevations[k + (i < CELLS ? 1 : 0)]) / (2 * STEP)
      const z = (elevations[k - (j > 0 ? ROW : 0)] - elevations[k + (j < CELLS ? ROW : 0)]) / (2 * STEP)
      const inv = 1 / Math.sqrt(1 + x * x + z * z)
      const horizon = 0.35 * shadow[i] + 0.65 * shadow[Math.min(i + 1, CELLS)] - 0.435 * STEP
      shadow[i] = Math.max(horizon, h)
      light[4 * k] = Math.round(127.5 * (1 + x * inv))
      light[4 * k + 1] = Math.round(127.5 * (1 + z * inv))
      light[4 * k + 2] = Math.round(255 * (1 - smooth(-0.26, 2.2, horizon - h)))
    }
  }

  // The visible grid uses the same diagonal as this interpolation. This keeps
  // the skids aligned with steep approaches and the flush deck edge.
  function height(x, z) {
    if (x * x + z * z < PAD * PAD) return 0
    const tx = Math.min(CELLS - 0.001, Math.max(0, (x + RANGE) / STEP))
    const tz = Math.min(CELLS - 0.001, Math.max(0, (z + RANGE) / STEP))
    const i = tx | 0,
      j = tz | 0,
      u = tx - i,
      v = tz - j,
      k = j * ROW + i
    return u + v <= 1
      ? (1 - u - v) * elevations[k] + u * elevations[k + 1] + v * elevations[k + ROW]
      : (u + v - 1) * elevations[k + ROW + 1] + (1 - u) * elevations[k + ROW] + (1 - v) * elevations[k + 1]
  }

  // The outer cells bound every triangle touched by a horizontal footprint
  // up to eight metres either side, regardless of heading or interpolation.
  // Flight lookahead alone uses this bound. Landing uses the exact mesh height.
  function crest(x, z) {
    const i = Math.min(CELLS - 2, Math.max(1, Math.floor((x + RANGE) / STEP)))
    const j = Math.min(CELLS - 2, Math.max(1, Math.floor((z + RANGE) / STEP)))
    let peak = -Infinity
    for (let k = (j - 1) * ROW + i - 1, end = k + 4 * ROW; k < end; k += ROW)
      peak = Math.max(peak, elevations[k], elevations[k + 1], elevations[k + 2], elevations[k + 3])
    if (x * x + z * z < (PAD + 12) ** 2) peak = Math.max(0, peak)
    return peak
  }

  return { height, crest, limit: 3500, width: ROW, step: STEP, elevations, light, noise }
}
