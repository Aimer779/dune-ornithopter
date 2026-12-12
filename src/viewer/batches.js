import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

function category(mesh, root) {
  if (mesh.material.transparent) return null
  for (let p = mesh; p && p !== root; p = p.parent) {
    const name = p.userData.name || p.name
    if (
      /^(10 • Sweep |07 • Survey optics|Crew cradle • 01|Gyro • bank|Gyroscopic binnacle|Trim vane •|05 • Gullwing|18 • Aft stair)/.test(
        name,
      )
    )
      return null
    if (name.startsWith('13 • Rail')) return 'skids'
  }
  return 'body'
}

// Keep the articulated meshes as the source of truth. Fixed surfaces share
// one draw in distant flight. The skids use one more draw when stowed, on
// the ground, or hanging free. Changing loads require the live linkages.
export function flightBatches(root, meshes, finish) {
  const fixed = [],
    skids = []
  for (const item of meshes) {
    const kind = category(item.o, root)
    if (kind === 'body') fixed.push(item)
    if (kind === 'skids') skids.push(item)
  }
  const inverse = new T.Matrix4(),
    relative = new T.Matrix4()
  let material
  function bake(name, items) {
    root.updateWorldMatrix(true, true)
    inverse.copy(root.matrixWorld).invert()
    const shapes = items.map(({ o, base }) => {
      relative.multiplyMatrices(inverse, o.matrixWorld)
      const part = base.clone().applyMatrix4(relative)
      // Preserve local patina coordinates. The satin finish should not move
      // when changing LOD or at the instant the gear hits a hard stop.
      part.setAttribute('_rest', base.getAttribute('position'))
      return part
    })
    if (!material) {
      material = items[0].o.material.clone()
      material.defines = { ...material.defines, REST_POINTS: 1 }
      finish(material)
    }
    const geometry = mergeGeometries(shapes, false)
    geometry.computeBoundingSphere()
    const batch = new T.Mesh(geometry, material)
    batch.name = name
    batch.castShadow = batch.receiveShadow = true
    root.add(batch)
    return batch
  }
  const stops = []
  let frame,
    enabled = false,
    previous = -1
  return (on, gear, extension = 0) => {
    if (on !== enabled) {
      if (on && !frame) frame = bake('Cruise • airframe', fixed)
      if (frame) frame.visible = on
      for (const { o } of fixed) o.visible = !on
      enabled = on
    }
    let stop = -1
    if (on && gear === 0) stop = 0
    if (on && gear === 1 && (extension === 0 || extension === 1)) stop = 1 + extension
    if (stop === previous) return
    if (previous >= 0) stops[previous].visible = false
    if (stop >= 0) {
      if (!stops[stop]) stops[stop] = bake('Cruise • gear ' + stop, skids)
      stops[stop].visible = true
    }
    for (const { o } of skids) o.visible = stop < 0
    previous = stop
  }
}
