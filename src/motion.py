"""Global motion channels. All evaluated by Blender's native simple drivers."""

import bpy
from math import radians
from geometry import empty

craft = empty("ATREIDES | Flight path", sz=0.4)
control = empty(">>> PILOT | Controls", parent=craft, sz=0.35)
control.empty_display_type = "CIRCLE"
limits = {
    "Spread": (0, 1, 1),
    "Beat": (0, 1, 0),
    "Phase": (-5000, 5000, 0),
    "Gear": (0, 1, 1),
    "Ramp": (0, 1, 1),
    "Hatch L": (0, 1, 0),
    "Hatch R": (0, 1, 0),
    "Explode": (0, 1, 0),
    "Vector": (-1, 1, 0),
    "Gimbal": (-1, 1, 0),
}
notes = [
    "0 swept • 1 extended",
    "Flapping amplitude",
    "Wing stroke in radians",
    "0 stowed • 1 landed",
    "Aft boarding ramp extension",
    "Port boarding glass",
    "Starboard boarding glass",
    "Separate the major assemblies",
    "Tail vanes",
    "Belly sensor pan",
]
for (k, (lo, hi, val)), note in zip(limits.items(), notes):
    control[k] = float(val)
    control.id_properties_ui(k).update(min=float(lo), max=float(hi), description=note, default=float(val))


def drive(ob, channel, i, expr, **bindings):
    fc = ob.driver_add(channel, i)
    d = fc.driver
    d.type = "SCRIPTED"
    for name, prop in bindings.items():
        va = d.variables.new()
        va.name = name
        va.type = "SINGLE_PROP"
        t = va.targets[0]
        t.id = control
        t.data_path = '["' + prop + '"]'
    d.expression = expr
    return fc


def module(name, shift, parent=craft, base=(0, 0, 0), group="00 | MOTION"):
    o = empty(name, base, parent, group)
    for i, x in enumerate(shift):
        if x:
            drive(o, "location", i, f"{base[i]}+({x})*e", e="Explode")
    return o


def motion(ob, axis, amt, prop, bias=0):
    drive(ob, "rotation_euler", axis, f"{radians(bias)}+({radians(amt)})*v", v=prop)


def reset():
    for k, (_, _, val) in limits.items():
        control[k] = float(val)
    craft.location = 0, 0, 0
    craft.rotation_euler = 0, 0, 0
    control.update_tag()
    bpy.context.view_layer.update()
