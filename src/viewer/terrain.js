// Flight terrain. +Y is up; all lengths in metres.
import * as T from 'three'
import { addScree } from './scree.js'
import { addMoons } from './moons.js'
import { sampleDemo } from './demo.js'
import { pose } from './flight.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { PAD, random, sat, smooth } from './terrain-field.js'

const SUN = new T.Vector3(0.65, 0.435, -1).normalize()

// Four seamless noise bands on a single sampler: ridges, grains, rock and clouds.
function texture(noise) {
  const n = 256,
    data = new Uint8Array(n * n * 4),
    rnd = random(8087)
  for (let i = 0; i < n * n; i++) {
    const x = (i % n) / n,
      z = ((i / n) | 0) / n
    // Each harmonic repeats once across the texture.
    const phase =
      Math.PI *
      2 *
      (z * 15 +
        x * 4 +
        0.58 * Math.sin(2 * Math.PI * (3 * x + z)) +
        0.187 * Math.sin(2 * Math.PI * (5 * z + 4 * x)) +
        0.11 * Math.cos(2 * Math.PI * (13 * x - 7 * z)))
    const ripple = Math.sin(phase) + 0.27 * Math.sin(2 * phase)
    const periodic = (f) => {
      const a = x * f,
        b = z * f
      const u = x * x * (3 - 2 * x),
        v = z * z * (3 - 2 * z)
      return (
        (noise(a, b) * (1 - u) + noise(a - f, b) * u) * (1 - v) +
        (noise(a, b - f) * (1 - u) + noise(a - f, b - f) * u) * v
      )
    }
    const cloud =
      periodic(5) * 0.53 +
      periodic(11) * 0.255 +
      periodic(23) * 0.131 +
      periodic(43) * 0.062 +
      periodic(95) * 0.022
    data[4 * i] = Math.round(127.5 + 109 * ripple)
    data[4 * i + 1] = Math.round(255 * rnd())
    data[4 * i + 2] = Math.round(
      255 * sat(0.51 + 0.42 * periodic(23) + 0.18 * periodic(71) + 0.145 * periodic(127)),
    )
    data[4 * i + 3] = Math.round(255 * sat(0.5 + cloud * 0.763))
  }
  const t = new T.DataTexture(data, n, n)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = t.needsUpdate = true
  return t
}

// This height-neutral relief tile carries wind wave normals, drift lines and
// embedded rock chips with their lee shadows. Use two scales at flight height.
function sandRelief() {
  const n = 512,
    mask = n - 1,
    rnd = random(99831),
    data = new Uint8Array(4 * n * n)
  const tau = 2 * Math.PI,
    sin = Math.sin
  for (let j = 0; j < n; j++) {
    const y = (j * tau) / n
    for (let i = 0; i < n; i++) {
      const x = (i * tau) / n,
        k = 4 * (i + j * n)
      const s = x + 0.147 * sin(y * 2 + x) + 0.072 * sin(y * 4 - 2 * x) + 0.021 * sin(y * 9 + x * 3)
      const t = y + 0.098 * sin(x * 3 + y) - 0.036 * sin(7 * x - 3 * y)
      const phase = 47 * s + 0.71 * sin(t * 11 + s * 3) + 0.447 * sin(t * 19 + s * 4)
      const cross = 52 * s + 3 * t + 1.03 * sin(t * 9 + s)
      const broken = 0.5 + 0.5 * sin(t * 3 + 2 * x + 1.24 * sin(y * 3 - x))
      const wave = sin(phase) * (1 - broken) + sin(cross) * broken
      data[k] = 255 * sat(0.5 + 0.48 * wave + 0.085 * sin(2 * phase))
      const scour =
        sin(5 * x + 9 * t) +
        0.45 * sin(6 * x + 23 * t) +
        0.27 * sin(9 * x + 42 * t) +
        0.18 * sin(9 * x + 59 * t)
      data[k + 1] = 255 * sat(0.49 + 0.193 * scour + 0.074 * wave + 0.069 * (rnd() - 0.5))
      data[k + 2] = 128
      data[k + 3] = 255 * rnd()
    }
  }
  // The tile's +U axis faces the sun. Avoid tiling seams on blown sand.
  for (let i = 0; i < 47; i++) {
    const x = n * rnd(),
      y = n * rnd(),
      size = 1.9 + 4.21 * rnd()
    const angle = rnd() * tau,
      dx = Math.cos(angle),
      dy = sin(angle)
    for (let j = 0; j < 14; j++) {
      const px = x + dx * (j * 1.94) + (rnd() - 0.5) * 14
      const py = y + dy * (j * 1.67) + (rnd() - 0.5) * 15
      const r = 0.43 + (size * (0.24 + 0.74 * rnd())) / (1 + 0.35 * j)
      const ratio = 0.66 + rnd() * 0.633,
        tilt = 0.629 * (rnd() - 0.5)
      for (let v = Math.floor(py - r * 1.55); v < py + r * 1.55; v++) {
        for (let u = Math.floor(px - r * 2.52); u <= px + r * 1.35; u++) {
          const ex = (u - px) / r,
            ey = ((v - py) / r) * ratio + tilt * ex
          const id = 4 * ((u & mask) + (v & mask) * n) + 2
          const edge = ex * ex + ey * ey + 0.29 * rnd()
          if (edge < 1) {
            const lobe = 0.51 * ex + 0.172 * ey
            data[id] = lobe > 0.207 ? 159 + 62 * rnd() : 17 + 56 * rnd()
          } else if (0.46 * (ex + 0.736) * (ex + 0.736) + ey * ey < 0.87) {
            data[id] = Math.min(data[id], 54 + 37 * rnd())
          }
        }
      }
    }
  }
  const t = new T.DataTexture(data, n, n)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = t.needsUpdate = true
  return t
}

// A periodic normal / albedo / crevice atlas. The two sets of bedding planes
// have different wavelengths and are cut by warped vertical fractures.
function geology() {
  const n = 512
  const rock = new Float32Array(n * n),
    data = new Uint8Array(n * n * 4)
  const rnd = random(3642)
  const table = Float32Array.from({ length: 65536 }, () => rnd() * 2 - 1)
  function cells(u, v, nx, ny) {
    const x = u * nx,
      y = v * ny,
      a = Math.floor(x),
      b = Math.floor(y)
    const i = a & (nx - 1),
      j = (a + 1) & (nx - 1),
      k = (b & (ny - 1)) * 256,
      l = ((b + 1) & (ny - 1)) * 256
    const dx = x - a,
      dy = y - b
    return (
      ((1 - dx) * table[k + i] + dx * table[k + j]) * (1 - dy) +
      ((1 - dx) * table[l + i] + dx * table[l + j]) * dy
    )
  }
  for (let i = 0; i < n * n; i++) {
    const x = (i % n) / n,
      y = ((i / n) | 0) / n
    const u = x + 0.042 * cells(x, y, 8, 4) + 0.007 * cells(x, y, 64, 32)
    const v = y + 0.023 * cells(x, y, 4, 4) + 0.005 * cells(x, y, 32, 32)
    const breakage = cells(u, v, 16, 8) + 0.14 * cells(u, v, 32, 64)
    const fissure = 1 - smooth(0.006, 0.084, Math.abs(breakage))
    const plate = cells(u, v, 8, 32)
    const bedding = cells(u, v, 16, 64)
    const split = 1 - smooth(0.015, 0.19, Math.abs(bedding))
    const hard = smooth(-0.35, 0.054, plate)
    const field = cells(u, v, 32, 16) * 0.228 + cells(u, v, 64, 64) * 0.11 + cells(u, v, 128, 128) * 0.061
    const grit = cells(x, y, 256, 256) * 0.028
    const h = field + hard * 0.137 + plate * 0.13 + bedding * 0.185 + grit - 0.167 * fissure - 0.069 * split
    rock[i] = h
    data[4 * i + 2] = 255 * sat(0.45 + h * 0.743 + 0.21 * cells(u, v, 8, 8) + 0.13 * (rnd() - 0.5))
    data[4 * i + 3] = 255 * (1 - 0.57 * fissure) * (1 - 0.353 * split)
  }
  for (let i = 0; i < n * n; i++) {
    const base = i & ~511
    const dx = rock[base + ((i - 1) & 511)] - rock[base + ((i + 1) & 511)]
    const dy = rock[(i - n) & (n * n - 1)] - rock[(i + n) & (n * n - 1)]
    data[4 * i] = Math.round(255 * sat(0.5 + dx * 1.4))
    data[4 * i + 1] = Math.round(255 * sat(0.5 + dy * 1.4))
  }
  const atlas = new T.DataTexture(data, n, n)
  atlas.wrapS = atlas.wrapT = T.RepeatWrapping
  atlas.magFilter = T.LinearFilter
  atlas.minFilter = T.LinearMipmapLinearFilter
  atlas.generateMipmaps = atlas.needsUpdate = true
  return atlas
}

// Analytic aerial perspective. The same horizon function is used for the sky,
// cliff edges and the very last ring of ground.
const air = `
uniform sampler2D grain;
uniform vec3 sunlight;
uniform float seconds;
vec3 horizon(float mu){
  float haze=pow(max(0.,mu),5.5);
  return mix(vec3(.75,.512,.327),vec3(1.92,.941,.365),haze);
}
`
const skyRadiance =
  air +
  `
vec3 skyLight(vec3 rd){
  float mu=dot(rd,sunlight);
  float alt=max(0.,rd.y);
  float grad=smoothstep(0.,1.,min(1.,1.56*pow(alt,.641)));
  vec3 c=mix(horizon(mu),vec3(.046,.113,.216),grad);
  // Project high cirrus onto a layer above the aircraft. Wind shear
  // separates the illuminated strands from the darker sky behind them.
  vec2 p=rd.xz*vec2(.087,.236)/(alt+.079)+vec2(.00021*seconds,.0);
  vec4 cirrus=texture2D(grain,p);
  float veil=.74*cirrus.a+.26*texture2D(grain,p*2.38+cirrus.aa*.063).a;
  float sunlightVeil=smoothstep(.044,.33,alt);
  float glow=pow(max(mu,0.),13.);
  c+=vec3(.263,.199,.144)*smoothstep(.49,.842,veil)*sunlightVeil;
  c+=vec3(.73,.317,.073)*glow*smoothstep(.008,.24,alt);
  float delta=distance(rd,sunlight);
  float halo=.076/(delta+.019)+.45*exp(-delta*18.);
  c+=vec3(1.,.658,.287)*max(0.,halo-.062)*smoothstep(.0,.153,alt)
        +vec3(13.,7.4,3.8)*(1.-smoothstep(.0112,.0125,delta));
  c+=(texture2D(grain,gl_FragCoord.xy/256.).g-.5)*.005;
  return c;
}
`
function sky(scene, uniforms) {
  const sky = new T.Mesh(
    new T.SphereGeometry(1, 40, 20),
    new T.ShaderMaterial({
      uniforms,
      side: T.BackSide,
      depthWrite: false,
      depthTest: true,
      vertexShader: `
      varying vec3 ray;
      void main() {
        ray=position;
        vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=p.xyww;
      }`,
      fragmentShader:
        skyRadiance +
        `
      varying vec3 ray;
      void main(){
        vec3 rd=normalize(ray);
        vec3 c=skyLight(rd);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  )
  sky.frustumCulled = false
  sky.renderOrder = 80
  sky.name = 'Sirocco | high sky'
  scene.add(sky)
}

const commonVS = `
  #include <common>
  #include <shadowmap_pars_vertex>
  #include <logdepthbuf_pars_vertex>
  varying vec3 pos;
`
const project = `
    vec4 worldPosition=vec4(pos,1.);
    vec3 transformedNormal=mat3(viewMatrix)*vec3(0.,1.,0.);
    gl_Position=projectionMatrix*viewMatrix*worldPosition;
    #include <logdepthbuf_vertex>
    #include <shadowmap_vertex>
  }
`
const commonFS =
  air +
  `
  #include <common>
  #include <packing>
  #include <bsdfs>
  #include <lights_pars_begin>
  #include <logdepthbuf_pars_fragment>
  #include <shadowmap_pars_fragment>
  #include <shadowmask_pars_fragment>
  varying vec3 pos;
  uniform vec4 wash;
  // A broken radial veil is cast straight onto the surface beneath the
  // volumetric billboards, including where the aircraft crosses the pad rim.
  vec3 groundWash(vec3 c){
    vec2 disp=pos.xz-wash.xy;
    float dist=length(disp);
    if(wash.w>.004 && dist<44.){
      vec2 pull=disp/max(.5,dist);
      vec4 m=texture2D(grain,disp*.034+pull*.153);
      float phase=dist*.192+m.a*.99-seconds*4.67;
      vec2 uv=disp*.0258+pull*(m.b*.09-.28*sin(phase))-.331*vec2(seconds,.024);
      vec4 plume=texture2D(grain,uv);
      float streaks=smoothstep(.35,.87,.57*plume.a+.39*m.a+.072*m.b);
      float edge=(1.-smoothstep(18.,44.,dist))*smoothstep(.74,7.,dist);
      float amount=wash.w*edge*(.35+.54*streaks)*(.64+.32*sin(phase));
      c=mix(c,vec3(1.011,.572,.228),.62*amount);
    }
    return c;
  }
`
const finalFS = `
    c=groundWash(c);
    float mu=dot(viewRay,sunlight);
    // A cooler, clearer air column above the cliffs leaves a warm layer
    // trapped in the valley. The low layer is anchored to world coordinates.
    float nearFloor=1.-smoothstep(-19.,147.,pos.y);
    float lowMist=mix(nearFloor,1.-smoothstep(28.,345.,cameraPosition.y),.31);
    float forwardLight=pow(max(mu,0.),4.);
    float path=range*mix(.000269,.000512,forwardLight);
    float haze=1.-exp(-path*mix(.53,1.17,lowMist));
    vec3 scatter=mix(vec3(.441,.393,.389),horizon(mu),
        min(1.,.34+.66*smoothstep(240.,2300.,range)+.51*forwardLight));
    float horizonFade=smoothstep(2930.,4550.,range);
    c=mix(c,scatter,haze);
    c+=vec3(.362,.177,.055)*nearFloor*forwardLight*haze*(1.-haze);
    c=mix(c,horizon(mu),horizonFade);
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`
const altitude = `
  uniform sampler2D land;
  vec2 terrainUV(vec2 p){return (p/8.+576.5)/1153.;}
  float sampleHeight(vec2 p) {return texture2D(land,terrainUV(p)).r;}
  uniform sampler2D filteredLand;
  uniform vec4 wash;
  float ridgeHeight(vec2 p,float spacing){
    float d=min(distance(cameraPosition.xz,p),distance(wash.xy,p));
    float smoothFar=smoothstep(168.,517.,d);
    float h=sampleHeight(p);
    if(smoothFar>.0){
      float mip=max(.0,log2(spacing/14.)+.32);
      vec2 filtered=textureLod(filteredLand,p/9216.+.5,mip).rg;
      float ridge=dot(filtered,vec2(256.,1.))*(255./120.)-96.;
      h=mix(h,ridge,smoothFar);
    }
    return h;
  }
  float chipHeight(vec2 p){return ridgeHeight(p,8.);}
  // Match the triangular ground patch, instead of taking the height of
  // a nearest texel which can hide half of a low plume behind a slope.
  float surface(vec2 p){
    vec2 b=floor(p/8.)*8.;
    vec2 f=(p-b)/8.;
    float west=chipHeight(b+vec2(8.,0.));
    float south=chipHeight(b+vec2(0.,8.));
    float h=mix(chipHeight(b),chipHeight(b+vec2(8.)),step(1.,f.x+f.y));
    return abs(1.-f.x-f.y)*h+min(f.x,1.-f.y)*west+min(f.y,1.-f.x)*south;
  }
`

function litShader(uniforms, vs, fs) {
  return new T.ShaderMaterial({
    uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.lights), ...uniforms },
    lights: true,
    vertexShader: commonVS + vs + project,
    fragmentShader: commonFS + fs + finalFS,
  })
}

// Unfiltered 8 m vertices alias into thin spikes as the LOD step doubles.
// A tent filter and mip chain keep the far skyline continuous. Two normalized
// channels encode metres so neither float filtering nor a GPU extension is needed.
function distantHeights(elevations, width) {
  const n = (width - 1) / 2
  const data = new Uint8Array(n * n * 4)
  // Signed curvature at two radii. Concave rock cuts see less diffuse sky,
  // while convex ledges catch bounce light without a screen-space pass.
  function curvature(k, span) {
    const sum =
      elevations[k - span] +
      elevations[k + span] +
      elevations[k - span * width] +
      elevations[k + span * width]
    return 255 * sat(0.5 + (elevations[k] - sum / 4) / (span * 8))
  }
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const k = (z * 2 + 1) * width + x * 2 + 1
      const cross = elevations[k - 1] + elevations[k + 1] + elevations[k - width] + elevations[k + width]
      const corners =
        elevations[k - width - 1] +
        elevations[k - width + 1] +
        elevations[k + width - 1] +
        elevations[k + width + 1]
      const h = (4 * elevations[k] + 2 * cross + corners) / 16
      const packed = Math.round((h + 96) * 120)
      const i = (z * n + x) * 4
      data[i] = packed >> 8
      data[i + 1] = packed & 255
      const safe = x >= 4 && z >= 4 && x < n - 4 && z < n - 4
      data[i + 2] = safe ? curvature(k, 3) : 128
      data[i + 3] = safe ? curvature(k, 8) : 128
    }
  }
  const far = new T.DataTexture(data, n, n)
  far.magFilter = T.LinearFilter
  far.minFilter = T.LinearMipmapLinearFilter
  far.generateMipmaps = far.needsUpdate = true
  return far
}

// Mark 32 m blocks, including both copies of each shared edge. Refining a
// block with no rock on its boundary changes neither the shape nor the height
// of the coarser triangle edges it shares with the surrounding sand.
function cliffTiles(field) {
  const { width, light, step } = field
  const cells = 4,
    size = cells * step
  const n = (width - 1) / cells
  const mask = new Uint8Array(n * n)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const start = (j * width + i) * cells
      for (let z = 0; z <= cells && !mask[j * n + i]; z++) {
        for (let x = 0; x <= cells; x++) {
          if (light[(start + z * width + x) * 4 + 3] > 20) {
            mask[j * n + i] = 1
            break
          }
        }
      }
    }
  }
  return (x, z, patchSize) => {
    const i = Math.floor(x / size) + n / 2
    const j = Math.floor(z / size) + n / 2
    if (i < 0 || i >= n || j < 0 || j >= n) return false
    const span = patchSize / size
    for (let y = j; y < j + span; y++) {
      for (let u = i; u < i + span; u++) {
        if (mask[y * n + u]) return true
      }
    }
    return false
  }
}

// At a transition the last child vertices must reach exactly the same
// parent positions used by selection on the CPU, including in a lens sweep.
const innerFilmBand = 476
const outerFilmBand = 708

// Cubic B-splines round the corners of the original eight-metre samples.
// Relief is attached to the rock in world space, so neither the wind clock
// nor the order of the camera cuts can move a crest.
const mountainShape = `
  uniform sampler2D slopes, geology, grain;
  varying float outcrop;
  // The innermost film bands are close together to keep metre-scale
  // fractures through the long-lens flyby, without refining distant dunes.
  float spanAt(float stepSize){
    if(lodRadius>200. && stepSize<4.)return stepSize<2.?${innerFilmBand}.:${outerFilmBand}.;
    return lodRadius*stepSize;
  }
  vec4 spline(float s){
    float q=1.-s;
    return vec4(q*q*q,4.+s*s*(3.*s-6.),4.+q*q*(3.*q-6.),s*s*s)/6.;
  }
  float bedHeight(vec2 p){
    vec2 grid=floor(p/8.);
    vec2 offset=p/8.-grid;
    vec4 wx=spline(offset.x), wz=spline(offset.y);
    vec2 origin=(grid-1.)*8.;
    float h=0.;
    for(int i=0;i<4;i++){
      vec2 q=origin+vec2(0.,float(i)*8.);
      vec4 row=vec4(sampleHeight(q),sampleHeight(q+vec2(8.,0.)),
                    sampleHeight(q+vec2(16.,0.)),sampleHeight(q+vec2(24.,0.)));
      h+=wz[i]*dot(row,wx);
    }
    return h;
  }
  vec2 ridge(vec2 p,float spacing){
    float raw=spacing<8.?surface(p):ridgeHeight(p,spacing);
    if(lodRadius<70. || spacing>16. || raw<7.)return vec2(raw,0.);
    // Preserve contact at both pads, all dune faces, and all ground near the
    // pilot. The film's low pass and sand effects stay on the collision mesh.
    float d=min(distance(cameraPosition.xz,p),distance(wash.xy,p));
    float mask=smoothstep(72.,158.,d)*(1.-smoothstep(605.,1190.,d));
    if(mask<.001)return vec2(raw,0.);
    vec4 wall=textureLod(slopes,terrainUV(p),0.);
    mask*=smoothstep(.089,.693,wall.a)*smoothstep(7.,39.,raw);
    if(mask<.001)return vec2(raw,0.);
    float mip=log2(max(spacing,1.));
    vec4 fault=textureLod(grain,p*.00216,max(0.,mip-.93));
    vec4 chip=textureLod(geology,p*.00347+.053*fault.aa,max(0.,mip+.39));
    vec2 split=(fault.ba-.5)*vec2(5.15,6.43)+(chip.bg-.5)*2.21;
    float h=bedHeight(p+split);
    // A lone 8 m sample on the edge of a cliff must not create a stone
    // needle. Keep the sign and gradient of its relief but bound the height
    // above the neighbouring shelf with a smooth, monotone rolloff.
    vec2 broad=textureLod(filteredLand,(p+.63*split)/9216.+.5,.39).rg;
    float shelfMean=dot(broad,vec2(256.,1.))*(255./120.)-96.;
    float residual=h-shelfMean;
    h=shelfMean+residual*inversesqrt(1.+residual*residual*.0096);
    // Interrupted tilted beds and remnants of the broken caprock survive
    // only at scales resolvable by the current pair of grid levels.
    float detail=1.-smoothstep(1.7,10.,spacing);
    float bed=h+.041*p.x-.022*p.y+fault.a*5.7;
    float level=fract(bed/9.6);
    float shelf=(smoothstep(.272,.743,level)-level)*7.46;
    float tooth=5.83*(chip.b-.5)+3.96*(fault.b-.5)-1.84*(1.-chip.a);
    h+=detail*(shelf+tooth)+4.27*(fault.a-.5);
    if(spacing<4.) {
      vec4 joint=textureLod(geology,p*.00691+.013*split,mip+1.23);
      // Shattered caps form short shoulders and notches, not a repeated saw.
      float block=smoothstep(.19,.711,joint.b);
      h+=(1.-smoothstep(1.,4.,spacing))*(1.64*(block-.47)-1.32*(1.-joint.a));
    }
    return vec2(mix(raw,h,mask),mask);
  }
`

function duneSurface(uniforms) {
  return litShader(
    uniforms,
    altitude +
      `
    attribute vec3 patchOrigin;
    uniform float lodRadius;
    ` +
      mountainShape +
      `
    void main(){
      float spacing=patchOrigin.z;
      vec2 p=position.xz*spacing+patchOrigin.xy;
      float span=spanAt(spacing);
      vec2 d=abs(p-cameraPosition.xz);
      // Collapse odd vertices to the next grid before lowering the detail
      // level. The two triangles keep their original diagonal throughout.
      float morph=smoothstep(.783*span,span,max(d.x,d.y));
      vec2 parent=floor(p/(2.*spacing))*2.*spacing;
      vec2 heightAndMask=ridge(p,spacing);
      if(morph>.0)heightAndMask=mix(heightAndMask,ridge(parent,2.*spacing),morph);
      p=mix(p,parent,morph);
      pos=vec3(p.x,heightAndMask.x,p.y);
      outcrop=heightAndMask.y;
  `,
    `
    uniform sampler2D slopes;
    uniform sampler2D geology;
    uniform sampler2D relief;
    uniform float lodRadius;
    uniform bool showClearing;
    varying float outcrop;
    uniform sampler2D filteredLand;
    void main() {
      #include <logdepthbuf_fragment>
      vec3 viewRay=pos-cameraPosition;
      float range=length(viewRay);
      viewRay/=max(range,.001);
      vec2 terrainUV=(pos.xz/8.+576.5)/1153.;
      vec4 rock=texture2D(slopes,terrainUV);
      // Retain the direction of the 8 m crests as oblique views filter
      // the height field, and let only lee faces drop into cool skylight.
      vec2 slope=rock.xy*2.-1.;
      if(lodRadius>60.) slope+=.48*(rock.xy-textureLod(slopes,terrainUV,1.53).xy);
      vec3 N=normalize(vec3(slope.x,sqrt(max(.003,1.-dot(slope,slope))),slope.y));
      if(lodRadius>70.){
        vec3 facet=normalize(cross(dFdx(pos),dFdy(pos)));
        N=normalize(mix(N,facet,outcrop*.474));
      }
      vec4 macro=texture2D(grain,pos.xz*.00185);
      vec4 mid=texture2D(grain,pos.xz*.0103+macro.aa*.083);
      vec4 fine=texture2D(grain,pos.xz*.221+.099*mid.a);
      vec2 shadowP=terrainUV+(vec2(mid.a,macro.a)-.5)*.00077;
      float grainShade=textureLod(slopes,shadowP,.43+.65*smoothstep(82.,750.,range)).b;
      float sunMask=smoothstep(.136,.926,.22*rock.b+.78*grainShade)*getShadowMask();
      float nearSand=1.-smoothstep(58.,376.,range);
      vec2 wind=mat2(.557,.831,-.831,.557)*pos.xz;
      vec2 drift=vec2(mid.a,mid.b)*.024+vec2(macro.a,macro.b)*.166;
      vec4 flowMap=texture2D(relief,wind*.0103+drift,.46);
      float footprint=max(length(dFdx(wind)),length(dFdy(wind)));
      float rippleFocus=1.-smoothstep(.16,.68,footprint);
      float supply=clamp(.54+1.07*(mid.a-.5)+.76*(macro.a-.5),.064,1.);
      float flow=(.115*(fine.r-.5)+.124*(flowMap.r-.5))*nearSand*supply*rippleFocus;
      flow+=.028*(mid.r-.5)+.062*(flowMap.g-.5)+.053*(mid.a-.5);
      // Long wind-scoured bands cross the short ripples irregularly. Keep the
      // coarser mineral streaks visible in the middle distance after the fine
      // grooves disappear below a pixel during a dive.
      float erosion=0.;
      if(lodRadius>70.) {
        vec2 abrasion=wind*vec2(.0037,.0173)+vec2(macro.b,macro.a)*vec2(.036,.219);
        vec4 scour=texture2D(grain,abrasion,.47);
        float reach=1.-smoothstep(145.,573.,range);
        erosion=reach*(.216*(scour.a-.5)+.083*(scour.b-.5));
        flow=flow*(.893+.46*(scour.a-.5))+.048*reach*(scour.a-.5);
      }
      float minerals=(flowMap.b-.502)*smoothstep(.415,.798,mid.b+.154*macro.b)*(.22+.78*nearSand);
      if(lodRadius>60. && range<243.) {
        vec4 small=texture2D(relief,wind*.0313+.266+vec2(mid.b,mid.a)*.019);
        float reach=1.-smoothstep(58.,243.,range);
        flow+=.094*(small.r-.5)*reach*(1.-.76*supply)*rippleFocus;
        minerals+=(small.b-.502)*reach*(.29+.81*mid.a);
      }
      N=normalize(N+vec3(.6,0.,-.8)*flow);
      float diffuse=max(dot(sunlight,N),0.);
      float tint=clamp(.531+1.06*(macro.a-.5)+.53*(mid.a-.5)+.214*slope.y,0.,1.);
      vec3 sand=mix(vec3(.345,.117,.024),vec3(.89,.507,.213),tint);
      float rim=pow(1.-max(0.,dot(-viewRay,N)),5.);
      sand*=.845+.272*mid.b+.111*(fine.b-.5)+nearSand*(fine.g-.5)*.151;
      sand*=1.+.177*(flowMap.g-.5)+.114*(flowMap.a-.5)+erosion;
      float reliefLight=0.;
      if(lodRadius>60.) {
        vec2 shoulders=texture2D(filteredLand,pos.xz/9216.+.5).ba;
        reliefLight=dot(shoulders-.5,vec2(.523,.644));
      }
      float openSky=(.61+.39*N.y)*clamp(1.+reliefLight,.55,1.29);
      vec3 c=sand*(vec3(.159,.162,.212)*openSky+diffuse*sunMask*vec3(1.913,1.572,1.267))+
          vec3(.008,.019,.036)*N.y+rim*vec3(.086,.055,.024)*sunMask;
      c*=clamp(1.+minerals*1.94,.227,1.49);
      float glancing=smoothstep(.58,.987,dot(viewRay,sunlight))*rim*sunMask;
      c+=vec3(.377,.184,.048)*glancing*smoothstep(.18,.69,flowMap.g);
      // Weathered, flush ground markings at the second landing clearing.
      vec2 mark=abs(pos.xz+vec2(1156.,0.));
      float r=length(mark);
      float px=clamp(.49*fwidth(r),.013,.86);
      if(showClearing && r<32.){
        float end=min(mark.x,mark.y);
        float ring=abs(r-25.4);
        float lanes=abs(end-4.6);
        float dash=smoothstep(2.8,3.45,end);
        float bracket=1.-smoothstep(8.,8.6,end);
        float bars=(1.-smoothstep(.36-px,.36+px,lanes))*smoothstep(17.,17.36,mark.x)*
                     (1.-smoothstep(28.4,28.88,mark.x));
        float border=(1.-smoothstep(.82-px,.82+px,ring))*dash;
        float paint=(1.-smoothstep(.34-px,.34+px,ring))*dash;
        float marks=1.-smoothstep(.47-px,.47+px,abs(r-28.2));
        float wear=.59+.36*flowMap.g;
        c=mix(c,c*.199,border*wear);
        c=mix(c,vec3(1.62,1.09,.608)*(.4+.6*sunMask),max(paint,bars)*wear);
        c=mix(c,c*vec3(.5,.309,.177),marks*bracket*wear);
      }
      // Project bedding onto each wall in its own tangent direction.
      // Collapse the rock into talus along the cliff foot and wind-cut gullies.
      float cliff=max(rock.w,.87*smoothstep(.61,.852,length(slope)));
      if(cliff>.003){
        float bed=pos.y+.035*pos.x+.025*pos.z+2.72*(macro.a-.5)+.51*(mid.a-.5);
        float erosionCut=0.;
        if(lodRadius>70.){
          // A broad warp on the wall breaks the repeating vertical faults
          // without introducing high-frequency edges at grazing angles.
          vec2 wall=vec2(.754*pos.x+.653*pos.z,bed);
          float fault=texture2D(grain,wall*vec2(.00151,.00117)).a-.5;
          erosionCut=22.*fault+7.3*(macro.a-.5);
          bed+=3.19*fault;
        }
        vec4 a=texture2D(geology,vec2(pos.z+.087*pos.x+erosionCut,bed)*vec2(.0087,.0116));
        vec4 b=texture2D(geology,vec2(pos.x-.076*pos.z-erosionCut,bed)*vec2(.0087,.0116));
        float side=smoothstep(.12,.88,abs(N.x));
        vec4 strata=mix(b,a,side);
        vec4 small=texture2D(geology,vec2(.71*pos.x+.543*pos.z,bed)*vec2(.042,.063));
        vec4 shelf=texture2D(geology,pos.xz*.031);
        vec3 bump=vec3((b.r-.5)*(1.-side),strata.g-.5,(a.r-.5)*side);
        bump+=vec3(shelf.r-.5,small.g-.5,shelf.g-.5)*.714;
        vec3 pN=normalize(N+1.19*(bump-N*dot(N,bump)));
        float fracture=strata.b*.54+small.b*.307+shelf.b*.153;
        float vein=strata.a*small.a;
        float blend=smoothstep(.058,.704,cliff+(mid.a-.5)*.36+(fracture-.5)*.446);
        vec3 oxide=mix(vec3(.056,.021,.015),vec3(.317,.161,.077),
          smoothstep(.041,.852,fracture+(macro.a-.5)*.51));
        float edge=max(dot(pN,sunlight),0.);
        // Thin, more slowly eroding beds interrupt broad sandstone faces.
        // Their dips continue across the seams between wall projections.
        float shelfLight=1.;
        if(lodRadius>60.){
          float stratum=texture2D(geology,vec2(.0019*pos.x+.0028*pos.z,bed*.019+.011*strata.b)).b;
          shelfLight=.847+.294*smoothstep(.262,.706,stratum)+.151*pN.y;
        }
        vec3 scar=oxide*(vec3(.246,.255,.351)*openSky+vec3(1.88,1.557,1.317)*edge*sunMask);
        scar=(scar+vec3(.005,.009,.017))*mix(.13,1.09,vein)*(.661+.698*fracture);
        c=mix(c,scar*shelfLight*(1.+.264*reliefLight),blend);
      }
      c*=.72+.28*smoothstep(34.6,36.45,length(pos.xz));

  `,
  )
}

// Terrain is a single instanced draw. Each unobscured patch covers 16 cells per
// axis. A page merges into its parent only after it lies outside the morph band.
function ground(scene, uniforms, field, cinematic) {
  const cellSize = field.step
  let rocky
  const N = 16
  const plane = new T.PlaneGeometry(N, N, N, N).rotateX(-Math.PI / 2).translate(N / 2, 0, N / 2)
  const geometry = new T.InstancedBufferGeometry()
  geometry.setAttribute('position', plane.attributes.position)
  geometry.setIndex(plane.index)
  const tiles = new T.InstancedBufferAttribute(new Float32Array((cinematic ? 7200 : 1800) * 3), 3).setUsage(
    T.DynamicDrawUsage,
  )
  geometry.setAttribute('patchOrigin', tiles)
  const mesh = new T.Mesh(geometry, duneSurface(uniforms))
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  mesh.name = 'Erg | windward crests and stratified mesas'
  scene.add(mesh)
  const frustum = new T.Frustum(),
    proj = new T.Matrix4(),
    bounds = new T.Box3()
  let cx, cz, count, ratio, minimum
  function select(x, z, step) {
    const size = step * N
    const d = Math.max(x - cx, cx - x - size, z - cz, cz - z - size, 0)
    bounds.min.set(x, -85, z)
    bounds.max.set(x + size, 432, z + size)
    if (d > 4650 || !frustum.intersectsBox(bounds)) return
    const span =
      minimum === 1 && step <= 4 ? (step === 2 ? innerFilmBand : outerFilmBand) : step * ratio * 0.5
    if (step > minimum && d < span && (step > cellSize || rocky(x, z, size))) {
      const half = size / 2
      select(x, z, step / 2)
      select(x + half, z, step / 2)
      select(x, z + half, step / 2)
      select(x + half, z + half, step / 2)
    } else {
      tiles.setXYZ(count++, x, z, step)
    }
  }
  return (camera, quality) => {
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    cx = camera.position.x
    cz = camera.position.z
    count = 0
    if (quality > 1) rocky ??= cliffTiles(field)
    minimum = quality < 2 ? cellSize : cinematic ? 1 : 4
    ratio = uniforms.lodRadius.value = quality > 1 ? (cinematic ? 246 : 113) : quality === 1 ? 65 : 58
    select(-8192, -8192, 1024)
    geometry.instanceCount = count
    tiles.clearUpdateRanges()
    tiles.addUpdateRange(0, count * 3)
    tiles.needsUpdate = true
    return frustum
  }
}

// The eroded twin stacks mark the north end of the canyon. Their entire
// silhouette is beyond the flight boundary; they add no collision geometry.
function stacks(scene, uniforms) {
  const positions = [],
    indices = [],
    rand = random(2859)
  const rows = [
    [0, 1.49],
    [0.24, 1.11],
    [0.36, 0.78],
    [0.5, 0.76],
    [0.54, 0.66],
    [0.67, 0.62],
    [0.808, 0.61],
    [0.83, 0.53],
    [0.965, 0.47],
    [1, 0.428],
  ]
  const count = 14
  function stack(x, z, w, d, h, lean) {
    const start = positions.length / 3
    const facets = Array.from({ length: count }, () => 0.84 + 0.28 * rand())
    for (const [j, [t, r]] of rows.entries()) {
      const id = start + j * count
      for (let i = 0; i < count; i++) {
        const a = (i * 2 * Math.PI) / count
        const u = Math.cos(a),
          v = Math.sin(a)
        const width = r * facets[i] * (0.976 + 0.048 * rand())
        const lift = t * (1 + 0.047 * v + 0.035 * u + 0.018 * (rand() - 0.5))
        positions.push(x + w * u * width - t * 16, h * lift, z + d * v * width + lean * t)
        if (!j) continue
        const g = id + i,
          k = id + ((i + 1) % count)
        indices.push(g - count, g, k, k, k - count, g - count)
      }
    }
    const top = start + (rows.length - 1) * count
    for (let k = 2; k < count; k++) indices.push(top, top + k, top + k - 1)
  }
  stack(-3795, 94, 83, 63, 334, -24)
  stack(-3737, 135, 49, 43, 254, -32)
  stack(-3760, -89, 84, 74, 261, -21)
  stack(-3708, -57, 38, 42, 195, -24)
  stack(-3852, -148, 79, 66, 215, 6)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  const material = litShader(
    uniforms,
    `
    void main(){pos=position;
  `,
    `
    uniform sampler2D geology;
    void main(){
      #include <logdepthbuf_fragment>
      vec3 viewRay=pos-cameraPosition;
      float range=length(viewRay);
      viewRay/=max(range,.001);
      vec3 N=normalize(cross(dFdx(pos),dFdy(pos)));
      vec2 uv=vec2(dot(pos.xz,vec2(.734,.92)),pos.y);
      vec4 shelf=texture2D(geology,uv*vec2(.0097,.0147));
      vec4 cut=texture2D(geology,uv*vec2(.0196,.0377));
      vec3 n=normalize(N+vec3(cut.x-.5,shelf.y-.5,shelf.x-.5)*.61);
      vec3 c=mix(vec3(.058,.026,.022),vec3(.224,.11,.05),shelf.b*cut.a);
      c*=(vec3(.367,.313,.414)+vec3(1.7,1.38,1.26)*max(0.,dot(n,sunlight)))*(.64+.82*cut.b);
    `,
  )
  const towers = new T.Mesh(geo, material)
  towers.name = 'North rim | twin stacks'
  scene.add(towers)
}

function deck(scene, uniforms) {
  // Concentric sector joints, interrupted brass inlay and matte sand-blasted concrete.
  const material = litShader(
    uniforms,
    `
    void main(){pos=(modelMatrix*vec4(position,1.)).xyz;
  `,
    `
    uniform vec2 heading;
    float ink(float d,float width,float pixel) {
      return 1.-smoothstep(max(0.,width-pixel),width+pixel,abs(d));
    }
    float section(float x,float n){
      return abs(fract(x*n+.5)-.5)/n;
    }
    void main(){
      #include <logdepthbuf_fragment>
      vec3 viewRay=pos-cameraPosition;
      float range=length(viewRay);
      viewRay/=max(range,.001);
      vec2 p=pos.xz;
      float r=length(p);
      float a=atan(p.y,p.x)/6.28318531;
      float px=max(.001,.58*length(fwidth(p)));
      vec4 sand=texture2D(grain,p*.051);
      vec4 micro=texture2D(grain,p*.326);
      vec4 dust=texture2D(grain,p*.014);
      // Offset the joints of the radial concrete slabs by half a bay.
      // Each bay has a weathered bevel and a slightly different aggregate.
      float ringId=floor((r-12.)/4.42);
      float azimuth=a+.5+mod(ringId,2.)/48.;
      float grainId=dot(vec2(floor(azimuth*24.),ringId),vec2(.8197,.6383));
      float slab=fract(19.143*fract(grainId*.8353)*fract(grainId+.537));
      vec2 plank=abs(fract(p/vec2(3.72,3.12)+.5)-.5)*vec2(3.72,3.12);
      float joint=min(plank.x,plank.y);
      if(r>8.03) joint=min(section(azimuth,24.)*r*6.283,section((r-12.)/4.42,1.)*4.42);
      float detail=1.-smoothstep(.044,.23,px);
      float pavers=ink(joint,.019,px)*detail;
      float bevel=ink(joint-.059,.017,px)*detail;
      float rings=max(ink(r-10.62,.082,px),ink(r-25.3,.061,px));
      float band=max(ink(r-8.025,.191,px),ink(r-30.412,.328,px));
      float hairline=ink(r-11.787,.028,px)+ink(r-25.694,.031,px);
      float ticks=ink(section(a,144.)*r*6.283,.051,px)*
          ink(r-11.25,.166+.231*step(section(a,24.),.0005),px)*(1.-smoothstep(.049,.27,px));
      float markings=max(ink(r-27.93,.123,px)*smoothstep(.003,.010,section(a,8.)),
                    ink(r-27.57,.021,px));
      float breaks=step(section(a+.0625,8.),.00094)*ink(r-28.71,.54,px);
      float lines=ink(abs(p.y)-4.925,.048,px)*smoothstep(16.,16.4,-p.x)*
                (1.-smoothstep(25.,25.7,-p.x));
      // Steel service gutter, joint plates and radial sand traps.
      float edge=section(a,24.)*6.283*r;
      float gutter=ink(r-30.412,.245,px);
      float slats=ink(section(a,840.)*6.283*r,.042,px)*detail;
      float vent=gutter*smoothstep(.33,.411,edge)*(1.-.53*slats);
      float cleat=ink(r-30.412,.44,px)*ink(edge,.201,px);
      float sockets=ink(length(vec2(section(a,36.)*6.283*r,r-9.43)),.112,px)*detail;
      float rivets=ink(length(vec2(edge-.343,r-26.47)),.053,px)*detail;
      float scuff=.782+.292*sand.a+.209*(micro.g-.5)+.171*(micro.b-.5);
      vec3 deck=mix(vec3(.176,.151,.122),vec3(.343,.287,.231),dust.a);
      deck*=1.+.141*(slab-.5)*step(8.03,r);
      deck*=1.-.133*smoothstep(12.,18.,r);
      deck*=1.-.17*smoothstep(29.,33.5,r);
      deck=mix(deck,vec3(.066,.057,.049),clamp(.74*band+.86*rings+.76*pavers+.58*hairline,0.,1.));
      deck+=vec3(.09,.082,.066)*bevel;
      deck=mix(deck,vec3(.031,.029,.028),max(max(vent,sockets),rivets));
      deck=mix(deck,vec3(.242,.179,.085),cleat);
      // Older sets of skid scars only show through the windblown film near
      // the two pairs of contact points. The actual contact surface stays flat.
      float skid=min(length(vec2((p.x+5.83)*.19,abs(p.y)-2.49)),
                     length(vec2((p.x-.21)*.17,abs(p.y)-1.92)));
      float wear=1.-smoothstep(.114,.836,skid);
      deck*=1.-wear*smoothstep(.248,.672,.43*micro.a+.57*sand.a)*.57;
      float inlay=ink(r-29.39,.052,px)*smoothstep(.38,1.01,edge);
      float paint=clamp(markings+ticks+breaks+lines+inlay*.73,0.,1.);
      deck=mix(deck,vec3(.876,.522,.157),paint*smoothstep(.081,.583,micro.b));
      deck=mix(deck,vec3(.559,.358,.175),smoothstep(.554,.871,.41*dust.b+.59*sand.a)*.432);
      float shadow=getShadowMask();
      vec3 c=deck*scuff*(vec3(.284,.327,.399)+vec3(1.11,.917,.784)*shadow);
      float glint=pow(max(0.,dot(sunlight,reflect(viewRay,vec3(0.,1.,0.)))),13.);
      c+=shadow*vec3(.337,.251,.182)*glint*(.48+.85*micro.b)*(.17+band+.46*rings);
      c*=1.-.49*ink(r-33.56,.153,px);
      // The warm lamp recess is shorter than its support plate.
      float rimArc=section(a+.5/24.,24.)*6.283*r;
      vec2 fixture=vec2(max(0.,rimArc-.64),r-32.654);
      c*=.68+.32*smoothstep(.16,.58,length(fixture));
      c+=vec3(.34,.087,.007)*exp(-4.8*length(fixture));
      // The top is flush. Only the exposed 43 cm outer skirt has a recessed
      // drainage lip, panel joints and sand blown against its lower edge.
      if(pos.y<-.002){
        float drop=-pos.y;
        float arc=section(a,48.)*6.283*r;
        float lip=(1.-smoothstep(.018,.049,abs(drop-.093)));
        float seam=1.-smoothstep(.018,.058,arc);
        float lit=max(0.,dot(sunlight.xz,normalize(p)));
        vec3 skirt=mix(vec3(.059,.046,.036),vec3(.219,.164,.109),sand.b);
        skirt*=(.61+1.28*lit*shadow)*(1.-.66*lip)*(1.-.6*seam);
        skirt+=vec3(.164,.102,.056)*(1.-smoothstep(.014,.027,abs(drop-.042)));
        c=mix(skirt,vec3(.334,.177,.066),.49*smoothstep(.18,.434,drop+micro.b*.059));
      }
      // A local contact term softens the gap under the skids as the gear
      // compresses. Follow the heading on the reciprocal landing approach.
      if(wash.z<8.){
        vec2 local=mat2(heading.x,heading.y,-heading.y,heading.x)*(p-wash.xy);
        float distanceToSkid=min(length(vec2(.293*(local.x+5.9), abs(local.y)-2.5)),
                                 length(vec2(.298*(local.x-.3), abs(local.y)-1.9)));
        float base=1.-smoothstep(.12,.74,distanceToSkid);
        float body=1.-smoothstep(.04,1.,length((local-vec2(2.4,0.))*vec2(.092,.224)));
        c*=1.-.24*body*(1.-smoothstep(.12,8.,wash.z));
        c*=1.-.59*base*(1.-smoothstep(.0,.81,wash.z));
      }
  `,
  )
  const pad = new T.Mesh(new T.CylinderGeometry(PAD, PAD + 0.33, 0.75, 192), material)
  pad.position.y = -0.375
  pad.receiveShadow = true
  pad.name = 'Landing circle | bedrock 01'
  scene.add(pad)

  // Low-profile rim lanterns. All fixtures stay outside the landing footprint.
  const bracket = [
    new T.BoxGeometry(1.94, 0.048, 0.71).translate(0, 0.019, 0),
    new T.BoxGeometry(1.708, 0.081, 0.51).translate(0, 0.082, 0),
    new T.BoxGeometry(1.588, 0.078, 0.16).translate(0, 0.132, 0.154),
  ]
  const lenses = []
  for (const side of [-1, 1]) {
    bracket.push(new T.BoxGeometry(0.133, 0.161, 0.61).translate(side * 0.804, 0.092, 0))
    bracket.push(new T.CylinderGeometry(0.044, 0.059, 0.022, 6).translate(side * 0.804, 0.183, -0.09))
    lenses.push(new T.BoxGeometry(0.66, 0.073, 0.121).translate(side * 0.36, 0.152, -0.081))
  }
  const casing = new T.InstancedMesh(
    mergeGeometries(bracket),
    new T.MeshStandardMaterial({ color: 0x584d41, roughness: 0.596, metalness: 0.573 }),
    24,
  )
  const lamps = new T.InstancedMesh(
    mergeGeometries(lenses),
    new T.MeshBasicMaterial({ color: new T.Color(3.69, 0.912, 0.109), toneMapped: true }),
    24,
  )
  casing.name = 'Apron edge | casings'
  lamps.name = 'Apron edge | amber beacons'
  casing.castShadow = casing.receiveShadow = true
  scene.add(casing, lamps)
  const matrix = new T.Matrix4()
  for (let i = 0; i < 24; i++) {
    const a = ((i + 0.5) * Math.PI) / 12,
      x = Math.sin(a) * 32.654,
      z = Math.cos(a) * 32.654
    matrix.makeRotationY(a)
    matrix.setPosition(x, 0, z)
    casing.setMatrixAt(i, matrix)
    lamps.setMatrixAt(i, matrix)
  }
}

function washStrength(state) {
  const altitude = Math.max(0, state.agl)
  const fullStroke = smooth(0.11, 0.91, state.spread) * smooth(0.41, 4.6, state.amplitude)
  const lift =
    smooth(2, 14, state.hz) * (0.354 + 0.646 * Math.sqrt(sat(state.thrust))) * (0.19 + 0.81 * fullStroke)
  const slip = smooth(32, 80, state.speed) * (1 - smooth(8, 33, altitude))
  return sat(lift * (1 - smooth(3, 38, altitude)) + 0.42 * slip)
}

function dust(scene, uniforms, field) {
  const rnd = random(341)
  const plane = new T.PlaneGeometry(1, 1)
  const geometry = new T.InstancedBufferGeometry()
  geometry.setAttribute('position', plane.attributes.position)
  geometry.setIndex(plane.index)
  const seeds = Float32Array.from({ length: 4 * 224 }, () => rnd())
  geometry.setAttribute('seed', new T.InstancedBufferAttribute(seeds, 4))
  const u = {
    ...uniforms,
    axis: { value: new T.Vector2() },
    source: { value: new T.Vector3() },
    trail: { value: new T.Vector2() },
    wake: { value: Array.from({ length: 9 }, () => new T.Vector4()) },
    amount: { value: 0 },
  }
  const mat = new T.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    vertexShader:
      altitude +
      `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec4 seed;
      uniform vec3 source;
      uniform float seconds;
      uniform vec2 trail;
      uniform vec4 wake[9];
      varying vec3 particle;
      varying vec2 coords;
      uniform vec2 axis;
      varying float sideLight;
      uniform vec3 sunlight;
      void main(){
        // Each particle samples where a wing passed at its emission time.
        // Its absolute world position then follows only gust and lateral drift.
        float rate=.514+.193*seed.z;
        float t=fract(seed.y+seconds*rate);
        float age=t/rate;
        float sampleAt=age*4.;
        int k=int(sampleAt);
        vec4 old=mix(wake[k],wake[k+1],fract(sampleAt));
        float a=6.2831853*seed.x+.475*t;
        float lift=step(.62,seed.w);
        float side=step(.5,fract(11.29*seed.w+4.37*seed.x))*2.-1.;
        vec2 aft=vec2(-axis.y,axis.x);
        vec2 radial=axis*side*abs(cos(a))+aft*sin(a);
        float dist=(1.9+24.*t)*(.48+.72*seed.z);
        float rush=smoothstep(24.,75.,length(trail));
        float bend=1.45*smoothstep(.04,.96,old.w);
        float lobe=(2.4+16.35*sin(bend))*(.54+.57*seed.z);
        float curl=sin(age*4.2+seed.x*2.46);
        vec2 origin=axis*side*(lobe+rush*t*(7.+3.*curl))+aft*(.55+12.*cos(bend));
        vec2 p=old.xy+origin+dist*radial*(1.-.51*rush)+age*vec2(2.4,-1.35);
        float h=mix(surface(p),0.,1.-smoothstep(34.,35.,length(p)));
        float span=3.31+seed.y*3.39+t*(9.+seed.z*8.5+3.*rush);
        float y=h+.34+.89*seed.w+lift*t*(3.51+2.22*seed.x+5.5*rush)+.42*sin(2.5*t);
        y+=rush*t*(1.27+1.16*curl);
        vec4 mv=viewMatrix*vec4(p.x,y,p.y,1.);
        float atten=old.z*smoothstep(2.2,9.2,-mv.z)*smoothstep(0.,.094,t)*(1.-smoothstep(.48,1.,t));
        // Backlit particles between the aircraft and a low lens contribute
        // much less than the denser lee plume seen around its silhouette.
        float centre=(viewMatrix*vec4(source,1.)).z;
        float foreground=smoothstep(-3.,1.,mv.z-centre);
        float lowEye=1.-smoothstep(3.,16.,cameraPosition.y-source.y);
        atten*=1.-foreground*lowEye*(.883-.353*rush);
        mv.xy+=position.xy*vec2(span,span*(.31+.429*seed.w));
        gl_Position=projectionMatrix*mv;
        particle=vec3(position.xy,atten);
        coords=position.xy*.329+seed.xz+vec2(.138,-.103)*t;
        sideLight=.5+.5*dot(normalize(vec3(p.x,y,p.y)-cameraPosition),sunlight);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float amount;
      uniform sampler2D grain;
      varying vec3 particle;
      varying vec2 coords;
      varying float sideLight;
      void main(){
        #include <logdepthbuf_fragment>
        vec4 density=texture2D(grain,coords);
        float a=clamp(1.-dot(particle.xy,particle.xy)*4.,0.,1.);
        float m=.79*density.a+.21*density.b;
        float opacity=amount*particle.z*a*smoothstep(.123,.77,m);
        float light=smoothstep(.095,.861,m+.81*particle.y+.209*sideLight);
        vec3 c=mix(vec3(.261,.093,.028),vec3(1.242,.70,.326),light);
        gl_FragColor=vec4(c,opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const m = new T.Mesh(geometry, mat)
  m.frustumCulled = false
  m.renderOrder = 24
  m.visible = false
  m.name = 'Lift | rotor wash'
  scene.add(m)
  const past = pose('show')
  let strength = 0,
    lastTime
  return (state, dt, quality) => {
    const target = washStrength(state)
    const slip = smooth(32, 80, state.speed) * (1 - smooth(8, 33, state.agl))
    // A paused seek can jump straight from distant cruise to touchdown.
    // Discard any dust trail from the previous location on that frame.
    const seek =
      Number.isFinite(state.t) &&
      (state.mode === 'show' ||
        state.t < lastTime ||
        state.t - lastTime > 0.25 ||
        (dt === 0 && state.t !== lastTime))
    lastTime = state.t
    if (seek || dt > 0) {
      const v = u.trail.value
      if (seek) v.set(-state.vx || 0, -state.vz || 0)
      else {
        const gain = 1 - Math.exp(-8 * dt)
        v.x += gain * (-(state.vx || 0) - v.x)
        v.y += gain * (-(state.vz || 0) - v.y)
      }
      v.clampLength(0, 96)
      strength = seek
        ? target
        : strength + (target - strength) * (1 - Math.exp(-(target > strength ? 4.4 + 5.6 * slip : 2.7) * dt))
      if (seek) uniforms.seconds.value = state.t
    }
    uniforms.wash.value.set(state.x, state.z, state.y, strength)
    // Nine quarter-second samples make the wake a function of the show
    // timeline. No hidden simulation history survives a cut, pause or rewind.
    const path = u.wake.value
    let peak = strength
    for (let i = 0; i < path.length; i++) {
      const age = 0.25 * i
      if (state.mode === 'show' && i > 0) {
        sampleDemo(past, state.t - age, field)
        const opacity = washStrength(past)
        path[i].set(past.x, past.z, opacity, past.spread)
        peak = Math.max(peak, opacity)
      } else {
        const drift = u.trail.value
        path[i].set(state.x + age * drift.x, state.z + age * drift.y, strength, state.spread)
      }
    }
    m.visible = peak > 0.006
    if (!m.visible) return
    geometry.instanceCount = quality >= 2 ? 224 : quality === 1 ? 166 : 98
    u.axis.value.set(-Math.sin(state.yaw || 0), -Math.cos(state.yaw || 0))
    for (const point of path) point.z /= peak
    u.amount.value = (peak * (82 + 24 * slip)) / geometry.instanceCount
    u.source.value.set(state.x, state.y, state.z)
  }
}

export function createDesert(scene, field, cinematic = false) {
  const { height, crest, limit, width, elevations, light, noise } = field
  const depth = new T.DataTexture(elevations, width, width, T.RedFormat, T.FloatType)
  depth.needsUpdate = true
  const shades = new T.DataTexture(light, width, width)
  shades.magFilter = T.LinearFilter
  shades.minFilter = T.LinearMipmapLinearFilter
  shades.generateMipmaps = shades.needsUpdate = true

  const uniforms = {
    wash: { value: new T.Vector4(0, 0, 0, 0) },
    land: { value: depth },
    filteredLand: { value: distantHeights(elevations, width) },
    slopes: { value: shades },
    sunlight: { value: SUN },
    geology: { value: geology() },
    relief: { value: sandRelief() },
    grain: { value: texture(noise) },
    seconds: { value: 0 },
    showClearing: { value: true },
    heading: { value: new T.Vector2(1, 0) },
    lodRadius: { value: 80 },
  }
  scene.fog = new T.FogExp2(0xf1d0a8, 0.000664)
  scene.background = new T.Color(0xf1d0a8)
  const sun = new T.DirectionalLight(0xffdcac, 3.72)
  const lightTarget = sun.target
  sun.name = 'Low sun'
  lightTarget.name = 'Light focus'
  sun.position.copy(SUN).multiplyScalar(92)
  sun.castShadow = true
  // At 430 m altitude even a low sun must keep the real aircraft shadow
  // within the light's depth range. Keep the bias constant in metres.
  Object.assign(sun.shadow.camera, { left: -36, right: 36, bottom: -36, top: 36, near: 1, far: 1720 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = 0.024
  sun.shadow.bias = -0.0000122
  sun.shadow.radius = 1.42
  const fill = new T.HemisphereLight(0xfff0db, 0xe6b486, 1.39)
  const rim = new T.DirectionalLight(0xb0d5fc, 0.761)
  rim.position.set(-6, 6, 3)
  scene.add(sun, lightTarget, fill, rim)
  sky(scene, uniforms)
  const updateMoons = addMoons(scene, uniforms, noise, skyRadiance)
  const updateTiles = ground(scene, uniforms, field, cinematic)
  const updateScree = addScree(scene, uniforms, field, altitude, litShader)
  deck(scene, uniforms)
  stacks(scene, uniforms)
  const updateWash = dust(scene, uniforms, field)

  function update(camera, state, dt, quality = 2) {
    dt = state.paused ? 0 : state.slow ? dt * 0.05 : dt
    uniforms.seconds.value += dt
    uniforms.showClearing.value = state.mode !== 'show'
    uniforms.heading.value.set(Math.cos(state.yaw || 0), Math.sin(state.yaw || 0))
    lightTarget.position.set(state.x, state.y + 2.9, state.z)
    sun.position.copy(lightTarget.position).addScaledVector(SUN, 92)
    updateMoons(camera)
    const frustum = updateTiles(camera, quality)
    updateScree(camera, quality, frustum)
    updateWash(state, dt, quality)
  }
  return { height, crest, update, sun, lightTarget, limit, uniforms }
}
