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


# ---------------- PBR materials (AIL-342 step 1b) ----------------
# Image sets first, procedural nodes as fallback (never a flat colour, never an exception).
# TEXTURE_ROOT/<set>/ holds color|albedo|diff, roughness|rough, normal|nor_gl, bump|height images.
# When a set folder is missing, the CC0 Poly Haven scans already used by the room are tried (PH_TEX).
TEXTURE_ROOT = os.environ.get("TEXTURE_ROOT", os.path.join(ROOT, "textures"))
PH_TEX = os.environ.get("PH_TEX", os.path.expanduser("~/.hermes/profiles/ceo/cache/scratch/ail342/ph"))
TEX_SETS = {  # set name -> Poly Haven asset (polyhaven.com, CC0)
    "oak_floor": "wood_floor",
    "wood_desk": "oak_veneer_01",
    "concrete_wall": "painted_plaster_wall",
    "fabric_chair": "rough_linen",
}
_MAP_KEYS = {
    "color": ("albedo", "basecolor", "base_color", "color", "diffuse", "diff"),
    "rough": ("roughness", "rough"),
    "normal": ("nor_gl", "normal_gl", "normal", "nor"),
    "bump": ("bump", "height", "disp"),
}
TEX_REPORT = []


def sock(node, name, out=False):
    """The enabled socket called name (Mix nodes carry several sockets with one name)."""
    coll = node.outputs if out else node.inputs
    for s in coll:
        if s.name == name and s.enabled:
            return s
    return coll.get(name)


def set_in(node, names, value):
    """Safe setter: the first input of names that exists gets value (Blender 4.x vs 3.x names)."""
    for n in ([names] if isinstance(names, str) else names):
        s = sock(node, n)
        if s is not None:
            try:
                s.default_value = value
                return True
            except (TypeError, ValueError, AttributeError):
                pass
    return False


def find_maps(set_name):
    """{kind: path} for one texture set; empty when nothing is found."""
    found = {}
    folder = os.path.join(TEXTURE_ROOT, set_name)
    if os.path.isdir(folder):
        files = sorted(f for f in os.listdir(folder) if f.lower().endswith((".jpg", ".jpeg", ".png", ".webp", ".exr", ".tif", ".tiff")))
        for kind, keys in _MAP_KEYS.items():
            for key in keys:
                hit = next((f for f in files if key in f.lower() and f not in found.values()), None)
                if hit:
                    found[kind] = os.path.join(folder, hit)
                    break
    asset = TEX_SETS.get(set_name)
    if asset:
        for kind, suffix in (("color", "diff"), ("rough", "rough"), ("normal", "nor_gl")):
            p = os.path.join(PH_TEX, f"{asset}_{suffix}_2k.jpg")
            if kind not in found and os.path.exists(p):
                found[kind] = p
    return found


class _NB:
    """Tiny node builder for one material."""

    def __init__(self, m):
        self.nt = m.node_tree
        self.x = -1400

    def n(self, kind, **props):
        node = self.nt.nodes.new(kind)
        node.location = (self.x, 0)
        self.x += 60
        for k, v in props.items():
            if hasattr(node, k):
                setattr(node, k, v)
            else:
                set_in(node, k.replace("_", " "), v)
        return node

    def link(self, a, b):
        self.nt.links.new(a, b)

    def math(self, op, a, b=None, clamp=False):
        m = self.n("ShaderNodeMath", operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                m.inputs[i].default_value = v
            else:
                self.link(v, m.inputs[i])
        return m.outputs[0]

    def mix(self, a, b, fac, blend="MIX"):
        m = self.n("ShaderNodeMix", data_type="RGBA", blend_type=blend)
        for nm, v in (("Factor", fac), ("A", a), ("B", b)):
            s = sock(m, nm)
            if isinstance(v, (int, float)):
                s.default_value = v
            elif isinstance(v, tuple):
                s.default_value = v
            else:
                self.link(v, s)
        return sock(m, "Result", out=True)

    def range(self, v, lo, hi, a=0.0, b=1.0):
        m = self.n("ShaderNodeMapRange")
        self.link(v, m.inputs["Value"])
        m.inputs["From Min"].default_value, m.inputs["From Max"].default_value = a, b
        m.inputs["To Min"].default_value, m.inputs["To Max"].default_value = lo, hi
        return m.outputs["Result"]

    def ramp(self, v, stops):
        r = self.n("ShaderNodeValToRGB")
        els = r.color_ramp.elements
        while len(els) < len(stops):
            els.new(0.5)
        for e, (pos, col) in zip(els, stops):
            e.position = pos
            e.color = hex_rgba(col) if isinstance(col, str) else col
        self.link(v, r.inputs["Fac"])
        return r.outputs["Color"]


def _procedural(b, kind, vec, color):
    """(colour, roughness 0-1 driver, height) sockets for kind, all from 3D coordinates."""
    base = hex_rgba(color)
    dark = tuple(c * 0.62 for c in base[:3]) + (1.0,)
    lite = tuple(min(1.0, c * 1.12) for c in base[:3]) + (1.0,)
    if kind in ("wood", "floor"):
        # Grain: bands along X distorted by stretched noise.
        mp = b.n("ShaderNodeMapping")
        b.link(vec, mp.inputs["Vector"])
        mp.inputs["Scale"].default_value = (1.0, 7.0, 7.0)
        nz = b.n("ShaderNodeTexNoise", Scale=3.0, Detail=8.0, Roughness=0.6)
        b.link(mp.outputs["Vector"], nz.inputs["Vector"])
        wv = b.n("ShaderNodeTexWave", wave_type="BANDS", bands_direction="X")
        wv.inputs["Scale"].default_value = 2.2
        wv.inputs["Distortion"].default_value = 6.0
        wv.inputs["Detail"].default_value = 3.0
        b.link(mp.outputs["Vector"], wv.inputs["Vector"])
        grain = b.math("MULTIPLY", b.math("ADD", wv.outputs["Fac"], nz.outputs["Fac"]), 0.5)
        col = b.ramp(grain, [(0.25, dark), (0.55, base), (0.85, lite)])
        rough = nz.outputs["Fac"]
        height = grain
        if kind == "floor":
            # Plank seams 18 cm x 1.6 m, staggered.
            br = b.n("ShaderNodeTexBrick", offset=0.37, offset_frequency=1)
            bm = b.n("ShaderNodeMapping")
            b.link(vec, bm.inputs["Vector"])
            bm.inputs["Scale"].default_value = (1 / 1.6, 1 / 0.18, 1.0)
            b.link(bm.outputs["Vector"], br.inputs["Vector"])
            for k, v in (("Scale", 1.0), ("Mortar Size", 0.006), ("Mortar Smooth", 0.2), ("Brick Width", 1.0), ("Row Height", 1.0), ("Bias", 0.0)):
                set_in(br, k, v)
            set_in(br, "Color1", (1, 1, 1, 1))
            set_in(br, "Color2", (0.86, 0.86, 0.86, 1))  # plank-to-plank tone change
            set_in(br, "Mortar", (0.35, 0.35, 0.35, 1))
            col = b.mix(col, br.outputs["Color"], 1.0, "MULTIPLY")
            seam = br.outputs["Fac"]
            height = b.math("SUBTRACT", grain, b.math("MULTIPLY", seam, 1.5))
            micro = b.n("ShaderNodeTexNoise", Scale=60.0, Detail=10.0)
            b.link(vec, micro.inputs["Vector"])
            rough = b.math("ADD", b.math("MULTIPLY", nz.outputs["Fac"], 0.7), b.math("MULTIPLY", micro.outputs["Fac"], 0.3))
        return col, rough, height
    if kind == "plaster":
        big = b.n("ShaderNodeTexNoise", Scale=0.6, Detail=4.0)
        b.link(vec, big.inputs["Vector"])
        fine = b.n("ShaderNodeTexNoise", Scale=38.0, Detail=12.0, Roughness=0.7)
        b.link(vec, fine.inputs["Vector"])
        col = b.mix(base, tuple(c * 0.95 for c in base[:3]) + (1.0,), big.outputs["Fac"])
        return col, fine.outputs["Fac"], fine.outputs["Fac"]
    if kind == "fabric":
        mp = b.n("ShaderNodeMapping")
        b.link(vec, mp.inputs["Vector"])
        mp.inputs["Scale"].default_value = (180.0, 180.0, 180.0)
        wx = b.n("ShaderNodeTexWave", wave_type="BANDS", bands_direction="X")
        wy = b.n("ShaderNodeTexWave", wave_type="BANDS", bands_direction="Y")
        for w in (wx, wy):
            w.inputs["Scale"].default_value = 1.0
            w.inputs["Distortion"].default_value = 0.6
            b.link(mp.outputs["Vector"], w.inputs["Vector"])
        vo = b.n("ShaderNodeTexVoronoi")
        vo.inputs["Scale"].default_value = 40.0
        b.link(vec, vo.inputs["Vector"])
        weave = b.math("MULTIPLY", b.math("ADD", wx.outputs["Fac"], wy.outputs["Fac"]), 0.5)
        col = b.mix(dark, base, b.range(weave, 0.82, 1.0))
        col = b.mix(col, lite, b.math("MULTIPLY", vo.outputs["Distance"], 0.25))
        return col, weave, weave
    if kind == "metal":
        nz = b.n("ShaderNodeTexNoise", Scale=14.0, Detail=6.0)
        b.link(vec, nz.inputs["Vector"])
        return b.mix(base, lite, nz.outputs["Fac"]), nz.outputs["Fac"], nz.outputs["Fac"]
    # stone, ceramic, plain: soft variation only.
    nz = b.n("ShaderNodeTexNoise", Scale=4.0, Detail=6.0)
    b.link(vec, nz.inputs["Vector"])
    fine = b.n("ShaderNodeTexNoise", Scale=50.0, Detail=8.0)
    b.link(vec, fine.inputs["Vector"])
    return b.mix(base, dark, b.math("MULTIPLY", nz.outputs["Fac"], 0.12)), nz.outputs["Fac"], fine.outputs["Fac"]


def pbr(name, kind="plain", color="#ffffff", set_name=None, tile=1.0, rough=(0.4, 0.6), normal=0.4, bump=0.08,
        value=1.0, sat=1.0, tint="#ffffff", rot=0.0, uv=False, ao=0.0, metallic=0.0, coat=0.0, sheen=0.0):
    """Principled material: image maps from set_name where found, procedural for what is missing.

    kind: wood | floor | plaster | fabric | metal | stone | plain. rough = (min, max) range.
    ao > 0 darkens corners and contact (Ambient Occlusion node, multiplied into the base colour)."""
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = _NB(m)
    p = m.node_tree.nodes["Principled BSDF"]
    tc = b.n("ShaderNodeTexCoord")
    mp = b.n("ShaderNodeMapping")
    b.link(tc.outputs["UV" if uv else "Object"], mp.inputs["Vector"])
    mp.inputs["Scale"].default_value = (1 / tile, 1 / tile, 1 / tile)
    mp.inputs["Rotation"].default_value = (0, 0, rot)
    vec = mp.outputs["Vector"]
    maps = find_maps(set_name) if set_name else {}

    def img(kind_, cs):
        t = b.n("ShaderNodeTexImage")
        t.image = bpy.data.images.load(maps[kind_], check_existing=True)
        t.image.colorspace_settings.name = cs
        if not uv:
            t.projection = "BOX"
            t.projection_blend = 0.2
        b.link(vec, t.inputs["Vector"])
        return t

    pc, pr, ph = _procedural(b, kind, tc.outputs["Object"], color)
    if "color" in maps:
        t = img("color", "sRGB")
        hsv = b.n("ShaderNodeHueSaturation")
        hsv.inputs["Saturation"].default_value = sat
        hsv.inputs["Value"].default_value = value
        b.link(t.outputs["Color"], hsv.inputs["Color"])
        col = b.mix(hsv.outputs["Color"], hex_rgba(tint), 1.0, "MULTIPLY")
        if kind == "floor":  # keep the plank seams over the scan
            col = b.mix(col, pc, 0.18, "MULTIPLY")
    else:
        col = pc
    rough_src = img("rough", "Non-Color").outputs["Color"] if "rough" in maps else pr
    if ao > 0:
        aon = b.n("ShaderNodeAmbientOcclusion", samples=8)
        aon.inputs["Distance"].default_value = 0.35
        b.link(col, aon.inputs["Color"])  # AO node's Color output = colour x occlusion
        col = b.mix(col, aon.outputs["Color"], ao)
    b.link(col, p.inputs["Base Color"])
    b.link(b.range(rough_src, rough[0], rough[1]), p.inputs["Roughness"])
    nrm = None
    if "normal" in maps:
        nm = b.n("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal
        b.link(img("normal", "Non-Color").outputs["Color"], nm.inputs["Color"])
        nrm = nm.outputs["Normal"]
    hsrc = img("bump", "Non-Color").outputs["Color"] if "bump" in maps else ph
    if bump > 0:
        bn = b.n("ShaderNodeBump")
        bn.inputs["Strength"].default_value = bump
        bn.inputs["Distance"].default_value = 0.02
        b.link(hsrc, bn.inputs["Height"])
        if nrm is not None:
            b.link(nrm, bn.inputs["Normal"])
        nrm = bn.outputs["Normal"]
    if nrm is not None:
        b.link(nrm, p.inputs["Normal"])
    set_in(p, "Metallic", metallic)
    if coat:
        set_in(p, ["Coat Weight", "Clearcoat"], coat)
        set_in(p, ["Coat Roughness", "Clearcoat Roughness"], 0.25)
    if sheen:
        set_in(p, ["Sheen Weight", "Sheen"], sheen)
        set_in(p, "Sheen Roughness", 0.5)
    set_in(p, ["Specular IOR Level", "Specular"], 0.5)
    loaded = sorted(maps)
    fell = [k for k in ("color", "rough", "normal") if k not in maps]
    TEX_REPORT.append((name, set_name or "-", loaded, fell))
    _mats[name] = m
    return m


def glass(name, tint="#e8f2ef", rough=0.03):
    """Thin architectural glass: Transmission 1, IOR 1.45, faint green edge; shadow rays pass straight
    through so the sun still reaches the floor (Cycles has no caustics by default)."""
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = _NB(m)
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    out = nt.nodes["Material Output"]
    lw = b.n("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.15
    b.link(b.mix(hex_rgba(tint), hex_rgba("#a9c9c0"), lw.outputs["Fresnel"]), p.inputs["Base Color"])
    set_in(p, ["Transmission Weight", "Transmission"], 1.0)
    set_in(p, "IOR", 1.45)
    set_in(p, "Roughness", rough)
    lp = b.n("ShaderNodeLightPath")
    tr = b.n("ShaderNodeBsdfTransparent")
    ms = b.n("ShaderNodeMixShader")
    b.link(lp.outputs["Is Shadow Ray"], ms.inputs[0])
    b.link(p.outputs["BSDF"], ms.inputs[1])
    b.link(tr.outputs["BSDF"], ms.inputs[2])
    b.link(ms.outputs["Shader"], out.inputs["Surface"])
    TEX_REPORT.append((name, "-", [], ["procedural glass"]))
    _mats[name] = m
    return m


def screen(name, top="#dfe8ee", bottom="#f3eee6", strength=2.5):
    """Soft emissive screen: a vertical gradient, never flat white."""
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = _NB(m)
    p = m.node_tree.nodes["Principled BSDF"]
    tc = b.n("ShaderNodeTexCoord")
    g = b.n("ShaderNodeTexGradient")
    b.link(tc.outputs["Generated"], g.inputs["Vector"])
    col = b.ramp(g.outputs["Fac"], [(0.0, bottom), (1.0, top)])
    b.link(col, p.inputs["Base Color"])
    b.link(col, sock(p, "Emission Color"))
    set_in(p, "Emission Strength", strength)
    set_in(p, "Roughness", 0.2)
    _mats[name] = m
    return m


def tex_summary():
    print("TEXTURES (loaded maps / procedural fallback):", flush=True)
    for name, s, loaded, fell in TEX_REPORT:
        print(f"  {name:16s} set={s:14s} loaded={','.join(loaded) or '-':20s} fallback={','.join(fell) or '-'}", flush=True)


def finish_geometry(objs, width=0.005, segments=2, skip=()):
    """Small angle-limited bevel on sharp edges, weighted normals on curved pieces."""
    for o in objs:
        if o.type != "MESH" or any(o.name.startswith(s) for s in skip):
            continue
        curved = any(p.use_smooth for p in o.data.polygons)
        if curved:
            if "wn" not in o.modifiers:
                wn = o.modifiers.new("wn", "WEIGHTED_NORMAL")
                wn.keep_sharp = True
        elif not any(m.type == "BEVEL" for m in o.modifiers):
            bv = o.modifiers.new("bevel", "BEVEL")
            bv.width = width
            bv.segments = segments
            bv.limit_method = "ANGLE"
            bv.angle_limit = math.radians(40)
            bv.harden_normals = False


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
