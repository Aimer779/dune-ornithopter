import * as T from 'three'
import { random } from './terrain-field.js'

import { createSkyLift } from './sky-lift.js'
import { machine } from './refinery.js'

// Sand conforming to the same 8 m ground triangles. A second, finer lattice
// lifts the migrating front without moving the collision field under the craft.
function patch(field, x0, z0, nx, nz, step) {
  const g = new T.PlaneGeometry(nx * step, nz * step, nx, nz)
  const p = g.attributes.position
  for (let i = 0; i <= nz; i++)
    for (let j = 0; j <= nx; j++) {
      const x = x0 + j * step,
        z = z0 + i * step
      p.setXYZ(i * (nx + 1) + j, x, field.height(x, z), z)
    }
  g.computeBoundingSphere()
  return g
}

// The airborne shadow map is only 72 m across and follows the aircraft.
// Project the stationary rig independently, tracing the sun ray through
// its principal volumes from each point of the actual sand triangles.
function footprint(field, uniforms) {
  const g = patch(field, -528, -120, 23, 20, 8)
  const m = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: `varying vec3 local;
    uniform vec3 refinery;
    void main(){
      local=position-refinery;
      gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `varying vec3 local;
    uniform vec3 sunlight;
    float block(vec2 p, vec2 b,float r){return 1.-smoothstep(-r,r,length(max(abs(p)-b,0.))-.94);}
    float occluded(vec3 centre,vec3 halfSize){
       vec3 a=(centre-local)/sunlight;
       vec3 b=halfSize/abs(sunlight);
       vec3 lo=a-b;
       vec3 hi=a+b;
       float enter=max(max(lo.x,lo.y),max(0.,lo.z));
       float leave=min(min(hi.x,hi.y),hi.z);
       float feather=1.2+.082*enter;
       return smoothstep(-feather,feather,leave-enter);
    }
    void main(){
       vec2 uvP=local.xz;
       float dir=occluded(vec3(0.,9.,0.),vec3(28.,6.,14.2));
       float bridge=occluded(vec3(-15.,17.,1.5),vec3(8.5,2.7,7.2));
       float stack=occluded(vec3(14.,18.,0.),vec3(3.9,2.8,8.4));
       float high=max(bridge,stack);
       float a=block(uvP,vec2(30.,12.),4.7);
       float gap=abs(abs(uvP.y)-12.2);
       float contact=(1.-smoothstep(2.15,3.75,gap))*(1.-smoothstep(27.,30.,abs(uvP.x)));
       float drum=block(uvP+vec2(31.6,0.),vec2(2.1,11.54),1.4);
       float track=1.-smoothstep(2.1,2.85,gap);
       track*=smoothstep(20.,40.,uvP.x)*(1.-smoothstep(46.,72.,uvP.x));
       float tread=.42+.35*smoothstep(.2,.9,sin(uvP.x*6.2));
       float weight=max(contact,drum);
       float darkness=max(a*.79,.487*max(dir,high));
       gl_FragColor=vec4(mix(vec3(.053,.032,.022),vec3(.014,.009,.006),weight),max(track*tread*.46,max(weight*.94,darkness)));
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
    }`,
  })
  const out = new T.Mesh(g, m)
  out.name = 'Treads and shadows'
  out.renderOrder = 2
  return out
}

const path = `
  uniform float time;
  uniform sampler2D land;
  float heightAt(vec2 p){
      vec2 uv=p/8.;
      ivec2 c=ivec2(floor(uv))+ivec2(576);
      vec2 f=fract(uv);
      float a=texelFetch(land,c,0).r;
      float b=texelFetch(land,c+ivec2(1,0),0).r;
      float d=texelFetch(land,c+ivec2(0,1),0).r;
      float e=texelFetch(land,c+ivec2(1,1),0).r;
      return mix(mix(a,b,f.x),mix(d,e,f.x),f.y);
    }
  const vec2 head=normalize(vec2(61.,-21.5));
  const vec2 flank=vec2(-head.y,head.x);
  float emergence(float t){
    return .752*smoothstep(42.96,43.89,t)*(1.-smoothstep(44.27,45.64,t))+
      smoothstep(46.6,48.48,t)*(1.-smoothstep(49.87,51.06,t));
  }
  vec2 front(float t) {return vec2(-425.,-139.) + vec2(61.,-21.5)*(t-47.25);}
  float pressure(float t){return smoothstep(37.2,39.9,t)*(1.-smoothstep(49.3,52.2,t));}
`
// A moving lattice reads the same terrain grid as the flight model. The
// travelling compression front drives both the dune silhouette and its spray.
function wake(uniforms) {
  const g = new T.PlaneGeometry(272, 176, 170, 110)
  const m = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader:
      path +
      `
    varying vec3 wp;
    varying vec3 normalW;
    varying float lift;
    varying float crust;
    float ridge(vec2 p){
      float along=dot(p,head);
      float z=dot(p,flank);
      float arc=z+1.9*sin(.067*along-.8*time);
      float n=along+.012*arc*arc+1.54*sin(z*.16+time*1.72);
      float bow=exp(-.002*n*n);
      float tail=smoothstep(-103.,-22.,n)*(1.-smoothstep(-31.,2.,n));
      float swell=smoothstep(-182.,-65.,along)*(1.-smoothstep(-56.,-6.,along));
      return (bow+.51*tail)*exp(-.00086*arc*arc)+swell*exp(-.0032*arc*arc)*(.36+.07*cos(.35*along));
    }
    void main(){
      vec2 p = vec2(position.x-66.,-position.y+17.);
      vec2 base = p + front(time);
      float strength=pressure(time)*18.4;
      lift=ridge(p)*strength;
      float distanceToSpine=length(vec2((dot(p,head)+31.)*.44,dot(p,flank)));
      crust=1.-(1.-smoothstep(15.,36.,distanceToSpine))*smoothstep(.12,.74,emergence(time));
      vec2 grad=vec2(ridge(p+vec2(1.,0.))-ridge(p-vec2(1.,0.)),ridge(p+vec2(0.,1.))-ridge(p-vec2(0.,1.)))*strength*.5;
      normalW=normalize(vec3(-grad.x,1.,-grad.y));
      wp=vec3(base.x,heightAt(base)+lift-1.33,base.y);
      gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
    }`,
    fragmentShader: `
    uniform vec3 sunlight;
    uniform sampler2D grain;
    varying vec3 wp;
    varying vec3 normalW;
    varying float lift;
    varying float crust;
    void main(){
       if(lift<1.2)discard;
       vec4 fine=texture2D(grain,wp.xz*.065);
       vec4 mid=texture2D(grain,wp.xz*.008);
       float sun=max(0.,dot(normalize(normalW),sunlight)+.15*(fine.b-.5)+.23*(mid.b-.5));
       vec3 sand=mix(vec3(.57,.207,.057),vec3(.91,.5,.174),mid.b);
       vec3 c=sand*(vec3(.19,.17,.22)+vec3(1.91,1.58,1.35)*sun);
       c*=.93+.13*mid.a+.105*(fine.a-.5);
       float dist=length(cameraPosition-wp);
       c=mix(c,vec3(.97,.7,.52),clamp(dist*.0009,.05,.68));
       gl_FragColor=vec4(c,smoothstep(1.55,7.6,lift+1.51*(mid.b-.5))*crust);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
    }`,
  })
  const crest = new T.Mesh(g, m)
  crest.name = 'Buried pressure wave'
  crest.renderOrder = 3
  crest.frustumCulled = false
  return crest
}

// Only the back of a burrowing desert animal breaks the sand. The arc
// travels with the pressure front. Its ribs roll through a stationary wave as
// the body pushes forward under the surface.
function breach(uniforms) {
  const geometry = new T.PlaneGeometry(1, 1, 288, 80)
  const mat = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader:
      path +
      `
      varying vec3 surface;
      varying vec3 shell;
      varying vec3 shellNormal;
      varying float depth;
      vec4 shape(float arc, float theta, float lift){
        float x=64.*arc-31.;
        float curve=sin(theta);
        float unit=x*.176-time*.977+.764*curve*curve+.109*sin(theta*5.+.14*x)+.191*sin(x*.157+theta*3.-time*.96);
        float rib=fract(unit);
        float scale=.5-.5*cos(6.2831853*rib);
        float radius=22.48+1.19*scale+.32*sin(theta*9.+arc*5.)+.062*sin(theta*21.+arc*9.);
        float bend=5.4*sin(arc*2.6-time*2.3);
        float across=radius*curve+bend;
        vec2 lateral=x*head+across*flank;
        float y=-37.+lift*(1.-arc*arc)+radius*cos(theta)-15.*arc*arc;
        return vec4(lateral.x,y,lateral.y,unit);
      }
      void main(){
        vec2 base=front(time);
        float arc=position.x*2.;
        float theta=position.y*4.83;
        float crest=emergence(time);
        float lift=40.*crest+5.;
        vec4 rib=shape(arc,theta,lift);
        surface=rib.xyz+vec3(base.x,heightAt(base-28.*head),base.y);
        // A continuous tangent frame across the rotating ridge avoids
        // exposing the diagonal between each pair of mesh triangles.
        vec3 da=shape(arc+.004,theta,lift).xyz-shape(arc-.004,theta,lift).xyz;
        vec3 dt=shape(arc,theta+.034,lift).xyz-shape(arc,theta-.034,lift).xyz;
        shellNormal=normalize(cross(dt,da));
        depth=surface.y-heightAt(surface.xz);
        shell=vec3(rib.w,theta,arc);
        gl_Position=projectionMatrix*viewMatrix*vec4(surface,1.);
      }`,
    fragmentShader: `
      uniform sampler2D geology;
      uniform sampler2D grain;
      uniform vec3 sunlight;
      varying vec3 surface;
      varying vec3 shell;
      varying vec3 shellNormal;
      varying float depth;
      void main(){
        vec2 cell=vec2(shell.x*.094,shell.y*.334);
        vec4 a=texture2D(geology,cell);
        vec4 b=texture2D(grain,cell*vec2(1.77,3.15));
        vec4 broken=texture2D(geology,cell*vec2(2.6,5.8)+.023*b.ra);
        vec4 cracks=texture2D(geology,cell*vec2(.39,.81)-.01*a.ab);
        float band=fract(shell.x+.052*broken.a+.048*a.a);
        float plated=smoothstep(.08,.23,band)*(1.-smoothstep(.811,.996,band));
        vec3 n=normalize(shellNormal);
        n=normalize(n+vec3(a.r-.5,a.g-.5,b.a-.5)*.81+vec3(broken.r-.5,broken.g-.5,broken.b-.5)*.59);
        float light=max(0.,dot(n,sunlight));
        float sand=smoothstep(.12,.85,b.a+.28*n.y+.23*a.b);
        float dry=smoothstep(.16,.83,a.b*.46+broken.b*.16+cracks.b*.38);
        vec3 dermis=mix(vec3(.018,.013,.01),vec3(.266,.144,.079),dry)*(.52+.48*plated);
        float coating=smoothstep(.09,.63,dry)*sand*.39+.19*(1.-plated);
        vec3 c=mix(dermis,vec3(.43,.191,.092),coating)*(.169+.831*a.a*broken.a*cracks.a);
        c*=.96+.04*sin(45.*shell.y+2.*b.a+4.*shell.x);
        c*=vec3(.38,.396,.435)+vec3(2.1,1.96,1.5)*light;
        c+=vec3(.074,.056,.042)*plated*pow(max(0.,dot(n,normalize(sunlight+normalize(cameraPosition-surface)))),9.);
        float dune=1.-smoothstep(4.,14.5,depth+6.*(b.a-.45)+3.*(cracks.r-.5));
        c=mix(c,vec3(.47,.214,.097)*(.67+.57*a.b),dune);
        float fog=clamp((length(cameraPosition-surface)-82.)*.00079,.032,.48);
        gl_FragColor=vec4(mix(c,vec3(.544,.324,.2),fog),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const back = new T.Mesh(geometry, mat)
  back.name = 'Under the spice seam'
  back.frustumCulled = false
  return back
}

function spindrift(uniforms) {
  const rnd = random(476)
  const g = new T.InstancedBufferGeometry()
  const shard = new T.PlaneGeometry(1, 1)
  g.setAttribute('position', shard.attributes.position)
  g.setIndex(shard.index)
  g.instanceCount = 2150
  g.setAttribute(
    'sampleId',
    new T.InstancedBufferAttribute(
      Float32Array.from({ length: g.instanceCount * 4 }, () => rnd()),
      4,
    ),
  )
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader:
      path +
      `
        varying vec4 seed;
      attribute vec4 sampleId;
      void main(){
        vec4 g=sampleId;
        float age=fract(time*(.54+.41*g.y)+g.x);
        float edge=2.*g.w-1.;
        vec2 source=front(time-(.087+.78*age+.7*g.z));
        float h=heightAt(source);
        float spread=edge*(18.+30.*age);
        vec2 et=source+vec2(.334,.943)*spread;
        float speed=9.+21.*g.y+6.*sin(g.z*35.);
        float y=h+9.+speed*age*(1.-age)*4.-13.*age-9.*edge*edge;
        vec4 p=viewMatrix*vec4(et.x,y,et.y,1.);
        float size=mix(.061,.223,g.y*g.y);
        vec2 u=position.xy;
        u.y*=1.1+abs(age-.5)*3.;
        p.xy+=vec2(u.x+u.y*(age-.5)*edge,u.y)*size;
        seed=vec4(position.xy,pressure(time)*smoothstep(0.,.18,age)*(1.-smoothstep(.55,.98,age)),g.z);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      varying vec4 seed;
      void main(){
        gl_FragColor=vec4(mix(vec3(.121,.037,.012),vec3(1.45,.681,.27),seed.w),.58*seed.z*max(0.,1.-4.*dot(seed.xy,seed.xy)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const m = new T.Mesh(g, material)
  m.frustumCulled = false
  m.renderOrder = 8
  return m
}

function clouds(uniforms, moving) {
  const g = new T.InstancedBufferGeometry()
  const plane = new T.PlaneGeometry(1, 1)
  g.setAttribute('position', plane.attributes.position)
  g.setIndex(plane.index)
  const rnd = random(moving ? 816 : 691)
  const size = moving ? 363 : 104
  const seed = Float32Array.from({ length: size * 4 }, () => rnd())
  g.setAttribute('sampleId', new T.InstancedBufferAttribute(seed, 4))
  g.instanceCount = size
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    defines: moving ? { SAND_SURGE: 1 } : {},
    vertexShader:
      path +
      `
    uniform vec3 refinery;
    uniform vec3 sunlight;
    attribute vec4 sampleId;
    varying vec4 cloud;
    varying vec2 noiseUV;

    void main(){
       vec4 id=sampleId;
       float age=fract(id.x+time*(.19+.155*id.w));
       float fade=smoothstep(0.,.17,age)*(1.-smoothstep(.43,1.,age));
       float r=2.*id.y-1.;
       vec3 p;
       float span;
       #ifdef SAND_SURGE
         vec2 a=front(time-age*(.55+1.48*id.z));
         float lateral=(24.+41.*age)*r;
         float skirting=step(.52,id.x);
         lateral+=sign(r)*(9.+8.*skirting);
         a+=vec2(.334,.943)*lateral;
         p=vec3(a.x,heightAt(a)+4.+sin(age*2.87)*(7.+id.w*26.)*(1.-.79*skirting)*(1.-.52*abs(r)),a.y);
         span=8.7+id.w*15.+24.2*age;
         fade*=pressure(time)*(.087+skirting*.241);
       #else
         float high=step(.56,id.z);
         float side=step(.5,id.y)*2.-1.;
         p=refinery+vec3(mix(-31.,14.,high),mix(3.2,21.,high),side*mix(9.,5.,high));
         p+=vec3(age*(20.+25.*id.w),age*(4.+high*17.+id.w*9.),r*(3.2+age*14.)-8.*age);
         span=4.4+14.*age+5.*id.w;
         fade*=mix(.22,.255,high);
       #endif
       vec4 mv=viewMatrix*vec4(p,1.);
       mv.xy+=position.xy*span*vec2(1.22,.9);
       float sun=.5+.5*dot(normalize(p-cameraPosition),sunlight);
       cloud=vec4(position.xy,fade*smoothstep(1.,8.,-mv.z),sun);
       noiseUV=position.xy*.179+id.zw+vec2(.11,-.068)*age;
       gl_Position=projectionMatrix*mv;
    }`,
    fragmentShader: `
    uniform sampler2D grain;
    varying vec4 cloud;
    varying vec2 noiseUV;
    void main(){
      float a=max(0.,1.-4.*dot(cloud.xy,cloud.xy));
      if(a<=0.)discard;
      vec4 grain0=texture2D(grain,noiseUV+texture2D(grain,noiseUV*2.46).ar*.035);
      float n=grain0.a*.63+.25*grain0.b+.12*texture2D(grain,noiseUV*2.52).a;
      float d=smoothstep(.22,.76,n)*a*cloud.z;
      float lit=smoothstep(.21,1.05,n+cloud.y*.95+cloud.w*.198);
      #ifdef SAND_SURGE
        vec3 color=mix(vec3(.099,.046,.018),vec3(.784,.405,.183),lit);
      #else
        vec3 color=mix(vec3(.127,.047,.011),vec3(1.12,.404,.092),lit);
      #endif
      gl_FragColor=vec4(color,d);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  })
  const mist = new T.Mesh(g, mat)
  mist.name = moving ? 'Buried surge · ejecta' : 'Refinery · airborne spice'
  mist.frustumCulled = false
  mist.renderOrder = moving ? 7 : 9
  return mist
}

export function createHarvest(field, atmosphere) {
  const set = new T.Group()
  set.name = 'Spice field'
  set.visible = false
  const lift = createSkyLift(set)
  const rig = machine(field, atmosphere.grain)
  const uniforms = { ...atmosphere, time: { value: 0 }, refinery: { value: rig.position } }
  const shell = breach(uniforms),
    particles = spindrift(uniforms)
  const ripple = wake(uniforms)
  const spray = clouds(uniforms, true)
  const plume = clouds(uniforms, false)
  set.add(rig, footprint(field, uniforms), plume, ripple, spray, shell, particles)
  function update(state) {
    set.visible = state.mode === 'show'
    if (!set.visible) return
    const t = state.t
    lift(t)
    uniforms.time.value = t
    rig.userData.update(t)
    shell.visible = particles.visible = t > 42.62 && t < 51.33
    ripple.visible = spray.visible = t > 37.2 && t < 52.2
  }
  return { group: set, update }
}
