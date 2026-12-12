import { Quaternion, Vector3, MathUtils } from 'three'

const { clamp, smoothstep } = MathUtils
const axis = new Vector3(0, 0, -1)
const freeStroke = 0.16

function leg(nodes, id) {
  const front = id.startsWith('Fore')
  const get = (name) => nodes.get(name + ' ' + id)
  const rail = get('13 • Rail')
  const home = rail.position.clone()
  const separation = new Vector3(...rail.userData.offset)
  const slide = new Vector3(...rail.userData.retract)
  const yaw = get('14 • Outrigger')
  const knee = get('15 • Kneel')
  const ankle = get('16 • Level')
  const skid = get('17 • Skid')
  const raisedYaw = new Quaternion(...yaw.userData.raised)
  const raisedKnee = new Quaternion(...knee.userData.raised)
  const downYaw = yaw.quaternion.clone()
  const downKnee = knee.quaternion.clone()
  const top = get('Cylinder pivot')
  const bottom = get('Skid pivot')
  const cylinder = top.children[0]
  const piston = bottom.children[0]
  const pin = new Vector3()
  const arm = -ankle.position.x
  const size = front ? 1 : 0.678

  function dampers() {
    // Track both local pin centres. The original mesh ends at -0.604 on Z.
    // Keep the housing rigid while the exposed chrome slides out, reserving
    // the final section for the nested sleeve as the assembly folds flat.
    top.worldToLocal(bottom.getWorldPosition(pin))
    const length = pin.length()
    const housing = Math.min(length * 0.76, 0.378 * size)
    cylinder.scale.z = housing / 0.604
    cylinder.quaternion.setFromUnitVectors(axis, pin.normalize())
    bottom.worldToLocal(top.getWorldPosition(pin))
    piston.scale.z = (length - housing + 0.055 * size) / 0.604
    piston.quaternion.setFromUnitVectors(axis, pin.normalize())
  }

  return (gear, explode, extension) => {
    // Clear the sides before translating down the rails. On retraction the
    // rear elbows tuck first and the outboard hinges close last.
    const delay = front ? 0 : 0.068
    const out = smoothstep(gear, delay, 0.77 + delay)
    const reach = smoothstep(gear, 0.085 + delay, 0.93 + delay)
    const down = smoothstep(gear, 0.128 + delay, 1)
    rail.position
      .copy(home)
      .addScaledVector(separation, explode)
      .addScaledVector(slide, 1 - reach)
    yaw.quaternion.slerpQuaternions(raisedYaw, downYaw, out)
    knee.quaternion.slerpQuaternions(raisedKnee, downKnee, down)
    // Compression is a pure function of deck clearance, including on seeks.
    // Before lift-off the shoe remains planted until the spring tops out.
    const drop = Math.min(extension, size) * freeStroke * down
    if (drop) knee.rotation.z = Math.asin(Math.sin(knee.rotation.z) + drop / arm)
    ankle.quaternion.copy(knee.quaternion).invert()
    skid.quaternion.copy(yaw.quaternion).invert()
    dampers()
  }
}

export function createLandingGear(nodes) {
  const legs = ['Aft L', 'Aft R', 'Fore L', 'Fore R'].map((id) => leg(nodes, id))
  let previousGear, previousExplode, previousExtension
  return ({ gear, explode, mode, agl = 0 }) => {
    // The exploded view is already elevated to inspect the mount, not airborne.
    const extension = mode === 'lab' || !gear ? 0 : clamp(agl / freeStroke, 0, 1)
    if (gear !== previousGear || explode !== previousExplode || extension !== previousExtension) {
      for (const update of legs) update(gear, explode, extension)
      previousGear = gear
      previousExplode = explode
      previousExtension = extension
    }
    return extension
  }
}
