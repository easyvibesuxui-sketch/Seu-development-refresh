"""Shared helpers for the assistant G Blender assets (run inside Blender 4.2, headless).

Coordinates: the scripts take positions in the browser scene's frame (three.js: x right, y up,
z towards the viewer, metres) and convert them to Blender's (x, -z, y), so the exported glTF
lands exactly where G's code-drawn pieces were.
"""
import math
import os
import sys

import bpy
import bmesh
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "public", "assistant-g-blender")
SCRATCH = os.environ.get("AIL336_SCRATCH", os.path.expanduser("~/.hermes/profiles/ceo/cache/scratch/ail336"))
os.makedirs(OUT, exist_ok=True)
os.makedirs(SCRATCH, exist_ok=True)


def args():
    return sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


_mats = {}


def V(x, y, z):
    """three.js position -> Blender position."""
    return Vector((x, -z, y))


def reset():
    _mats.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = "OPENIMAGEDENOISE"
    sc.render.threads_mode = "FIXED"
    sc.render.threads = 3
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Base Contrast"
    return sc


def mat(name, color, rough=0.8, emit=None, emit_strength=0.0, metallic=0.0, alpha=1.0):
    """A Principled material (colour as hex), cached by name."""
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = hex_rgba(color)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metallic
    if emit:
        p.inputs["Emission Color"].default_value = hex_rgba(emit)
        p.inputs["Emission Strength"].default_value = emit_strength
    if alpha < 1:
        p.inputs["Alpha"].default_value = alpha
        m.blend_method = "BLEND"
    _mats[name] = m
    return m


def hex_rgba(h):
    h = h.lstrip("#")
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    return (*lin, 1.0)


def link(obj, coll=None):
    (coll or bpy.context.scene.collection).objects.link(obj)
    return obj


def mesh_obj(name, bm, material=None, coll=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    if material:
        ob.data.materials.append(material)
    return link(ob, coll)


def box(name, w, h, d, material, x=0.0, y=0.0, z=0.0, coll=None, bevel=0.0, segments=2):
    """Box of size w (x) x h (y up) x d (z) centred at three.js (x, y, z)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector((w, d, h)), verts=bm.verts)
    ob = mesh_obj(name, bm, material, coll)
    ob.location = V(x, y, z)
    if bevel > 0:
        mod = ob.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = "ANGLE"
        mod.harden_normals = False
    return ob


def cylinder(name, r1, r2, h, material, x=0.0, y=0.0, z=0.0, seg=24, coll=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r2, radius2=r1, depth=h)
    ob = mesh_obj(name, bm, material, coll)
    ob.location = V(x, y, z)
    for f in ob.data.polygons:
        f.use_smooth = len(f.vertices) == 4
    return ob


def sphere(name, r, material, x=0.0, y=0.0, z=0.0, sub=2, coll=None, scale=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    ob = mesh_obj(name, bm, material, coll)
    ob.location = V(x, y, z)
    ob.scale = (scale[0], scale[2], scale[1])
    for f in ob.data.polygons:
        f.use_smooth = True
    return ob


def apply_all(objs, loc=False):
    """Apply modifiers and transforms."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    for o in objs:
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.ops.object.transform_apply(location=loc, rotation=True, scale=True)


def join(objs, name, loc=False):
    apply_all(objs, loc)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


def unwrap(ob, margin=0.004, angle=66):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin=margin, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")


def bake(ob, size, kind="COMBINED", samples=64, name=None):
    """Bake ob into a new float image (returned)."""
    sc = bpy.context.scene
    img = bpy.data.images.new(name or f"{ob.name}_bake", size, size, float_buffer=True, alpha=False)
    for slot in ob.material_slots:
        nt = slot.material.node_tree
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = img
        n.name = "BAKE_TARGET"
        nt.nodes.active = n
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    sc.cycles.samples = samples
    sc.render.bake.margin = 6
    sc.render.bake.use_selected_to_active = False
    if kind == "COMBINED":
        sc.render.bake.use_pass_direct = True
        sc.render.bake.use_pass_indirect = True
        sc.render.bake.use_pass_diffuse = True
        sc.render.bake.use_pass_glossy = False
        sc.render.bake.use_pass_transmission = True
        sc.render.bake.use_pass_emit = True
        bpy.ops.object.bake(type="COMBINED")
    else:
        bpy.ops.object.bake(type=kind)
    for slot in ob.material_slots:
        nt = slot.material.node_tree
        n = nt.nodes.get("BAKE_TARGET")
        if n:
            nt.nodes.remove(n)
    return img


def denoise(img):
    """OpenImageDenoise on a baked image through a tiny compositing scene."""
    main = bpy.context.window.scene if bpy.context.window else bpy.context.scene
    sc = bpy.data.scenes.new("denoise")
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 1
    sc.render.resolution_x, sc.render.resolution_y = img.size
    sc.render.resolution_percentage = 100
    sc.view_settings.view_transform = "Standard"
    sc.render.image_settings.file_format = "OPEN_EXR"
    sc.render.image_settings.color_depth = "32"
    sc.use_nodes = True
    nt = sc.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    a = nt.nodes.new("CompositorNodeImage")
    a.image = img
    d = nt.nodes.new("CompositorNodeDenoise")
    d.prefilter = "NONE"
    o = nt.nodes.new("CompositorNodeComposite")
    nt.links.new(a.outputs["Image"], d.inputs["Image"])
    nt.links.new(d.outputs["Image"], o.inputs["Image"])
    cam = bpy.data.objects.new("dn_cam", bpy.data.cameras.new("dn_cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    path = os.path.join(SCRATCH, f"{img.name}_dn.exr")
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=sc.name)
    out = bpy.data.images.load(path)
    out.name = img.name + "_dn"
    bpy.data.scenes.remove(sc)
    return out


def save_display(img, path, exposure=0.0, gamma_boost=1.0, max_side=None, quality=88):
    """Tone-map a linear float image (soft shoulder) to an 8-bit sRGB WebP/PNG for the browser.

    The browser shows it unlit and without its own tone mapping, so this is the final look."""
    import numpy as np

    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(-1, 4)[:, :3] * (2.0 ** exposure)
    # Soft shoulder: linear below 0.6, eases to 1.0.
    k = 0.6
    hi = px > k
    px[hi] = k + (1 - k) * (1 - np.exp(-(px[hi] - k) / (1 - k)))
    srgb = np.where(px <= 0.0031308, px * 12.92, 1.055 * np.power(np.clip(px, 0, None), 1 / 2.4) - 0.055)
    srgb = np.clip(srgb ** (1 / gamma_boost), 0, 1)
    out = bpy.data.images.new(os.path.basename(path), w, h, alpha=False)
    rgba = np.ones((w * h, 4), dtype=np.float32)
    rgba[:, :3] = srgb
    out.colorspace_settings.name = "Non-Color"
    out.pixels.foreach_set(rgba.ravel())
    if max_side and max_side < w:
        out.scale(max_side, max_side)
    sc = bpy.context.scene
    fmt = sc.render.image_settings
    fmt.file_format = "WEBP" if path.endswith(".webp") else "PNG"
    fmt.color_mode = "RGB"
    fmt.quality = quality
    out.save_render(path, scene=sc)
    return out


def unlit_with(ob, img_path, name):
    """Replace ob's materials by one emission-only material showing the baked image (exported as
    a plain base colour texture; the browser draws it unlit)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(img_path)
    nt.links.new(t.outputs["Color"], p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = 1.0
    ob.data.materials.clear()
    ob.data.materials.append(m)
    return m


def camera(name, pos, look, fov=45):
    cam = bpy.data.objects.new(name, bpy.data.cameras.new(name))
    link(cam)
    cam.location = pos
    d = Vector(look) - Vector(pos)
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    cam.data.angle = math.radians(fov)
    return cam


def preview(cam, path, w=640, h=400, samples=16):
    sc = bpy.context.scene
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.resolution_percentage = 100
    sc.cycles.samples = samples
    sc.render.image_settings.file_format = "JPEG"
    sc.render.image_settings.quality = 85
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("PREVIEW", path, flush=True)


def export_glb(objs, path, draco=True, anim=False, morph=False, skins=False):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=85,
        export_draco_mesh_compression_enable=draco,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
        export_animations=anim,
        export_morph=morph,
        export_skins=skins,
        export_yup=True,
        export_extras=True,
        export_cameras=False,
        export_lights=False,
    )
    print("GLB", path, os.path.getsize(path), flush=True)
