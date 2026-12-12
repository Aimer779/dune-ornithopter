import bpy, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
bpy.ops.wm.read_factory_settings(use_empty=True)
import stage, hull, cockpit, foils, gear, detail, hangar
from geometry import ROOT, sc
from motion import control, craft, reset

hull.shell()
hull.tail()
hull.sidevents()
cockpit.crew()
cockpit.turret()
foils.build()
gear.build()
detail.interfaces()
detail.cabin_lights()
cam = stage.stage()
stage.config()
hangar.make()
reset()
print("BUILT", len(sc.objects), sum(len(m.vertices) for m in bpy.data.meshes), flush=True)
bpy.context.preferences.filepaths.save_version = 0
stage.target(cam, (-10.2, -15.449, 6.217), (5.816, 0, 2.735), 46)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "build/airframe.blend"), compress=True)
if "test" in sys.argv:
    (ROOT / "build" / "tests").mkdir(exist_ok=True)
    for a, p, t, mm in [
        ("beauty", (-10.2, -15.449, 6.217), (5.816, 0, 2.735), 46),
        ("profile", (11, -40, 3.1), (11, 0, 3.1), 0),
        ("plan", (4, 0, 43), (6, 0, 3), 24),
        ("rear", (25, -13, 6), (12, 0, 2.67), 32),
        ("park", (-6, -21, 7), (10, 0, 2.46), 36),
        ("fly", (-10, -44, 24), (11, 0, 3), 56),
        ("ex", (-5.6, -34, 13), (10, 0, 3), 39),
    ]:
        if a in ["park", "fly", "ex"]:
            control["Spread"] = 0.0 if a != "fly" else 0.89
        if a == "fly":
            control["Gear"] = 0.0
        if a == "ex":
            control["Explode"] = 1.0
            control["Gear"] = 1.0
            craft.location.z = 3.0
            t = (10, 0, 5.76)
        control.update_tag()
        bpy.context.view_layer.update()
        stage.target(cam, p, t, mm or 50, ortho=25.5 if not mm else 0)
        stage.render("build/tests/" + a + ".png")
