import { Vector3 } from 'three'
import { checkpoints, radius } from './course.js'

const gateAnchors = checkpoints.map(([x, y, z]) => [x, y + radius + 4, z])

// Stable UI id, model node, anchor in that node's local coordinates, framing width in metres.
const anchors = [
  ['deck', '02 • Flight deck shell', [2, 3.27, 1.13], 10.2],
  ['cap', '03 • Dorsal cap', [7.24, 4.54, 0], 10.6],
  ['root', '09 • Oscillator LU1', [6.25, 5.06, 1.71], 6.7],
  ['skid', '13 • Rail Fore L', [-3.65, -1.15, 1.02], 8.4],
  ['tail', '04 • Tail cassette', [19.91, 3.64, 0.5], 11.4],
  ['wing', '12 • Feather LD1', [14, 0, 0], 15.7],
  ['ramp', '18 • Aft stair', [2.92, 0, 0], 8.3],
  ['optics', '07 • Survey optics', [0, -0.12, 0], 5.33],
]

// Call parts/target after world.draw so both matrices describe the displayed frame.
// The returned records are reused and measured in CSS pixels, independent of render scale.
export function createProjection({ camera, plane }, view) {
  const screen = new Vector3()
  const frame = { width: 0, height: 0, focusId: null, points: {} }
  const gate = {}
  const partsById = anchors.map(([id, name, offset, span]) => {
    const node = plane.parts.nodes.get(name)
    if (!node) throw Error('Missing inspection target ' + name)
    const point = new Vector3()
    frame.points[id] = {}
    return {
      id,
      span,
      time: 0,
      // The director can keep tracking a moving component with the HUD hidden.
      get point() {
        return point.fromArray(offset).applyMatrix4(node.matrixWorld)
      },
    }
  })
  function resize(width, height) {
    frame.width = gate.width = width
    frame.height = gate.height = height
  }
  function focus(id) {
    const part = id === null ? null : partsById.find((p) => p.id === id)
    if (part === undefined) throw Error('Unknown inspection part ' + id)
    if (part) part.time = 0
    view.pan.set(0, 0, 0)
    view.zoom = 1
    view.focus = part
  }
  function project(out, guard = 0) {
    screen.applyMatrix4(camera.matrixWorldInverse)
    // A perspective divide reverses left/right behind the camera and is singular at z = 0.
    out.left = screen.x < 0
    out.behind = screen.z >= -guard
    if (out.behind) screen.set(0, 0, 0)
    else screen.applyMatrix4(camera.projectionMatrix)
    out.x = (screen.x * 0.5 + 0.5) * frame.width
    out.y = (0.5 - screen.y * 0.5) * frame.height
    out.inside = !out.behind && Math.abs(screen.z) <= 1 && Math.abs(screen.x) <= 1 && Math.abs(screen.y) <= 1
    return out
  }
  function parts() {
    frame.focusId = view.focus?.id ?? null
    for (const part of partsById) {
      screen.copy(part.point)
      project(frame.points[part.id])
    }
    return frame
  }
  function target(point) {
    screen.fromArray(point)
    // Preserve the gate arrow's 5 cm margin while passing through the target.
    return project(gate, 0.05)
  }
  function projectGate(index) {
    return target(gateAnchors[index])
  }
  return { resize, focus, parts, target, gate: projectGate }
}
