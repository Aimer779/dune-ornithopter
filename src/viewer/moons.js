import * as T from 'three'
import { random, sat, smooth } from './terrain-field.js'

// Bake a single spherical height field for the two bodies. Rotating the second
// globe exposes the other hemisphere. Small-scale relief is retained at close
// focal lengths while real vertex displacement breaks the limb.
function lunarSurface(noise) {
  const w = 512,
    h = w / 2,
    tau = Math.PI * 2
  const rnd = random(2673)
  const level = new Float32Array(w * h)
  const rgba = new Uint8Array(4 * w * h)
  for (let j = 0; j < h; j++) {
    const lat = (j / h - 0.5) * Math.PI
    for (let i = 0; i < w; i++) {
      const k = i + j * w
      const lon = (i * tau) / w
      const x = Math.cos(lon) * Math.cos(lat)
      const y = Math.sin(lat),
        z = Math.sin(lon) * Math.cos(lat)
      let n = 0
      for (let f = 3, a = 0.59; f < 120; f *= 2.16, a *= 0.59) {
        n += a * noise(f * (x + 0.72 * y), f * (z - 0.61 * y))
      }
      const basin = smooth(0.11, 0.48, 0.39 * noise(6 * x, 7 * y + 3 * z) + n)
      level[k] = n - basin * 0.64 + 0.19 * (rnd() - 0.5)
      rgba[4 * k + 2] = 255 * sat(0.62 + n * 0.19 - 0.42 * basin + 0.24 * (rnd() - 0.5))
    }
  }
  // Ejecta, raised rims, a deep floor and uplift at the centre of large craters.
  for (let q = 0; q < 1250; q++) {
    const cx = rnd() * w,
      cy = (rnd() * 0.87 + 0.065) * h
    const r = 1.4 + 16 * Math.pow(rnd(), 12)
    const stretch = Math.max(0.32, Math.sin((cy * Math.PI) / h))
    const extent = r * 1.56
    for (let j = Math.max(0, Math.floor(cy - extent)); j < h && j < cy + extent; j++) {
      for (let i = Math.floor(cx - extent / stretch); i <= cx + extent / stretch; i++) {
        const k = j * w + (i & (w - 1))
        const d = Math.sqrt(((i - cx) * stretch) ** 2 + (j - cy) ** 2) / r + 0.063 * (rnd() - 0.5)
        if (d > 1.54) continue
        const rim = 1 - smooth(0.018, 0.47, Math.abs(d - 1))
        const floor = 1 - smooth(0.56, 0.99, d)
        const uplift = r > 6 ? (1 - smooth(0.02, 0.32, d)) * 0.35 : 0
        level[k] += Math.sqrt(r) * (0.156 * rim - 0.213 * floor + uplift * 0.36)
        rgba[4 * k + 2] = Math.min(255, rgba[4 * k + 2] * (1 - 0.23 * floor) + 61 * rim + 95 * uplift)
      }
    }
  }
  for (let i = 0; i < level.length; i++) {
    const left = (i & ~(w - 1)) + ((i - 1) & (w - 1))
    const right = (i & ~(w - 1)) + ((i + 1) & (w - 1))
    const dx = level[left] - level[right]
    const dy = level[Math.max(0, i - w)] - level[Math.min(level.length - 1, i + w)]
    rgba[i * 4] = 255 * sat(0.5 + 0.43 * dx)
    rgba[i * 4 + 1] = 255 * sat(0.5 + 0.43 * dy)
    rgba[i * 4 + 3] = 255 * sat(0.5 + level[i] * 0.37)
  }
  const atlas = new T.DataTexture(rgba, w, h)
  atlas.wrapS = T.RepeatWrapping
  atlas.magFilter = T.LinearFilter
  atlas.minFilter = T.LinearMipmapLinearFilter
  atlas.generateMipmaps = atlas.needsUpdate = true
  return atlas
}

export function addMoons(scene, uniforms, noise, skyRadiance) {
  const lunar = lunarSurface(noise)
  const material = new T.ShaderMaterial({
    uniforms: { ...uniforms, lunar: { value: lunar } },
    depthWrite: false,
    vertexShader: `
      uniform sampler2D lunar;
      varying vec2 surfaceUV;
      varying vec3 ray, radial, east;
      void main(){
        surfaceUV=uv;
        float rise=(texture2D(lunar,uv).a-.5)*.015;
        radial=mat3(modelMatrix)*normal;
        east=mat3(modelMatrix)*vec3(normal.z,0.,-normal.x);
        vec4 p=modelMatrix*vec4(position*(1.+rise),1.);
        ray=p.xyz-cameraPosition;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:
      skyRadiance +
      `
      uniform sampler2D lunar;
      varying vec2 surfaceUV;
      varying vec3 ray, radial, east;
      void main(){
        vec3 rd=normalize(ray);
        vec4 sampleRock=texture2D(lunar,surfaceUV);
        vec3 globe=normalize(radial);
        vec3 tangent=normalize(east);
        vec3 bitangent=cross(globe,tangent);
        vec2 slope=(sampleRock.rg*2.-1.)*.72;
        vec3 rock=normalize(globe+tangent*slope.x+bitangent*slope.y);
        float sun=max(dot(rock,sunlight),0.);
        // Single scattering from rough highlands above the curved terminator.
        float day=smoothstep(-.12,.14,dot(globe,sunlight));
        float grazing=sun/(.27+sun+max(0.,dot(globe,-rd)));
        float light=day*(.61*sun+.87*grazing)*(.047+1.34*sampleRock.b*sampleRock.b);
        float column=.148/max(.03,rd.y);
        vec3 transmittance=exp(-column*vec3(.82,1.11,1.41));
        vec3 sky=skyLight(rd);
        vec3 c=sky*(1.-transmittance*.223)+light*transmittance*vec3(1.61,1.51,1.39);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const rad = Math.PI / 180
  function moon(name, azimuth, elevation, diameter, segments, angle) {
    const body = new T.Mesh(new T.SphereGeometry(1, segments, segments / 2), material)
    const z = Math.sin(azimuth * rad),
      x = Math.cos(azimuth * rad)
    const offset = new T.Vector3(x, Math.tan(elevation * rad), z).normalize().multiplyScalar(8500)
    body.scale.setScalar(8500 * Math.sin(diameter * rad * 0.5))
    body.rotation.set(0.44, angle, 0.39, 'ZXY')
    body.renderOrder = 81
    body.name = name
    scene.add(body)
    return (camera) => body.position.copy(camera.position).add(offset)
  }
  // Directions from +X towards +Z. The wide low-angle shot frames both
  // bodies, with the smaller, thinner crescent nearest the sun.
  const primary = moon('Sky | highland moon', 14, 14, 7.8, 80, -1.24)
  const companion = moon('Sky | companion', 2, 10.5, 3.1, 48, 1.53)
  return (camera) => {
    primary(camera)
    companion(camera)
  }
}
