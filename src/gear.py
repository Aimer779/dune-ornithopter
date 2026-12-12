"""Rigid skid linkage, sliding carriages and a pivoting boarding deck."""

import math
from geometry import O, Part, V, X, Y, Z, empty, lerp, sides, tag
from finish import alloy, armor, black, copper, gap, haze, paint, rib, rubber, steel
from motion import craft, drive, module, motion

G = "07 | Undercarriage"
R = "08 | Boarding ramp"


def shoe(parent, name, size):
    with Part(name + " • runner", parent, G, bevel=0.009) as p:
        with p.basis(O, X * size, Y * size, Z * size):
            p.loft(
                [
                    [(x, w, z) for x, w in [(-0.86, 0.149), (-0.37, 0.298), (1.51, 0.234), (1.81, 0.167)]]
                    + [(x, -w, z) for x, w in [(1.81, 0.167), (1.51, 0.234), (-0.37, 0.298), (-0.86, 0.149)]]
                    for z in [-0.376, -0.285]
                ],
                black,
            )
            p.plate(
                [
                    (x, -0.26, z)
                    for x, z in [
                        (-0.989, -0.238),
                        (-0.85, -0.365),
                        (-0.167, -0.43),
                        (1.475, -0.425),
                        (1.868, -0.331),
                        (1.72, -0.219),
                        (0.82, -0.163),
                        (-0.22, -0.13),
                    ]
                ],
                Y * 0.52,
                paint,
            )
            p.box((0.602, 0, -0.429), (1.732, 0.442, 0.05), rubber)
            p.tube((0, -0.246, 0), (0, 0.246, 0), 0.154, steel)
            for s in sides:
                p.plate(
                    [
                        (x, s * 0.164, z)
                        for x, z in [
                            (-0.46, -0.237),
                            (-0.082, 0.111),
                            (0.057, 0.125),
                            (0.329, -0.128),
                            (1.474, -0.248),
                            (-0.03, -0.25),
                        ]
                    ],
                    Y * 0.061 * s,
                    armor,
                )
                p.beam((-0.33, s * 0.268, -0.239), (1.428, s * 0.268, -0.297), 0.029, 0.06, haze)
                p.screw((0, s * 0.259, 0), s * Y, 0.089, armor, alloy)
                p.tube((1.204, -0.219, -0.162), (1.204, 0.219, -0.162), 0.102, armor)
                p.screw((1.216, s * 0.233, -0.176), s * Y, 0.064, steel, black)
            for j in range(11):
                p.box((-0.116 + 0.152 * j, 0, -0.44), (0.091, 0.478, 0.03), armor)
            p.beam((-0.938, 0, -0.231), (-0.52, 0, -0.205), 0.256, 0.038, steel)


def leg(s, fore):
    code = ("Fore " if fore else "Aft ") + tag(s)
    # The local front axis of the strut points toward -X.
    if fore:
        origin = V((5.335, s * 1.122, 1.648))
        travel = 1.922
        z = 1.648
        size = 1
        length = 4.764
        drop = 0.455
        deployed = 19.3
        park = 1.6
        stow = 2.4
    else:
        origin = V((9.514, s * 1.067, 1.38))
        travel = 0.437
        z = 1.38
        size = 0.678
        length = 2.524
        drop = 0.455 * size
        deployed = 33
        park = 3.4
        stow = 6.8
    angle = math.degrees(math.asin((z - drop) / length))
    base = module("13 • Rail " + code, (-0.75 if fore else 0.89, s * 1.071, -2.026), craft, origin, G)
    drive(base, "location", 0, f"{origin.x}+{travel}*(1-u)+{-0.75 if fore else 0.89}*e", u="Gear", e="Explode")
    yaw = empty("14 • Outrigger " + code, O, base, G)
    motion(yaw, 2, -s * (deployed - park), "Gear", -s * park)
    arm = empty("15 • Kneel " + code, O, yaw, G)
    motion(arm, 1, -angle + stow, "Gear", -stow)
    ankle = empty("16 • Level " + code, (-length, 0, 0), arm, G)
    motion(ankle, 1, angle - stow, "Gear", stow)
    pad = empty("17 • Skid " + code, O, ankle, G)
    motion(pad, 2, s * (deployed - park), "Gear", s * park)
    shoe(pad, code, size)
    with Part(code + " • mount", base, G, bevel=0.011) as p:
        p.tube((0, 0, -0.183), (0, 0, 0.195), 0.266 * size, black)
        p.ring((0, 0, -0.139), Z, 0.294 * size, 0.247 * size, 0.087, haze)
        p.box((0.044, 0, 0.079), (0.802 * size, 0.478 * size, 0.224), armor)
        if not fore:
            p.beam((-1.39, -s * 0.083, 0.511), (0, 0, 0.012), 0.327, 0.367, paint)
            p.beam((-1.823, 0, 0.172), (-0.06, 0, 0), 0.195, 0.149, black)
    with Part(code + " • boxed link", arm, G, bevel=0.008) as p:
        with p.basis(O, X * length, Y * size, Z * size):
            p.plate(
                [
                    (x, -0.159, z)
                    for x, z in [
                        (0.019, 0.114),
                        (-0.069, 0.224),
                        (-0.275, 0.204),
                        (-0.329, 0.144),
                        (-0.85, 0.118),
                        (-0.986, 0.072),
                        (-1.024, -0.079),
                        (-0.985, -0.132),
                        (-0.341, -0.141),
                        (-0.229, -0.267),
                        (-0.046, -0.203),
                    ]
                ],
                Y * 0.318,
                paint,
            )
            for h in sides:
                p.plate(
                    [
                        (x, h * 0.161, z)
                        for x, z in [
                            (-0.077, 0.136),
                            (-0.256, 0.136),
                            (-0.388, 0.066),
                            (-0.819, 0.06),
                            (-0.82, -0.081),
                            (-0.388, -0.09),
                            (-0.192, -0.187),
                            (-0.118, -0.173),
                        ]
                    ],
                    Y * h * 0.026,
                    black,
                )
                p.beam((-0.339, 0.193 * h, 0.007), (-0.771, 0.193 * h, 0.007), 0.059, 0.102, rib)
            p.box((-0.662, 0, 0.128), (0.252, 0.226, 0.053), armor)
        for x, r in [(-0.011, 0.188), (-0.225, 0.227), (-0.854, 0.151), (-0.966, 0.105)]:
            c = X * length * x
            p.tube(c - Y * 0.233 * size, c + Y * 0.233 * size, r * size, armor)
            for h in sides:
                p.ring(c + Y * h * 0.24 * size, Y, r * size * 0.91, r * size * 0.659, 0.036 * size, haze, 20)
                p.screw(c + Y * h * 0.262 * size, h * Y, r * 0.515 * size, steel, gap)
        p.tube(V((-length * 0.831, 0, 0)), V((-0.277 * length, 0, 0)), size * 0.081, alloy)
        for h in sides:
            a = V((-length * 0.81, h * 0.193 * size, -0.049 * size))
            b = V((-length * 0.257, h * 0.217 * size, -0.088 * size))
            p.tube(a, b, 0.045 * size, alloy)
            p.tube(lerp(a, b, 0.46), b, 0.067 * size, black)
            for k in range(5):
                q = lerp(a, b, 0.471 + k * 0.042)
                p.ring(q, X, 0.078 * size, 0.044 * size, 0.031 * size, haze, n=16)
            p.rope(
                [
                    (-length * 0.065, h * 0.196 * size, 0.016),
                    (-length * 0.18, h * 0.285 * size, 0.174 * size),
                    (-length * 0.287, h * 0.267 * size, 0.17 * size),
                    (-length * 0.59, h * 0.178 * size, 0.081 * size),
                ],
                0.017 * size,
                copper if h == s else rubber,
            )
        # Secondary parallel bar and damping yoke.
        p.beam(
            (-length * 0.664, 0, -0.083), (-length * 0.755, 0, -0.279 * size), 0.192 * size, 0.116 * size, haze
        )
        p.beam(
            (-length * 0.69, 0, -0.053), (-length * 0.749, 0, -0.29 * size), 0.171 * size, 0.092 * size, black
        )
        p.tube(
            (-length * 0.766, -0.161 * size, -0.245 * size),
            (-length * 0.766, 0.161 * size, -0.245 * size),
            0.113 * size,
            steel,
        )
        p.tube((-length * 0.766, 0, -0.245 * size), (-length * 0.245, 0, -0.201 * size), 0.051 * size, alloy)
        p.tube((-length * 0.623, 0, -0.234 * size), (-length * 0.25, 0, -0.204 * size), 0.086 * size, armor)
    # A telescoping diagonal is kept on the two pin centres with native constraints.
    a = empty("Cylinder pivot " + code, (-length * 0.664, 0, -0.085 * size), arm, G, 0.046)
    b = empty("Skid pivot " + code, (1.204 * size, 0, -0.162 * size), pad, G, 0.046)
    for start, end, rad, mat in [(a, b, 0.074, black), (b, a, 0.045, alloy)]:
        obj = empty("Damper axis " + code, O, start, G, 0.065)
        con = obj.constraints.new("STRETCH_TO")
        con.target = end
        con.rest_length = 1
        con.volume = "NO_VOLUME"
        # STRETCH_TO aligns local Y and scales to the animated distance.
        with Part(code + " • " + ("Sleeve" if mat == black else "Piston"), obj, G, bevel=0.002) as p:
            p.tube(O, Y * 0.604, rad * size, mat)
            p.ring(Y * 0.565, Y, rad * size * 1.174, rad * size * 0.86, 0.062, haze)


def ramp():
    hinge = V((7.828, 0, 1.98))
    h = module("18 • Aft stair", (2.233, 0, -1.569), craft, hinge, R)
    # Moving the gear up also closes the ramp; it can be closed separately on the ground.
    drive(h, "rotation_euler", 1, "-0.084+0.362526*r*g", r="Ramp", g="Gear")
    with Part("Ramp • articulated walkway", h, R, bevel=0.011) as p:
        p.loft(
            [
                [
                    (x, y * w, z)
                    for y, z in [
                        (-1, 0.026),
                        (1, 0.026),
                        (1, -0.119),
                        (0.78, -0.208),
                        (-0.78, -0.208),
                        (-1, -0.119),
                    ]
                ]
                for x, w in [(0, 0.702), (1.832, 0.806), (5.863, 0.776), (6.344, 0.671)]
            ],
            armor,
        )
        p.tube((0, -0.991, 0), (0, 0.991, 0), 0.294, black)
        for s in sides:
            p.ring((0, 0.984 * s, 0), Y, 0.281, 0.173, 0.076, haze, 36)
            p.screw((0, 1.039 * s, 0), Y * s, 0.141, steel, gap)
            p.beam((0.275, s * 0.719, 0.045), (5.993, s * 0.747, 0.053), 0.115, 0.086, paint)
            p.plate(
                [
                    (x, 0.581 * s, z)
                    for x, z in [
                        (0.315, -0.034),
                        (5.898, -0.052),
                        (6.122, -0.217),
                        (4.939, -0.366),
                        (3.641, -0.32),
                        (2.118, -0.51),
                        (0.423, -0.33),
                    ]
                ],
                Y * 0.159 * s,
                rib,
            )
            p.tube((1.432, s * 0.786, -0.195), (5.451, s * 0.786, -0.195), 0.039, steel)
            p.tube((1.592, s * 0.786, -0.195), (3.89, s * 0.786, -0.195), 0.075, black)
            for i in range(6):
                y = s * 0.746
                p.screw((0.552 + 0.928 * i, y, -0.176), s * Y, 0.073, steel, black)
            p.beam((4.107, s * 0.518, -0.182), (4.912, s * 0.509, -0.504), 0.189, 0.177, black)
            p.beam((4.611, s * 0.482, -0.52), (5.997, s * 0.486, -0.233), 0.358, 0.128, paint)
            p.tube((4.913, s * 0.39, -0.411), (4.913, s * 0.699, -0.411), 0.143, steel)
        for i in range(34):
            p.box((0.335 + 0.178 * i, 0, 0.041), (0.132, 1.296, 0.036), paint if i % 4 else haze)
        for s in sides:
            p.beam((0.45, s * 0.385, 0.062), (6.186, s * 0.385, 0.062), 0.02, 0.018, black)
        p.plate(
            [
                (x, -0.623, z)
                for x, z in [(6.154, 0.069), (6.351, 0.019), (6.719, -0.13), (6.691, -0.146), (6.102, -0.115)]
            ],
            Y * 1.246,
            rib,
        )


def build():
    for s in sides:
        leg(s, True)
        leg(s, False)
    ramp()
