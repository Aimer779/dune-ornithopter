// Offline optics for the film. All moving geometry, weather, flight and
// camera poses still come from the same scene and clock as the web game.
import * as T from 'three'
import { makeWorld } from './world.js'
import { createTerrainField } from './terrain-field.js'
import { sampleDemo, shots, showDuration } from './demo.js'
import { Director, demoCamera } from './views.js'
import { pose } from './flight.js'

const quad = `
varying vec2 st;
void main() { st = uv; gl_Position = vec4(position.xy,0.,1.); }`

function pass(uniforms, fragmentShader, sum = false) {
  const mesh = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      vertexShader: quad,
      fragmentShader,
      uniforms,
      transparent: sum,
      blending: sum ? T.AdditiveBlending : T.NoBlending,
      depthTest: false,
      depthWrite: false,
      toneMapped: !sum,
    }),
  )
  mesh.frustumCulled = false
  return mesh
}

// Reject isolated silhouettes by sampling both sides. The cavity term is
// local in metres so it can shade gear recesses without darkening the sky.
const exposure = `
varying vec2 st;
uniform sampler2D light, zBuffer;
uniform vec2 pixel, planes;
uniform float weight, phase, focal;
float metres(vec2 uv){
  float z=texture2D(zBuffer,uv).r;
  return planes.x*planes.y/(planes.y-(planes.y-planes.x)*z);
}
float rising(float d){
  return d*inversesqrt(1.+d*d)*(1.-smoothstep(3.,15.,abs(d)));
}
void main(){
  vec3 c=texture2D(light,st).rgb;
  float z=metres(st);
  if(z < 210.){
    float r=clamp(.163*focal/max(z,1.),1.8,32.)*pixel.y;
    float occ=0.;
    // A rotating pair samples straight (sloped) surfaces symmetrically.
    float a=phase+3.14159*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
    vec2 dir=vec2(cos(a),sin(a));
    for(int i=0;i<5;i++){
      float dist=r*(.38+float(i)*.61);
      vec2 d=dir*dist*vec2(pixel.x/pixel.y,1.);
      float metric=focal*pixel.y/(dist*z);
      vec2 h=vec2(z-metres(st-d),z-metres(st+d))*metric;
      // Normal slopes cancel, leaving the opposing walls of a recess.
      occ+=max(0.,rising(h.x)+rising(h.y)-.08);
      dir=mat2(.362,.932,-.932,.362)*dir;
    }
    c*=1.-.43*min(1.,.19*occ)*(1.-smoothstep(90.,210.,z));
  }
  gl_FragColor=vec4(max(c,0.)*weight,1.);
}`

const film = `
varying vec2 st;
uniform sampler2D negative;
uniform float scale,seed,transmission;
uniform vec3 sunSpot;
// Only hot light reaching the lens can produce a ghost. When a strut or
// a wing eclipses the solar disc the streak falls away with its radiance.
vec3 glint(vec2 uv){
  vec2 p=sunSpot.xy;
  if(sunSpot.z<=0. || any(greaterThan(abs(p-.5),vec2(.5)))) return vec3(0.);
  float light=textureLod(negative,p,max(0.,scale+3.46)).g;
  float w=smoothstep(1.4,7.9,light)*(1.-smoothstep(.46,.501,max(abs(p.x-.5),abs(p.y-.5))));
  vec2 axis=(p-.5)*vec2(1.778,1.);
  vec2 ray=(uv-.5)*vec2(1.778,1.);
  vec2 d=ray-axis;
  float halo=.073*exp(-7.1*length(d));
  float slit=.238*exp(-abs(d.x)*5.8)/(1.+43000.*d.y*d.y);
  float ring=length(ray+axis*.52);
  float bloom=exp(-71.*length(ray+axis*.231))+.081*exp(-8.*ring);
  float ghost=smoothstep(.038,.05,ring)*(1.-smoothstep(.05,.089,ring));
  return w*(vec3(1.14,.726,.28)*(halo+slit)+vec3(.066,.093,.086)*(bloom+.052*ghost));
}
vec3 blur(float lod){
  float level=max(lod+scale,0.);
  vec2 d=vec2(.41)*exp2(level)/vec2(textureSize(negative,0));
  return .25*(textureLod(negative,st+d,level).rgb+textureLod(negative,st-d,level).rgb+
              textureLod(negative,st+vec2(d.x,-d.y),level).rgb+textureLod(negative,st+vec2(-d.x,d.y),level).rgb);
}
float rand(vec2 p){
  vec3 t=fract(vec3(p.xyx)*vec3(.1097,.1034,.0973));
  t+=dot(t,t.yzx+33.33+seed);
  return fract((t.x+t.y)*t.z);
}
void main(){
  vec3 c=textureLod(negative,st,0.).rgb;
  vec3 small=blur(2.);
  vec3 medium=blur(4.);
  vec3 broad=blur(6.);
  vec3 flare=small*.43+medium*.34+broad*.23;
  // Diffusion and a warm highlight shoulder. Scene-linear light is exposed
  // and tone mapped only once, after integrating the whole shutter.
  vec3 hot=max(flare-vec3(.81,.69,.54),vec3(0.));
  c=mix(c,flare,.039)+hot*vec3(.18,.123,.080)+glint(st);
  c=max(vec3(0.),c+.083*(c-small));
  vec2 offset=(st-.5)*vec2(1.,.82);
  c*=1.-.54*dot(offset,offset);
  float y=dot(c,vec3(.2126,.7152,.0722));
  vec3 ice=vec3(.832,.984,1.21);
  c*=mix(ice, vec3(1.03,1.005,.96),smoothstep(.005,.33,y));
  c=mix(vec3(y),c,.967);
  gl_FragColor=vec4(max(c,vec3(.0001)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  vec3 printColor=gl_FragColor.rgb;
  float grain=rand(gl_FragCoord.xy)-rand(gl_FragCoord.yx+vec2(151.,37.));
  printColor=vec3(.017,.022,.03)+vec3(.975,.959,.936)*smoothstep(vec3(-.084),vec3(1.08),printColor);
  gl_FragColor=vec4(transmission*(printColor+grain*.009),1.);
}`

class Lens extends Director {
  camera(pos, target, ...args) {
    this.focus = pos.distanceTo(target)
    super.camera(pos, target, ...args)
  }
}

export async function cameraUnit(host, width, height, samples) {
  const field = createTerrainField()
  const w = await makeWorld(host, field, true)
  const { renderer, camera } = w
  if (!(await w.loading)) throw Error('The detailed mesh could not be loaded.')
  const view = new Lens(w)
  const s = pose('show')
  const gl = renderer.getContext()
  if (!gl.getExtension('EXT_color_buffer_float')) throw Error('16-bit linear targets unavailable')
  w.resize(width, height, 1)
  w.land.sun.shadow.mapSize.set(4096, 4096)
  const frame = new T.WebGLRenderTarget(width, height, {
    type: T.HalfFloatType,
    depthTexture: new T.DepthTexture(width, height, T.UnsignedIntType),
  })
  const negative = new T.WebGLRenderTarget(width, height, {
    type: T.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  const u = {
    light: { value: frame.texture },
    zBuffer: { value: frame.depthTexture },
    planes: { value: new T.Vector2() },
    pixel: { value: new T.Vector2(1 / width, 1 / height) },
    phase: { value: 0 },
    weight: { value: 1 / samples },
    focal: { value: 1 },
  }
  const tone = {
    negative: { value: negative.texture },
    scale: { value: Math.log2(height / 2160) },
    seed: { value: 0 },
    sunSpot: { value: new T.Vector3() },
    transmission: { value: 1 },
  }
  const sum = pass(u, exposure, true),
    print = pass(tone, film)
  const orthographic = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const x = new T.Vector3(),
    y = new T.Vector3()
  const radial = (k) => Math.sqrt((k + 0.5) / samples)
  // The workshop has box lights to expose the edges of inspection panels.
  // For exterior footage, metal should pick up the colour of the real dunes.
  // Capture one small linear panorama at the canopy, once per output frame.
  const cube = new T.WebGLCubeRenderTarget(128, { type: T.HalfFloatType })
  const probe = new T.CubeCamera(0.36, 14000, cube)
  const group = w.plane.group
  const desert = group.parent
  const studio = desert.environment
  const before = desert.onBeforeRender
  const reframe = (_renderer, _scene, cam) => w.land.update(cam, s, 0, 1)
  function reflect() {
    w.stageShow(s)
    group.visible = false
    desert.environment = studio
    renderer.shadowMap.enabled = false
    desert.onBeforeRender = reframe
    probe.position.set(s.x - 5 * Math.cos(s.yaw), s.y + 3.4, s.z + 5 * Math.sin(s.yaw))
    probe.update(renderer, desert)
    desert.onBeforeRender = before
    renderer.shadowMap.enabled = true
    desert.environment = cube.texture
    desert.environmentIntensity = 2.02
    group.visible = true
  }
  function shoot(time, fps = 60) {
    const { index, id } = sampleDemo(s, time, field)
    const next = shots[index + 1]?.[0] ?? showDuration
    const iris = { inspection: 0.016, canopy: 0.014, gear: 0.011, flyby: 0.019 }[id] ?? 0.005
    const shutter = id === 'flyby' ? 0.318 : 0.484
    s.blur = 0.89
    reflect()
    renderer.setRenderTarget(negative)
    renderer.setClearColor(0, 0)
    renderer.clear()
    for (let i = 0; i < samples; i++) {
      // Stratified time samples never mix two shots, even at subsecond cuts.
      const t = Math.min(next - 1e-7, time + (0.5 + shutter * ((i + 0.5) / samples - 0.5)) / fps)
      const shot = sampleDemo(s, t, field)
      camera.clearViewOffset()
      demoCamera(s, shot, w, view)
      const angle = i * 2.39996323
      const radius = samples > 1 ? iris * radial(i) : 0
      const a = Math.cos(angle) * radius,
        b = Math.sin(angle) * radius
      let px = 0,
        py = 0
      if (!shot.inside && radius) {
        // Stratify rays across a circular entrance pupil, then shift the
        // frustum to converge on the camera's original plane of focus.
        const pupil = height / (2 * Math.tan((Math.PI * camera.fov) / 360) * view.focus)
        x.set(1, 0, 0).applyQuaternion(camera.quaternion)
        y.set(0, 1, 0).applyQuaternion(camera.quaternion)
        camera.position.addScaledVector(x, a).addScaledVector(y, b)
        px -= a * pupil
        py += b * pupil
      }
      if (samples > 1) {
        px += ((i * 0.754877666 + 0.25) % 1) - 0.5
        py += ((i * 0.618033989 + 0.5) % 1) - 0.5
        camera.setViewOffset(width, height, px, py, width, height)
      }
      renderer.setRenderTarget(frame)
      w.draw(s, 1 / (fps * samples), 2, shot.inside, 0, 0, true)
      // The accumulated image only needs a mip pyramid on its final tap.
      negative.texture.generateMipmaps = i === samples - 1
      renderer.setRenderTarget(negative)
      renderer.autoClear = false
      u.phase.value = angle
      u.planes.value.set(camera.near, camera.far)
      u.focal.value = height / (2 * Math.tan((Math.PI * camera.fov) / 360))
      renderer.render(sum, orthographic)
      renderer.autoClear = true
    }
    renderer.setRenderTarget(null)
    const sun = tone.sunSpot.value
      .copy(w.land.uniforms.sunlight.value)
      .multiplyScalar(9000)
      .add(camera.position)
      .project(camera)
    sun.set(0.5 + 0.5 * sun.x, 0.5 + 0.5 * sun.y, sun.z > 1 ? -1 : 1)
    tone.transmission.value =
      T.MathUtils.smoothstep(time + 0.008, 0, 0.42) * (1 - T.MathUtils.smoothstep(time + 0.008, 64.32, 65))
    tone.seed.value = Math.floor(time * fps) % 239
    renderer.render(print, orthographic)
    const error = gl.getError()
    if (error !== gl.NO_ERROR || gl.isContextLost()) throw Error('WebGL ' + error + ' at ' + time)
    return { time, id }
  }
  return { shoot, canvas: renderer.domElement, gl }
}

export async function record({ width, height, samples, first, end, fps }) {
  let fault
  const log = console.error
  console.error = (...args) => {
    fault ??= args.join(' ')
    log(...args)
  }
  try {
    // Let the browser finish loading before the first shader compilation.
    if (document.readyState !== 'complete')
      await new Promise((r) => window.addEventListener('load', r, { once: true }))
    await new Promise((r) => requestAnimationFrame(r))
    const { shoot, gl } = await cameraUnit(document.body, width, height, samples)
    const pixels = new Uint8Array(width * height * 4)
    let pending
    for (let i = first; i < end; i++) {
      const info = shoot(i / fps, fps)
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      if (fault || gl.isContextLost() || gl.getError() !== gl.NO_ERROR)
        throw Error(fault || 'Frame readback failed')
      if (i === first || i % fps === 0) document.title = info.id + ' · ' + i + '/' + end
      // fetch snapshots this typed array. Overlap one frame of rendering
      // with the preceding transfer, but never have two writers in flight.
      if (pending && !(await pending).ok) throw Error('Unexpected frame ' + (i - 1))
      pending = fetch(String(i), { method: 'POST', body: pixels })
    }
    if (!(await pending).ok) throw Error('Last frame lost')
    document.title = 'Complete'
  } catch (error) {
    console.error(error)
    document.title = 'Error'
    await fetch('error', { method: 'POST', body: String(error.stack || error).slice(0, 3500) })
  }
}
