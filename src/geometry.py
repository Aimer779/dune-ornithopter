"""Mesh tools. Aircraft coordinates in metres. Nose at X=0. Z=0 is the contact plane."""

import bpy, bmesh
from math import cos, sin, pi, radians
from mathutils import Vector as V, Matrix, Quaternion
from pathlib import Path
from contextlib import contextmanager

ROOT = Path(__file__).resolve().parents[1]
sc = bpy.context.scene
X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
O = V((0, 0, 0))
sides = (-1, 1)


def tag(s):
    return "L" if s < 0 else "R"


def lerp(a, b, t):
    return V(a).lerp(V(b), t)


def axes(n):
    n = V(n).normalized()
    u = n.cross(Z if abs(n.z) < 0.95 else Y).normalized()
    return u, n.cross(u), n


def rot(axis, a):
    return Quaternion(axis, radians(a))


def collection(name):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
        sc.collection.children.link(c)
    return c


def empty(name, p=(0, 0, 0), parent=None, group="00 | MOTION", sz=0.16):
    o = bpy.data.objects.new(name, None)
    o.empty_display_size = sz
    collection(group).objects.link(o)
    o.parent = parent
    o.location = p
    return o


# Bundle hardware by replaceable module. Each fastener remains a separate mesh island.
class Part:
    def __init__(self, name, parent, group, origin=(0, 0, 0), bevel=0.008):
        self.name = name
        self.group = group
        self.parent = parent
        self.origin = V(origin)
        self.bevel = bevel
        self.points = []
        self.polys = []
        self.mat = []
        self.sm = []
        self.mats = []
        self.xform = Matrix.Identity(4)

    def __enter__(self):
        return self

    def __exit__(self, ty, ex, tb):
        if ty is None:
            self.finish()

    def add(self, vs, fs, mat, smooth=()):
        if mat not in self.mats:
            self.mats.append(mat)
        idx = self.mats.index(mat)
        a = len(self.points)
        self.points.extend([self.xform @ V(q) - self.origin for q in vs])
        self.polys.extend([tuple(a + i for i in f) for f in fs])
        self.mat.extend([idx] * len(fs))
        self.sm.extend([i in smooth for i in range(len(fs))])

    def finish(self):
        if not self.points:
            return
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(self.points, [], self.polys)
        for m in self.mats:
            me.materials.append(m)
        me.polygons.foreach_set("material_index", self.mat)
        me.polygons.foreach_set("use_smooth", self.sm)
        me.update()
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new(self.name, me)
        self.obj = o
        collection(self.group).objects.link(o)
        o.parent = self.parent
        if self.bevel:
            be = o.modifiers.new("Broken edges", "BEVEL")
            be.width = self.bevel
            be.segments = 2
            be.limit_method = "ANGLE"
            be.angle_limit = radians(24)
            be.harden_normals = True
            be.use_clamp_overlap = False
            be.miter_outer = "MITER_ARC"
        return o

    @contextmanager
    def basis(self, center, x, y, z):
        prev = self.xform
        self.xform = prev @ Matrix.Translation(center) @ Matrix((V(x), V(y), V(z))).transposed().to_4x4()
        yield
        self.xform = prev

    def loft(self, rows, m, smooth=False, caps=True):
        n = len(rows[0])
        e = n * (len(rows) - 1)
        f = [
            (k * n + i, k * n + (i + 1) % n, k * n + (i + 1) % n + n, k * n + i + n)
            for k in range(len(rows) - 1)
            for i in range(n)
        ]
        if caps:
            f += [tuple(reversed(range(n))), tuple(range(e, e + n))]
        self.add([v for r in rows for v in r], f, m, range(e) if smooth else ())

    def plate(self, ps, thick, m):
        self.loft([ps, [V(p) + V(thick) for p in ps]], m)

    def box(self, p, size, m, ax=(X, Y, Z)):
        x, y, z = [V(a) * r * 0.5 for a, r in zip(ax, size)]
        self.plate([V(p) - z + i * x + j * y for i, j in [(-1, -1), (1, -1), (1, 1), (-1, 1)]], 2 * z, m)

    def beam(self, a, b, w, h, m, up=Z):
        a, b = V(a), V(b)
        d = (b - a).normalized()
        t = V(up).cross(d).normalized()
        if t.length < 0.1:
            t = Y
        self.box((a + b) * 0.5, ((a - b).length, w, h), m, (d, t, d.cross(t)))

    def tube(self, a, b, r, m, r2=None, n=24):
        a, b = V(a), V(b)
        u, w, d = axes(b - a)
        ring = [cos(i * 2 * pi / n) * u + sin(i * 2 * pi / n) * w for i in range(n)]
        self.loft([[a + r * q for q in ring], [b + (r2 if r2 is not None else r) * q for q in ring]], m, n > 9)

    def ring(self, p, axis, ro, ri, depth, m, n=48):
        u, w, d = axes(axis)
        vs = []
        fs = []
        for i in range(n):
            a = i * 2 * pi / n
            j = 4 * i
            k = 4 * ((i + 1) % n)
            radial = u * cos(a) + w * sin(a)
            vs.extend(V(p) + radial * r + d * z * depth / 2 for r, z in [(ro, -1), (ro, 1), (ri, 1), (ri, -1)])
            fs.extend([(j + t, k + t, k + (t + 1) % 4, j + (t + 1) % 4) for t in range(4)])
        self.add(vs, fs, m, range(0, len(fs), 2))

    def ball(self, p, r, m, n=32):
        self.loft(
            [
                [
                    V(p) + r * V((cos(j * 2 * pi / n) * cos(a), sin(j * 2 * pi / n) * cos(a), sin(a)))
                    for j in range(n)
                ]
                for a in [-pi * 0.49 + pi * 0.98 * i / 16 for i in range(17)]
            ],
            m,
            True,
        )

    def rope(self, pts, r, m, n=10):
        pts = [V(p) for p in pts]
        rows = []
        t = axes(pts[1] - pts[0])[0]
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(0, i - 1)]).normalized()
            q = d.cross(t).normalized()
            t = q.cross(d)
            rows.append([p + r * (t * cos(2 * pi * j / n) + q * sin(2 * pi * j / n)) for j in range(n)])
        self.loft(rows, m, True)

    def rim(self, pts, r, m, n=8):
        for i, a in enumerate(pts):
            self.tube(a, pts[i - 1], r, m, n=n)

    def screw(self, p, axis, r, mat, slot=None):
        p = V(p)
        d = V(axis).normalized()
        self.tube(p - d * r * 0.32, p + d * r * 0.24, r, mat, n=10)
        if slot:
            self.tube(p + d * r * 0.237, p + d * r * 0.27, r * 0.50, slot, n=6)

    def frame(self, outer, inner, d, m):
        for j in range(len(outer)):
            self.plate([outer[j - 1], outer[j], inner[j], inner[j - 1]], d, m)


def inset(pts, f):
    cen = sum((V(p) for p in pts), V()) / len(pts)
    return [lerp(p, cen, f) for p in pts]


def offset(pts, d):
    return [V(p) + V(d) for p in pts]
