"""Validate the saved loop, using the evaluated hierarchy in a clean Blender process."""

import bpy
import numpy as np

s = bpy.context.scene
pilot = s.objects[">>> PILOT | Controls"]
models = [o for o in s.objects if o.type == "MESH" and int(o.users_collection[0].name[:2]) < 10]
parts = [o for o in models if "runner" in o.name or "composite skin" in o.name or o.name.startswith("Ramp •")]


def geom(o):
    v = np.empty(len(o.data.vertices) * 3, dtype="f")
    o.data.vertices.foreach_get("co", v)
    return np.c_[v.reshape(-1, 3), np.ones(len(v) // 3)]


data = {o: geom(o) for o in parts}
mins = {}
for frame in range(1, s.frame_end + 1):
    s.frame_set(frame)
    for o in parts:
        z = np.min(data[o] @ np.asarray(o.matrix_world)[2, :])
        if o not in mins or z < mins[o][0]:
            mins[o] = (z, frame)
    if frame in (1, 73, 241, 313, 409, 481, 697, 769, 841, 937, 961):
        print(
            frame,
            [(k, round(pilot[k], 2)) for k in ["Gear", "Hatch L", "Spread", "Explode", "Beat"]],
            flush=True,
        )
    for side in ["L", "R"]:
        for p in ["U1", "U2", "D1", "D2"]:
            a = s.objects["11 • Flap " + side + p]
            b = s.objects["12 • Feather " + side + p]
            assert (a.matrix_world.translation - b.matrix_world.translation).length < 0.00001
for o, (z, k) in mins.items():
    print(o.name, round(z, 5), "frame", k)
assert all(z > -0.0001 for z, k in mins.values())
assert not any(
    o for o in s.objects if o.animation_data and any(not f.driver.is_valid for f in o.animation_data.drivers)
)
print("LOOP VERIFIED /", len(parts), "moving ground-clearance checks per frame")
