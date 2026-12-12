"""glTF interchange. Replace Cycles-only shading with the matching base PBR values."""

from pathlib import Path
import bpy
import sys

root = Path(__file__).resolve().parents[1]
web = "web" in sys.argv
sc = bpy.context.scene
sc.frame_set(1)
for o in sc.objects:
    o.select_set(
        o.type in ("MESH", "EMPTY") and int(o.users_collection[0].name[:2]) < 50
    )
for m in list(bpy.data.materials):
    if not m.use_nodes:
        continue
    nt = m.node_tree
    sh = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not sh:
        continue
    for n in list(nt.nodes):
        if n not in [sh] and n.type != "OUTPUT_MATERIAL":
            nt.nodes.remove(n)
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    nt.links.new(sh.outputs[0], out.inputs[0])
    sh.inputs["Base Color"].default_value = (*m.diffuse_color[:3], 1)
    if "alumino" in m.name:
        sh.inputs["Metallic"].default_value = 0.44
        sh.inputs["Alpha"].default_value = 0.52
        m.surface_render_method = "BLENDED"
path = root / ("build/fly/raw.glb" if web else "model/Atreides.glb")
path.parent.mkdir(exist_ok=True, parents=True)
bpy.ops.export_scene.gltf(
    filepath=str(path),
    export_format="GLB",
    use_selection=True,
    export_apply=not web,
    export_yup=True,
    export_animations=not web,
    export_frame_range=True,
    export_frame_step=1,
    export_force_sampling=True,
    export_animation_mode="SCENE",
    export_anim_scene_split_object=False,
    export_anim_slide_to_zero=True,
    export_optimize_animation_size=True,
    export_optimize_animation_keep_anim_object=False,
    export_lights=False,
    export_cameras=False,
)
