"""Exposed interface hardware and join lines visible during disassembly."""

import bpy
from math import cos, pi, sin
from geometry import Part, V, X, Y, Z, collection, lerp, sides, tag
from finish import alloy, amber, armor, black, brass, copper, cyan, gap, haze, ivory, paint, rib, rubber, steel
from hull import H, T, boom, keel
from cockpit import cabin, D


def interfaces():
    for s in sides:
        # The central landing-gear slide carries two webs and an actuator.
        with Part("Rail carriage • " + tag(s), keel, H, bevel=0.005) as p:
            with p.basis((0, 0, 0), X, s * Y, Z):
                p.beam((4.84, 1.041, 1.885), (8.344, 1.041, 1.952), 0.286, 0.168, armor)
                p.beam((4.842, 1.177, 1.845), (8.344, 1.177, 1.914), 0.087, 0.073, haze)
                p.tube((4.923, 1.227, 1.831), (7.91, 1.227, 1.882), 0.048, steel)
                p.tube((6.644, 1.227, 1.862), (7.91, 1.227, 1.882), 0.077, black)
                for i in range(12):
                    x = 4.939 + i * 0.287
                    p.box((x, 0.92, 1.924 + i * 0.006), (0.177, 0.454, 0.162), paint)
                    p.screw((x, 1.191, 1.909 + i * 0.006), Y, 0.031, steel, gap)
                p.plate(
                    [
                        (x, 0.869, z)
                        for x, z in [
                            (7.211, 1.972),
                            (8.761, 2.132),
                            (9.271, 2.01),
                            (9.132, 1.773),
                            (8.768, 1.581),
                            (7.603, 1.592),
                        ]
                    ],
                    0.16 * Y,
                    paint,
                )
                p.tube((8.101, 0.862, 1.81), (8.101, 1.181, 1.81), 0.226, armor)
                p.ring((8.101, 1.179, 1.81), Y, 0.204, 0.143, 0.041, steel)
                p.screw((8.101, 1.202, 1.81), Y, 0.141, black, haze)
                p.rope(
                    [(7.378, 1.204, 1.74), (7.746, 1.244, 1.552), (8.211, 1.223, 1.443), (8.712, 1.163, 1.612)],
                    0.019,
                    rubber,
                )
        with Part("Docking pins • " + tag(s), keel, H, bevel=0.006) as p:
            for x, y in [(6.347, 1.358), (8.096, 1.223)]:
                c = V((x, y * s, 3.162))
                p.tube(c - s * Y * 0.205, c + s * Y * 0.064, 0.593, black, n=40)
                p.ring(c + s * Y * 0.078, Y, 0.558, 0.487, 0.04, haze)
                p.ring(c + s * Y * 0.09, Y, 0.423, 0.343, 0.073, rib)
                p.tube(c + s * Y * 0.046, c + s * Y * 0.264, 0.177, steel, n=12)
                for i in range(16):
                    v = X * cos(i * pi / 8) + Z * sin(i * pi / 8)
                    p.screw(c + s * Y * 0.106 + 0.519 * v, Y * s, 0.025, alloy, gap)
                    p.beam(
                        c + s * Y * 0.108 + 0.204 * v,
                        c + s * Y * 0.108 + 0.341 * v,
                        0.039,
                        0.039,
                        brass if i % 4 == 0 else armor,
                        Y,
                    )
            p.beam((5.114, s * 0.87, 4.119), (9.344, s * 0.62, 4.119), 0.155, 0.166, black)
            for i in range(10):
                x = 5.419 + 0.399 * i
                p.tube((x, 0.339 * s, 4.059), (x, 0.339 * s, 4.212), 0.162, rib, n=12)
                p.ring((x, 0.339 * s, 4.215), Z, 0.161, 0.104, 0.033, steel, n=12)
                p.tube((x, 0.339 * s, 4.199), (x, 0.339 * s, 4.228), 0.098, gap)
            for i in range(3):
                y = (0.53 + 0.105 * i) * s
                p.rope(
                    [
                        (4.991, y, 3.968),
                        (5.447, y, 4.256 + i * 0.042),
                        (7.732, y, 4.256 + i * 0.042),
                        (8.294, y, 4.199 + i * 0.027),
                        (9.279, y, 4.213 + i * 0.027),
                        (9.776, y, 4.061),
                    ],
                    0.029,
                    copper if i == 0 else black,
                )
    for x, normal, parent, w in [(4.769, -1, keel, 0.703), (11.633, 1, keel, 0.455), (11.578, -1, boom, 0.454)]:
        a = V((x, 0, 3.288))
        with Part("Frame • bulkhead " + str(x), parent, H, bevel=0.006) as p:
            p.tube(a - X * 0.028, a + X * 0.028, w, black, n=12)
            for r, m in [(0.894, haze), (0.642, steel), (0.411, armor)]:
                p.ring(a + normal * X * 0.036, X, w * r, w * (r - 0.081), 0.076, m, 32)
            for j in range(16):
                r = V((0, sin(pi * j / 8), cos(pi * j / 8)))
                p.screw(a + normal * X * 0.072 + r * w * 0.856, normal * X, 0.022, alloy, gap)
            if normal > 0:
                p.tube(a, a + X * 0.376, 0.168, rib, n=12)
            if w > 0.5:
                for h in sides:
                    for j in range(7):
                        p.box((x - 0.04, h * 0.902, 2.654 + j * 0.143), (0.146, 0.296, 0.079), armor)
                    p.tube((x - 0.036, h * 1.078, 2.362), (x - 0.036, h * 1.078, 3.791), 0.048, haze)
    # Cable runs and kick panels under the elevated seats.
    with Part("Console conduits", cabin, D, bevel=0.003) as p:
        for s in sides:
            for i in range(3):
                p.rope(
                    [
                        (1.442, s * (0.18 + i * 0.065), 2.137),
                        (2.532, s * (0.395 + i * 0.065), 2.136),
                        (2.683, s * (0.47 + i * 0.065), 2.244),
                        (3.712, s * (0.55 + i * 0.065), 2.315),
                        (3.934, s * (0.559 + i * 0.065), 2.502),
                        (4.421, s * 0.755, 2.537),
                    ],
                    0.02,
                    black if i else copper,
                )
            p.beam((1.411, s * 0.299, 2.211), (2.271, s * 0.492, 2.329), 0.09, 0.14, armor)
            for j in range(7):
                a = lerp((1.411, s * 0.299, 2.211), (2.271, s * 0.492, 2.329), 0.12 + j * 0.115)
                p.box(a + Z * 0.08, (0.05, 0.05, 0.02), amber if j in (0, 3) else steel)
            p.box((4.655, 0.175 * s, 3.126), (0.08, 0.13, 0.177), black)
            p.box((4.589, 0.175 * s, 3.126), (0.05, 0.062, 0.092), cyan)
    with Part("Registration • liner strips", boom, T, bevel=0.002) as p:
        for s in sides:

            def side(x, z, d=0.0):
                return V((x, s * (0.617 - 0.03164 * (x - 12.39) + 0.004 + d), z))

            for i in range(7):
                x = 12.445 + i * 1.013
                z = 2.98 + 0.065 * i
                for h in [0.0, 0.043]:
                    p.beam(side(x, z + h), side(x + 0.774, z + h + 0.053), 0.009, 0.017, armor if h else haze)
                for j in range(3):
                    p.screw(side(x + j * 0.32, 3.794), s * Y, 0.012, steel, gap)
            for i in range(8):
                x = 13.026 + i * 0.057
                p.beam(side(x, 3.595), side(x + 0.046, 3.73), 0.012, 0.024, haze if i < 6 else ivory, Y)
            for j in range(3):
                p.beam(
                    side(12.60, 3.705 - j * 0.056),
                    side(12.924 - j * 0.038, 3.705 - j * 0.056),
                    0.014,
                    0.021,
                    haze,
                    Y,
                )
            for i in range(8):
                p.box((20.795 + i * 0.153, s * 0.233, 4.044), (0.039, 0.276, 0.017), black)


def cabin_lights():
    for name, loc, energy, color in [
        ("Cockpit | visor", (1.103, 0, 3.466), 21.3, (0.54, 0.773, 1)),
        ("Cockpit | warm rim", (4.22, 0, 4.149), 25.7, (1, 0.619, 0.267)),
    ]:
        data = bpy.data.lights.new(name, "POINT")
        data.energy = energy
        data.color = color
        data.shadow_soft_size = 0.206
        light = bpy.data.objects.new(name, data)
        collection(D).objects.link(light)
        light.parent = cabin
        light.location = loc
