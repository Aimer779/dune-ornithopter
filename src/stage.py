"""Stage, unit conventions, cameras and Cycles defaults."""

import bpy
from geometry import Part, ROOT, V, Z, collection, rot, sc

G = "90 | Studio"


def camera():
    data = bpy.data.cameras.new("VistaVision • 36 mm")
    data.clip_end = 3500
    ob = bpy.data.objects.new("01 | Photography", data)
    collection("99 | Camera").objects.link(ob)
    sc.camera = ob
    return ob


def target(cam, p, t, mm=50, roll=0, focus=None, fstop=0, ortho=0):
    cam.location = V(p)
    cam.rotation_euler = ((V(t) - V(p)).to_track_quat("-Z", "Y") @ rot(Z, roll)).to_euler()
    cam.data.lens = mm
    cam.data.type = "ORTHO" if ortho else "PERSP"
    if ortho:
        cam.data.ortho_scale = ortho
    cam.data.dof.use_dof = fstop > 0
    if fstop:
        cam.data.dof.aperture_fstop = fstop
        cam.data.dof.focus_distance = (V(focus or t) - V(p)).length
        cam.data.dof.aperture_blades = 8


def light(name, loc, t, power, color, size, h=0, group=G):
    lt = bpy.data.lights.new(name, "AREA")
    lt.energy = power
    lt.shape = "RECTANGLE" if h else "DISK"
    lt.size = size
    lt.color = color
    if h:
        lt.size_y = h
    o = bpy.data.objects.new(name, lt)
    collection(group).objects.link(o)
    o.location = loc
    o.rotation_euler = (V(t) - V(loc)).to_track_quat("-Z", "Y").to_euler()
    return o


def stage():
    from finish import surface

    sc.world = bpy.data.worlds.new("Midnight")
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.042, 0.059, 0.083, 1)
    bg.inputs[1].default_value = 0.31
    light("L1 | Key • muslin", (-2, -7, 13), (5, 0, 2), 2470, (1, 0.851, 0.675), 12, 6)
    light("L2 | Back edge", (8, 7, 10), (7, 0, 3), 6200, (1, 0.65, 0.36), 18, 2.5)
    light("L3 | Cold card", (4, -13, 4), (6, 0, 3), 1380, (0.545, 0.734, 1), 13, 3.4)
    light("L4 | Strip • zenith", (11, 2, 16), (10, 0, 0), 3450, (0.61, 0.784, 1), 4, 26)
    light("L5 | Nose kicker", (-4, 6, 5), (2, 0, 3), 2350, (0.675, 0.868, 1), 4, 6)
    light("L6 | Tail", (23, -2, 9), (18, 0, 2), 3980, (1, 0.655, 0.346), 6, 3)
    light("L7 | Rake", (2, 15, 7), (10, 26, 0), 4600, (0.36, 0.528, 0.839), 12, 4)
    m = surface("21 | Charcoal floor", (0.018, 0.021, 0.025), 0.32, 0.56, 0.22, 0.21)
    with Part("Cyclorama • graphite", None, G, bevel=0) as p:
        p.box((0, 0, -0.161), (1500, 1500, 0.32), m)
    return camera()


def config(width=1152, height=528, samples=8):
    sc.render.engine = "CYCLES"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = "OPENIMAGEDENOISE"
    sc.cycles.max_bounces = 5
    sc.cycles.diffuse_bounces = 2
    sc.cycles.glossy_bounces = 3
    sc.cycles.transparent_max_bounces = 12
    sc.cycles.sample_clamp_indirect = 3.2
    sc.cycles.use_adaptive_sampling = False
    sc.render.resolution_x = width
    sc.render.resolution_y = height
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.render.image_settings.compression = 15
    sc.render.fps = 30
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    sc.view_settings.exposure = 0.17
    sc.render.film_transparent = False
    sc.render.use_persistent_data = True
    sc.render.use_motion_blur = False
    sc.render.use_file_extension = True


def render(path):
    sc.render.filepath = str(ROOT / path)
    bpy.ops.render.render(write_still=True)
