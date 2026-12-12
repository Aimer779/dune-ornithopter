from math import cos, pi, sin
from geometry import Part, V, X, Y, Z, empty, sides
from finish import (
    amber,
    armor,
    black,
    brass,
    cyan,
    gap,
    haze,
    ice,
    ivory,
    leather,
    paint,
    red,
    rubber,
    steel,
    trim,
)
from motion import craft, module, motion

D = "04 | Flight deck"
cabin = module("06 • Crew module", (-1.01, 0, -0.53))


def crew():
    with Part("Flight deck • terraced floor", cabin, D, bevel=0.009) as p:
        for i, (x, y, z, w, l) in enumerate(
            [(1.94, 0, 1.998, 0.953, 1.37), (3.27, 0, 2.108, 1.482, 1.28), (4.341, 0, 2.411, 1.924, 0.898)]
        ):
            p.box((x, y, z - 0.045), (l, w, 0.094), black)
            for j in range(11):
                p.box((x + l * (j - 5) / 11, y, z + 0.004), (0.043, w * 0.945, 0.025), armor)
            for s in sides:
                p.beam(
                    (x - l / 2, y + s * w * 0.433, z), (x + l / 2, y + s * w * 0.433, z), 0.039, 0.042, steel
                )
        p.box((3.871, 0, 2.255), (0.066, 1.533, 0.32), armor)
        for s in sides:
            p.beam((4.69, s * 0.894, 2.275), (4.69, s * 1.07, 3.948), 0.14, 0.086, steel)
            for i in range(4):
                p.box((4.686, s * 1.019, 3.17 + i * 0.142), (0.145, 0.195, 0.086), black)
        p.box((4.688, 0, 3.486), (0.117, 0.841, 1.264), armor)
        for i in range(12):
            p.box((4.619, 0, 3.686 + i * 0.035), (0.028, 0.722, 0.018), gap)
        for s in sides:
            p.box((4.617, s * 0.36, 3.332), (0.035, 0.04, 0.105), amber)
    for j, (x, y, z, scale) in enumerate(
        [
            (2.586, 0, 2.112, 1),
            (3.544, 0, 2.214, 0.969),
            (4.357, -0.546, 2.439, 0.942),
            (4.357, 0.546, 2.439, 0.942),
        ]
    ):
        with Part("Crew cradle • 0" + str(j + 1), cabin, D, bevel=0.012) as p:
            with p.basis((x, y, z), X * scale, Y * scale, Z * scale):
                p.box((0, 0, 0.133), (0.305, 0.403, 0.267), black)
                p.box((-0.099, 0, 0.302), (0.5, 0.548, 0.138), armor)
                p.box((-0.134, 0, 0.406), (0.462, 0.475, 0.112), trim)
                p.beam((0.075, 0, 0.351), (0.218, 0, 1.294), 0.497, 0.117, black)
                p.beam((0.014, 0, 0.454), (0.133, 0, 1.157), 0.421, 0.112, trim)
                p.box((0.177, 0, 1.247), (0.164, 0.363, 0.233), leather)
                for k in range(7):
                    p.box((-0.028 + k * 0.013, 0, 0.571 + k * 0.078), (0.065, 0.355, 0.063), trim)
                for s in sides:
                    p.tube((0.118, s * 0.242, 0.412), (0.223, s * 0.242, 1.183), 0.02, steel)
                    p.beam((0.066, s * 0.166, 1.112), (-0.094, s * 0.112, 0.531), 0.055, 0.022, leather)
                    p.box((-0.044, s * 0.153, 0.879), (0.044, 0.069, 0.104), haze)
                    p.beam((0.077, s * 0.264, 0.462), (0.046, s * 0.264, 0.736), 0.05, 0.045, black)
                    p.box((-0.072, s * 0.264, 0.746), (0.322, 0.074, 0.067), trim)
                    p.box((-0.219, s * 0.261, 0.786), (0.083, 0.065, 0.045), armor)
                    p.tube((-0.231, s * 0.261, 0.791), (-0.276, s * 0.249, 0.941), 0.024, black)
                    p.tube((-0.276, s * 0.249, 0.941), (-0.276, s * 0.249, 0.959), 0.015, red)
    a = V((1.328, 0, 2.904))
    with Part("Gyroscopic binnacle • support", cabin, D, bevel=0.005) as p:
        p.beam((1.546, 0, 2.042), (1.249, 0, 2.769), 0.129, 0.114, armor)
        p.box(a, (0.335, 0.593, 0.268), black)
        for s in sides:
            p.box(a + s * 0.299 * Y, (0.197, 0.052, 0.203), steel)
            p.rope(
                [
                    (1.602, 0.087 * s, 2.037),
                    (1.526, 0.077 * s, 2.445),
                    (1.321, 0.15 * s, 2.693),
                    (1.29, 0.156 * s, 2.841),
                ],
                0.018,
                rubber,
            )
            p.tube((1.283, s * 0.27, 3.033), (1.221, s * 0.257, 3.301), 0.011, black)
            p.box((1.252, s * 0.253, 3.088), (0.042, 0.035, 0.166), steel)
    g = empty("Gyro • bank", a, cabin, D)
    motion(g, 0, -32, "Vector")
    with Part("Gyroscopes • 4 drums", g, D, a, 0.0017) as p:
        for s in sides:
            for j in sides:
                c = a + V((0.171, 0.166 * s, 0.068 * j))
                p.tube(c, c + X * 0.089, 0.085, armor)
                p.ring(c + X * 0.098, X, 0.078, 0.061, 0.027, steel, 36)
                p.tube(c + X * 0.09, c + X * 0.111, 0.06, gap)
                p.ring(c + X * 0.112, X, 0.05, 0.046, 0.004, amber if j == 1 else cyan, 32)
                p.box(c + 0.116 * X, (0.004, 0.089, 0.006), ice)
                for k in range(12):
                    phi = pi * k / 6
                    d = cos(phi) * Y + sin(phi) * Z
                    p.box(c + X * 0.116 + 0.041 * d, (0.004, 0.009, 0.004), ivory, (X, d, X.cross(d)))
            for k in range(6):
                p.box(
                    a + V((0.202, 0.041 * s, 0.099 - 0.037 * k)),
                    (0.065, 0.045, 0.018),
                    amber if k == 1 else steel if k % 2 else ice,
                )


def turret():
    pivot = (2.024, 0, 1.766)
    t = module("07 • Survey optics", (0, 0, -1.2), craft, pivot, D)
    motion(t, 2, 39, "Gimbal")
    with Part("Survey unit • cradle", t, D, pivot, 0.006) as p:
        p.tube(pivot, (2.024, 0, 1.455), 0.365, black)
        p.ring((2.024, 0, 1.551), Z, 0.386, 0.338, 0.083, steel)
        p.box((1.97, 0, 1.39), (0.68, 0.971, 0.27), armor)
        for s in sides:
            c = V((1.432, s * 0.427, 1.35))
            p.box(c + 0.355 * X, (0.578, 0.393, 0.391), paint)
            p.tube(c + 0.1 * X, c - 0.094 * X, 0.184, black, n=12)
            p.ring(c - 0.094 * X, X, 0.166, 0.119, 0.041, steel)
            p.ring(c - 0.098 * X, X, 0.111, 0.09, 0.029, brass)
            p.tube(c - 0.09 * X, c - 0.106 * X, 0.089, ice)
            for j in range(5):
                p.box(c + V((0.172 + j * 0.083, s * 0.196, 0)), (0.03, 0.041, 0.246), black)
        p.tube((1.656, 0, 1.353), (1.269, 0, 1.353), 0.152, black, n=12)
        p.ring((1.262, 0, 1.353), X, 0.143, 0.11, 0.021, haze)
        p.tube((1.278, 0, 1.353), (1.254, 0, 1.353), 0.092, cyan, n=24)
