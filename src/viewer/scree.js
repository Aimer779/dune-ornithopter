import * as T from 'three'
import { random, smooth } from './terrain-field.js'

// Stones are grouped along local fall lines. Larger pieces collect at the
// feet of the cliffs and small shards get carried further out onto the sand.
function clusters(field) {
  const rnd = random(1047)
  const groups = [],
    { width, step, light } = field
  const half = (width - 1) / 2
  for (let z = -3700; z < 3700; z += 44) {
    for (let x = -3700; x < 3700; x += 44) {
      const canyon = x > -1800 && x < 800 && Math.abs(z) < 660
      const attempts = canyon ? 3 : 1
      for (let n = 0; n < attempts; n++) {
        const u = x + 44 * rnd(),
          v = z + 44 * rnd()
        const k = 4 * ((half + Math.round(v / step)) * width + half + Math.round(u / step))
        const dx = light[k] / 127.5 - 1,
          dz = light[k + 1] / 127.5 - 1
        const slope = Math.sqrt(dx * dx + dz * dz)
        if (slope > 0.401 || light[k + 3] > 32) continue
        const exposed = smooth(0.17, 0.34, slope)
        if (rnd() > 0.08 + exposed * 0.44) continue
        const span = 0.27 + rnd() * 0.59 + (0.39 + 0.89 * rnd()) * exposed
        const angle = Math.atan2(dz, dx) + 1.18 * (rnd() - 0.5)
        const data = []
        const pieces = 5 + Math.floor(6 * rnd())
        const bounds = new T.Box3()
        const p = new T.Vector3()
        for (let i = 0; i < pieces; i++) {
          const along = i * (0.8 + rnd() * 1.68)
          const side = (rnd() - 0.5) * (6 + 1.05 * i)
          const px = u + along * Math.cos(angle) - side * Math.sin(angle)
          const pz = v + along * Math.sin(angle) + side * Math.cos(angle)
          if (px * px + pz * pz < 54 * 54 || (px + 1156) ** 2 + pz * pz < 56 * 56) continue
          const passage = px > -1400 && px < 240 && Math.abs(pz) < 124
          // Reject the entire footprint at ledges, including flat points on
          // the upper lip whose shadow would otherwise span the cliff face.
          const y = field.height(px, pz)
          if (
            Math.abs(field.height(px - 5, pz) - y) > 2.2 ||
            Math.abs(field.height(px + 5, pz) - y) > 2.2 ||
            Math.abs(field.height(px, pz - 5) - y) > 2.2 ||
            Math.abs(field.height(px, pz + 5) - y) > 2.2
          )
            continue
          const size = Math.min(passage ? 0.48 : 1.84, (span * (0.69 + rnd() * 0.61)) / (1 + i * 0.36))
          const high = Math.min(passage ? 0.15 : 0.26 + exposed * 0.46, size * (0.31 + rnd() * 0.34))
          const a = angle + 2.7 * rnd()
          bounds.expandByPoint(p.set(px, y, pz))
          data.push(px, pz, size, high, Math.cos(a), Math.sin(a), 0.46 + 0.48 * rnd(), rnd())
        }
        if (data.length) {
          const ball = bounds.getBoundingSphere(new T.Sphere())
          ball.radius += 12
          groups.push({ ball, chips: new Float32Array(data) })
        }
      }
    }
  }
  return groups
}

function chipGeometry() {
  const base = new T.InstancedBufferGeometry()
  const points = [],
    index = [],
    sides = 7
  const rnd = random(1103)
  for (let i = 0; i < sides; i++) {
    const a = (2 * Math.PI * (i + rnd() * 0.28)) / sides
    const x = Math.cos(a),
      z = Math.sin(a)
    const foot = 0.9 + rnd() * 0.28,
      top = 0.41 + 0.36 * rnd()
    points.push(foot * x, -0.18, foot * z, top * x + 0.05, 0.63 + 0.31 * rnd(), top * z - 0.14)
    const j = 2 * i,
      k = 2 * ((i + 1) % sides)
    index.push(j, j + 1, k, k, j + 1, k + 1, j + 1, sides * 2, k + 1)
  }
  points.push(-0.14, 1, -0.11)
  base.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  base.setIndex(index)
  return base
}

// Ground and stone shaders share exactly the same triangular interpolation.
// Two draws cover every visible rock and its short contact shadow.
export function addScree(scene, uniforms, field, terrainSampling, litShader) {
  const stones = chipGeometry(),
    shade = new T.InstancedBufferGeometry()
  const circle = new T.CircleGeometry(1, 8).rotateX(-Math.PI / 2)
  shade.setAttribute('position', circle.attributes.position)
  shade.setIndex(circle.index)
  const instances = new T.InstancedInterleavedBuffer(new Float32Array(4096 * 8), 8).setUsage(
    T.DynamicDrawUsage,
  )
  for (const geo of [stones, shade]) {
    geo.setAttribute('stone', new T.InterleavedBufferAttribute(instances, 4, 0))
    geo.setAttribute('cut', new T.InterleavedBufferAttribute(instances, 4, 4))
    geo.instanceCount = 0
  }
  const vertex =
    terrainSampling +
    `
    attribute vec4 stone,cut;
    vec2 rotated(vec2 p){
      return mat2(cut.x,cut.y,-cut.y,cut.x)*(p*vec2(1.,cut.z))*stone.z;
    }
  `
  const material = litShader(
    uniforms,
    vertex +
      `
    varying vec2 mineral;
    void main(){
      mineral=vec2(cut.w,position.y);
      vec2 p=stone.xy+rotated(position.xz);
      float root=surface(stone.xy);
      float embed=min(0.,position.y)*3.4*stone.z;
      pos=vec3(p.x,root+stone.w*position.y+embed,p.y);
    `,
    `
    uniform sampler2D slopes,geology;
    varying vec2 mineral;
    void main(){
      #include <logdepthbuf_fragment>
      vec3 viewRay=pos-cameraPosition;
      float range=length(viewRay);
      viewRay/=max(range,.001);
      vec3 N=normalize(cross(dFdx(pos),dFdy(pos)));
      vec4 strata=texture2D(geology,vec2(dot(pos.xz,vec2(.68,.61)),pos.y)*.063);
      vec3 stone=mix(vec3(.147,.078,.042),vec3(.442,.227,.095),.48*mineral.x+.52*strata.b);
      float lit=smoothstep(.14,.9,texture2D(slopes,(pos.xz/8.+576.5)/1153.).b)*getShadowMask();
      vec3 c=stone*(vec3(.251,.272,.371)+vec3(1.77,1.42,1.14)*lit*max(dot(N,sunlight),0.));
      c*=(.63+.37*smoothstep(.0,.8,mineral.y))*(.66+.34*strata.a);
    `,
  )
  const shadow = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    vertexShader:
      vertex +
      `
      varying vec2 local;
      uniform vec3 sunlight;
      void main(){
        local=position.xz;
        vec2 p=stone.xy+rotated(local)*1.41;
        vec2 sun=normalize(sunlight.xz);
        p-=sun*stone.w*(1.13-1.07*dot(p-stone.xy,sun)/max(.001,stone.z));
        gl_Position=projectionMatrix*viewMatrix*vec4(p.x,surface(p)+.009,p.y,1.);
      }`,
    fragmentShader: `
      varying vec2 local;
      void main(){
        gl_FragColor=vec4(.24,.142,.073,.293*(1.-smoothstep(.24,1.,dot(local,local))));
      }`,
  })
  const rock = new T.Mesh(stones, material),
    shadeMesh = new T.Mesh(shade, shadow)
  rock.name = 'Canyon | fallen shale'
  rock.receiveShadow = true
  shadeMesh.name = 'Canyon | shale contact'
  rock.frustumCulled = shadeMesh.frustumCulled = false
  scene.add(rock, shadeMesh)
  let groups
  return (camera, quality, frustum) => {
    let count = 0
    if (quality > 0) {
      groups ??= clusters(field)
      const maxRange = quality > 1 ? 415 : 283
      const { x, z } = camera.position
      for (const { ball, chips } of groups) {
        const dx = ball.center.x - x,
          dz = ball.center.z - z
        if (dx * dx + dz * dz > (maxRange + ball.radius) ** 2 || !frustum.intersectsSphere(ball)) continue
        for (let i = 0; i < chips.length && count < instances.count; i += 8) {
          const end = Math.min(maxRange, (quality > 1 ? 131 : 54) + chips[i + 2] * 184)
          const d2 = (chips[i] - x) ** 2 + (chips[i + 1] - z) ** 2
          if (d2 >= end * end) continue
          const fade = 1 - smooth(0.58 * end * end, end * end, d2)
          const k = 8 * count++
          for (let j = 0; j < 8; j++) instances.array[k + j] = chips[i + j]
          instances.array[k + 2] *= fade
          instances.array[k + 3] *= fade
        }
      }
    }
    rock.visible = shadeMesh.visible = count > 0
    stones.instanceCount = shade.instanceCount = count
    if (!count) return
    instances.clearUpdateRanges()
    instances.addUpdateRange(0, count * 8)
    instances.needsUpdate = true
  }
}
