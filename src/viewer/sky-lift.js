import * as T from 'three'

// A broad, cambered lift hull carries a line of interchangeable spice hoppers.
// The empty space between their cradles remains legible even far above the rim.
function freightHull() {
  const vertices = [],
    faces = [],
    finish = []
  const chine = [
    [-0.94, -0.32],
    [-1, 0.21],
    [-0.67, 0.76],
    [-0.25, 1],
    [0.25, 1],
    [0.67, 0.76],
    [1, 0.21],
    [0.94, -0.32],
    [0.62, -0.76],
    [0.29, -1],
    [-0.29, -1],
    [-0.62, -0.76],
  ]
  const octagon = [
    [-1, -0.61],
    [-1, 0.56],
    [-0.71, 1],
    [0.71, 1],
    [1, 0.56],
    [1, -0.61],
    [0.58, -1],
    [-0.58, -1],
  ]
  // Each longitudinal station gives X, height, half-beam and half-depth.
  function shell(sections, tint, z = 0, ring = chine) {
    const base = vertices.length / 3
    const n = ring.length
    for (const [j, [x, y, w, h]] of sections.entries()) {
      const start = base + j * n
      for (const [k, [lateral, high]] of ring.entries()) {
        vertices.push(x, y + high * h, z + lateral * w)
        finish.push(tint)
        if (!j) continue
        const a = start + k,
          b = start + ((k + 1) % n)
        faces.push(a - n, a, b, b, b - n, a - n)
      }
    }
    const end = base + (sections.length - 1) * n
    for (let k = 1; k < n - 1; k++) faces.push(base, base + k, base + k + 1, end, end + k + 1, end + k)
  }
  function plate(x, y, z, length, thickness, width, tint) {
    shell(
      [
        [x - length / 2, y, width / 2, thickness / 2],
        [x + length / 2, y, width / 2, thickness / 2],
      ],
      tint,
      z,
      octagon,
    )
  }

  // A detachable ore vault has sloping shoulders, a wide central belt
  // and a tapered dispenser. The two rows share a reinforced suspension bed.
  function hopper(x, z, y, depth, side, index) {
    const contour = [
      [-0.78, 0.94],
      [-1, 0.59],
      [-0.92, -0.43],
      [-0.48, -0.97],
      [0.48, -0.97],
      [0.92, -0.43],
      [1, 0.59],
      [0.78, 0.94],
    ]
    const shoulder = index === 2 ? 32 : 27
    plate(x, -24, z, 39, 16, 34, 0.13)
    shell(
      [
        [x - shoulder, y + 6, 12, 9],
        [x - 19, y + 3, 20, depth * 0.84],
        [x - 11, y, 22, depth],
        [x + 11, y, 22, depth],
        [x + 18, y + 2, 20, depth * 0.83],
        [x + shoulder, y + 7, 14, 11],
      ],
      0.56 + 0.11 * (index % 2),
      z,
      contour,
    )
    // Exposed braces meet the tips of the lower transfer manifold.
    for (const hand of [-1, 1]) {
      shell(
        [
          [x + hand * 7, y - depth + 6, 2, 3],
          [x + hand * 19, y - 3, 3, 5],
          [x + hand * 24, y + 11, 3, 6],
        ],
        0.12,
        z + side * 20,
        octagon,
      )
    }
    plate(x, y + 4, z, 49, 4.6, 48, 0.19)
    plate(x, y - depth, z, 23, 7, 20, 0.25)
    plate(x, y - depth - 4, z, 12, 4, 14, 0.08)
    if (index % 2 === 0) plate(x, y + 9, z + side * 22, 6, 2.2, 3, 1.45)
  }

  // Rising prow, stepped aft deck and a deep shadow line along each chine.
  shell(
    [
      [-266, 2, 29, 7],
      [-232, 7, 68, 18],
      [-158, 13, 86, 22],
      [-48, 16, 92, 24],
      [97, 13, 87, 19],
      [198, 9, 62, 14],
      [261, 6, 36, 9],
      [295, 10, 9, 3],
    ],
    0.78,
  )
  shell(
    [
      [-254, -8, 44, 4],
      [-184, -7, 76, 9],
      [131, -6, 74, 11],
      [249, -3, 32, 5],
      [288, 6, 11, 2],
    ],
    0.12,
  )
  shell(
    [
      [-215, -16, 19, 3],
      [-162, -15, 54, 7],
      [153, -15, 54, 7],
      [237, -11, 23, 4],
    ],
    0.44,
  )
  shell(
    [
      [-189, 28, 14, 4],
      [-145, 36, 31, 8],
      [-65, 38, 29, 5],
      [107, 30, 13, 2],
    ],
    0.57,
  )
  // The raised control room is offset toward the stern, leaving a long
  // uninterrupted shoulder to the bow. Narrow warm strips are recessed lights.
  plate(-132, 45, 0, 62, 10, 40, 0.28)
  plate(-136, 52, 0, 65, 5, 42, 0.08)
  shell(
    [
      [-173, 55, 14, 2],
      [-161, 57, 24, 5],
      [-105, 57, 23, 4],
      [-97, 55, 14, 2],
    ],
    0.96,
  )
  plate(-148, 65, 0, 7, 16, 6, 0.46)
  plate(-127, 63, 0, 5, 12, 5, 0.55)
  for (const side of [-1, 1]) {
    shell(
      [
        [-264, -1, 7, 4],
        [-229, 8, 15, 14],
        [-159, 11, 19, 17],
        [-26, 5, 13, 10],
        [103, 4, 4, 3],
      ],
      0.64,
      side * 75,
    )
    shell(
      [
        [-236, 12, 7, 5],
        [-217, 24, 9, 18],
        [-196, 21, 10, 15],
        [-137, 24, 6, 4],
      ],
      0.32,
      side * 59,
      octagon,
    )
    plate(-142, 51, side * 21.3, 23, 2.8, 2, 2.2)
    plate(209, 7, side * 58, 7, 3, 3, 2)
    plate(-222, 12, side * 91, 5, 3, 3, 2.1)
    // External cooling beds step inwards toward the tapered prow.
    for (let k = 0; k < 4; k++) {
      const x = -128 + 53 * k
      const z = side * (92 - 2 * k)
      shell(
        [
          [x - 24, 6, 3, 3],
          [x - 18, 8, 6, 7],
          [x + 11, 8, 6, 7],
          [x + 21, 6, 3, 3],
        ],
        0.21,
        z,
        octagon,
      )
      plate(x, 8, z + side * 5, 18, 5, 5, 1.21)
    }
    shell(
      [
        [103, 4, 3, 2],
        [134, 5, 4, 6],
        [198, 5, 7, 4],
        [224, 5, 2, 3],
      ],
      0.36,
      side * 63,
      octagon,
    )
    plate(-47, -21, side * 54, 299, 7, 9, 0.08)
    plate(-117, -16, side * 56, 131, 2.6, 8, 1.19)
    // The six linking saddles extend below the shadow of the main chine.
    for (let k = 0; k < 6; k++) {
      const x = -185 + 69 * k
      shell(
        [
          [x - 6, -7, 6, 5],
          [x + 5, -13, 7, 11],
          [x + 20, -23, 6, 6],
        ],
        0.48,
        side * 45,
        octagon,
      )
    }
    const rows = [
      [-144, -37, 18],
      [-77, -43, 22],
      [-7, -47, 26],
      [63, -41, 21],
      [131, -37, 18],
    ]
    for (const [i, [x, y, depth]] of rows.entries()) hopper(x, side * 27, y, depth, side, i)
  }

  // A single small lead tender, slightly above the convoy's line of travel.
  shell(
    [
      [330, 31, 2, 1],
      [338, 33, 8, 4],
      [351, 32, 6, 3],
      [362, 32, 1, 1],
    ],
    0.63,
    -24,
    octagon,
  )
  plate(347, 35, -24, 7, 4, 7, 0.72)
  plate(333, 31, -27, 4, 2.3, 3, 2.2)
  const geometry = new T.BufferGeometry()
  geometry.setIndex(faces)
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('finish', new T.Float32BufferAttribute(finish, 1))
  return geometry
}

export function createSkyLift(scene) {
  const convoy = new T.Group()
  convoy.name = 'Freight passage | slow carrier'
  convoy.visible = false
  scene.add(convoy)
  const geometry = freightHull()
  const vertexShader = `
    attribute float finish;
    varying float paint;
    varying vec3 local,world;
    void main(){
      local=position;
      world=(modelMatrix*vec4(position,1.)).xyz;
      paint=finish;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`
  // Write the nearest hull surface after the sky. A single transparent pass
  // can then reveal the original sky through the haze without accumulating
  // opacity across overlapping spars and hoppers.
  const depth = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      vertexShader,
      fragmentShader: 'void main(){gl_FragColor=vec4(0.);}',
      colorWrite: false,
      side: T.DoubleSide,
    }),
  )
  depth.renderOrder = 85
  const passage = { value: 0 }
  const material = new T.ShaderMaterial({
    uniforms: { passage },
    side: T.DoubleSide,
    transparent: true,
    forceSinglePass: true,
    depthWrite: false,
    depthFunc: T.EqualDepth,
    vertexShader,
    fragmentShader: `
      uniform float passage;
      varying float paint;
      varying vec3 local,world;
      void main(){
        vec3 N=normalize(cross(dFdx(world),dFdy(world)));
        vec3 sun=normalize(vec3(.65,.435,-1.));
        float lit=max(0.,dot(N,sun));
        float sky=.5+.5*N.y;
        float patina=.89+.11*sin(.041*local.x+.076*local.z);
        vec3 metal=mix(vec3(.028,.023,.021),vec3(.168,.121,.087),min(paint,1.))*patina;
        // Thin joints, accumulated dust and oxidised couplers survive only
        // where they subtend enough of a pixel to avoid shimmering.
        float joint=abs(fract(local.x/29.1+.057)-.5);
        float focus=1.-smoothstep(4.,11.,fwidth(local.x));
        float panel=1.-.28*focus*(1.-smoothstep(.014,.072,joint));
        vec3 c=panel*metal*(vec3(.22,.22,.24)+.31*sky+lit*vec3(1.17,.98,.81));
        c+=vec3(.039,.036,.037);
        c=mix(c,vec3(.411,.195,.069),step(1.16,paint));
        float beacon=step(1.6,paint);
        c=mix(c,vec3(1.64,.76,.283),beacon);
        // A slanted edge of airborne dust reveals the high prow first.
        float stratus=.087*sin((world.x+world.y*.68)*.041+passage*.48)
                     +.054*cos((world.z-world.y*.31)*.072+passage*.21);
        float clear=smoothstep(.0,1.,passage*.336+local.x*.00117+local.y*.0022+stratus-.25);
        float alpha=clear*(.568+.081*sky+.15*beacon);
        gl_FragColor=vec4(c,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const surface = new T.Mesh(geometry, material)
  surface.renderOrder = -2
  convoy.add(depth, surface)
  return (t) => {
    convoy.visible = t >= 60 && t <= 65
    if (!convoy.visible) return
    const dt = t - 65
    passage.value = t - 60
    convoy.position.set(1640 + 10.3 * dt, 652 - 0.92 * dt, 1860 - 14.2 * dt)
    convoy.rotation.set(-0.009, 0.944 + 0.0017 * dt, -0.012, 'YXZ')
  }
}
