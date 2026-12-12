import * as T from 'three'
import { wingIds as ids } from './lab.js'

const rad = Math.PI / 180
const { clamp, smoothstep } = T.MathUtils

// Bind only the blade: fork, bearings and main hinge are rigid. The relative
// offset comes from the difference between hinge phase and delayed tip phase.
const flexTransform = `transformed.xyz += wingFlex.wxy * flexX * (.81 + .19 * flexX);
                       #include <project_vertex>`

function flexMaterial(base, bend) {
  const m = base.clone()
  // Keep one material permutation across spool-up. During a short crossover
  // we blend real vertices with their integrated exposure, then draw only one.
  m.transparent = true
  m.forceSinglePass = true
  m.customProgramCacheKey = () => base.customProgramCacheKey() + ':flex-v2'
  m.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile.call(m, shader, renderer)
    shader.uniforms.wingFlex = bend
    shader.vertexShader =
      'uniform vec4 wingFlex;\n' +
      shader.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
       float flexX = max(0.,position.x - 4.) * wingFlex.z;
       float slope = (.81 + .38*flexX) * wingFlex.z;
       objectNormal.x -= dot(objectNormal.yz,wingFlex.xy) * slope;`,
        )
        .replace('#include <project_vertex>', flexTransform)
  }
  return m
}

// Matching depth pass for the inspection mesh. The two complementary
// thresholds hand coverage to the moving envelope as the shutter opens.
function flexDepth(bend, shutter) {
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  depth.customProgramCacheKey = () => 'wing-flex-depth-v1'
  depth.onBeforeCompile = (shader) => {
    shader.uniforms.wingFlex = bend
    shader.uniforms.shutter = shutter
    shader.vertexShader =
      'uniform vec4 wingFlex;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        'float flexX=max(0.,position.x-4.)*wingFlex.z;\n' + flexTransform,
      )
    shader.fragmentShader =
      'uniform vec4 shutter;\n' +
      shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        `
        float threshold=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        if (threshold < shutter.x) discard;
      `,
      )
  }
  return depth
}

// The moving blade proxy follows the leading edge and the detached trailing rail
// of the actual loft. Each slice has independent coverage, including at grazing
// angles where a flat alpha plane would disappear.
function exposureGeometry(length) {
  const points = [],
    indices = []
  function ribbon(rows) {
    for (let i = 0; i < rows.length; ++i) {
      const [x, leading, trailing, thickness] = rows[i]
      const j = points.length / 5
      for (const sign of [-1, 1])
        points.push(x, 0.5 * (leading + trailing), 0.5 * (leading - trailing), sign, thickness)
      if (i) indices.push(j - 2, j - 1, j, j, j - 1, j + 1)
    }
  }
  const rows = [
    [2.86, 0.16, -0.14, 0.092],
    [4.03, 0.27, -0.257, 0.103],
    [5.72, 0.449, -0.607, 0.102],
  ]
  for (let n = 0; n <= 12; n++) {
    const t = n / 12
    rows.push([6.818 + (length - 9.338) * t, 0.47 - 0.04 * t, -0.71 - 0.005 * t, 0.101 - 0.028 * t])
  }
  rows.push([length - 0.322, 0.323, -0.095, 0.038], [length, 0.227, 0.035, 0.026])
  ribbon(rows)
  const rail = [
    [3.861, -0.189],
    [6.401, -0.959],
  ]
  for (let k = 1; k <= 10; ++k) rail.push([6.401 + ((length - 8.961) * k) / 10, -0.959 - (0.051 * k) / 10])
  rail.push([length - 0.299, -0.277], [length - 0.153, 0.117])
  ribbon(rail.map(([x, c]) => [x, c + 0.047, c - 0.047, 0.041]))
  const pos = new T.InterleavedBuffer(new Float32Array(points), 5)
  const geo = new T.InstancedBufferGeometry()
  geo.setAttribute('position', new T.InterleavedBufferAttribute(pos, 3, 0))
  geo.setAttribute('profile', new T.InterleavedBufferAttribute(pos, 2, 3))
  geo.setIndex(indices)
  geo.boundingSphere = new T.Sphere(new T.Vector3(length * 0.5, 0, 0), length * 0.62)
  return geo
}

const exposureVertex = `
#include <common>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
attribute vec2 profile;
uniform vec4 motion;  // time, neutral angle, amplitude, angle of attack
uniform vec4 shape;   // side, span, elastic lag, figure-eight width
uniform vec4 shutter; // crossfade, inverse samples, highlight, exposure interval
varying vec4 band;
varying vec3 lightRGB;

vec3 yaw(vec3 p,float c,float s) {
  return vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z);
}
void main() {
  float l=position.x;
  float edge=profile.x;
  float t=max(0.,l-4.)/(shape.y-4.);
  float delay=shape.z*t*(.81+.19*t);
  // Reserve one ribbon for the shutter centroid. It restores the thin
  // edge-on spar at speed without adding a draw or duplicating the skin.
  bool core=gl_InstanceID==0;
  float stepPhase=shutter.y/(1.-shutter.y);
  float slot=(float(gl_InstanceID)-.5)*stepPhase-.5;
  // At full speed the quadrature nodes stay in place. A moving lobe in their
  // weights conveys phase without a strobing collection of discrete copies.
  float p=core?motion.x:slot*PI2;
  float phi=p-delay;
  float centerPhase=motion.x-delay;
  float speed=smoothstep(.045,.982,shutter.w);
  float arc=(.26+.74*smoothstep(2.75,6.5,l))*speed;
  // Mean of a sinusoid over a centred shutter interval is sin(t)*sinc(dt/2).
  // The twice-per-beat sweep follows its own, shorter wavelength.
  float halfPhase=max(.001,shutter.w*PI*.5);
  float mean=core?mix(1.,sin(halfPhase)/halfPhase,smoothstep(2.85,7.,l)):1.;
  float twist=.012+motion.w*mix(cos(centerPhase),cos(phi),arc)*mean;
  float a=motion.y+motion.z*mix(sin(centerPhase),sin(phi),arc)*mean;
  float yawSignal=mix(sin(2.*centerPhase),sin(2.*phi),arc);
  if(core) yawSignal*=mean*cos(halfPhase);
  float b=shape.x*shape.w*(yawSignal-sin(2.*motion.x));
  float ca=cos(a),sa=sin(a),cb=cos(b),sb=sin(b);
  vec3 span=yaw(vec3(ca,sa,0.),cb,sb);
  vec3 up=yaw(vec3(-sa,ca,0.),cb,sb);
  vec3 across=yaw(vec3(0.,0.,-shape.x),cb,sb);
  vec3 chord=across*cos(twist)+up*sin(twist);
  vec3 norm=up*cos(twist)-across*sin(twist);
  vec3 center=span*l+chord*position.y;
  vec4 mvPosition=modelViewMatrix*vec4(center,1.);
  vec3 viewDir=-normalize(mvPosition.xyz);
  mat3 basis=mat3(modelViewMatrix);
  vec3 perp=cross(viewDir, basis*span);
  perp*=inversesqrt(max(.00001,dot(perp,perp)));
  float facing=dot(perp,basis*chord);
  float halfWidth=abs(facing)*position.z + abs(dot(perp,basis*norm))*profile.y;
  float dv=dot(perp,basis*(up*(motion.z*cos(phi))+across*(2.*shape.w*cos(2.*phi))))*l;
  float smear=abs(dv)*PI2*stepPhase*arc;
  // A little chordwise flex at reversal keeps the outer envelope soft.
  float radial=l/shape.y;
  float incidence=abs(dot(perp,basis*up));
  float softness=.071+.164*shutter.w;
  smear+=incidence*motion.z*l*softness*radial*arc;
  if(core) smear=(.02+.075*speed)*incidence*motion.z*l;
  // Widen fast samples to their projected integration footprint and conserve
  // their optical thickness. This eliminates gaps between consecutive samples.
  float support=halfWidth+.69*smear;
  float resolved=halfWidth/max(.0001,support);
  mvPosition.xyz+=edge*perp*support;
  // Normalized circular shutter function. The finite Fourier series has
  // degree 8, so even the nine remaining samples keep constant integrated energy.
  // Fixed positions also avoid pops as the integrated phase wraps at 2π.
  float m=cos(p-motion.x);
  float lobe=1.+(.86-.36*shutter.w)*m+.135*(2.*m*m-1.);
  float exposure=mix(5.092152*pow2(pow2(pow2(.5+.5*m))),lobe,speed);
  // Conserve legibility near the hub. The far end is seen only briefly at a
  // given position; its narrow tip dissolves into the bright desert glare.
  float taper=1.-.612*smoothstep(.145,.78,radial)-.266*smoothstep(.73,1.,radial);
  // Suppress the hard edges of the projected sine envelope from the chase
  // camera while retaining the glints and broad surfaces seen from above.
  float thin=incidence*speed;
  float inversion=smoothstep(.47,1.,abs(sin(phi)));
  taper=mix(.95,taper,mix(.42,1.,thin)*speed);
  taper*=smoothstep(2.85,4.21,l)*(1.-.42*thin*inversion);
  taper*=1.-.21*smoothstep(.7,1.5,shutter.w)*thin;
  float density=(2.46+.98*(1.-abs(facing)))*exposure*stepPhase*taper*shutter.x;
  if(core){
    float carry=(.41+.43*incidence+.17*(1.-speed)+.11*thin)*(1.-.54*smoothstep(.70,1.,radial));
    density=carry*smoothstep(2.85,4.12,l)*shutter.x;
  }
  band=vec4(edge,resolved,density,l);
  vec3 wn=mat3(modelMatrix)*norm;
  float sky=abs(wn.y);
  vec3 sun=normalize(vec3(.65,.435,-1.));
  vec3 hv=viewDir+mat3(viewMatrix)*sun;
  hv*=inversesqrt(max(.00001,dot(hv,hv)));
  vec3 normalV=basis*norm;
  float spec=pow(min(1.,abs(dot(normalV,hv))),24.);
  float fresnel=pow(1.-clamp(abs(dot(normalV,viewDir)),0.,1.),4.);
  float gleam=.26+.74*pow2(cos(3.*phi+.21*l+.57*sin(motion.x)));
  float incidenceSun=abs(dot(wn,sun));
  lightRGB=mix(vec3(.023,.022,.021),vec3(.066,.059,.050),sky)
        + vec3(.231,.168,.089)*spec
        + vec3(.389,.302,.205)*incidenceSun*fresnel*gleam;
  if(core) lightRGB=lightRGB*.66+vec3(.31,.21,.114)*spec;
  lightRGB+=shutter.z*vec3(.33,.132,.026);
  gl_Position=projectionMatrix*mvPosition;
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}`
const exposureFragment = `
#include <common>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
varying vec4 band;
varying vec3 lightRGB;
void main(){
  #include <logdepthbuf_fragment>
  float u=abs(band.x);
  float softness=mix(.93,.08,band.y);
  float envelope=1.-smoothstep(1.-softness,1.,u);
  float density=band.z * band.y * envelope / (1.-.5*softness);
  float edge=smoothstep(.68,.92,u)*band.y;
  float seams=1.-.142*(1.-smoothstep(.003,.046,abs(fract(band.w*.603)-.5)))
                         *(1.-smoothstep(5.,15.,band.w));
  float rim=edge*(.36+.64*smoothstep(.2,.95,band.y));
  gl_FragColor=vec4(lightRGB*seams+vec3(.35,.254,.146)*rim,1.-exp(-density));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`

// Project the swept envelope once in the shadow camera. Ordered coverage
// avoids both solid fan-shaped shadows and flickering single-blade shadows.
function exposureDepth(uniforms) {
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide })
  depth.customProgramCacheKey = () => 'wing-envelope-v1'
  depth.onBeforeCompile = (shader) => {
    shader.uniforms.motion = uniforms.motion
    shader.uniforms.shape = uniforms.shape
    shader.uniforms.shutter = uniforms.shutter
    shader.vertexShader =
      'uniform vec4 motion; uniform vec4 shape; uniform vec4 shutter; attribute vec2 profile; varying float coverage;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
        if (gl_InstanceID != 0) { gl_Position=vec4(2.,2.,2.,1.); return; }
        float arc=smoothstep(.045,.982,shutter.w);
        float angle=motion.y+motion.z*sin(motion.x)*(1.-arc);
        vec3 span=vec3(cos(angle),sin(angle),0.);
        vec3 up=vec3(-span.y,span.x,0.);
        vec3 chord=vec3(0.,0.,-shape.x);
        vec3 center=span*position.x + chord*position.y;
        vec4 mvPosition=modelViewMatrix*vec4(center,1.);
        vec3 perp=normalize(cross(vec3(0.,0.,1.),mat3(modelViewMatrix)*span)+vec3(.00001));
        float height=abs(dot(perp,mat3(modelViewMatrix)*up));
        float width=abs(dot(perp,mat3(modelViewMatrix)*chord))*position.z + height*profile.y;
        float support=width+height*motion.z*position.x*arc;
        coverage=shutter.x*min(1.,width/max(support,.00001));
        mvPosition.xyz+=profile.x*perp*support;
        gl_Position=projectionMatrix*mvPosition;
      `,
      )
    shader.fragmentShader =
      'varying float coverage;\n' +
      shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        `
        float threshold=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        if (threshold>coverage) discard;
      `,
      )
  }
  return depth
}

function wingFor(id, nodes) {
  const sweep = nodes.get('Sweep' + id),
    flap = nodes.get('Flap' + id),
    feather = nodes.get('Feather' + id)
  if (!sweep || !flap || !feather) throw new Error('Missing articulation ' + id)
  const side = id[0] === 'L' ? -1 : 1,
    top = id[1] === 'U',
    aft = id[2] === '2'
  const span = (top ? 26.006 : 25.92) - Math.abs(sweep.position.z)
  const spreadAngle = rad * (top ? (aft ? 77.5 : 90.5) : aft ? 72 : 96)
  const foldedAngle = rad * (aft ? 2.48 : 6.3)
  const atRest = rad * (aft ? -0.54 : 0.55)
  const trim = rad * ((top ? 5.17 : -3) + (aft ? -0.2 : 0.2))
  const bend = { value: new T.Vector4(0, 0, 1 / (span - 4), 0) }
  const originals = []
  const forks = flap.children.filter((o) => o !== feather)
  const variants = new Map()
  feather.traverse((o) => {
    if (!o.isMesh) return
    const source = o.material
    if (!variants.has(source)) variants.set(source, flexMaterial(source, bend))
    originals.push([o, source, o.castShadow, o.customDepthMaterial])
    o.material = variants.get(source)
  })

  const motion = new T.Vector4(),
    shape = new T.Vector4(side, span, 0, 0),
    shutter = new T.Vector4()
  const proxy = new T.Mesh(
    exposureGeometry(span),
    new T.ShaderMaterial({
      uniforms: {
        ...T.UniformsUtils.clone(T.UniformsLib.fog),
        motion: { value: motion },
        shape: { value: shape },
        shutter: { value: shutter },
      },
      vertexShader: exposureVertex,
      fragmentShader: exposureFragment,
      side: T.DoubleSide,
      forceSinglePass: true,
      depthWrite: false,
      transparent: true,
      fog: true,
    }),
  )
  const solidDepth = flexDepth(bend, proxy.material.uniforms.shutter)
  for (const [mesh] of originals) mesh.customDepthMaterial = solidDepth
  proxy.customDepthMaterial = exposureDepth(proxy.material.uniforms)
  proxy.name = 'Exposure_' + id
  proxy.userData.wingId = id
  // The transparent airfoil must composite over the much more distant
  // wash. Both keep depth testing against the hull and the opaque terrain.
  proxy.renderOrder = 25
  proxy.visible = false
  proxy.raycast = () => {}
  sweep.add(proxy)
  let selected = false
  function apply(state, quality) {
    const {
      phase = 0,
      spread = 1,
      hz = 0,
      amplitude = 5.9,
      twist = 7,
      phaseLag = 1.12,
      selectedWing = 'all',
      slow = false,
      wire = false,
    } = state
    const single = !!selectedWing && selectedWing !== 'all'
    const active = !single || selectedWing === id
    const st = clamp(spread, 0, 1)
    // The long front wrists clear first. Smooth both ends so the parked
    // edges never snap and the reverse sequence nests the aft pair first.
    const u = smoothstep(st, aft ? 0.085 : 0, aft ? 1 : 0.92)
    const wristRoll = smoothstep(u, 0.17, 0.68) * (1 - smoothstep(u, 0.73, 1)) * (1 - smoothstep(hz, 0, 4))
    const spool = smoothstep(hz, 0, 4.9) * smoothstep(u, 0.24, 0.98)
    const strength = active ? spool : 0
    // Differential stroke follows the bank and pitch commands. Positive
    // bank is a left turn, so the starboard wing supplies a little more lift.
    const bank = state.roll || 0,
      pitch = state.pitch || 0
    const load =
      state.mode === 'flight' || state.mode === 'show'
        ? clamp(side * bank * 0.108 + (aft ? -1 : 1) * pitch * 0.153, -0.1, 0.1)
        : 0
    const requested = rad * clamp(amplitude * (1 + load), 0, 9) * spool
    const angle = active ? requested : 0
    const twistAngle = rad * twist * strength
    const lag = (0.188 + 0.385 * smoothstep(hz, 4, 24)) * strength
    const yawWidth = 0.146 * angle
    const phi = phase + (aft ? phaseLag : 0) + (top ? 0 : 2.17)
    let neutral = atRest + (trim - atRest) * u
    // Reserve clearance for the *relative* stroke. At parked height the
    // lower bank needs extra dihedral, so the upper bank lifts with it.
    const bottomSelected = selectedWing === id[0] + 'D' + id[2]
    const pairActive = active || bottomSelected
    const lowerStroke = !single || bottomSelected ? requested : 0
    // Down-going tips on a bank can be metres lower than the fuselage.
    const bankDrop = Math.max(0, -side * Math.sin(bank) * 26)
    const deck = Math.max(-2, (state.agl ?? 5) - bankDrop)
    const lowerRest = atRest + (rad * (aft ? -3.2 : -2.8) - atRest) * u
    const lowerTrim = Math.max(
      lowerRest,
      lowerStroke -
        Math.asin(Math.min(0.92, ((aft ? 3.077 : 3.354) + deck - 0.42) / (aft ? 23.598 : 23.007))),
    )
    if (top && pairActive) {
      // max |sin(t)-sin(t+2.17)| ≈ 1.77; dihedral offsets leave free space
      // even while the inspector moves only the lower blade at high stroke.
      const delta = (single ? 1.06 : 1.83) * requested - 0.054
      neutral = Math.max(neutral, lowerTrim + delta)
    } else if (!top) neutral = lowerTrim
    neutral += wristRoll * rad * (top ? 1.8 : 0.75)
    const blur = clamp(state.blur ?? 1, 0, 1.5)
    // Exposure never alters the physical beat. Sharp inspection, pause and
    // a zero shutter expose the real airfoils at precisely the current phase.
    const velocity = slow || wire || state.paused ? 0 : hz * strength * blur
    const fade = smoothstep(velocity, 2.75, 10.5) * smoothstep(angle, 0, 0.016)
    const interval = Math.min(1.5, velocity / 18)
    const stabilise = fade * smoothstep(interval, 0.045, 0.982)
    const stroke = angle * Math.sin(phi)
    const yaw = yawWidth * Math.sin(2 * phi)
    // Airborne stow tucks the leading pair closer to the tail boom than
    // parked stow. Blend out before the power stroke comes back.
    const tuck =
      state.stage === 'diving' || state.stage === 'recovering'
        ? rad * (aft ? 1.8 : 4) * (1 - smoothstep(st, 0.07, 0.37))
        : 0
    sweep.rotation.y = side * (foldedAngle + u * (spreadAngle - foldedAngle) + yaw - tuck)
    flap.rotation.z = neutral + stroke
    // Preserve the actual hinge angle. The visible fork is optically damped
    // about its hinge only when the rest of the blade is exposure-averaged.
    for (const fork of forks) fork.rotation.z = -stroke * 0.84 * stabilise
    const featherAngle =
      side * (0.012 + twistAngle * Math.cos(phi - 0.18 * lag) + rad * (top ? 21 : -14) * wristRoll)
    feather.rotation.x = featherAngle

    // Express the delayed tip in the feather's actual local frame, including
    // the small X contraction. This preserves span under twist instead of
    // stretching the foil sideways at the top and bottom of each stroke.
    const tipPitch = neutral + angle * Math.sin(phi - lag)
    const tipYaw = side * (yawWidth * Math.sin(2 * (phi - lag)) - yaw)
    const along = span * Math.cos(tipPitch),
      above = span * Math.sin(tipPitch)
    const x = along * Math.cos(tipYaw),
      z = -along * Math.sin(tipYaw)
    const sinFlap = Math.sin(flap.rotation.z),
      cosFlap = Math.cos(flap.rotation.z)
    const y = above * cosFlap - x * sinFlap
    const sinTwist = Math.sin(featherAngle),
      cosTwist = Math.cos(featherAngle)
    bend.value.x = y * cosTwist + z * sinTwist
    bend.value.y = z * cosTwist - y * sinTwist
    bend.value.w = x * cosFlap + above * sinFlap - span
    const chosen = id === selectedWing
    if (chosen !== selected) {
      selected = chosen
      for (const m of variants.values())
        m.emissive.setRGB(chosen ? 0.3 : 0, chosen ? 0.098 : 0, chosen ? 0.011 : 0)
    }
    for (const m of variants.values()) {
      m.wireframe = !!wire
      m.opacity = (1 - fade) * (1 - 0.44 * fade)
      m.depthWrite = fade < 0.002
    }
    proxy.visible = fade > 0
    proxy.castShadow = quality > 0
    feather.visible = fade < 1
    shutter.x = fade
    if (proxy.visible) {
      const count = quality === 0 ? 10 : quality === 1 ? 16 : 24
      proxy.geometry.instanceCount = count
      motion.set(phi, neutral, angle, twistAngle)
      shape.z = lag
      shape.w = yawWidth
      shutter.set(fade, 1 / count, chosen ? 1 : 0, interval)
    }
  }
  function dispose() {
    for (const [obj, mat, shadow, depth] of originals) {
      obj.material = mat
      obj.castShadow = shadow
      obj.customDepthMaterial = depth
    }
    solidDepth.dispose()
    for (const material of variants.values()) material.dispose()
    for (const fork of forks) fork.rotation.z = 0
    feather.visible = true
    sweep.remove(proxy)
    proxy.customDepthMaterial.dispose()
    proxy.material.dispose()
    proxy.geometry.dispose()
  }
  return { sweep, apply, dispose }
}

export function createWings(ship) {
  const nodes = new Map()
  ship.traverse((o) => {
    const match = (o.userData.name || o.name).match(/(Sweep|Flap|Feather)[_ ]([LR][UD][12])$/)
    if (match) nodes.set(match[1] + match[2], o)
  })
  const wings = ids.map((id) => wingFor(id, nodes))
  return {
    ids: ids.slice(),
    pivots: new Map(wings.map((w, i) => [ids[i], w.sweep])),
    update(state, dt, quality = 2) {
      for (const w of wings) w.apply(state, quality)
    },
    dispose() {
      for (const w of wings) w.dispose()
    },
  }
}
