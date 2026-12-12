"""Headless rig audit. Inspect base meshes, ignoring the small cosmetic bevel."""

import bpy, math
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from collections import defaultdict

sc = bpy.context.scene
obj = bpy.data.objects
pilot = obj[">>> PILOT | Controls"]
if obj["ATREIDES | Flight path"].animation_data:
    obj["ATREIDES | Flight path"].animation_data_clear()
if pilot.animation_data:
    pilot.animation_data_clear()
root = obj["ATREIDES | Flight path"]
root.location = (0, 0, 0)
root.rotation_euler = (0, 0, 0)
meshes = [
    o
    for o in sc.objects
    if o.type == "MESH"
    and o.users_collection[0].name[:2].isdigit()
    and int(o.users_collection[0].name[:2]) < 50
]


def pose(u, g, a=0, ph=0, ex=0, door=0):
    for k, v in [
        ("Spread", u),
        ("Gear", g),
        ("Ramp", 1),
        ("Phase", ph),
        ("Beat", a),
        ("Explode", ex),
        ("Hatch L", door),
        ("Hatch R", door),
    ]:
        pilot[k] = float(v)
    pilot.update_tag()
    bpy.context.view_layer.update()


def mesh(o):
    return [o.matrix_world @ v.co for v in o.data.vertices]


def tree(o):
    return BVHTree.FromPolygons(mesh(o), [p.vertices[:] for p in o.data.polygons])


def bounds(o):
    ps = [o.matrix_world @ Vector(q) for q in o.bound_box]
    return [(min(d), max(d)) for d in zip(*ps)]


def maybe(a, b):
    return all(e >= f and g >= d for (d, e), (f, g) in zip(a, b))


hits = defaultdict(list)


def test(aa, bb, step, exclude):
    bs = {o: bounds(o) for o in set(aa + bb)}
    tt = {}
    for a in aa:
        for b in bb:
            if exclude(a, b) or not maybe(bs[a], bs[b]):
                continue
            if a not in tt:
                tt[a] = tree(a)
            if b not in tt:
                tt[b] = tree(b)
            if tt[a].overlap(tt[b]):
                hits[(a.name, b.name)].append(step)


def check():
    wings = [o for o in meshes if o.users_collection[0].name.startswith("06")]
    fixed = [o for o in meshes if o.users_collection[0].name[:2] in ["01", "02", "03", "05"]]
    aa = [o for o in meshes if "runner" in o.name or "boxed link" in o.name]
    bb = [o for o in meshes if "Ramp" in o.name or "Survey" in o.name or "keel" in o.name]
    for i in range(21):
        t = i / 20
        pose(t, t, door=1 - t)
        test(wings, wings, i, lambda a, b: a.name[:3] >= b.name[:3])
        test(wings, fixed, i, lambda a, b: a.name[:3] == b.name[:3])
        test(aa, bb, i, lambda a, b: False)
        test(aa, aa, i, lambda a, b: a.name[:6] >= b.name[:6])
    assert len([o for o in wings if "composite skin" in o.name]) == 8
    for u in (0.719, 0.79, 1):
        for j in range(32):
            pose(u, 0, 1, math.pi * j / 16)
            test(wings, wings, "f" + str(j), lambda a, b: a.name[:3] >= b.name[:3])
    for k, vs in hits.items():
        print("CONTACT", k, len(vs), vs[:4], vs[-2:])
    assert not hits, "Unexpected contact between independent moving modules"
    pose(1, 1)
    for o in meshes:
        ps = mesh(o)
        m = min(v.z for v in ps)
        if m < 0.015:
            print("ground", o.name, round(m, 6))
        assert m >= -0.0001, o.name
        if o.name.endswith("• runner") or o.name.startswith("Ramp •"):
            assert abs(m) < 0.0001, o.name
    for u, g in [(1, 1), (0, 1), (1, 0)]:
        pose(u, g)
        vs = [v for o in meshes for v in mesh(o)]
        if u == 1:
            assert abs(max(q.y for q in vs) - min(q.y for q in vs) - 51.84) < 0.01
        print("EXTENTS", u, g, [(round(min(v), 4), round(max(v), 4)) for v in zip(*vs)])
    for o in sc.objects:
        if o.animation_data:
            for d in o.animation_data.drivers:
                assert d.driver.is_valid, (o.name, d.driver.expression)
    print("AUDIT", len(meshes), "MESHES", sum(len(m.data.polygons) for m in meshes), "BASE FACES")


check()
