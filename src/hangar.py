"""Circular inset deck and a fluted, baffled hangar."""

from math import cos, pi, sin
from geometry import Part, V, Y, Z, sides
from finish import armor, black, gap, haze, rib, surface

G = "90 | Studio"


def make():
    floor = surface("22 | Mica basalt", (0.033, 0.036, 0.04), 0.63, 0.47, 0.05, 0.295)
    mat = surface("23 | Concrete", (0.054, 0.055, 0.057), 0.14, 0.657, 0.31, 0.18)
    strip = surface("24 | Tungsten guide", (1, 0.457, 0.158), 0.16, 0.24, light=2.3)
    white = surface("25 | Soft guide", (0.55, 0.761, 1), 0.22, 0.29, light=1.7)
    line = surface("26 | Patinated brass", (0.278, 0.205, 0.111), 0.71, 0.372, 0.68)
    cen = V((9.44, 0, 0))
    with Part("Turntable | engraved brass", None, G, bevel=0) as p:
        p.tube(cen - Z * 0.142, cen, 0.0 + 15.4, floor, n=256)
        for radius, width, m in [
            (6.23, 0.022, rib),
            (6.39, 0.008, rib),
            (11.157, 0.025, line),
            (11.239, 0.014, line),
            (14.1, 0.04, rib),
            (14.83, 0.012, rib),
            (15.4, 0.131, gap),
            (15.433, 0.025, haze),
            (22.88, 0.031, haze),
        ]:
            p.ring(cen - 0.023 * Z, Z, radius, radius - width, 0.048, m, 256)
        for j in range(144):
            a = j * pi / 72
            d = V((cos(a), sin(a), 0))
            e = Z.cross(d)
            l = 0.186 if j % 6 == 0 else 0.074
            p.beam(cen + d * (11.283), cen + d * (11.283 + l), 0.032, 0.003, line)
            if j % 12 == 0:
                p.beam(cen + d * 14.211, cen + d * 15.277, 0.036, 0.003, gap)
                p.box(cen + d * 14.596, (0.206, 1.623, 0.004), gap, (d, e, Z))
                for h in sides:
                    p.box(
                        cen + d * 14.596 + e * h * 0.419,
                        (0.066, 0.721, 0.006),
                        strip if j % 36 else white,
                        (d, e, Z),
                    )
                p.beam(cen + d * 15.438, cen + d * 30, 0.022, 0.003, black)
            if j % 4 == 0:
                p.tube(cen + d * 14.289 - Z * 0.01, cen + d * 14.289 + Z * 0.002, 0.053, black, n=12)
    with Part("Recessed fins | ring wall", None, G, bevel=0.018) as p:
        for j in range(48):
            a = (j + 0.5) * pi / 24
            d = V((cos(a), sin(a), 0))
            e = Z.cross(d)
            with p.basis(cen + d * 46, d, e, Z):
                p.box((3, 0, 12), (1.465, 7.201, 64), black)
                p.plate(
                    [(x, -2.89, z) for x, z in [(0, -1), (2.5, -1), (2.5, 30), (-0.768, 30), (-0.778, 6)]],
                    Y * 5.78,
                    mat,
                )
                p.beam((-1.271, 2.702, -1), (-0.82, 2.702, 29), 0.32, 0.444, armor)
                p.box((-0.912, -2.715, 8), (0.319, 0.208, 20), black)
                if j % 5 == 1:
                    p.box((-1.191, -2.716, 8.36), (0.047, 0.05, 15.971), white if j % 2 else strip)
                p.box((-0.994, 0, 0.09), (0.402, 6.522, 0.308), black)
                p.box((-1.208, 0, 0.234), (0.031, 3.711, 0.065), strip if j % 2 else white)
    from stage import light

    for j in range(8):
        d = V((cos(j * pi / 4), sin(j * pi / 4), 0))
        light(
            "Wall wash",
            cen + 34 * d + 3 * Z,
            cen + 46 * d + Z * 5.3,
            440,
            (0.246, 0.52, 0.816) if j % 2 else (0.586, 0.688, 0.77),
            14,
            4,
        )
