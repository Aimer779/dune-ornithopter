def tail():
    with Part("Tapered torque tube", boom, T, bevel=0.015) as p:
        p.loft(
            [
                section(11.58, 0.68, 2.637, 3.98, 0.139),
                section(12.39, 0.617, 2.735, 3.977, 0.114),
                section(20.45, 0.362, 3.266, 3.95, 0.075),
                section(22.253, 0.349, 3.34, 3.91, 0.073),
            ],
            paint,
        )
        p.loft(
            [
                section(11.68, 0.57, 2.39, 2.825, 0.074),
                section(13.39, 0.506, 2.61, 3.105, 0.06),
                section(13.64, 0.437, 2.92, 3.066, 0.048),
            ],
            armor,
        )
        p.loft(
            [
                section(20.024, 0.48, 3.1, 3.734, 0.051),
                section(21.73, 0.57, 3.21, 3.765, 0.11),
                section(22.51, 0.494, 3.36, 3.79, 0.058),
            ],
            armor,
        )
        p.loft(
            [
                section(20.3, 0.535, 3.43, 3.98, 0.06),
                section(21.75, 0.615, 3.412, 4.044, 0.074),
                section(22.64, 0.456, 3.56, 3.965, 0.05),
            ],
            haze,
        )
        p.box((22.761, 0, 3.736), (0.27, 0.501, 0.264), black)
        for i in range(5):
            p.box((12.02 + i * 0.263, 0, 2.431 + i * 0.035), (0.158, 0.813, 0.072), black)
        p.beam((10.33, 0, 4.013), (13.17, 0, 4.016), 0.29, 0.093, armor)
        p.beam((13.31, 0, 3.974), (19.15, 0, 3.966), 0.094, 0.043, haze)
    with Part("Tail • aft guides and runners", boom, T, bevel=0.005) as p:
        for s in sides:

            def point(x, dy=0, dz=0):
                return V((x, s * (0.621 - 0.0317 * (x - 12.39) + dy), 2.735 + 0.066 * (x - 12.39) + dz))

            p.tube(point(11.75, 0.052, 0.005), point(20.37, 0.052, 0.005), 0.031, haze)
            p.tube(point(12.79, 0.059, -0.058), point(20.35, 0.059, -0.058), 0.022, black)
            for j in range(9):
                x = 11.861 + j * 0.99
                a = point(x, 0.05, 0.106)
                p.box(a, (0.085, 0.074, 0.225), armor)
                p.screw(a + s * Y * 0.043, s * Y, 0.029, alloy, gap)
                p.beam(a - Z * 0.082, a - Z * 0.105 - s * 0.206 * Y, 0.094, 0.061, steel)
                if j in (1, 4, 7):
                    p.beam(point(x, 0.01, 0.18), point(x, 0.01, 3.85 - point(x).z), 0.016, 0.021, black)
            p.beam((20.06, 0.486 * s, 3.724), (22.587, 0.549 * s, 3.773), 0.174, 0.291, black)
            for j in range(8):
                p.box(
                    (20.82 + 0.171 * j, s * 0.647, 3.775),
                    (0.119, 0.167, 0.213),
                    rib,
                    (rot(Y, -16) @ X, Y, rot(Y, -16) @ Z),
                )
            p.tube((22.29, s * 0.43, 3.751), (22.77, s * 0.43, 3.751), 0.211, armor, n=8)
            p.ring((22.772, s * 0.43, 3.751), X, 0.212, 0.169, 0.035, steel, 8)
            p.tube((22.76, s * 0.43, 3.751), (22.786, s * 0.43, 3.751), 0.158, gap, n=8)
            p.box((22.798, s * 0.431, 3.754), (0.012, 0.201, 0.019), amber)
    for s in sides:
        c = V((20.03, 0.523 * s, 3.745))
        h = empty("Trim vane • " + tag(s), c, boom, T)
        motion(h, 1, 17, "Vector")
        with Part("Tail • outboard trim " + tag(s), h, T, c, 0.012) as p:
            p.tube(c - Y * 0.202, c + Y * 0.202, 0.157, steel)
            p.plate(
                [
                    (x, 0.597 * s, z)
                    for x, z in [
                        (19.72, 3.58),
                        (19.72, 3.82),
                        (20.26, 3.994),
                        (22.16, 3.966),
                        (22.404, 3.832),
                        (22.36, 3.547),
                        (20.197, 3.473),
                    ]
                ],
                0.146 * s * Y,
                paint,
            )
            p.beam((20.176, 0.766 * s, 3.744), (21.357, 0.766 * s, 3.79), 0.062, 0.166, black)
            for i in range(5):
                p.box((21.49 + i * 0.162, 0.751 * s, 3.758), (0.077, 0.06, 0.236), haze)
            p.screw((20.02, 0.751 * s, 3.726), s * Y, 0.103, steel, black)


def sidevents():
    for s in sides:
        v = module("Gills " + tag(s), (0.24, 1.235 * s, 0.025))
        with Part("Paired extractor grilles " + tag(s), v, H, bevel=0.007) as p:
            for z in [2.972, 3.406]:
                a = V((9.666, 1.16 * s, z))
                with p.basis(a, X - s * Y * 0.137, Y * s, Z):
                    p.box((0, -0.116, 0), (1.205, 0.34, 0.385), armor)
                    p.box((0, 0.074, 0), (1.119, 0.114, 0.329), gap)
                    for k in range(8):
                        p.box(
                            (-0.477 + 0.136 * k, 0.157, 0),
                            (0.039, 0.128, 0.302),
                            haze,
                            (rot(Z, -19) @ X, rot(Z, -19) @ Y, Z),
                        )
                    for j in sides:
                        p.box((0, 0.14, 0.177 * j), (1.148, 0.149, 0.038), rib)
                        p.box((0.572 * j, 0.138, 0), (0.051, 0.143, 0.38), rib)
                        for zz in sides:
                            p.screw((0.542 * j, 0.224, 0.147 * zz), Y, 0.018, alloy, gap)


from geometry import O, Part, V, X, Y, Z, empty, inset, lerp, offset, rot, sides, tag
from finish import alloy, amber, armor, black, canopy, gap, haze, ivory, paint, rib, steel
from motion import drive, module, motion

H = "01 | Keel and monocoque"
C = "02 | Cabin and glass"
T = "03 | Boom and empennage"
keel = module("01 • Keel datum", (0, 0, 0))
bow = module("02 • Flight deck shell", (-2.85, 0, 0.42))
dorsal = module("03 • Dorsal cap", (0.4, 0, 2.26))
boom = module("04 • Tail cassette", (4.1, 0, 0.45))


def yz(x, pairs):
    return [(x, y, z) for y, z in pairs] + [(x, -y, z) for y, z in reversed(pairs)]


def section(x, w, b, t, bevel=0.17):
    return yz(x, [(w * 0.70, b), (w, b + bevel), (w, t - bevel), (w * 0.73, t)])


def shell():
    with Part("Spar box • chamfered waist", keel, H, bevel=0.024) as p:
        p.loft(
            [
                yz(x, r)
                for x, r in [
                    (4.77, [(0.86, 1.86), (1.27, 2.12), (1.555, 3.89), (1.45, 4.06)]),
                    (5.72, [(0.87, 1.84), (1.28, 2.125), (1.485, 3.93), (1.386, 4.085)]),
                    (8.95, [(0.768, 2.00), (1.11, 2.235), (1.19, 3.93), (1.12, 4.08)]),
                    (10.52, [(0.628, 2.41), (0.874, 2.54), (0.945, 3.91), (0.8, 4.03)]),
                    (11.63, [(0.48, 2.63), (0.67, 2.765), (0.712, 3.86), (0.54, 3.98)]),
                ]
            ],
            paint,
        )
    with Part("Canted saddle • engine cover", dorsal, H, bevel=0.02) as p:
        p.loft(
            [
                yz(x, r)
                for x, r in [
                    (4.773, [(1.44, 4.04), (1.515, 4.10), (0.46, 4.51)]),
                    (5.505, [(1.36, 4.067), (1.46, 4.16), (0.40, 5.035)]),
                    (8.98, [(1.11, 4.065), (1.18, 4.16), (0.374, 5.015)]),
                    (9.53, [(1.03, 4.05), (1.084, 4.14), (0.38, 4.92)]),
                    (10.515, [(0.8, 4.01), (0.876, 4.08), (0.45, 4.143)]),
                ]
            ],
            paint,
        )
        p.loft(
            [
                section(9.06, 0.585, 4.51, 4.91, 0.06),
                section(9.5, 0.602, 4.277, 5.0, 0.064),
                section(10.32, 0.608, 4.035, 4.175, 0.045),
            ],
            armor,
        )
    with Part("Heat exchanger • diagonal exit", dorsal, H, bevel=0.006) as p:
        for s in sides:
            a = V((9.525, 0.31 * s, 4.987))
            b = V((10.249, 0.31 * s, 4.267))
            u = (b - a).normalized()
            n = u.cross(Y)
            p.beam(a, b, 0.49, 0.034, gap)
            for i in range(9):
                pt = lerp(a, b, 0.072 + i * 0.105) + n * 0.034
                p.box(pt, (0.068, 0.463, 0.04), rib, (rot(Y, -21) @ u, Y, rot(Y, -21) @ n))
            p.beam((5.63, s * 0.36, 5.034), (8.86, s * 0.325, 5.015), 0.02, 0.014, black)
        for i in range(9):
            p.box((5.9 + 0.35 * i, 0, 5.035 - i * 0.0023), (0.26, 0.175, 0.015), armor)
    with Part("Ventral keel • ramp well", keel, H, bevel=0.017) as p:
        p.loft(
            [
                section(1.27, 0.475, 1.74, 1.97, 0.051),
                section(3.22, 0.76, 1.75, 1.968, 0.08),
                section(5.4, 0.84, 1.735, 2.02, 0.093),
                section(7.81, 0.81, 1.745, 2.134, 0.11),
                section(9.35, 0.612, 1.89, 2.355, 0.09),
            ],
            black,
        )
        for s in sides:
            p.beam((1.53, 0.41 * s, 1.749), (5.89, 0.756 * s, 1.759), 0.066, 0.117, haze)
            p.beam((5.9, 0.756 * s, 1.759), (8.38, 0.68 * s, 1.88), 0.083, 0.112, haze)
            for i in range(11):
                p.box((2.076 + i * 0.391, s * (0.452 + 0.031 * i), 1.76), (0.092, 0.095, 0.182), armor)
    for s in sides:

        def q(x, y, z):
            return V((x, s * y, z))

        with Part("Pressure cheeks • " + tag(s), bow, C, bevel=0.006) as p:
            A, B, D, E, F, G = window(s)
            a, b, c, d, e, f = [
                q(*z)
                for z in [
                    (0.0, 0.382, 3.444),
                    (0.29, 0.452, 3.825),
                    (4.774, 1.519, 4.105),
                    (4.774, 1.555, 3.89),
                    (4.774, 1.27, 2.12),
                    (1.195, 0.642, 1.964),
                ]
            ]
            g = q(0.414, 0.414, 2.62)
            h = q(1.26, 0.465, 1.851)
            j = q(4.774, 0.86, 1.86)
            for pts, m in [
                ([a, b, B, A], haze),
                ([b, c, D, B], paint),
                ([c, d, E, D], haze),
                ([E, d, F], armor),
                ([F, d, e], paint),
                ([G, F, e, f], paint),
                ([f, e, j, h], armor),
                ([g, a, A], paint),
                ([G, g, A], armor),
                ([g, G, f], haze),
                ([g, f, h], armor),
            ]:
                p.plate(pts, -s * 0.065 * Y, m)
            p.plate([q(1.2, 0, 1.89), q(4.772, 0, 1.887), j, h], 0.064 * Z, black)
            normal = (d - F).cross(e - F).normalized()
            if normal.y * s < 0:
                normal = -normal

            def mark(x, z):
                return (
                    V((x, F.y - ((x - F.x) * normal.x + (z - F.z) * normal.z) / normal.y, z)) + normal * 0.012
                )

            for path in [
                [
                    (-0.424, 0.385),
                    (0, -0.046),
                    (0.424, 0.385),
                    (0.424, 0.25),
                    (0.054, -0.123),
                    (0.054, -0.279),
                    (0, -0.334),
                    (-0.054, -0.279),
                    (-0.054, -0.123),
                    (-0.424, 0.25),
                ],
                [(-0.071, -0.133), (-0.367, 0.166), (-0.367, 0.092), (-0.071, -0.209)],
                [(0.071, -0.133), (0.367, 0.166), (0.367, 0.092), (0.071, -0.209)],
                [
                    (-0.071, 0.086),
                    (-0.003, 0.018),
                    (0.075, 0.093),
                    (0.044, 0.124),
                    (0.082, 0.158),
                    (0.0, 0.158),
                ],
            ]:
                p.plate([mark(4.296 + dx * 0.86, 2.984 + dz * 0.86) for dx, dz in path], normal * 0.009, ivory)
        with Part("Cantrail • " + tag(s), bow, C, bevel=0.007) as p:
            v0 = q(0.29, 0.452, 3.825)
            v1 = q(4.774, 1.519, 4.105)
            v2 = q(4.774, 0.46, 4.51)
            w0 = q(0.308, 0.335, 3.83)
            w1 = q(2.22, 0.674, 4.132)
            w2 = q(4.07, 1.009, 4.416)
            w3 = q(4.54, 0.59, 4.482)
            for ps in [[v0, v1, w1, w0], [w1, v1, w2], [w2, v1, v2, w3]]:
                p.plate(ps, -Z * 0.064, paint)
            p.plate([v2, w3, q(4.54, 0, 4.482), q(4.774, 0, 4.51)], -Z * 0.064, paint)
        pts = window(s)
        axis = (pts[2] - pts[1]).normalized()
        h = module("05 • Gullwing " + tag(s), (-0.45, s * 1.55, 0.63), bow, pts[1], C)
        h.rotation_mode = "AXIS_ANGLE"
        h.rotation_axis_angle = (0, *axis)
        drive(h, "rotation_axis_angle", 0, f"{s * 1.675}*v", v="Hatch " + tag(s))
        n = (pts[1] - pts[0]).cross(pts[2] - pts[1]).normalized()
        if n.y * s < 0:
            n = -n
        glazing("Hatch • " + tag(s), pts, n, h, pts[1], 0.064)
        with Part("Piano hinge • " + tag(s), bow, C, bevel=0.003) as p:
            for f in [0.16, 0.65, 0.855]:
                for a0 in range(3):
                    a = lerp(pts[1], pts[2], f + 0.02 * a0)
                    p.tube(a, a + axis * 0.066, 0.027, black if a0 != 1 else steel, n=14)
    for i, pts in enumerate(
        [
            [(0.308, -0.335, 3.83), (2.22, -0.674, 4.132), (2.22, 0.674, 4.132), (0.308, 0.335, 3.83)],
            [
                (2.22, -0.674, 4.132),
                (4.07, -1.009, 4.416),
                (4.54, -0.59, 4.482),
                (4.54, 0.59, 4.482),
                (4.07, 1.009, 4.416),
                (2.22, 0.674, 4.132),
            ],
        ]
    ):
        glazing("Observation port " + str(i + 1), pts, V((-0.151, 0, 0.989)), bow, O, 0.102)
    for i, (a, b) in enumerate(
        [
            ((0.29, 0.452, 3.825), (0, 0.382, 3.444)),
            ((0, 0.382, 3.444), (0.414, 0.414, 2.62)),
            ((0.414, 0.414, 2.62), (1.26, 0.465, 1.851)),
        ]
    ):
        pts = [(x, y * s, z) for (x, y, z), s in [(a, -1), (a, 1), (b, 1), (b, -1)]]
        n = V((b[2] - a[2], 0, a[0] - b[0])).normalized()
        glazing("Nose bevel " + str(i + 1), pts, n, bow, O, 0.294)


def window(s):
    return [
        V((x, s * (0.407 + 0.231 * x + 0.08 * (z - 3.44)), z))
        for x, z in [(0.108, 3.394), (0.49, 3.65), (3.763, 3.989), (4.163, 3.71), (2.97, 2.71), (1.035, 2.382)]
    ]


def glazing(name, pts, n, parent, origin, f):
    pts = list(map(V, pts))
    inside = inset(pts, f)
    glass = inset(pts, f + 0.027)
    with Part(name + " • gasket", parent, C, origin, 0.003) as p:
        p.frame(pts, inside, -n * 0.079, armor if "Hatch" in name else paint)
        p.frame(offset(inside, -n * 0.01), offset(glass, -n * 0.01), -n * 0.035, gap)
        p.rim(offset(pts, n * 0.003), 0.012, haze, 10)
        for i, q in enumerate(pts):
            a = lerp(q, inside[i], 0.45)
            b = lerp(pts[i - 1], inside[i - 1], 0.45)
            steps = max(1, round((a - b).length / 0.29))
            for k in range(steps):
                p.screw(lerp(a, b, (k + 0.25) / steps), n, 0.0115, steel, gap)
    with Part(name + " • optical glass", parent, C, origin, 0) as p:
        p.plate(offset(glass, -n * 0.021), -n * 0.012, canopy)
