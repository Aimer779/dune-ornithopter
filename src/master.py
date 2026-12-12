"""Deliver an unkeyed control rig, plus a loop for scrubbing or glTF export."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).parent))
import bpy
from geometry import ROOT, V, Z, sc
from stage import camera, config, target
from photography import cam, craft, pilot, pose, shot
from math import tau

sc.name = "ATREIDES | Eight-wing transport"
sc.frame_start = 1
sc.frame_end = 961
sc.render.fps = 48
config(3840, 2160, 72)
sc.render.fps = 48
sc.render.filepath = "//../build/preview_"
sc.cycles.use_adaptive_sampling = True
sc.cycles.adaptive_threshold = 0.018
sc.cycles.preview_samples = 24
bpy.context.preferences.filepaths.save_version = 0
for o in sc.objects:
    o.select_set(False)
bpy.context.view_layer.objects.active = pilot
pilot.select_set(True)
pilot.id_properties_ui("Phase").update(soft_min=0.0, soft_max=tau, step=0.5)
for o in sc.objects:
    if o.type == "MESH" and o.users_collection[0].name.startswith("90"):
        o.hide_set(True)
# Viewport navigation starts at the model, without distant light rigs or overlay lines.
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == "PROPERTIES":
            area.spaces.active.context = "OBJECT"
        if area.type != "VIEW_3D":
            continue
        sp = area.spaces.active
        sp.overlay.show_overlays = False
        sp.shading.type = "SOLID"
        sp.shading.light = "STUDIO"
        sp.shading.color_type = "MATERIAL"
        sp.shading.show_specular_highlight = True
        sp.shading.show_cavity = True
        sp.shading.cavity_type = "BOTH"
        sp.shading.curvature_ridge_factor = 1.224
        sp.shading.curvature_valley_factor = 1.115
        sp.shading.show_object_outline = False
        sp.clip_end = 2600
        sp.clip_start = 0.025
        sp.lens = 51
        rv = sp.region_3d
        rv.view_perspective = "PERSP"
        rv.view_rotation = (V((6.74, 0, 2.941)) - V((-12, -16.7, 10.1))).to_track_quat("-Z", "Y")
        rv.view_location = (7.426, 0, 2.761)
        rv.view_distance = 24.73
info = bpy.data.texts.new("START HERE • 操作")
info.write("""ATREIDES   /   ORNITHOPTER
自制电影外观研究模型 · Blender 4.5 LTS · 米制

打开 ATREIDES.blend，默认选中 >>> PILOT | Controls。
右边「物体属性」底部展开「自定义属性」，或按 N 查看 Item。
若失去选择，在大纲视图搜索 PILOT。可用右上角的叠加图标切换叠加显示。
机库在建模视口隐藏，F12 渲染时仍会显示。选场景集合 90 | Studio 可管理灯光。
收翼用 Spread = 0，展翼用 1。Beat 设置振幅，Phase 是相位，0 至 6.283 为一周期。
Gear = 1 放下滑橇，Ramp = 1 放下尾坡道，收腿时坡道会自动收起。
Hatch L / Hatch R 独立开启舱窗。Gimbal 控制机腹观察器，Vector 控制尾部翼片及陀螺仪。
Explode = 1 分解主要总成。收腿、振翅或分解会自动抬高机身，避免翼尖触地。
切换相机可在大纲中选择相机，再将指针移入 3D 视图，按 Ctrl + 小键盘 0。
相机 02 看全翼展，03 看收翼分解，04 看俯视图。隐藏结构为推定。

Motion.blend 放入了 20 秒运动演示，可拖时间轴查看不同姿态。制作影片的四个文件位于 shots。
手动修改请优先使用未设动作关键帧的 ATREIDES.blend，控制器使用 Blender 内置驱动表达式。
""")
# In the manual rig the clearance lift is automatic, including in F12 renders.
f = craft.driver_add("location", 2)
for variable, prop in [("e", "Explode"), ("b", "Beat"), ("u", "Spread"), ("g", "Gear")]:
    v = f.driver.variables.new()
    v.name = variable
    v.type = "SINGLE_PROP"
    v.targets[0].id = pilot
    v.targets[0].data_path = '["' + prop + '"]'
f.driver.expression = "max(3.3*e, 3.1*b*u, 2.15*(1-g))"
cam.parent = craft
for name, eye, aim, lens, width in [
    ("02 | Full wingspan", (-28, -9, 13), (9.8, -2.07, 3.238), 20.4, 0),
    ("03 | Folded assembly", (-5.4, -32.5, 14.1), (15.251, 0, 2.65), 31.64, 0),
    ("04 | Plan", (11.448, 0, 79), (11.448, 0, 3.2), 40, 61.5),
]:
    aux = camera()
    aux.name = name
    aux.parent = craft
    target(aux, eye, aim, lens, ortho=width)
    if width:
        aux.rotation_euler = (0, 0, -tau / 4)
sc.camera = cam
pose(1)
shot((6.33, 0, 2.36), 43.7, 8.88, 24.9, 47.6, focus=(4, 0, 3), fstop=2.2)
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "model/ATREIDES.blend"), compress=True, relative_remap=False)
craft.driver_remove("location", 2)
cam.parent = None
sc.render.filepath = "//../build/loop_"
steps = [
    (1, "HANGAR", dict(u=0, left=1, right=1), 47, 10, 38, 42),
    (73, "HATCH", dict(u=0), 53, 11, 37, 41),
    (133, "RAMP", dict(u=0, r=0), 96, 12, 40, 40),
    (241, "SPREAD", dict(u=1, r=0), 24, 22, 40, 22),
    (313, "LIFT", dict(u=1, r=0, a=1, t=tau * 2, position=Z * 3.8), 12, 11, 41, 23),
    (
        409,
        "CLEAN",
        dict(u=1, g=0, r=0, a=1, t=tau * 8, position=Z * 5.1, vector=0.85, pan=-0.74),
        -26,
        17,
        40,
        21,
    ),
    (
        481,
        "BANK",
        dict(
            u=0.79, g=0, r=0, a=0.83, t=tau * 12, position=Z * 5.4, angles=(13, -4, 0), vector=-0.73, pan=0.92
        ),
        -42,
        21,
        41,
        21,
    ),
    (553, "GLIDE", dict(u=1, g=0, r=0, a=0.33, t=tau * 16, position=Z * 4.8), -18, 11, 41, 22),
    (625, "SKIDS", dict(u=1, g=1, r=0, a=0.89, t=tau * 19, position=Z * 2.1), 28, 17, 41, 23),
    (697, "CONTACT", dict(u=1, r=0, a=0, t=tau * 21), 38, 13, 39, 32),
    (769, "NEST", dict(u=0, r=1, t=tau * 21), 53, 14, 39, 39),
    (841, "EXPLODED", dict(u=0, t=tau * 21, e=1, position=Z * 3.3), 64, 15, 42, 32),
    (873, "HOLD", dict(u=0, t=tau * 21, e=1, position=Z * 3.3), 55, 13, 42, 32),
    (937, "MATE", dict(u=0, t=tau * 21), 48, 11, 38, 42),
    (961, "READY", dict(u=0, t=tau * 21, left=1, right=1), 47, 10, 38, 42),
]
for f, label, values, az, el, dist, mm in steps:
    sc.timeline_markers.new(label, frame=f)
    pose(**values)
    q = pilot["Spread"]
    shot((13.45 - 5.45 * q, 0, 2.592 + craft.location.z), az, el, dist, mm)
    for p in pilot.keys():
        pilot.keyframe_insert(data_path='["' + p + '"]', frame=f)
    for o in [craft, cam]:
        for k in ["location", "rotation_euler"]:
            o.keyframe_insert(data_path=k, frame=f)
    cam.data.keyframe_insert(data_path="lens", frame=f)
for o in [pilot, cam, cam.data, craft]:
    for f in o.animation_data.action.fcurves:
        for k in f.keyframe_points:
            if "Phase" in f.data_path:
                k.interpolation = "LINEAR"
            else:
                k.handle_left_type = "AUTO_CLAMPED"
                k.handle_right_type = "AUTO_CLAMPED"
sc.frame_set(1)
sc.render.use_motion_blur = True
sc.render.motion_blur_shutter = 0.415
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "model/Motion.blend"), compress=True, relative_remap=False)
