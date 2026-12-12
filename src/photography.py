import bpy, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from math import cos, radians, sin
from geometry import O, V, sc
from stage import target

args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
pilot = bpy.data.objects[">>> PILOT | Controls"]
craft = bpy.data.objects["ATREIDES | Flight path"]
cam = sc.camera


def pose(u=1, g=1, a=0, t=0, e=0, r=1, left=0, right=0, vector=0, pan=0, position=O, angles=O):
    vals = [u, g, a, t, e, r, left, right, vector, pan]
    for k, v in zip(
        ["Spread", "Gear", "Beat", "Phase", "Explode", "Ramp", "Hatch L", "Hatch R", "Vector", "Gimbal"], vals
    ):
        pilot[k] = float(v)
    craft.location = position
    craft.rotation_euler = [radians(j) for j in angles]
    pilot.update_tag()


def orbit(t, az, el, dist):
    f = radians(az)
    a = radians(el)
    return V(t) + V((-cos(f) * cos(a), -sin(f) * cos(a), sin(a))) * dist


def shot(t, az, el, dist, mm, roll=0, focus=None, fstop=0, ortho=0):
    target(cam, orbit(t, az, el, dist), t, mm, roll, focus, fstop, ortho)
