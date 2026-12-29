"""Mariam for assistant G (Blender version), photo-scanned (AIL-382): a real woman scanned by Renderpeople
("Claudia Rigged 002", CC BY 4.0, published by Renderpeople on Sketchfab:
https://sketchfab.com/3d-models/claudia-rigged-002-3d-rigged-business-women-c659bd0accab47c6bbe390cf822a2b92)
instead of the MakeHuman figure (scripts/blender/mariam_real.py). Keyed with the same clips the browser plays
(idle, walk, talk, point, present, nod, wave) and the same face shapes for lip-sync and blinking
(open, wide, round, blink), here made from the scan's own face bones (jaw, mouth corners, eyelids).
Exported to public/assistant-g-blender/mariam.glb.

Source files (FBX + textures) go in $AIL382_SRC (default: the server copy
/opt/projects/knowledge/artifacts/seu/assistant-g-blender/mariam-scan-src/claudia, licence note beside it):
rp_claudia_rigged_002_u3d.fbx, rp_claudia_rigged_002_dif.jpg, rp_claudia_rigged_002_norm.jpg,
rp_claudia_rigged_002_gm.tga. Runs in Blender 5.3:

    blender5.sh -b --python scripts/blender/mariam_scan.py -- [preview pose=talk@30 face=open ...] [export]

Bones the browser uses are renamed to the clay figurine's names (head, upperarm/forearm/hand _L/_R); the
rest keep Renderpeople's names.
"""
import math
import os
import sys

import bpy
from mathutils import Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import OUT, args  # noqa: E402

A = args()
SCRATCH = os.environ.get("AIL382_SCRATCH", os.path.expanduser("~/.hermes/profiles/ceo/cache/scratch/ail382"))
SRC = os.environ.get("AIL382_SRC", "/opt/projects/knowledge/artifacts/seu/assistant-g-blender/mariam-scan-src/claudia")
NAME = "rp_claudia_rigged_002"
HEIGHT = 1.74  # metres with her heels (the scan is 1.84)
os.makedirs(os.path.join(SCRATCH, "renders"), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = 30
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.render.threads_mode = "FIXED"
sc.render.threads = 3
sc.view_settings.view_transform = "AgX"

# ---------------- the scan ----------------
bpy.ops.import_scene.fbx(filepath=os.path.join(SRC, NAME + "_u3d.fbx"))
rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body = next(o for o in bpy.data.objects if o.type == "MESH")
rig.name = "mariam"
body.name = "mariam_body"
bpy.ops.object.select_all(action="DESELECT")
for o in (rig, body):
    o.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
k = HEIGHT / body.dimensions.z
rig.scale = (k, k, k)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
print("HEIGHT", round(body.dimensions.z, 3), "verts", len(body.data.vertices), flush=True)


def img(path, colorspace="sRGB"):
    im = bpy.data.images.load(path)
    im.colorspace_settings.name = colorspace
    return im


# One material, glTF-friendly: the photo colour, the scan's normal map, and roughness from its gloss map
# (skin and cotton rough, the blouse a little smoother).
m = bpy.data.materials.new("scan")
body.data.materials.clear()
body.data.materials.append(m)
m.use_nodes = True
nt = m.node_tree
nt.nodes.clear()
out = nt.nodes.new("ShaderNodeOutputMaterial")
p = nt.nodes.new("ShaderNodeBsdfPrincipled")
nt.links.new(p.outputs[0], out.inputs[0])
dif = nt.nodes.new("ShaderNodeTexImage")
dif.image = img(os.path.join(SRC, NAME + "_dif.jpg"))
nt.links.new(dif.outputs[0], p.inputs["Base Color"])
nm = nt.nodes.new("ShaderNodeTexImage")
nm.image = img(os.path.join(SRC, NAME + "_norm.jpg"), "Non-Color")
nmap = nt.nodes.new("ShaderNodeNormalMap")
nt.links.new(nm.outputs[0], nmap.inputs[1])
nt.links.new(nmap.outputs[0], p.inputs["Normal"])
p.inputs["Metallic"].default_value = 0.0
p.inputs["Specular IOR Level"].default_value = 0.45
gm_path = os.path.join(SRC, NAME + "_gm.tga")
if os.path.exists(gm_path):
    # Gloss in red -> roughness in green of a glTF metallic-roughness image (blue = 0, not metal).
    gm = img(gm_path, "Non-Color")
    w, h = gm.size
    px = list(gm.pixels)
    rough = bpy.data.images.new("scan_rough", w, h, alpha=False)
    rough.colorspace_settings.name = "Non-Color"
    outpx = [0.0] * (w * h * 4)
    for i in range(w * h):
        g = px[i * 4]
        outpx[i * 4] = 1.0
        outpx[i * 4 + 1] = min(1.0, max(0.3, 1.0 - g * 0.9))
        outpx[i * 4 + 2] = 0.0
        outpx[i * 4 + 3] = 1.0
    rough.pixels = outpx
    rough.pack()
    rt = nt.nodes.new("ShaderNodeTexImage")
    rt.image = rough
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(rt.outputs[0], sep.inputs[0])
    nt.links.new(sep.outputs["Green"], p.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], p.inputs["Metallic"])
    print("GM", w, h, "mean gloss", round(sum(px[0::4]) / (w * h), 3), flush=True)
else:
    p.inputs["Roughness"].default_value = 0.6

# ---------------- bones: clay names where the browser uses them ----------------
RENAME = {
    "upperarm_l": "upperarm_L", "lowerarm_l": "forearm_L", "hand_l": "hand_L",
    "upperarm_r": "upperarm_R", "lowerarm_r": "forearm_R", "hand_r": "hand_R",
}
for old, new in RENAME.items():
    rig.data.bones[old].name = new  # vertex groups follow the rename

Rx = lambda a: Quaternion((1, 0, 0), a)  # noqa: E731  (Blender axes; she faces -y)
Ry = lambda a: Quaternion((0, 1, 0), a)  # noqa: E731
Rz = lambda a: Quaternion((0, 0, 1), a)  # noqa: E731
rest_q = {b.name: b.matrix_local.to_quaternion() for b in rig.data.bones}
rest_m3 = {b.name: b.matrix_local.to_3x3() for b in rig.data.bones}
for pb in rig.pose.bones:
    pb.rotation_mode = "QUATERNION"

SIDES = {"L": 1, "R": -1}  # her left arm is on +x


def arm(s, lift, fwd=0.0, twist=0.0):
    """Upper arm (scan rests in a T-pose): lift = angle from hanging straight down, fwd = swing towards the
    front (0 = out to the side). Armature-space delta from the rest direction (+-x)."""
    sx = SIDES[s]
    d = Vector((sx * math.sin(lift) * math.cos(fwd), -math.sin(lift) * math.sin(fwd), -math.cos(lift)))
    q = Vector((sx, 0, 0)).rotation_difference(d)
    return q @ Quaternion(Vector((sx, 0, 0)), twist)


def elbow(s, bend, up=0.0, twist=0.0):
    """Forearm relative to the upper arm's rest frame: bend forwards (hanging arm), up = bend upwards
    (raised arm), twist = turn the palm (positive turns it up/out)."""
    sx = SIDES[s]
    return Rz(-sx * bend) @ Ry(-sx * up) @ Quaternion(Vector((sx, 0, 0)), sx * twist)


FINGERS = [f"{f}_0{j}_{s}" for s in "lr" for f in ("index", "middle", "ring", "pinky") for j in (1, 2, 3)]
THUMBS = [f"thumb_0{j}_{s}" for s in "lr" for j in (2, 3)]


def relaxed_hands(curl=1.0):
    """Fingers gently curled towards the palm (palms face down in the T-pose rest)."""
    out = {}
    for n in FINGERS:
        sx = 1 if n.endswith("_l") else -1
        j = int(n.split("_")[1])
        out[n] = Ry(sx * curl * (0.16 + 0.12 * j))
    for n in THUMBS:
        sx = 1 if n.endswith("_l") else -1
        out[n] = Rz(-sx * curl * 0.15)
    return out


def pose(frame, rots, loc=None, hands=1.0):
    """rots: bone -> armature-space delta quaternion (at the bone's rest)."""
    for n, q in {**relaxed_hands(hands), **rots}.items():
        pb = rig.pose.bones[n]
        r = rest_q[n]
        pb.rotation_quaternion = r.inverted() @ q @ r
        pb.keyframe_insert("rotation_quaternion", frame=frame)
    for n, l in (loc or {}).items():
        pb = rig.pose.bones[n]
        pb.location = rest_m3[n].inverted() @ l  # armature-space offset -> bone space
        pb.keyframe_insert("location", frame=frame)


HANG = math.radians(7)  # arms hang a touch away from the hips


def arms_rest(sw=0.0):
    """Arms hanging, swung forwards/backwards by sw (left forwards for negative sw)."""
    return {
        "upperarm_L": Rx(-sw) @ arm("L", HANG), "upperarm_R": Rx(sw) @ arm("R", HANG),
        "forearm_L": elbow("L", 0.16), "forearm_R": elbow("R", 0.16),
        "hand_L": Quaternion(), "hand_R": Quaternion(),
    }


BODY_BONES = ["hip", "spine_01", "spine_02", "spine_03", "neck", "head"]
LEG_BONES = [f"{b}_{s}" for s in "lr" for b in ("upperleg", "lowerleg", "foot", "ball")]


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


def fcurves(act):
    """Blender 5 keeps keys in layered actions (slots, channelbags); 4.x has act.fcurves."""
    if hasattr(act, "fcurves"):
        return list(act.fcurves)
    out = []
    for layer in act.layers:
        for strip in layer.strips:
            for cb in strip.channelbags:
                out.extend(cb.fcurves)
    return out


def finish(name, cyclic):
    act, length = actions[name]
    for fc in fcurves(act):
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
        "spine_01": Rx(math.sin(t) * 0.01), "spine_03": Rx(-math.sin(t) * 0.016),
        "hip": Ry(math.sin(t * 0.5) * 0.012), "head": Rx(math.sin(t + 1) * 0.02) @ Rz(math.sin(t * 0.5) * 0.03),
    })
    dd.update(arms_rest(math.sin(t) * 0.025))
    pose(f, dd, {"hip": Vector((0, 0, math.sin(t) * 0.002))})
finish("idle", True)

clip("walk", 30)
for f in range(1, 32, 2):
    ph = (f - 1) / 30 * math.tau
    sw = math.sin(ph)
    kl = max(0.0, -math.sin(ph + 0.6)) * 0.5
    kr = max(0.0, math.sin(ph + 0.6)) * 0.5
    dd = {
        "hip": Rz(-sw * 0.05), "spine_01": Rz(sw * 0.03), "spine_03": Rz(sw * 0.04) @ Rx(-0.02), "neck": Quaternion(), "head": Rz(-sw * 0.035),
        "upperleg_l": Rx(-sw * 0.3), "upperleg_r": Rx(sw * 0.3), "lowerleg_l": Rx(kl), "lowerleg_r": Rx(kr),
        "foot_l": Rx(-max(0, sw) * 0.2), "foot_r": Rx(-max(0, -sw) * 0.2), "ball_l": Quaternion(), "ball_r": Quaternion(),
    }
    dd.update(arms_rest(-sw * 0.32))
    dd["forearm_L"] = elbow("L", 0.22 + max(0, -sw) * 0.25)
    dd["forearm_R"] = elbow("R", 0.22 + max(0, sw) * 0.25)
    pose(f, dd, {"hip": Vector((0, 0, abs(math.cos(ph)) * 0.018 - 0.008))})
finish("walk", True)

clip("talk", 90)
for f in range(1, 92, 10):
    t = (f - 1) / 90 * math.tau
    dd = standing({"head": Rx(math.sin(t * 3) * 0.03) @ Rz(math.sin(t) * 0.05), "spine_03": Rz(math.sin(t) * 0.02)})
    dd["upperarm_L"] = arm("L", 0.2 + math.sin(t * 2) * 0.06, 0.5)
    dd["forearm_L"] = elbow("L", 1.15 + math.sin(t * 2 + 0.5) * 0.18, twist=0.5)
    dd["hand_L"] = Rz(-math.sin(t * 2) * 0.12)
    dd["upperarm_R"] = arm("R", HANG + 0.04 + math.sin(t + 1) * 0.03, 0.2)
    dd["forearm_R"] = elbow("R", 0.4 + math.sin(t + 2) * 0.12)
    pose(f, dd)
finish("talk", True)


def one_shot(name, length, keys):
    clip(name, length)
    for (f, extra) in keys:
        pose(f, standing(extra))
    finish(name, False)


# Point: the right arm comes up in front; the browser then turns it to the target.
P_UP = arm("R", 1.35, 1.1)
one_shot("point", 78, [
    (1, {}),
    (14, {"upperarm_R": P_UP, "forearm_R": elbow("R", 0.08), "spine_03": Rz(-0.05), "head": Rz(-0.08)}),
    (64, {"upperarm_R": P_UP, "forearm_R": elbow("R", 0.05), "spine_03": Rz(-0.05), "head": Rz(-0.08)}),
    (78, {}),
])
# Present: both forearms forward, palms turned up and out.
PL = arm("L", 0.32, 0.3)
PR = arm("R", 0.32, 0.3)
one_shot("present", 72, [
    (1, {}),
    (16, {"upperarm_L": PL, "upperarm_R": PR, "forearm_L": elbow("L", 1.25, twist=1.2), "forearm_R": elbow("R", 1.25, twist=1.2), "spine_03": Rx(-0.03)}),
    (56, {"upperarm_L": PL, "upperarm_R": PR, "forearm_L": elbow("L", 1.2, twist=1.3), "forearm_R": elbow("R", 1.2, twist=1.3), "spine_03": Rx(-0.03)}),
    (72, {}),
])
one_shot("nod", 36, [(1, {}), (8, {"head": Rx(0.2), "neck": Rx(0.05)}), (16, {"head": Rx(0.02)}), (24, {"head": Rx(0.16), "neck": Rx(0.04)}), (36, {})])
# Wave: right arm out to the side, forearm up, swinging.
W_UP = arm("R", 1.25, 0.35)
wave = [(1, {})]
for i, f in enumerate(range(14, 56, 7)):
    wave.append((f, {"upperarm_R": W_UP, "forearm_R": elbow("R", 0.25 + (0.25 if i % 2 else -0.15), up=1.5, twist=0.4), "head": Rz(-0.05)}))
wave.append((66, {}))
one_shot("wave", 66, wave)


# Face poses from the scan's own face bones, baked into shape keys "open", "wide", "round", "blink" on
# export so the browser drives them as morph targets, the same way as before.
FACE_POSES = {
    "open": ({"jaw": Rx(0.17)}, {}),
    "wide": ({"jaw": Rx(0.05)}, {"mouth_l": Vector((0.005, 0.002, 0.001)), "mouth_r": Vector((-0.005, 0.002, 0.001))}),
    "round": ({"jaw": Rx(0.09)}, {"mouth_l": Vector((-0.005, -0.003, 0)), "mouth_r": Vector((0.005, -0.003, 0))}),
    "blink": ({"eyelid_l": Rx(0.62), "eyelid_r": Rx(0.62)}, {}),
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

if "probe" in A:
    # Numbers instead of trusting a still: where the hands and elbows end up (she faces -y).
    for p_ in [a.split("=")[1] for a in A if a.startswith("pose=")]:
        nm_, fr = (p_.split("@") + ["1"])[:2]
        rig.animation_data.action = actions[nm_][0]
        sc.frame_set(int(fr))
        bpy.context.view_layer.update()
        row = []
        for b in ("upperarm_R", "forearm_R", "hand_R", "upperarm_L", "forearm_L", "hand_L"):
            v = rig.matrix_world @ rig.pose.bones[b].head
            row.append(f"{b}=({v.x:+.2f},{v.y:+.2f},{v.z:+.2f})")
        print("PROBE", p_, " ".join(row), flush=True)
    rig.animation_data.action = None
# ---------------- preview ----------------
if "preview" in A:
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.86, 0.84, 0.8, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.5

    def light(name, loc, energy, size):
        li = bpy.data.lights.new(name, "AREA")
        li.energy = energy
        li.size = size
        o = bpy.data.objects.new(name, li)
        sc.collection.objects.link(o)
        o.location = loc
        o.rotation_euler = (Vector((0, 0, 1.4)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

    light("key", (1.3, -2.2, 2.3), 240, 1.6)
    light("fill", (-1.9, -1.4, 1.6), 80, 2.0)
    light("rim", (0.4, 1.9, 2.1), 120, 1.0)
    cd = bpy.data.cameras.new("c")
    cam = bpy.data.objects.new("c", cd)
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.cycles.use_denoising = True
    sc.cycles.samples = int(next((a.split("=")[1] for a in A if a.startswith("samples=")), "24"))
    head_z = rig.data.bones["head"].head_local.z

    def shot(name, target, dist, lens, wpx, hpx):
        cd.lens = lens
        cam.location = Vector(target) + Vector((0.12 * dist, -dist, 0.03 * dist))
        cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.resolution_x, sc.render.resolution_y = wpx, hpx
        sc.render.filepath = os.path.join(SCRATCH, "renders", name)
        bpy.ops.render.render(write_still=True)
        print("PREVIEW", name, flush=True)

    for p_ in [a.split("=")[1] for a in A if a.startswith("pose=")] or ["idle@1"]:
        nm_, fr = (p_.split("@") + ["1"])[:2]
        rig.animation_data.action = actions[nm_][0]
        sc.frame_set(int(fr))
        shot(f"scan_{nm_}_{fr}_body.png", (0, 0, 0.86), 3.4, 50, 420, 700)
    rig.animation_data.action = None
    for fp in [a.split("=")[1] for a in A if a.startswith("face=")]:
        face_pose(None if fp == "none" else fp)
        shot(f"scan_face_{fp}.png", (0, -0.1, head_z + 0.03), 0.75, 85, 500, 560)
    face_pose(None)

if "export" in A:
    rig.animation_data.action = None
    sc.frame_set(1)

    def ctx(ob):
        return bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob], selected_editable_objects=[ob])

    face_pose(None)
    am = next(md for md in body.modifiers if md.type == "ARMATURE")
    with ctx(body):
        bpy.ops.object.shape_key_add(from_mix=False)  # Basis
    for key in FACE_POSES:
        face_pose(key)
        with ctx(body):
            bpy.ops.object.modifier_apply_as_shapekey(keep_modifier=True, modifier=am.name)
        body.data.shape_keys.key_blocks[-1].name = key
    face_pose(None)
    # Keep only real movement in each shape (the armature leaves float dust on every vertex), so the
    # glTF stores the face shapes as small sparse lists instead of the whole body four times.
    basis = body.data.shape_keys.key_blocks["Basis"]
    for kb in body.data.shape_keys.key_blocks[1:]:
        moved = 0
        for i, v in enumerate(kb.data):
            if (v.co - basis.data[i].co).length < 2e-4:
                v.co = basis.data[i].co
            else:
                moved += 1
        print("SHAPE", kb.name, "moves", moved, "verts", flush=True)
    print("KEYS", [kb.name for kb in body.data.shape_keys.key_blocks], flush=True)
    # The face bones only made the shapes; the clips never move them, so the browser needs no face rig.
    # Phone budget: colour 2048, normal 2048, roughness 1024.
    caps = {"_dif": 2048, "_norm": 2048, "scan_rough": 1024}
    for im in bpy.data.images:
        if not im.size[0]:
            continue
        cap = next((v for kk, v in caps.items() if kk in im.name), 1024)
        if max(im.size) > cap:
            f_ = cap / max(im.size)
            im.scale(int(im.size[0] * f_), int(im.size[1] * f_))
        print("IMG", im.name, tuple(im.size), flush=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in (rig, body):
        o.select_set(True)
    path = os.path.join(OUT, "mariam.glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_apply=False,
        export_animations=True, export_animation_mode="NLA_TRACKS", export_force_sampling=True,
        export_frame_step=1, export_skins=True, export_morph=True, export_morph_normal=False, export_def_bones=True, export_yup=True,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
        export_image_format="WEBP", export_image_quality=82, export_lights=False, export_cameras=False,
        export_copyright='Mariam: "Claudia Rigged 002" by Renderpeople (renderpeople.com), CC BY 4.0, posed, animated and face shapes added for SEU Development',
    )
    print("GLB", path, os.path.getsize(path), flush=True)
