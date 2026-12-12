import * as T from 'three'
import { clamp } from './flight.js'
import { checkpoints, radius } from './course.js'

// A projected gate is a hollow annulus, with its antialiased core, marks,
// and grazing glow in one draw. Only the current gate and two previews exist.
const vertex = `
varying vec2 radial;
void main(){
  radial=position.xy;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const fragment = `
varying vec2 radial;
uniform float t;
uniform float level;
uniform float alpha;
uniform float end;
void main(){
  float r=length(radial)-1.;
  float a=atan(radial.y,radial.x)*.1591549431+.5;
  float d=abs(r);
  float aa=max(.0006,fwidth(r)*.57);
  float currentGate=1.-min(level,1.);
  float arc=fract(a*12.);
  float breaks=smoothstep(.022,.048,arc)*(1.-smoothstep(.948,.975,arc));
  float bright=.52+.48*cos(6.28318*(a*4.-t*.77));
  float pips=1.-smoothstep(.15,.26,abs(fract(72.*a+.5)-.5));
  float ticks=pips*smoothstep(.025,.028,r)*(1.-smoothstep(.048,.052,r));
  float accent=step(.89,cos(25.1327*a));
  float w=.008+.005*currentGate+.006*accent;
  float rim=(1.-smoothstep(w-aa,w+aa,d))*breaks;
  float core=1.-smoothstep(-aa*.38,.0045+aa,d);
  float halo=exp(-d*32.);
  vec3 amber=vec3(1.,.63,.215);
  vec3 fire=mix(vec3(.205,.935,1.),amber,end);
  vec3 tint=mix(amber,fire,currentGate);
  vec3 c=mix(vec3(.019,.042,.052),tint,core*.85+ticks*.82);
  c+=tint*halo*(.32+.38*bright)+vec3(.86,.92,.97)*core*breaks;
  float op=max(rim,max(ticks*.89,halo*(.3+.12*bright)));
  gl_FragColor=vec4(c,alpha*op);
  #include <colorspace_fragment>
}`
export function createGates(scene) {
  const geometry = new T.RingGeometry(0.888, 1.075, 192)
  const rings = Array.from({ length: 3 }, (_, level) => {
    const mat = new T.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: { t: { value: 0 }, level: { value: level }, alpha: { value: 1 }, end: { value: 0 } },
      transparent: true,
      side: T.DoubleSide,
      depthWrite: false,
      forceSinglePass: true,
    })
    const mesh = new T.Mesh(geometry, mat)
    mesh.scale.setScalar(radius)
    mesh.rotation.y = Math.PI / 2
    mesh.visible = false
    scene.add(mesh)
    return mesh
  })
  return (trial, pose) => {
    for (let j = 0; j < rings.length; j++) {
      const ring = rings[j],
        p = trial && checkpoints[trial.count + j]
      ring.visible = !!p
      if (!p) continue
      const u = ring.material.uniforms
      ring.position.set(...p)
      u.t.value = pose.t
      u.alpha.value = [1, 0.61, 0.33][j] * clamp((pose.x - p[0] + 2) / 12)
      u.end.value = +(trial.count + j === checkpoints.length - 1)
    }
  }
}
