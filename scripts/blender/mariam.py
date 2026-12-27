"""Mariam for assistant G (Blender version): a smooth clay figurine, rigged, with hand-keyed clips
(idle, walk, talk, point, present, nod, wave) and mouth shapes as morph targets for lip-sync.

blender.sh -b --factory-startup --python scripts/blender/mariam.py -- [preview] [export]

Proportions follow G's code figure (mariam.ts): hips at 0.92 m, top of the head about 1.75 m, she
faces +z in the browser. Bone names (no dots, the browser strips them): hips, spine, chest, neck,
head, upperarm_L/R, forearm_L/R, hand_L/R, thigh_L/R, shin_L/R, foot_L/R.
"""
import math
import os
import sys

import bpy
import bmesh
from mathutils import Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import OUT, SCRATCH, V, args, camera, hex_rgba, link, preview, reset

A = args()
sc = reset()
sc.render.fps = 30

SKIN, DRESS, BELT, HAIR, SHOE = "#e4c9b2", "#7f9c8a", "#5f7a69", "#5e5048", "#3f3a36"
HEM = 0.5
ABD = math.radians(28)  # arms rest pose angle from vertical (A-pose for clean weights)

# ---------------- joints (three.js metres) ----------------
J = {
    "hips": (0, 0.92, 0), "spine": (0, 1.04, 0), "chest": (0, 1.2, 0), "neck": (0, 1.41, 0), "head": (0, 1.5, 0), "head_end": (0, 1.76, 0),
}
for s, sx in (("L", 1), ("R", -1)):
    sh = Vector((sx * 0.17, 1.40, 0))
    dirv = Vector((sx * math.sin(ABD), -math.cos(ABD), 0))
    J[f"shoulder_{s}"] = tuple(sh)
    J[f"elbow_{s}"] = tuple(sh + dirv * 0.28)
    J[f"wrist_{s}"] = tuple(sh + dirv * 0.53)
    J[f"hand_end_{s}"] = tuple(sh + dirv * 0.66)
    J[f"hip_{s}"] = (sx * 0.085, 0.9, 0)
    J[f"knee_{s}"] = (sx * 0.085, 0.48, 0.01)
    J[f"ankle_{s}"] = (sx * 0.085, 0.075, 0)
    J[f"toe_{s}"] = (sx * 0.085, 0.03, 0.15)

BONES = [  # name, head joint, tail joint, parent
    ("hips", "hips", "spine", None), ("spine", "spine", "chest", "hips"), ("chest", "chest", "neck", "spine"),
    ("neck", "neck", "head", "chest"), ("head", "head", "head_end", "neck"),
]
for s in "LR":
    BONES += [
        (f"upperarm_{s}", f"shoulder_{s}", f"elbow_{s}", "chest"), (f"forearm_{s}", f"elbow_{s}", f"wrist_{s}", f"upperarm_{s}"),
        (f"hand_{s}", f"wrist_{s}", f"hand_end_{s}", f"forearm_{s}"), (f"thigh_{s}", f"hip_{s}", f"knee_{s}", "hips"),
        (f"shin_{s}", f"knee_{s}", f"ankle_{s}", f"thigh_{s}"), (f"foot_{s}", f"ankle_{s}", f"toe_{s}", f"shin_{s}"),
    ]


def Jv(k):
    return V(*J[k])


# ---------------- sculpt: primitives fused by a voxel remesh ----------------

def capsule(bm, a, b, r1, r2=None, seg=20):
    """A tapered capsule between Blender points a and b."""
    r2 = r1 if r2 is None else r2
    a, b = Vector(a), Vector(b)
    axis = b - a
    L = axis.length
    q = Vector((0, 0, 1)).rotation_difference(axis.normalized())
    rings = []
    n = 10
    for i in range(n + 1):
        t = i / n
        rings.append((t * L, r1 + (r2 - r1) * t))
    verts = []
    for (z, r) in rings:
        ring = []
        for k in range(seg):
            ang = k / seg * math.tau
            ring.append(bm.verts.new(a + q @ Vector((math.cos(ang) * r, math.sin(ang) * r, z))))
        verts.append(ring)
    for i in range(n):
        for k in range(seg):
            bm.faces.new((verts[i][k], verts[i][(k + 1) % seg], verts[i + 1][(k + 1) % seg], verts[i + 1][k]))
    bm.faces.new(list(reversed(verts[0])))
    bm.faces.new(verts[-1])
    for (p, r) in ((a, r1), (b, r2)):
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r, matrix=__import__("mathutils").Matrix.Translation(p))


def ellipsoid(bm, c, rx, ry, rz, sub=3):
    from mathutils import Matrix
    m = Matrix.Translation(c) @ Matrix.Diagonal((rx, ry, rz, 1))
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0, matrix=m)


def lathe(bm, prof, seg=48, zs=0.72):
    """Revolve (radius, y) pairs (three.js y) around the vertical axis; depth squashed by zs."""
    rings = []
    for (r, y) in prof:
        ring = [bm.verts.new(V(math.cos(k / seg * math.tau) * r, y, math.sin(k / seg * math.tau) * r * zs)) for k in range(seg)]
        rings.append(ring)
    for i in range(len(rings) - 1):
        for k in range(seg):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % seg], rings[i + 1][(k + 1) % seg], rings[i + 1][k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])


from mathutils import Matrix  # noqa: E402


def solid(name, color, rough=0.75):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    pp = m.node_tree.nodes["Principled BSDF"]
    pp.inputs["Base Color"].default_value = hex_rgba(color)
    pp.inputs["Roughness"].default_value = rough
    return m


MAT = {k: solid(k, c, r) for k, c, r in (("skin", SKIN, 0.7), ("dress", DRESS, 0.82), ("belt", BELT, 0.6), ("hair", HAIR, 0.85), ("shoe", SHOE, 0.55), ("eyes", "#2e2a28", 0.35), ("brow", "#6e5d52", 0.8))}
pieces = []  # (object, bone candidates)


def finish_piece(name, bm, material, bones, voxel=None, smooth=6, subsurf=0, ratio=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = link(bpy.data.objects.new(name, me))
    if voxel:
        rm = ob.modifiers.new("remesh", "REMESH")
        rm.mode = "VOXEL"
        rm.voxel_size = voxel
        rm.adaptivity = 0.0
    if smooth:
        sm = ob.modifiers.new("smooth", "CORRECTIVE_SMOOTH")
        sm.iterations = smooth
        sm.use_only_smooth = True
    if subsurf:
        ss = ob.modifiers.new("sub", "SUBSURF")
        ss.levels = subsurf
    if ratio:
        dc = ob.modifiers.new("decimate", "DECIMATE")
        dc.ratio = ratio
    bpy.context.view_layer.objects.active = ob
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    for p in ob.data.polygons:
        p.use_smooth = True
    ob.data.materials.append(MAT[material])
    pieces.append((ob, bones))
    return ob


# Dress: a soft bell from the hem to a round neckline, fitted at the waist (own piece, crisp edges).
bm = bmesh.new()
lathe(bm, [(0.222, HEM), (0.214, 0.56), (0.196, 0.7), (0.168, 0.9), (0.134, 1.02), (0.14, 1.12), (0.155, 1.24), (0.163, 1.33), (0.152, 1.39), (0.115, 1.44), (0.07, 1.465), (0.055, 1.47)], seg=56)
dress = finish_piece("mariam_dress", bm, "dress", ["hips", "spine", "chest", "thigh_L", "thigh_R"], smooth=2, subsurf=1)
# Belt: a narrow band at the waist.
bm = bmesh.new()
lathe(bm, [(0.1352, 1.008), (0.1385, 1.016), (0.1392, 1.03), (0.1385, 1.044), (0.1352, 1.052)], seg=56)
belt = finish_piece("mariam_belt", bm, "belt", ["hips", "spine"], smooth=0)

# Head with neck, nose and ears, fused into one smooth piece (slightly large head: a figurine).
bm = bmesh.new()
capsule(bm, V(0, 1.4, 0), V(0, 1.53, 0.004), 0.043, 0.041)
ellipsoid(bm, V(0, 1.598, 0.006), 0.094, 0.106, 0.12)
ellipsoid(bm, V(0, 1.579, 0.106), 0.013, 0.016, 0.022, 2)
for sx in (-1, 1):
    ellipsoid(bm, V(sx * 0.093, 1.598, -0.005), 0.012, 0.018, 0.026, 2)
    ellipsoid(bm, V(sx * 0.045, 1.565, 0.078), 0.03, 0.02, 0.022, 2)  # cheeks
head = finish_piece("mariam_head", bm, "skin", ["neck", "head", "chest"], voxel=0.0045, smooth=5, ratio=0.25)

# Arms with a soft shoulder, mitten hands and an index finger (so pointing reads).
for s in "LR":
    bm = bmesh.new()
    ellipsoid(bm, Jv(f"shoulder_{s}") + Vector((0, 0, -0.012)), 0.052, 0.048, 0.05, 2)
    capsule(bm, Jv(f"shoulder_{s}"), Jv(f"elbow_{s}"), 0.042, 0.035)
    capsule(bm, Jv(f"elbow_{s}"), Jv(f"wrist_{s}"), 0.034, 0.028)
    w, e = Jv(f"wrist_{s}"), Jv(f"hand_end_{s}")
    ellipsoid(bm, w.lerp(e, 0.4), 0.03, 0.022, 0.05, 2)
    capsule(bm, w.lerp(e, 0.3) + Vector((0, -0.022, 0)), w.lerp(e, 0.55) + Vector((0, -0.028, 0)), 0.01, 0.009, 10)  # thumb
    capsule(bm, w.lerp(e, 0.55), e + (e - w) * 0.15, 0.0105, 0.009, 10)
    finish_piece(f"mariam_arm_{s}", bm, "skin", ["chest", f"upperarm_{s}", f"forearm_{s}", f"hand_{s}"], voxel=0.005, smooth=4, ratio=0.22)
# Legs (from inside the dress) and shoes.
for s in "LR":
    bm = bmesh.new()
    capsule(bm, Jv(f"hip_{s}") + Vector((0, 0, -0.12)), Jv(f"knee_{s}"), 0.058, 0.044)
    capsule(bm, Jv(f"knee_{s}"), Jv(f"ankle_{s}") + Vector((0, 0, 0.01)), 0.043, 0.029)
    finish_piece(f"mariam_leg_{s}", bm, "skin", ["hips", f"thigh_{s}", f"shin_{s}"], voxel=0.006, smooth=4, ratio=0.22)
    bm = bmesh.new()
    a, t = Jv(f"ankle_{s}"), Jv(f"toe_{s}")
    capsule(bm, a + Vector((0, 0.025, -0.03)), t + Vector((0, 0, -0.012)), 0.036, 0.03, 16)
    ellipsoid(bm, a + Vector((0, 0.0, -0.02)), 0.034, 0.04, 0.03, 2)
    finish_piece(f"mariam_shoe_{s}", bm, "shoe", [f"shin_{s}", f"foot_{s}"], voxel=0.006, smooth=4, ratio=0.3)

# Hair: a full shape over the head, the hairline curving from a high forehead down past the ears to
# the nape, a side part ridge and a low bun at the back.
bm = bmesh.new()
hc = V(0, 1.608, -0.006)
hm = Matrix.Translation(hc) @ Matrix.Diagonal((0.103, 0.13, 0.128, 1))
bmesh.ops.create_uvsphere(bm, u_segments=72, v_segments=44, radius=1.0, matrix=hm)
drop = []
for v in bm.verts:
    d = v.co - hc
    x3, y3, z3 = d.x / 0.103, d.z / 0.128, -d.y / 0.13  # unit-sphere coords, z3 forward
    if z3 > 0.25:  # face side: hairline about two thirds up the forehead, lower at the temples
        line = 0.42 - 0.35 * (abs(x3) ** 1.6)
        if y3 < line:
            drop.append(v)
    elif y3 < -0.55 + max(0.0, z3) * 0.9:  # sides and back: down to the ears, then the nape
        drop.append(v)
bmesh.ops.delete(bm, geom=drop, context="VERTS")
# Smooth the cut so the hairline is a clean curve, not a staircase.
for _ in range(12):
    edge = [v for v in bm.verts if v.is_boundary]
    for v in edge:
        nb = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
        if len(nb) == 2:
            v.co = v.co * 0.5 + (nb[0].co + nb[1].co) * 0.25
bmesh.ops.dissolve_degenerate(bm, dist=0.0004, edges=bm.edges[:])
hair = finish_piece("mariam_hair", bm, "hair", ["head"], smooth=0, ratio=0.45)
sol = hair.modifiers.new("solid", "SOLIDIFY")
sol.thickness = 0.01
sol.offset = -1
bpy.context.view_layer.objects.active = hair
for m in list(hair.modifiers):
    bpy.ops.object.modifier_apply(modifier=m.name)
bm = bmesh.new()
ellipsoid(bm, V(0, 1.565, -0.122), 0.05, 0.046, 0.046, 3)
# A soft side-swept fringe across the forehead.
capsule(bm, V(0.05, 1.695, 0.1), V(-0.02, 1.668, 0.112), 0.017, 0.014, 12)
capsule(bm, V(-0.02, 1.668, 0.112), V(-0.072, 1.636, 0.083), 0.014, 0.009, 12)
finish_piece("mariam_bun", bm, "hair", ["head"], voxel=0.005, smooth=3, ratio=0.3)

# Eyes (dark beads) and soft brows in a hair tone.
bm = bmesh.new()
for sx in (-1, 1):
    ellipsoid(bm, V(sx * 0.036, 1.607, 0.104), 0.0105, 0.006, 0.0125, 2)
finish_piece("mariam_eyes", bm, "eyes", ["head"], smooth=0)
bm = bmesh.new()
for sx in (-1, 1):
    capsule(bm, V(sx * 0.02, 1.632, 0.107), V(sx * 0.05, 1.629, 0.093), 0.0028, 0.0022, 8)
finish_piece("mariam_brows", bm, "brow", ["head"], smooth=0)

# Mouth: a small dark lens with shape keys open / wide / round (visemes are mixes of these).
bm = bmesh.new()
seg = 24
c0 = V(0, 1.561, 0.1085)
ring_o, ring_i = [], []
for k in range(seg):
    a = k / seg * math.tau
    ring_o.append(bm.verts.new(c0 + Vector((math.cos(a) * 0.016, 0.0, math.sin(a) * 0.0035))))
center = bm.verts.new(c0 + Vector((0, 0.002, 0)))
for k in range(seg):
    bm.faces.new((center, ring_o[(k + 1) % seg], ring_o[k]))
mouth_me = bpy.data.meshes.new("mariam_mouth")
bm.to_mesh(mouth_me)
bm.free()
mouth = link(bpy.data.objects.new("mariam_mouth", mouth_me))
mouth.data.materials.append(solid("mouth", "#7a4b45", 0.6))
mouth.shape_key_add(name="Basis")
for name, fx, fz in (("open", 0.85, 4.2), ("wide", 1.35, 1.3), ("round", 0.55, 2.6)):
    k = mouth.shape_key_add(name=name)
    for i, v in enumerate(mouth.data.vertices):
        d = v.co - c0
        k.data[i].co = c0 + Vector((d.x * fx, d.y, d.z * fz))

# ---------------- armature ----------------
arm_data = bpy.data.armatures.new("mariam_rig")
rig = link(bpy.data.objects.new("mariam_rig", arm_data))
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
eb = {}
for (name, h, t, parent) in BONES:
    b = arm_data.edit_bones.new(name)
    b.head, b.tail = Jv(h), Jv(t)
    b.roll = 0
    if parent:
        b.parent = eb[parent]
        b.use_connect = False
    eb[name] = b
bpy.ops.object.mode_set(mode="OBJECT")


# Weights: each piece only listens to its own bones (no arm pulling the dress, no leg in the skirt).
bone_seg = {n: (Jv(h), Jv(t)) for (n, h, t, _) in BONES}


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
    return (a + ab * t - p).length


def weigh(ob, bones):
    for n in bone_seg:
        ob.vertex_groups.new(name=n)
    dress_like = ob.name in ("mariam_dress", "mariam_belt")
    for v in ob.data.vertices:
        p = v.co
        y3 = p.z
        if dress_like:
            # The skirt hangs from the hips and sways a little with the legs; the bodice follows
            # the spine and chest.
            if y3 < 1.0:
                side = "L" if p.x > 0 else "R"
                k = max(0.0, min(1.0, (0.9 - y3) / (0.9 - HEM))) * 0.35
                w = {"hips": 1 - k, f"thigh_{side}": k}
            else:
                t1 = max(0.0, min(1.0, (y3 - 1.0) / 0.16))
                t2 = max(0.0, min(1.0, (y3 - 1.2) / 0.14))
                w = {"hips": (1 - t1), "spine": t1 * (1 - t2), "chest": t2}
        elif len(bones) == 1:
            w = {bones[0]: 1.0}
        else:
            ds = {n: seg_dist(p, *bone_seg[n]) for n in bones}
            cand = sorted(ds.items(), key=lambda kv: kv[1])[:2]
            raw = {n: 1.0 / max(d, 0.003) ** 4 for n, d in cand}
            tot = sum(raw.values())
            w = {n: x / tot for n, x in raw.items() if x / tot > 0.03}
        tot = sum(w.values())
        for n, x in w.items():
            if x > 0:
                ob.vertex_groups[n].add([v.index], x / tot, "REPLACE")


for ob, bones in pieces:
    weigh(ob, bones)
weigh(mouth, ["head"])
for ob in [p[0] for p in pieces] + [mouth]:
    ob.parent = rig
    mod = ob.modifiers.new("rig", "ARMATURE")
    mod.object = rig
MESHES = [p[0] for p in pieces] + [mouth]
print("TRIS", [(o.name, sum(len(f.vertices) - 2 for f in o.data.polygons)) for o in MESHES], sum(sum(len(f.vertices) - 2 for f in o.data.polygons) for o in MESHES), flush=True)

# ---------------- clips ----------------
Rx = lambda a: Quaternion((1, 0, 0), a)  # noqa: E731  (Blender axes; forward is -y)
Ry = lambda a: Quaternion((0, 1, 0), a)  # noqa: E731
Rz = lambda a: Quaternion((0, 0, 1), a)  # noqa: E731
rest_q = {b.name: b.matrix_local.to_quaternion() for b in arm_data.bones}
for pb in rig.pose.bones:
    pb.rotation_mode = "QUATERNION"

ARM_IN = math.radians(20)  # from the A-pose down to the body


def pose(frame, rots, loc=None):
    """rots: bone -> armature-space delta quaternion. Keys every listed bone at frame."""
    for n, q in rots.items():
        pb = rig.pose.bones[n]
        r = rest_q[n]
        pb.rotation_quaternion = r.inverted() @ q @ r
        pb.keyframe_insert("rotation_quaternion", frame=frame)
    if loc:
        for n, l in loc.items():
            pb = rig.pose.bones[n]
            pb.location = l
            pb.keyframe_insert("location", frame=frame)


def arms_rest(sw=0.0, extra_l=None, extra_r=None):
    """Arms hanging by the body (swing sw rad forward for the left arm, back for the right)."""
    l = Ry(ARM_IN) @ Rx(-sw)
    r = Ry(-ARM_IN) @ Rx(sw)
    return {"upperarm_L": extra_l or l, "upperarm_R": extra_r or r, "forearm_L": Rx(-0.18), "forearm_R": Rx(-0.18), "hand_L": Quaternion(), "hand_R": Quaternion()}


BODY_BONES = ["hips", "spine", "chest", "neck", "head"]
LEG_BONES = [f"{b}_{s}" for s in "LR" for b in ("thigh", "shin", "foot")]
ARM_BONES = [f"{b}_{s}" for s in "LR" for b in ("upperarm", "forearm", "hand")]


def standing(extra=None):
    d = {b: Quaternion() for b in BODY_BONES + LEG_BONES}
    d.update(arms_rest())
    if extra:
        d.update(extra)
    return d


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


# idle: 4 s breathing loop, weight shifts a little.
clip("idle", 120)
for f in range(1, 122, 15):
    t = (f - 1) / 120 * math.tau
    d = standing({
        "spine": Rx(math.sin(t) * 0.012), "chest": Rx(-math.sin(t) * 0.02),
        "hips": Ry(math.sin(t * 0.5) * 0.015), "head": Rx(math.sin(t + 1) * 0.02) @ Rz(math.sin(t * 0.5) * 0.03),
    })
    d.update({k: v for k, v in arms_rest(math.sin(t) * 0.03).items()})
    pose(f, d, {"hips": Vector((0, math.sin(t) * 0.002, 0))})
finish("idle", True)

# walk: one stride cycle (two steps) in 1 s; she moves 1.05 m/s in the browser.
clip("walk", 30)
for f in range(1, 32, 2):
    ph = (f - 1) / 30 * math.tau
    sw = math.sin(ph)
    kl = max(0.0, -math.sin(ph + 0.6)) * 0.55
    kr = max(0.0, math.sin(ph + 0.6)) * 0.55
    d = {
        "hips": Rz(-sw * 0.06), "spine": Rz(sw * 0.04), "chest": Rz(sw * 0.05) @ Rx(-0.03), "neck": Quaternion(), "head": Rz(-sw * 0.04),
        "thigh_L": Rx(-sw * 0.32), "thigh_R": Rx(sw * 0.32), "shin_L": Rx(kl), "shin_R": Rx(kr),
        "foot_L": Rx(-max(0, sw) * 0.25), "foot_R": Rx(-max(0, -sw) * 0.25),
    }
    d.update(arms_rest(-sw * 0.4))
    d["forearm_L"] = Rx(-0.25 - max(0, -sw) * 0.25)
    d["forearm_R"] = Rx(-0.25 - max(0, sw) * 0.25)
    pose(f, d, {"hips": Vector((0, abs(math.cos(ph)) * 0.022 - 0.01, 0))})
finish("walk", True)

# talk: an easy loop of hand and head while she speaks (3 s).
clip("talk", 90)
for f in range(1, 92, 10):
    t = (f - 1) / 90 * math.tau
    d = standing({"head": Rx(math.sin(t * 3) * 0.035) @ Rz(math.sin(t) * 0.06), "chest": Rz(math.sin(t) * 0.025)})
    d["upperarm_L"] = Ry(ARM_IN) @ Rx(-0.32 - math.sin(t * 2) * 0.1)
    d["forearm_L"] = Rx(-1.0 + math.sin(t * 2 + 0.5) * 0.2) @ Ry(0.25)
    d["hand_L"] = Rx(math.sin(t * 2) * 0.15)
    d["upperarm_R"] = Ry(-ARM_IN) @ Rx(-0.08 - math.sin(t + 1) * 0.06)
    d["forearm_R"] = Rx(-0.45 - math.sin(t + 2) * 0.15)
    pose(f, d)
finish("talk", True)


def one_shot(name, length, keys):
    clip(name, length)
    for (f, extra) in keys:
        pose(f, standing(extra))
    finish(name, False)


# point: right arm up and forward, almost straight (the browser aims it at the model).
P_UP = Ry(-ARM_IN) @ Rx(-1.35) @ Ry(0.15)
one_shot("point", 78, [
    (1, {}),
    (14, {"upperarm_R": P_UP, "forearm_R": Rx(-0.08), "chest": Rz(-0.06), "head": Rz(-0.08)}),
    (64, {"upperarm_R": P_UP, "forearm_R": Rx(-0.05), "chest": Rz(-0.06), "head": Rz(-0.08)}),
    (78, {}),
])
# present: both hands open towards the models.
PL = Ry(ARM_IN - 0.12) @ Rx(-0.42)
PR = Ry(-ARM_IN + 0.12) @ Rx(-0.42)
one_shot("present", 72, [
    (1, {}),
    (16, {"upperarm_L": PL, "upperarm_R": PR, "forearm_L": Rx(-1.0) @ Ry(-0.25), "forearm_R": Rx(-1.0) @ Ry(0.25), "hand_L": Ry(0.5), "hand_R": Ry(-0.5), "chest": Rx(-0.04)}),
    (56, {"upperarm_L": PL, "upperarm_R": PR, "forearm_L": Rx(-0.95) @ Ry(-0.3), "forearm_R": Rx(-0.95) @ Ry(0.3), "hand_L": Ry(0.55), "hand_R": Ry(-0.55), "chest": Rx(-0.04)}),
    (72, {}),
])
# nod: two soft nods.
one_shot("nod", 36, [(1, {}), (8, {"head": Rx(0.22), "neck": Rx(0.06)}), (16, {"head": Rx(0.02)}), (24, {"head": Rx(0.18), "neck": Rx(0.05)}), (36, {})])
# wave: right hand up beside the head, forearm swinging.
W_UP = Ry(1.3) @ Rx(-0.2)
wave = [(1, {})]
for i, f in enumerate(range(14, 56, 7)):
    wave.append((f, {"upperarm_R": W_UP, "forearm_R": Ry(1.45 + (0.3 if i % 2 else -0.3)) @ Rx(-0.15), "head": Rz(-0.05)}))
wave.append((66, {}))
one_shot("wave", 66, wave)

sc.frame_start, sc.frame_end = 1, 120

# ---------------- preview and export ----------------
for pb in rig.pose.bones:
    pb.rotation_quaternion = Quaternion()
    pb.location = Vector()

if "preview" in A:
    world = bpy.data.worlds.new("w")
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.85, 0.86, 0.88, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.9
    sun = link(bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")))
    sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(50), 0, math.radians(30))
    fl = bpy.data.meshes.new("fl")
    bmf = bmesh.new()
    bmesh.ops.create_grid(bmf, x_segments=1, y_segments=1, size=3)
    bmf.to_mesh(fl)
    link(bpy.data.objects.new("floor", fl))
    cam = camera("cam", V(0.9, 1.35, 2.6), V(0, 0.95, 0), 38)
    which = [a for a in A if a.startswith("pose=")]
    poses = [w.split("=")[1] for w in which] or ["rest"]
    for name in poses:
        if name != "rest":
            act, length = actions[name.split("@")[0]]
            rig.animation_data.action = act
            fr = int(name.split("@")[1]) if "@" in name else length // 2
            sc.frame_set(fr)
        preview(cam, os.path.join(SCRATCH, f"mariam_{name.replace('@', '_')}.jpg"), 520, 640, 20)
        cam2 = camera("cam2", V(0.05, 1.62, 0.55), V(0, 1.6, 0), 30)
        if name == "rest":
            preview(cam2, os.path.join(SCRATCH, "mariam_face.jpg"), 400, 400, 20)
        rig.animation_data.action = None

if "export" in A:
    rig.animation_data.action = None
    bpy.ops.object.select_all(action="DESELECT")
    for o in [rig] + MESHES:
        o.select_set(True)
    path = os.path.join(OUT, "mariam.glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_apply=False,
        export_animations=True, export_animation_mode="NLA_TRACKS", export_force_sampling=True,
        export_frame_step=1, export_skins=True, export_morph=True, export_morph_normal=False,
        export_def_bones=True, export_yup=True, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
        export_vertex_color="MATERIAL", export_lights=False, export_cameras=False,
    )
    print("GLB", path, os.path.getsize(path), flush=True)
