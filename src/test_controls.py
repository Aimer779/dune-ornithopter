"""Check clearance and framing in the editable, unkeyed file."""

import bpy
import numpy as np
from math import tau

s = bpy.context.scene
rig = s.objects["ATREIDES | Flight path"]
p = s.objects[">>> PILOT | Controls"]
assert bpy.context.view_layer.objects.active == p and not p.animation_data
assert len([o for o in s.objects if o.type == "CAMERA"]) == 4


def points(o):
    a = np.empty(len(o.data.vertices) * 3, "f")
    o.data.vertices.foreach_get("co", a)
    return np.c_[a.reshape(-1, 3), np.ones(len(a) // 3)]


verts = {o: points(o) for o in s.objects if o.type == "MESH" and int(o.users_collection[0].name[:2]) < 10}


def set_pose(u, b, t, e, g):
    for k, v in [("Beat", b), ("Spread", u), ("Phase", t), ("Explode", e), ("Gear", g)]:
        p[k] = float(v)
    p.update_tag()
    bpy.context.view_layer.update()


def camera(name):
    return next(o for o in s.objects if o.type == "CAMERA" and o.name.startswith(name))


def test_frame(name):
    cam = camera(name)
    dg = bpy.context.evaluated_depsgraph_get()
    vp = np.array(cam.calc_matrix_camera(dg, x=3840, y=2160) @ cam.matrix_world.inverted())
    coords = np.vstack([a @ (vp @ np.asarray(o.matrix_world)).T for o, a in verts.items()])
    uv = coords[:, :2] / coords[:, 3:] * 0.5 + 0.5
    print("FRAME", name, np.round(np.r_[uv.min(axis=0), uv.max(axis=0)], 3))
    assert uv.min() > 0.006 and uv.max() < 0.994


set_pose(1, 0, 0, 0, 1)
test_frame("02")
test_frame("04")
set_pose(0, 0, 0, 1, 1)
test_frame("03")
assert abs(rig.location.z - 3.3) < 1e-4
for u in [0, 0.25, 0.5, 0.75, 1]:
    for g in (0, 1):
        for a in [0, 0.5, 1]:
            for j in range(24):
                set_pose(u, a, tau * j / 24, 0, g)
                for o, v in verts.items():
                    if any(word in o.name for word in ["composite skin", "runner", "Ramp •"]):
                        z = np.min(v @ np.asarray(o.matrix_world)[2, :])
                        assert z > -0.0001, (o.name, z, u, a, g, j)
print("MANUAL RIG OK")
