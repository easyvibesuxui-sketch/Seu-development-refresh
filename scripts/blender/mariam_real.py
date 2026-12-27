"""Mariam for assistant G (Blender version), realistic (AIL-342): a rigged woman from MPFB 2 with
CC0 MakeHuman assets instead of the clay figurine, keyed with the same clips (idle, walk, talk,
point, present, nod, wave) plus face clips for lip-sync and blinking (mouth_open, mouth_wide,
mouth_round, blink), exported to public/assistant-g-blender/mariam.glb.

Needs Blender with the MPFB 2 extension enabled (not --factory-startup) and the MakeHuman asset packs
"makehuman_system_assets" and "skins01" (both CC0) in MPFB's user data folder:

    blender.sh -b --python scripts/blender/mariam_real.py -- [preview] [export]

Licences: MPFB 2 is GPL (a tool, nothing of it ships); the base mesh, targets and rig it builds and the
skin (toigo_light_skin_with_natural_makeup, MargaretToigo), eyes, eyebrows, eyelashes, hair (long01),
clothes (female_elegantsuit01, shoes03), teeth and tongue are CC0
(static.makehumancommunity.org/assets/assetpacks). The skin pore normal map is baked here.

Bone names follow the clay figurine where the browser uses them (hips, spine, chest, neck, head,
upperarm/forearm/hand/thigh/shin/foot _L/_R); the face keeps MPFB's names and is moved only by the
face clips, which the browser mixes additively.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import OUT, args  # noqa: E402

from bl_ext.user_default.mpfb.services.humanservice import HumanService  # noqa: E402
from bl_ext.user_default.mpfb.services.targetservice import TargetService  # noqa: E402

A = args()
SCRATCH = os.environ.get("AIL342_SCRATCH", os.path.expanduser("~/.hermes/profiles/ceo/cache/scratch/ail342"))
DATA = os.path.expanduser("~/.config/blender/4.2/extensions/.user/user_default/mpfb/data")
SKIN = "toigo_light_skin_with_natural_makeup"
HAIR = "long01"  # straight, past the shoulders, like the Kling Mariam (bob01 hides an eye)
os.makedirs(os.path.join(SCRATCH, "renders"), exist_ok=True)

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
sc = bpy.context.scene
sc.render.fps = 30
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.render.threads_mode = "FIXED"
sc.render.threads = 3
sc.view_settings.view_transform = "AgX"
sc.view_settings.look = "AgX - Medium High Contrast"
sc.view_settings.exposure = -0.8

# ---------------- the woman ----------------
macro = TargetService.get_default_macro_info_dict()
macro.update({"gender": 0.0, "age": 0.6, "muscle": 0.45, "weight": 0.45, "proportions": 0.8, "height": 0.55, "cupsize": 0.45, "firmness": 0.55})
macro["race"] = {"african": 0.0, "asian": 0.04, "caucasian": 0.96}
body = HumanService.create_human(macro_detail_dict=macro)
HumanService.set_character_skin(os.path.join(DATA, "skins", SKIN, SKIN + ".mhmat"), body, skin_type="ENHANCED_SSS")


def asset(kind, name, atype):
    d = os.path.join(DATA, kind, name)
    f = [x for x in os.listdir(d) if x.endswith(".mhclo")][0]
    return HumanService.add_mhclo_asset(os.path.join(d, f), body, asset_type=atype, subdiv_levels=0, material_type="MAKESKIN")


# Rig first: MPFB binds every asset added after it (armature modifier + weights from the body).
HumanService.add_builtin_rig(body, "default")
rig = body.parent

parts = {}
for kind, name, atype in (("eyes", "high-poly", "Eyes"), ("eyebrows", "eyebrow001", "Eyebrows"), ("eyelashes", "eyelashes01", "Eyelashes"),
                          ("teeth", "teeth_base", "Teeth"), ("tongue", "tongue01", "Tongue"), ("hair", HAIR, "Hair"),
                          ("clothes", "female_elegantsuit01", "Clothes"), ("clothes", "female_sportsuit01", "Clothes"),
                          ("clothes", "shoes03", "Clothes")):
    parts[name] = asset(kind, name, atype)
for name, ob in parts.items():
    print("BOUND", name, [m.type for m in ob.modifiers], ob.parent.name if ob.parent else None, flush=True)
rig.name = "mariam_rig"
body.name = "mariam_body"

# ---------------- materials for the browser (plain PBR, glTF-friendly) ----------------


def img(path, colorspace="sRGB"):
    im = bpy.data.images.load(path, check_existing=True)
    im.colorspace_settings.name = colorspace
    return im


def pbr(name, color=(1, 1, 1, 1), tex=None, normal=None, normal_strength=1.0, rough=0.6, alpha=None, metallic=0.0, spec=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Specular IOR Level"].default_value = spec
    if tex:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = img(tex)
        if color != (1, 1, 1, 1):
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            nt.links.new(t.outputs["Color"], mix.inputs[6])
            mix.inputs[7].default_value = color
            nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        else:
            nt.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
        if alpha == "tex":
            nt.links.new(t.outputs["Alpha"], bsdf.inputs["Alpha"])
            m.blend_method = "HASHED"
    if normal:
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = img(normal, "Non-Color")
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_strength
        nt.links.new(n.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def texfile(kind, name, suffix):
    d = os.path.join(DATA, kind, name)
    hits = [f for f in os.listdir(d) if f.endswith(suffix)]
    return os.path.join(d, hits[0]) if hits else None


def only(ob, m):
    ob.data.materials.clear()
    ob.data.materials.append(m)
    for p in ob.data.polygons:
        p.material_index = 0


# Skin pores: a tangent-space normal map baked from fine noise + pits on the body's UV.
PORES = os.path.join(SCRATCH, "renders", "pores_normal.png")
skin_tex = texfile("skins", SKIN, ".png")


def bake_pores():
    m = bpy.data.materials.new("pore_bake")
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    coord = nt.nodes.new("ShaderNodeTexCoord")
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 1400.0
    vor.inputs["Randomness"].default_value = 0.9
    noi = nt.nodes.new("ShaderNodeTexNoise")
    noi.inputs["Scale"].default_value = 420.0
    noi.inputs["Detail"].default_value = 6.0
    noi.inputs["Roughness"].default_value = 0.65
    nt.links.new(coord.outputs["Object"], vor.inputs["Vector"])
    nt.links.new(coord.outputs["Object"], noi.inputs["Vector"])
    pit = nt.nodes.new("ShaderNodeMapRange")
    pit.inputs["From Min"].default_value = 0.0
    pit.inputs["From Max"].default_value = 0.22
    pit.inputs["To Min"].default_value = 0.0
    pit.inputs["To Max"].default_value = 1.0
    nt.links.new(vor.outputs["Distance"], pit.inputs["Value"])
    add = nt.nodes.new("ShaderNodeMath")
    add.operation = "MULTIPLY_ADD"
    nt.links.new(noi.outputs["Fac"], add.inputs[0])
    add.inputs[1].default_value = 0.35
    nt.links.new(pit.outputs["Result"], add.inputs[2])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 1.0
    bump.inputs["Distance"].default_value = 0.00035
    nt.links.new(add.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    im = bpy.data.images.new("pores", 2048, 2048, alpha=False, float_buffer=False)
    im.colorspace_settings.name = "Non-Color"
    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = im
    nt.nodes.active = tn
    saved = [s.material for s in body.material_slots]
    for s in body.material_slots:
        s.material = m
    mods = [(md, md.show_render) for md in body.modifiers]
    for md, _ in mods:
        md.show_render = False
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    sc.cycles.samples = 1
    sc.render.bake.margin = 6
    bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT")
    im.filepath_raw = PORES
    im.file_format = "PNG"
    im.save()
    for md, v in mods:
        md.show_render = v
    for s, mm in zip(body.material_slots, saved):
        s.material = mm
    print("PORES", PORES, flush=True)


if "export" in A or "pores" in A or not os.path.exists(PORES):
    bake_pores()

SKIN_M = pbr("skin", tex=skin_tex, normal=PORES, normal_strength=0.6, rough=0.5, spec=0.45)
only(body, SKIN_M)
EYES = parts["high-poly"]
only(EYES, pbr("eyes", tex=os.path.join(DATA, "eyes", "materials", "brownlight_eye.png"), rough=0.04, spec=0.6))
only(parts["eyebrow001"], pbr("brows", color=(0.16, 0.11, 0.08, 1), tex=texfile("eyebrows", "eyebrow001", ".png"), alpha="tex", rough=0.7))
only(parts["eyelashes01"], pbr("lashes", color=(0.05, 0.04, 0.035, 1), tex=texfile("eyelashes", "eyelashes01", ".png"), alpha="tex", rough=0.6))
only(parts["teeth_base"], pbr("teeth", tex=texfile("teeth", "teeth_base", ".png"), rough=0.3))
only(parts["tongue01"], pbr("tongue", tex=texfile("tongue", "tongue01", ".png"), rough=0.45))
only(parts[HAIR], pbr("hair", color=(0.2, 0.13, 0.095, 1), tex=texfile("hair", HAIR, "_diffuse.png"), alpha="tex", rough=0.5, spec=0.35))
only(parts["shoes03"], pbr("shoes", tex=texfile("clothes", "shoes03", "_diffuse.png"), rough=0.35))

# Outfit like the Kling Mariam: the elegant suit's jacket-blouse in dark green (its skirt removed) over
# the sport suit's slim trousers in black (its T-shirt removed).
import bmesh  # noqa: E402


def keep_faces(ob, keep):
    """Delete the faces whose world-space centre fails keep(z)."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    mw_ = ob.matrix_world
    gone = [f for f in bm.faces if not keep((mw_ @ f.calc_center_median()).z)]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(ob.data)
    bm.free()


keep_faces(parts["female_elegantsuit01"], lambda z: z >= 0.97)
keep_faces(parts["female_sportsuit01"], lambda z: z <= 1.0)
pants = parts["female_sportsuit01"]
only(pants, pbr("trousers", color=(0.035, 0.035, 0.04, 1), normal=texfile("clothes", "female_sportsuit01", "_normal.png"), normal_strength=0.5, rough=0.72, spec=0.3))
suit = parts["female_elegantsuit01"]
suit_n = texfile("clothes", "female_elegantsuit01", "_normal.png")
jacket = pbr("jacket", color=(0.055, 0.12, 0.095, 1), normal=suit_n, normal_strength=0.8, rough=0.62, spec=0.35)
skirt = pbr("skirt", color=(0.05, 0.05, 0.055, 1), normal=suit_n, normal_strength=0.8, rough=0.7, spec=0.3)
suit.data.materials.clear()
suit.data.materials.append(jacket)
suit.data.materials.append(skirt)
mw = suit.matrix_world
for p in suit.data.polygons:
    p.material_index = 0

# ---------------- bones: clay names where the browser uses them ----------------
RENAME = {
    "root": "hips", "spine04": "spine", "spine02": "chest", "neck01": "neck",
    "upperarm01.L": "upperarm_L", "lowerarm01.L": "forearm_L", "wrist.L": "hand_L",
    "upperarm01.R": "upperarm_R", "lowerarm01.R": "forearm_R", "wrist.R": "hand_R",
    "upperleg01.L": "thigh_L", "lowerleg01.L": "shin_L", "foot.L": "foot_L",
    "upperleg01.R": "thigh_R", "lowerleg01.R": "shin_R", "foot.R": "foot_R",
}
for old, new in RENAME.items():
    rig.data.bones[old].name = new  # vertex groups follow the rename

arm = rig.data.bones["upperarm_L"]
fore = rig.data.bones["forearm_L"]
d = (fore.head_local - arm.head_local).normalized()
REST_ANGLE = math.acos(max(-1, min(1, d.dot(Vector((0, 0, -1))))))
ARM_IN = REST_ANGLE - math.radians(9)
print("REST_ANGLE", math.degrees(REST_ANGLE), "ARM_IN", math.degrees(ARM_IN), flush=True)

# ---------------- clips (same keys as the clay figurine) ----------------
Rx = lambda a: Quaternion((1, 0, 0), a)  # noqa: E731  (Blender axes; forward is -y)
Ry = lambda a: Quaternion((0, 1, 0), a)  # noqa: E731
Rz = lambda a: Quaternion((0, 0, 1), a)  # noqa: E731
rest_q = {b.name: b.matrix_local.to_quaternion() for b in rig.data.bones}
rest_m3 = {b.name: b.matrix_local.to_3x3() for b in rig.data.bones}
for pb in rig.pose.bones:
    pb.rotation_mode = "QUATERNION"

FINGERS = [f"finger{i}-{j}.{s}" for s in "LR" for i in (2, 3, 4, 5) for j in (1, 2, 3)]
THUMBS = [f"finger1-{j}.{s}" for s in "LR" for j in (2, 3)]


def relaxed_hands():
    """Fingers a little curled (local X is the bend axis on MakeHuman fingers)."""
    out = {}
    for n in FINGERS:
        j = int(n.split("-")[1][0])
        out[n] = Quaternion((1, 0, 0), 0.18 + 0.1 * j)
    for n in THUMBS:
        out[n] = Quaternion((1, 0, 0), 0.15)
    return out


def pose(frame, rots, loc=None, local=None):
    """rots: bone -> armature-space delta quaternion; local: bone -> local quaternion."""
    for n, q in rots.items():
        pb = rig.pose.bones[n]
        r = rest_q[n]
        pb.rotation_quaternion = r.inverted() @ q @ r
        pb.keyframe_insert("rotation_quaternion", frame=frame)
    for n, q in {**relaxed_hands(), **(local or {})}.items():
        pb = rig.pose.bones[n]
        pb.rotation_quaternion = q
        pb.keyframe_insert("rotation_quaternion", frame=frame)
    if loc:
        for n, l in loc.items():
            pb = rig.pose.bones[n]
            pb.location = rest_m3[n].inverted() @ l  # armature-space offset -> bone space
            pb.keyframe_insert("location", frame=frame)


def arms_rest(sw=0.0, extra_l=None, extra_r=None):
    l = Ry(ARM_IN) @ Rx(-sw)
    r = Ry(-ARM_IN) @ Rx(sw)
    return {"upperarm_L": extra_l or l, "upperarm_R": extra_r or r, "forearm_L": Rx(-0.18), "forearm_R": Rx(-0.18), "hand_L": Quaternion(), "hand_R": Quaternion()}


BODY_BONES = ["hips", "spine", "chest", "neck", "head"]
LEG_BONES = [f"{b}_{s}" for s in "LR" for b in ("thigh", "shin", "foot")]


def standing(extra=None):
    dd = {b: Quaternion() for b in BODY_BONES + LEG_BONES}
    dd.update(arms_rest())
    if extra:
        dd.update(extra)
    return dd


actions = {}


def clip(name, length):
    rig.animation_data_create()
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    rig.animation_data.action = act
    actions[name] = (act, length)
    return act


def finish(name, cyclic):
    act, length = actions[name]
    for fc in act.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
        if cyclic:
            fc.modifiers.new("CYCLES")
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    st = track.strips.new(name, 1, act)
    st.extrapolation = "NOTHING"
    track.mute = True
    rig.animation_data.action = None
    for pb in rig.pose.bones:
        pb.rotation_quaternion = Quaternion()
        pb.location = Vector()


clip("idle", 120)
for f in range(1, 122, 15):
    t = (f - 1) / 120 * math.tau
    dd = standing({
        "spine": Rx(math.sin(t) * 0.012), "chest": Rx(-math.sin(t) * 0.02),
        "hips": Ry(math.sin(t * 0.5) * 0.015), "head": Rx(math.sin(t + 1) * 0.02) @ Rz(math.sin(t * 0.5) * 0.03),
    })
    dd.update(arms_rest(math.sin(t) * 0.03))
    pose(f, dd, {"hips": Vector((0, 0, math.sin(t) * 0.002))})
finish("idle", True)

clip("walk", 30)
for f in range(1, 32, 2):
    ph = (f - 1) / 30 * math.tau
    sw = math.sin(ph)
    kl = max(0.0, -math.sin(ph + 0.6)) * 0.55
    kr = max(0.0, math.sin(ph + 0.6)) * 0.55
    dd = {
        "hips": Rz(-sw * 0.06), "spine": Rz(sw * 0.04), "chest": Rz(sw * 0.05) @ Rx(-0.03), "neck": Quaternion(), "head": Rz(-sw * 0.04),
        "thigh_L": Rx(-sw * 0.32), "thigh_R": Rx(sw * 0.32), "shin_L": Rx(kl), "shin_R": Rx(kr),
        "foot_L": Rx(-max(0, sw) * 0.25), "foot_R": Rx(-max(0, -sw) * 0.25),
    }
    dd.update(arms_rest(-sw * 0.4))
    dd["forearm_L"] = Rx(-0.25 - max(0, -sw) * 0.25)
    dd["forearm_R"] = Rx(-0.25 - max(0, sw) * 0.25)
    pose(f, dd, {"hips": Vector((0, 0, abs(math.cos(ph)) * 0.022 - 0.01))})
finish("walk", True)

clip("talk", 90)
for f in range(1, 92, 10):
    t = (f - 1) / 90 * math.tau
    dd = standing({"head": Rx(math.sin(t * 3) * 0.035) @ Rz(math.sin(t) * 0.06), "chest": Rz(math.sin(t) * 0.025)})
    dd["upperarm_L"] = Ry(ARM_IN) @ Rx(-0.32 - math.sin(t * 2) * 0.1)
    dd["forearm_L"] = Rx(-1.0 + math.sin(t * 2 + 0.5) * 0.2) @ Ry(0.25)
    dd["hand_L"] = Rx(math.sin(t * 2) * 0.15)
    dd["upperarm_R"] = Ry(-ARM_IN) @ Rx(-0.08 - math.sin(t + 1) * 0.06)
    dd["forearm_R"] = Rx(-0.45 - math.sin(t + 2) * 0.15)
    pose(f, dd)
finish("talk", True)


def one_shot(name, length, keys):
    clip(name, length)
    for (f, extra) in keys:
        pose(f, standing(extra))
    finish(name, False)


P_UP = Ry(-ARM_IN) @ Rx(-1.35) @ Ry(0.15)
one_shot("point", 78, [
    (1, {}),
    (14, {"upperarm_R": P_UP, "forearm_R": Rx(-0.08), "chest": Rz(-0.06), "head": Rz(-0.08)}),
    (64, {"upperarm_R": P_UP, "forearm_R": Rx(-0.05), "chest": Rz(-0.06), "head": Rz(-0.08)}),
    (78, {}),
])
PL = Ry(ARM_IN - 0.12) @ Rx(-0.42)
PR = Ry(-ARM_IN + 0.12) @ Rx(-0.42)
one_shot("present", 72, [
    (1, {}),
    (16, {"upperarm_L": PL, "upperarm_R": PR, "forearm_L": Rx(-1.0) @ Ry(-0.25), "forearm_R": Rx(-1.0) @ Ry(0.25), "hand_L": Ry(0.5), "hand_R": Ry(-0.5), "chest": Rx(-0.04)}),
    (56, {"upperarm_L": PL, "upperarm_R": PR, "forearm_L": Rx(-0.95) @ Ry(-0.3), "forearm_R": Rx(-0.95) @ Ry(0.3), "hand_L": Ry(0.55), "hand_R": Ry(-0.55), "chest": Rx(-0.04)}),
    (72, {}),
])
one_shot("nod", 36, [(1, {}), (8, {"head": Rx(0.22), "neck": Rx(0.06)}), (16, {"head": Rx(0.02)}), (24, {"head": Rx(0.18), "neck": Rx(0.05)}), (36, {})])
W_UP = Ry(1.3) @ Rx(-0.2)
wave = [(1, {})]
for i, f in enumerate(range(14, 56, 7)):
    wave.append((f, {"upperarm_R": W_UP, "forearm_R": Ry(1.45 + (0.3 if i % 2 else -0.3)) @ Rx(-0.15), "head": Rz(-0.05)}))
wave.append((66, {}))
one_shot("wave", 66, wave)


# Face poses (bones), baked into shape keys "open", "wide", "round", "blink" on export so the browser
# drives them as morph targets, the same way as on the clay figurine.
FACE_POSES = {
    "open": ({"jaw": Rx(0.2)}, {}),
    "wide": ({"jaw": Rx(0.05)}, {"oris07.L": Vector((0.004, 0.001, 0.001)), "oris07.R": Vector((-0.004, 0.001, 0.001)),
                                 "oris03.L": Vector((0.004, 0.001, 0.001)), "oris03.R": Vector((-0.004, 0.001, 0.001))}),
    "round": ({"jaw": Rx(0.09)}, {"oris07.L": Vector((-0.004, -0.002, 0)), "oris07.R": Vector((0.004, -0.002, 0)),
                                  "oris03.L": Vector((-0.004, -0.002, 0)), "oris03.R": Vector((0.004, -0.002, 0)),
                                  "oris01": Vector((0, -0.003, 0)), "oris05": Vector((0, -0.003, 0))}),
    "blink": ({"orbicularis03.L": Rx(0.42), "orbicularis03.R": Rx(0.42), "orbicularis04.L": Rx(-0.12), "orbicularis04.R": Rx(-0.12)}, {}),
}


def face_pose(name):
    for pb in rig.pose.bones:
        pb.rotation_quaternion = Quaternion()
        pb.location = Vector()
    if name:
        rots, locs = FACE_POSES[name]
        for n, q in rots.items():
            r = rest_q[n]
            rig.pose.bones[n].rotation_quaternion = r.inverted() @ q @ r
        for n, l in locs.items():
            rig.pose.bones[n].location = rest_m3[n].inverted() @ l
    bpy.context.view_layer.update()


sc.frame_start, sc.frame_end = 1, 120
MESHES = [body] + list(parts.values())

# ---------------- preview ----------------
if "preview" in A:
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.86, 0.84, 0.8, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.55

    def light(name, loc, energy, size):
        li = bpy.data.lights.new(name, "AREA")
        li.energy = energy
        li.size = size
        o = bpy.data.objects.new(name, li)
        sc.collection.objects.link(o)
        o.location = loc
        o.rotation_euler = (Vector((0, 0, 1.4)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

    light("key", (1.3, -2.2, 2.3), 280, 1.6)
    light("fill", (-1.9, -1.4, 1.6), 90, 2.0)
    light("rim", (0.4, 1.9, 2.1), 140, 1.0)
    cd = bpy.data.cameras.new("c")
    cam = bpy.data.objects.new("c", cd)
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.cycles.use_denoising = True
    sc.cycles.samples = int(next((a.split("=")[1] for a in A if a.startswith("samples=")), "40"))

    def shot(name, target, dist, lens, wpx, hpx):
        cd.lens = lens
        cam.location = Vector(target) + Vector((0.12 * dist, -dist, 0.03 * dist))
        cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.resolution_x, sc.render.resolution_y = wpx, hpx
        sc.render.filepath = os.path.join(SCRATCH, "renders", name)
        bpy.ops.render.render(write_still=True)
        print("PREVIEW", name, flush=True)

    poses = [a.split("=")[1] for a in A if a.startswith("pose=")] or ["idle@1"]
    for p in poses:
        nm, fr = (p.split("@") + ["1"])[:2]
        rig.animation_data.action = actions[nm][0]
        sc.frame_set(int(fr))
        shot(f"real_{nm}_{fr}_body.jpg", (0, 0, 0.88), 3.4, 50, 560, 900)
        if p == poses[0]:
            shot(f"real_{nm}_{fr}_face.jpg", (0, -0.1, 1.53), 0.8, 85, 700, 800)
    rig.animation_data.action = None
    for fp in [a.split("=")[1] for a in A if a.startswith("face=")]:
        face_pose(fp)
        shot(f"real_face_{fp}.jpg", (0, -0.1, 1.53), 0.8, 85, 700, 800)
    face_pose(None)

if "export" in A:
    rig.animation_data.action = None
    sc.frame_set(1)

    def ctx(ob):
        return bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob], selected_editable_objects=[ob])

    # Bake MPFB's target mix and helper masks into plain meshes (only the armature stays live).
    face_pose(None)
    for ob in MESHES:
        if ob.data.shape_keys:
            with ctx(ob):
                bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
        for md in [m for m in ob.modifiers if m.type != "ARMATURE"]:
            with ctx(ob):
                bpy.ops.object.modifier_apply(modifier=md.name)
    # Face poses -> shape keys on everything that moves with the face.
    FACE_MESHES = [body, parts["teeth_base"], parts["tongue01"], parts["eyelashes01"], parts["eyebrow001"]]
    for key in FACE_POSES:
        face_pose(key)
        for ob in FACE_MESHES:
            am = next(m for m in ob.modifiers if m.type == "ARMATURE")
            with ctx(ob):
                bpy.ops.object.modifier_apply_as_shapekey(keep_modifier=True, modifier=am.name)
            ob.data.shape_keys.key_blocks[-1].name = key
    face_pose(None)
    for ob in FACE_MESHES:
        print("KEYS", ob.name, [k.name for k in ob.data.shape_keys.key_blocks], flush=True)
    # Phone budget: skin and pores keep 2048, everything else at most 1024 (hair 512 is plenty).
    for im in bpy.data.images:
        if not im.size[0]:
            continue
        cap = 2048 if im.name.startswith(("pores", "young_", "toigo")) or "skin" in im.name else 1024
        if max(im.size) > cap:
            k = cap / max(im.size)
            im.scale(int(im.size[0] * k), int(im.size[1] * k))
        print("IMG", im.name, tuple(im.size), flush=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in [rig] + MESHES:
        o.select_set(True)
    path = os.path.join(OUT, "mariam.glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_apply=False,
        export_animations=True, export_animation_mode="NLA_TRACKS", export_force_sampling=True,
        export_frame_step=1, export_skins=True, export_morph=True, export_morph_normal=False, export_def_bones=True, export_yup=True,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
        export_image_format="WEBP", export_image_quality=82, export_lights=False, export_cameras=False,
    )
    print("GLB", path, os.path.getsize(path), flush=True)