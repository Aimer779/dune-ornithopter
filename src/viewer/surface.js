import * as T from 'three'

// One deterministic, mipmapped mono texture for all skins. Grain stays fixed
// to the local sheet through folding, LOD swaps and merged flight batches.
function grainMap() {
  const bytes = new Uint8Array(256 * 256)
  let seed = 0x248a37
  for (let i = 0; i < bytes.length; i++) {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    bytes[i] = seed >>> 24
  }
  const map = new T.DataTexture(bytes, 256, 256, T.RedFormat)
  map.name = 'Airframe • milled grain'
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

const grain = { value: grainMap() }

// The packed fourth surface byte is unused in the source asset. Limit
// panel scoring to the actual hull sheets, never the glazing or machinery.
export function markSkin(name, geometry) {
  if (!/^(Pressure cheeks • |Spar box • |Canted saddle • |Tapered torque tube)/.test(name)) return
  const surface = geometry.getAttribute('_surface')
  for (let i = 3; i < surface.array.length; i += 4) surface.array[i] = 255
}

function glaze(m) {
  m.color.setRGB(0.011, 0.022, 0.031)
  m.metalness = 0.38
  m.opacity = 0.64
  m.roughness = 0.155
  m.side = T.DoubleSide
  m.forceSinglePass = true
  m.depthWrite = false
  m.envMapIntensity = 0.14
  m.customProgramCacheKey = () => 'canopy-v4'
  m.onBeforeCompile = (shader) => {
    // Bound the room lights on planar panes. A moving reflection of the
    // desert horizon, with a narrow sun core, takes over at grazing angles.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 paneV=normalize(vViewPosition);
      vec3 refl=inverseTransformDirection(reflect(-paneV,normal),viewMatrix);
      float grazing=1.-clamp(dot(normal,paneV),0.,1.);
      float edgeGlass=grazing*grazing*grazing;
      float backlit=0.;
      vec3 tint=vec3(.048,.078,.113);
      #ifdef USE_FOG
        float angle=atan(refl.z,refl.x);
        float ridge=.051+.057*sin(6.*angle)+.028*sin(17.*angle+.414)+.012*sin(33.*angle);
        float horizon=refl.y-ridge;
        float farHills=smoothstep(-.036,.008,horizon);
        float skyMix=smoothstep(.003,.041,horizon);
        vec3 sun=normalize(vec3(.65,.435,-1.));
        float hot=max(0.,dot(refl,sun));
        backlit=smoothstep(.65,.99,-dot(paneV,mat3(viewMatrix)*sun));
        vec3 ground=mix(vec3(.097,.056,.032),vec3(.023,.025,.031),smoothstep(-.37,.0,refl.y));
        vec3 sky=mix(vec3(.33,.295,.218),vec3(.035,.087,.147),smoothstep(.015,.52,refl.y));
        tint=mix(mix(ground,vec3(.139,.095,.061),farHills),sky,skyMix);
        tint+=vec3(1.,.72,.39)*(.25*pow(hot,18.)+1.28*pow(hot,240.));
      #endif
      outgoingLight=outgoingLight/(1.+3.8*outgoingLight)+tint*(.52+.91*edgeGlass);
      outgoingLight+=vec3(.004,.018,.034)*(.53+backlit);
      diffuseColor.a=min(.96,diffuseColor.a+.29*edgeGlass+.09*backlit);
      #include <opaque_fragment>`,
    )
  }
}

const skinVertex = `
  attribute vec4 _surface;
  varying vec4 coating;
  varying vec3 pointOnHull;
  #ifdef REST_POINTS
    attribute vec3 _rest;
  #endif
`
const skinFragment = `
  uniform sampler2D airframeGrain;
  varying vec4 coating;
  varying vec3 pointOnHull;
  float inspectionPanel(vec2 at,vec2 halfSize){
    vec2 d=abs(at)-halfSize;
    return max(max(d.x,d.y),.7071*(d.x+d.y+.06));
  }
  float joints(vec3 p){
    // Narrow cheek access door, dorsal split, and the tail's existing ribs.
    float hatch=inspectionPanel(p.xy-vec2(5.135,2.945),vec2(.21,.484));
    float shoulder=min(abs(p.x-5.48),abs(p.x-8.99));
    float saddle=max(abs(p.y-4.049),max(4.77-p.x,p.x-10.515));
    float spine=max(4.063-p.y,abs(p.x-7.22));
    float cover=min(min(shoulder,saddle),spine);
    float frame=max(11.7-p.x,abs(fract((p.x-12.851)/2.97+.5)-.5)*2.97);
    return min(min(abs(hatch),cover),min(frame,abs(p.x-4.77)));
  }
`
const skinColor = `
  #include <color_fragment>
  vec3 pHull=pointOnHull;
  vec2 grainUV=vec2(pHull.x+.33*pHull.z,pHull.y+.79*pHull.z);
  float dust=texture2D(airframeGrain,grainUV*vec2(.011,.024)).r-.5;
  float brush=texture2D(airframeGrain,grainUV*vec2(.034,.315)).r-.5;
  float scuff=texture2D(airframeGrain,(pHull.xy+vec2(.17,-.62)*pHull.z)*vec2(.057,.083)).r-.5;
  float pits=texture2D(airframeGrain,(pHull.zy+pHull.xy*vec2(.77,-.36))*.51).r-.5;
  float brushed=smoothstep(.68,.88,coating.r);
  float painted=smoothstep(.24,.52,coating.r)*(1.-brushed);
  float wear=dust*.31+brush*.14+scuff*.30+pits*.25;
  diffuseColor.rgb*=1.+(.49*wear+.045*brush)*painted+.135*brush*brushed;
  diffuseColor.rgb+=vec3(.042,.033,.020)*painted*smoothstep(.076,.26,wear);
  if (coating.a>.9) {
    float seam=joints(pHull);
    float footprint=clamp(fwidth(seam),.001,.11);
    float edge=1.-smoothstep(.005,.009+footprint,abs(seam-.018));
    float cut=1.-smoothstep(.004,.009+footprint,seam);
    float visible=1.-smoothstep(.009,.043,footprint);
    diffuseColor.rgb+=vec3(.033,.027,.019)*edge*visible;
    diffuseColor.rgb*=1.-.67*cut*visible;
    vec2 door=abs(pHull.xy-vec2(5.135,2.945));
    float pin=length(door-vec2(.149,.396));
    float reveal=1.-smoothstep(.010,.029+footprint,pin);
    float head=1.-smoothstep(.006,.011+footprint,pin);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.013)+vec3(.251,.232,.196)*head,reveal*visible);
  }
`

const skinLight = `
  #ifdef USE_FOG
    // Warm, broad grazing reflection from the low desert sun and a cooler
    // sky on the opposite edge. Keep recessed surfaces dark.
    vec3 eye=normalize(vViewPosition);
    vec3 desertSun=mat3(viewMatrix)*normalize(vec3(.65,.435,-1.));
    float rim=1.-clamp(dot(normal,eye),0.,1.);
    float facingSun=dot(normal,desertSun);
    float backlight=smoothstep(-.25,.83,-dot(eye,desertSun));
    float sheen=pow(max(0.,dot(reflect(-eye,normal),desertSun)),18.);
    float wrap=smoothstep(-.15,.64,facingSun);
    vec3 lightEdge=mix(vec3(.052,.076,.116),vec3(.455,.304,.17),wrap);
    float reflectance=coating.r*smoothstep(.005,.085,diffuseColor.r);
    outgoingLight+=reflectance*(lightEdge*rim*rim*(.55+1.23*backlight)
        +vec3(.188,.124,.07)*sheen*(.58+wear));
  #endif
  #include <opaque_fragment>
`

export function finish(m) {
  if (m.transparent) return glaze(m)
  m.customProgramCacheKey = () => 'Atreides-skin-2'
  m.onBeforeCompile = (shader) => {
    shader.uniforms.airframeGrain = grain
    shader.vertexShader =
      skinVertex +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        coating=_surface;
        #ifdef REST_POINTS
          pointOnHull=_rest;
        #else
          pointOnHull=position;
        #endif`,
      )
    shader.fragmentShader =
      skinFragment +
      shader.fragmentShader
        .replace('#include <color_fragment>', skinColor)
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor=clamp(coating.g-.035*painted+wear*.185+brush*.1*brushed,.13,.89);',
        )
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=coating.r;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*coating.b*9.;')
        .replace('#include <opaque_fragment>', skinLight)
  }
}
