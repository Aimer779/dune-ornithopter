"""Four independently articulated wrists per side. Local X follows the spar."""

from math import cos, pi, radians, sin
from geometry import O, Part, V, X, Y, Z, axes, empty, inset, offset, sides, tag
from finish import alloy, armor, black, blade, brass, copper, gap, haze, paint, rib, steel
from motion import drive, module

F = "05 | Shoulder transmissions"
W = "06 | Eight wings"


def station(s, top, aft):
    name = tag(s) + ("U" if top else "D") + ("2" if aft else "1")
    s * Y
    c = V(((8.096 if aft else 6.347), s * ((0.78 if top else 1.259) - 0.095 * aft), 4.704 if top else 3.162))
    axis = V((0, s * 0.768, 0.64)) if top else V((0, s * 0.993, -0.118))
    axis.normalize()
    base = module("08 • Stator " + name, ((0.45 if aft else -0.46), s * 1.92, 1.36 if top else -0.385), group=F)
    r = 0.639 if top else 0.802
    with Part(name + " • socket plate", base, F, bevel=0.009) as p:
        with p.basis(c, X, axis, X.cross(axis)):
            if not top:
                p.box((0, 0.026, 0), (1.612, 0.313, 1.309), armor)
                for a in sides:
                    for b in sides:
                        p.box((a * 0.744, 0.236, b * 0.464), (0.173, 0.21, 0.425), rib)
                        p.box((a * 0.744, 0.357, b * 0.464), (0.067, 0.049, 0.367), haze)
                        p.screw((a * 0.744, 0.383, b * 0.511), Y, 0.037, alloy, gap)
                for a in sides:
                    p.beam((-0.752, 0.267, a * 0.627), (0.75, 0.267, a * 0.627), 0.115, 0.074, steel)
            p.tube((0, -0.26, 0), (0, 0.181, 0), r * 0.988, gap, n=56)
            p.ring((0, 0.178, 0), Y, r, r * 0.871, 0.181, paint, 64)
            p.ring((0, 0.255, 0), Y, r * 0.932, r * 0.889, 0.095, steel, 64)
            p.ring((0, 0.29, 0), Y, r * 0.856, r * 0.769, 0.066, black, 64)
            p.ring((0, 0.306, 0), Y, r * 0.805, r * 0.768, 0.045, brass, 64)
    with Part(name + " • cap screws and cable looms", base, F, bevel=0.0019) as p:
        with p.basis(c, X, axis, X.cross(axis)):
            for j in range(24):
                q = V((cos(pi * j / 12), 0, sin(pi * j / 12)))
                p.screw(0.96 * r * q + Y * 0.27, Y, 0.021, alloy, gap)
            for a in sides:
                path = [
                    (a * r * 0.721, 0.333, -r * 0.723),
                    (a * r * 0.388, 0.338, -r * 0.967),
                    (a * 0.04, 0.343, -r * 1.04),
                    (-a * r * 0.24, 0.321, -r * 1.028),
                ]
                p.rope(path, 0.016, copper if a > 0 else black)
                for pt in (path[0], path[-1]):
                    p.tube(pt, V(pt) - Y * 0.216, 0.025, black, n=10)
                    p.screw(pt, Y, 0.028, brass, gap)
    # The forward clevis projects past its neighbour to clear the nested pack.
    cp = c + axis * 0.31
    pivot = V(
        (
            c.x,
            s * ((2.42 if top else 2.913) - 0.591 * aft),
            (5.205 if top else 3.189) + (0.165 if not aft else -0.112),
        )
    )
    barrel = module("09 • Oscillator " + name, (0, s * 0.925, 0.295 if top else -0.052), base, group=F)
    with Part(name + " • nested bell and axle", barrel, F, bevel=0.006) as p:
        d = (pivot - cp).normalized()
        p.ball(cp, r * 0.759, armor, 40)
        a = cp + d * 0.213
        b = pivot - d * 0.325
        p.tube(a, b, r * 0.711, paint, 0.287, 48)
        p.ring(a, d, r * 0.734, r * 0.69, 0.05, haze)
        p.ring(b, d, 0.312, 0.245, 0.087, steel)
        u, v, _ = axes(d)
        for j in range(10):
            s1 = u * cos(pi * j / 5) + v * sin(pi * j / 5)
            s2 = d.cross(s1)
            outer = [
                a + 0.711 * r * s1 - 0.042 * s2,
                b + 0.277 * s1 - 0.024 * s2,
                b + 0.277 * s1 + 0.024 * s2,
                a + 0.711 * r * s1 + 0.042 * s2,
            ]
            p.plate(outer, s1 * 0.024, rib if j % 3 else haze)
        p.tube(b, pivot, 0.191, black)
        for h in sides:
            p.beam(b - Z * h * 0.155, pivot - Z * h * 0.154, 0.292, 0.074, haze)
            p.tube(pivot - Z * h * 0.129, pivot - Z * h * 0.215, 0.151, haze)
        p.tube(pivot - Z * 0.23, pivot + Z * 0.23, 0.101, steel)
        p.screw(pivot + 0.228 * Z, Z, 0.072, black, alloy)
    wrist = module("10 • Sweep " + name, (2.32, s * 1.98, 0.517 if top else -0.516), barrel, pivot, W)
    spread = (90.5 if top else 96) if not aft else (77.5 if top else 72)
    park = 6.3 if not aft else 2.48
    drive(wrist, "rotation_euler", 2, f"{radians(park) * s}+{radians(spread - park) * s}*u", u="Spread")
    flap = empty("11 • Flap " + name, O, wrist, W)
    phase = (1.12 if aft else 0) + (0 if top else 2.17)
    tilt = (5.17 if top else -3.0) + (-0.2 if aft else 0.2)
    folded = 0.55 if not aft else -0.54
    drive(
        flap,
        "rotation_euler",
        1,
        f"-({radians(folded)}+u*({radians(tilt - folded)}+a*0.103*sin(t+{phase})))",
        u="Spread",
        a="Beat",
        t="Phase",
    )
    pitch = empty("12 • Feather " + name, O, flap, W)
    drive(pitch, "rotation_euler", 0, f"{s}*(0.012+0.119*a*u*cos(t+{phase}))", a="Beat", t="Phase", u="Spread")
    length = (26.006 if top else 25.92) - abs(pivot.y)
    with Part(name + " • laminated fork", flap, W, bevel=0.007) as p:
        p.tube((-0.115, 0, 0), (0.512, 0, 0), 0.11, black, n=16)
        p.ring((0.392, 0, 0), X, 0.158, 0.111, 0.181, steel)
        for h in sides:
            poly = [
                (0.337, -0.134, h * 0.079),
                (0.68, -0.37, h * 0.079),
                (1.187, -0.378, h * 0.079),
                (1.823, -0.244, h * 0.079),
                (3.69, -0.204, h * 0.079),
                (4.18, -0.124, h * 0.079),
                (4.18, 0.219, h * 0.079),
                (1.31, 0.276, h * 0.079),
                (0.489, 0.154, h * 0.079),
            ]
            p.plate(poly, 0.078 * h * Z, paint)
            ribpts = [
                (0.565, -0.088, h * 0.156),
                (0.791, -0.281, h * 0.156),
                (1.121, -0.296, h * 0.156),
                (1.643, -0.187, h * 0.156),
                (3.28, -0.127, h * 0.156),
                (3.361, 0.132, h * 0.156),
                (1.431, 0.158, h * 0.156),
                (0.657, 0.093, h * 0.156),
            ]
            p.plate(ribpts, 0.013 * h * Z, black)
            p.plate(offset(inset(ribpts, 0.136), Z * h * 0.012), 0.021 * h * Z, rib)
        p.beam((0.56, 0, 0), (4.417, 0, 0), 0.25, 0.21, black)
        p.tube((0.66, -0.174, 0), (3.585, -0.174, 0), 0.058, steel)
        p.tube((0.73, 0.176, 0), (2.991, 0.176, 0), 0.04, brass)
    with Part(name + " • cooling ribs", flap, W, bevel=0.0024) as p:
        for h in sides:
            for i in range(31):
                p.box((1.442 + 0.071 * i, 0, h * 0.198), (0.034, 0.229, 0.039), haze if i % 6 == 0 else rib)
            for x, y in [(0.779, -0.164), (1.106, -0.179), (1.228, 0.083), (3.634, 0.083), (3.644, -0.1)]:
                p.screw((x, y, h * 0.179), Z * h, 0.028, steel, gap)
    foil(pitch, length, s, name)


def foil(parent, l, s, name):
    # Primary aerofoil. Separate swept-back rail leaves a continuous slot at the trailing edge.
    data = [
        (2.86, 0.16, -0.14, 0.092),
        (4.03, 0.27, -0.257, 0.103),
        (5.72, 0.449, -0.607, 0.102),
        (6.818, 0.47, -0.71, 0.101),
        (l - 2.52, 0.43, -0.715, 0.073),
        (l - 0.322, 0.323, -0.095, 0.038),
        (l, 0.227, 0.035, 0.026),
    ]

    def section(x, lead, trail, h):
        return [
            (x, y * s, h * z)
            for y, z in [
                (lead, 0),
                (lead - 0.036, 0.49),
                (lead - 0.134, 0.875),
                (0.189 * lead + 0.811 * trail, 0.54),
                (trail, 0.16),
                (trail, -0.34),
                (lead - 0.153, -0.769),
                (lead - 0.061, -0.59),
            ]
        ]

    def dims(x):
        for a, b in zip(data, data[1:]):
            if x <= b[0]:
                t = (x - a[0]) / (b[0] - a[0])
                return [i + (j - i) * t for i, j in zip(a[1:], b[1:])]
        return data[-1][1:]

    with Part(name + " • composite skin", parent, W, bevel=0.004) as p:
        p.loft([section(*d) for d in data], blade)
        for a, b in zip(data, data[1:]):
            p.beam((a[0], s * (a[1] - 0.057), 0), (b[0], s * (b[1] - 0.057), 0), 0.117, 0.074, rib)
        rail = [(3.861, -0.189), (6.401, -0.959), (l - 2.56, -1.01), (l - 0.299, -0.277), (l - 0.153, 0.117)]
        for (x, y), (u, v) in zip(rail, rail[1:]):
            p.beam((x, y * s, 0), (u, v * s, 0), 0.094, 0.082, haze)
        p.plate(
            [
                (x, y * s, -0.045)
                for x, y in [(3.761, -0.211), (4.086, -0.469), (6.41, -0.963), (6.75, -0.701), (4.003, 0.0)]
            ],
            Z * 0.09,
            rib,
        )
        for x in [6.387, l - 2.596]:
            p.beam((x, -s * 0.654, 0), (x + 0.07, -s * 0.998, 0), 0.096, 0.066, steel)
    with Part(name + " • inset laminations", parent, W, bevel=0.0015) as p:

        def pt(x, t, sign, dh=0.0):
            f, b, h = dims(x)
            y = (f - 0.134) * (1 - t) + (f * 0.189 + b * 0.811) * t
            if sign > 0:
                z = h * (0.875 - 0.335 * t)
            else:
                z = -h * (0.769 - 0.429 * (f - 0.153 - y) / (f - 0.153 - b))
            return V((x, s * y, z + sign * dh))

        bounds = [4.38, 5.722, 6.806] + [6.806 + (l - 2.57 - 6.806) * i / 9 for i in range(1, 10)] + [l - 1.724]
        for j, (a, b) in enumerate(zip(bounds, bounds[1:])):
            for h in sides:
                poly = [
                    pt(x, t, h, 0.0018)
                    for x, t in [
                        (a + 0.021, 0.062),
                        (b - 0.106, 0.062),
                        (b - 0.023, 0.231),
                        (b - 0.023, 0.937),
                        (a + 0.113, 0.937),
                        (a + 0.021, 0.814),
                    ]
                ]
                p.plate(poly, h * Z * 0.008, blade if j % 4 else paint)
                p.beam(pt(a + 0.03, 0, h, 0.013), pt(a + 0.03, 0.995, h, 0.013), 0.018, 0.008, black)
                for t in [0.129, 0.783]:
                    p.screw(pt(a + 0.139, t, h, 0.011), Z * h, 0.0167, steel, gap)
                if j in [1, 6, 10]:
                    p.beam(pt(a + 0.101, 0.017, h, 0.013), pt(b - 0.083, 0.017, h, 0.013), 0.037, 0.01, haze)
        for x in [l - 2.56, l - 2.461]:
            p.beam((x, 0.411 * s, 0.016), (x, -0.692 * s, 0.016), 0.041, 0.126, armor)


def build():
    for s in sides:
        for t in (True, False):
            for a in (False, True):
                station(s, t, a)
