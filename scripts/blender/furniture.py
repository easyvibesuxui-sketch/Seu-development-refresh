"""Furniture for the open Varketili floor (assistant G, Blender version): a small set of pieces in
real sizes, AO baked into one shared colour texture. The browser places and fits them per room.

blender.sh -b --factory-startup --python scripts/blender/furniture.py -- [preview] [bake]

Every piece stands on y = 0, centred on its footprint, its back towards -z (the wall) and its
front towards +z.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import (OUT, SCRATCH, V, args, bake, box, camera, cylinder, denoise, export_glb, finish_geometry, join, link, mat,
                    pbr, preview, reset, tex_summary, unwrap)

A = args()
sc = reset()

C = dict(
    oak=("#c09a6b", 0.6), oak_dark=("#8d6a48", 0.6), fabric=("#a3b1a4", 0.95), linen=("#e9e2d6", 0.95),
    pillow=("#f4efe7", 0.95), blanket=("#c7b8a3", 0.95), white=("#f4f2ee", 0.4), ceramic=("#fbfbfa", 0.2),
    steel=("#9ea3a8", 0.35), stone=("#d9d3ca", 0.5), dark=("#4a4642", 0.5), leaf=("#86a083", 0.85), glass=("#c9dbe3", 0.1),
)
M = {k: mat("f_" + k, c, r) for k, (c, r) in C.items()}
# Step 1b (AIL-342): real wood, fabric and metal (image sets where present, procedural otherwise); the
# bake keeps their colour detail (grain, weave) in the shared texture.
M.update(
    oak=pbr("f_oak", "wood", "#c09a6b", set_name="wood_desk", tile=0.9, value=1.15, rough=(0.35, 0.65), bump=0.06, coat=0.15),
    oak_dark=pbr("f_oak_dark", "wood", "#8d6a48", rough=(0.4, 0.65), bump=0.08, coat=0.1),
    fabric=pbr("f_fabric", "fabric", "#a3b1a4", set_name="fabric_chair", tile=0.45, tint="#c8d6c9", sat=0.5, rough=(0.9, 1.0), bump=0.03, sheen=0.6),
    linen=pbr("f_linen", "fabric", "#e9e2d6", set_name="fabric_chair", tile=0.45, value=1.15, sat=0.6, rough=(0.9, 1.0), bump=0.03, sheen=0.5),
    pillow=pbr("f_pillow", "fabric", "#f4efe7", rough=(0.9, 1.0), bump=0.02, sheen=0.4),
    blanket=pbr("f_blanket", "fabric", "#c7b8a3", rough=(0.92, 1.0), bump=0.04, sheen=0.4),
    white=pbr("f_white", "plain", "#f4f2ee", rough=(0.35, 0.45), bump=0.0),
    ceramic=pbr("f_ceramic", "plain", "#fbfbfa", rough=(0.15, 0.25), bump=0.0),
    # Metallic 0 here: the bake keeps only the diffuse colour, and full metal has none (would bake black).
    steel=pbr("f_steel", "metal", "#b4b8bc", rough=(0.18, 0.38), metallic=0.0, bump=0.0),
    stone=pbr("f_stone", "stone", "#d9d3ca", rough=(0.45, 0.6), bump=0.02),
)

pieces = {}  # name -> list of objects


def piece(name):
    pieces[name] = []
    return pieces[name]


def add(lst, ob):
    lst.append(ob)
    return ob


def B(lst, w, h, d, m, x=0.0, y=0.0, z=0.0, bevel=0.0, seg=2):
    return add(lst, box("p", w, h, d, M[m], x, y, z, bevel=bevel, segments=seg))


def Cy(lst, r1, r2, h, m, x=0.0, y=0.0, z=0.0, seg=20):
    return add(lst, cylinder("p", r1, r2, h, M[m], x, y, z, seg))


# Double bed 1.6 x 2.0 with headboard, duvet, pillows.
p = piece("bed")
B(p, 1.7, 0.28, 2.08, "oak", 0, 0.2, 0, 0.02)
B(p, 1.6, 0.2, 1.98, "linen", 0, 0.42, 0.02, 0.05, 3)
B(p, 1.62, 0.08, 1.35, "blanket", 0, 0.54, 0.32, 0.04, 3)
for sx in (-0.4, 0.4):
    B(p, 0.62, 0.12, 0.38, "pillow", sx, 0.58, -0.72, 0.05, 3)
B(p, 1.76, 0.95, 0.07, "oak", 0, 0.5, -1.04, 0.015)
for sx in (-1.12, 1.12):
    B(p, 0.45, 0.45, 0.4, "oak", sx, 0.24, -0.82, 0.015)
    Cy(p, 0.08, 0.1, 0.18, "ceramic", sx, 0.55, -0.85)
# Sofa 2.1 x 0.9.
p = piece("sofa")
B(p, 2.1, 0.4, 0.9, "fabric", 0, 0.25, 0, 0.05, 3)
B(p, 2.1, 0.42, 0.2, "fabric", 0, 0.62, -0.35, 0.08, 3)
for sx in (-0.95, 0.95):
    B(p, 0.2, 0.28, 0.9, "fabric", sx, 0.58, 0, 0.08, 3)
for sx in (-0.45, 0.45):
    B(p, 0.84, 0.12, 0.68, "linen", sx, 0.5, 0.08, 0.05, 3)
for sx in (-0.98, 0.98):
    for sz in (-0.38, 0.38):
        Cy(p, 0.02, 0.02, 0.05, "dark", sx, 0.025, sz, 8)
# Coffee table with a rug under the sofa group.
p = piece("coffee")
B(p, 1.0, 0.04, 0.55, "oak", 0, 0.4, 0, 0.01)
B(p, 0.9, 0.03, 0.45, "oak_dark", 0, 0.12, 0, 0.01)
for sx in (-0.45, 0.45):
    for sz in (-0.22, 0.22):
        Cy(p, 0.018, 0.018, 0.38, "oak_dark", sx, 0.19, sz, 8)
B(p, 2.4, 0.01, 1.7, "blanket", 0, 0.005, -0.2)
# Armchair.
p = piece("armchair")
B(p, 0.8, 0.38, 0.8, "linen", 0, 0.25, 0, 0.06, 3)
B(p, 0.8, 0.4, 0.16, "linen", 0, 0.6, -0.32, 0.07, 3)
for sx in (-0.36, 0.36):
    B(p, 0.12, 0.22, 0.8, "linen", sx, 0.52, 0, 0.05, 3)
# Kitchen run: base units with a stone top, sink and hob (length 2.4 m, depth 0.62).
p = piece("kitchen")
B(p, 2.4, 0.84, 0.6, "white", 0, 0.44, 0, 0.01)
B(p, 2.42, 0.04, 0.63, "stone", 0, 0.88, 0.01, 0.005)
B(p, 2.4, 0.08, 0.55, "dark", 0, 0.04, -0.02)
B(p, 0.5, 0.02, 0.38, "steel", -0.55, 0.895, 0.03)
B(p, 0.58, 0.01, 0.5, "dark", 0.55, 0.9, 0.02)
for i in range(4):
    B(p, 0.02, 0.6, 0.01, "oak_dark", -1.2 + 0.6 * (i + 1) - 0.3, 0.5, 0.305)
# Dining table 1.2 x 0.8 with four chairs.
p = piece("dining")
B(p, 1.2, 0.04, 0.8, "oak", 0, 0.74, 0, 0.01)
for sx in (-0.54, 0.54):
    for sz in (-0.34, 0.34):
        Cy(p, 0.025, 0.02, 0.72, "oak_dark", sx, 0.36, sz, 8)
for (cx, cz, rot) in ((-0.3, -0.55, 0), (0.3, -0.55, 0), (-0.3, 0.55, 1), (0.3, 0.55, 1)):
    B(p, 0.42, 0.04, 0.42, "oak", cx, 0.45, cz, 0.01)
    B(p, 0.42, 0.36, 0.03, "oak", cx, 0.65, cz + (-0.2 if rot == 0 else 0.2), 0.01)
    for lx in (-0.18, 0.18):
        for lz in (-0.18, 0.18):
            Cy(p, 0.013, 0.013, 0.44, "oak_dark", cx + lx, 0.22, cz + lz, 6)
Cy(p, 0.06, 0.08, 0.16, "ceramic", 0, 0.84, 0)
# Wardrobe 1.2 x 0.6, 2.0 high.
p = piece("wardrobe")
B(p, 1.2, 2.0, 0.6, "oak", 0, 1.0, 0, 0.01)
B(p, 0.01, 1.9, 0.01, "oak_dark", 0, 1.0, 0.305)
for sx in (-0.06, 0.06):
    B(p, 0.02, 0.3, 0.03, "steel", sx, 1.1, 0.31)
# Bathtub 1.7 x 0.75 with a basin unit.
p = piece("bath")
B(p, 1.7, 0.55, 0.75, "ceramic", 0, 0.275, 0, 0.04, 3)
B(p, 1.5, 0.1, 0.55, "glass", 0, 0.52, 0, 0.03)
p = piece("basin")
B(p, 0.7, 0.5, 0.46, "oak", 0, 0.55, 0, 0.01)
B(p, 0.72, 0.04, 0.48, "ceramic", 0, 0.82, 0, 0.01)
B(p, 0.6, 0.6, 0.02, "glass", 0, 1.4, -0.22)
# WC.
p = piece("wc")
B(p, 0.38, 0.38, 0.52, "ceramic", 0, 0.2, 0.06, 0.08, 3)
B(p, 0.38, 0.38, 0.16, "ceramic", 0, 0.58, -0.2, 0.03)
# A potted plant for the living room.
p = piece("plant")
Cy(p, 0.16, 0.12, 0.38, "stone", 0, 0.19, 0, 24)
import random
random.seed(7)
from common import sphere

for i in range(18):
    a = random.random() * math.tau
    r = 0.05 + random.random() * 0.18
    add(p, sphere("p", 0.09 + random.random() * 0.05, M["leaf"], math.cos(a) * r, 0.55 + random.random() * 0.55, math.sin(a) * r, 1, scale=(1, 0.6, 0.8)))

# ---------------- bake ----------------
names = list(pieces)
# Small bevels on sharp edges, weighted normals on the round pieces (step 1b).
finish_geometry([o for n in names for o in pieces[n]], width=0.004)
tex_summary()
# Lay the pieces out apart so they don't shade each other, one material slot per piece.
for i, n in enumerate(names):
    ob = join(pieces[n], n, loc=True)
    ob.location = V((i % 4) * 3.5, 0, (i // 4) * 3.5)
    pieces[n] = ob

floor = box("floor", 20, 0.02, 20, M["white"], 5, -0.01, 3)
world = bpy.data.worlds.new("w")
sc.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.9, 0.9, 0.9, 1)
sun = link(bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")))
sun.data.energy = 3
sun.rotation_euler = (math.radians(45), 0, math.radians(35))
cam = camera("cam", V(5, 9, 14), V(5, 0, 3), 45)
if "preview" in A:
    preview(cam, os.path.join(SCRATCH, "furniture.jpg"), 900, 560, 16)

if "bake" in A:
    allp = [pieces[n] for n in names]
    whole = join([pieces[n] for n in names], "furniture_all", loc=True)
    unwrap(whole, margin=0.004, angle=60)
    size = 1024
    sc.render.bake.use_pass_direct = False
    sc.render.bake.use_pass_indirect = False
    sc.render.bake.use_pass_color = True
    alb = bake(whole, size, kind="DIFFUSE", samples=1, name="furn_alb")
    ao = denoise(bake(whole, size, kind="AO", samples=48, name="furn_ao"))
    a = np.empty(size * size * 4, np.float32)
    b = np.empty(size * size * 4, np.float32)
    alb.pixels.foreach_get(a)
    ao.pixels.foreach_get(b)
    lin = np.clip(a.reshape(-1, 4)[:, :3] * (0.4 + 0.6 * np.clip(b.reshape(-1, 4)[:, :1], 0, 1)), 0, 1)
    srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1 / 2.4) - 0.055)
    img = bpy.data.images.new("furniture_tex", size, size, alpha=False)
    rgba = np.ones((size * size, 4), np.float32)
    rgba[:, :3] = srgb
    img.pixels.foreach_set(rgba.ravel())
    path = os.path.join(SCRATCH, "furniture_tex.png")
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    m = bpy.data.materials.new("furniture_baked")
    m.use_nodes = True
    pr = m.node_tree.nodes["Principled BSDF"]
    t = m.node_tree.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(path)
    m.node_tree.links.new(t.outputs["Color"], pr.inputs["Base Color"])
    pr.inputs["Roughness"].default_value = 0.8
    # Split the joined mesh back into pieces by position (each piece sits in its own 3.5 m cell).
    bpy.ops.object.select_all(action="DESELECT")
    whole.select_set(True)
    bpy.context.view_layer.objects.active = whole
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.separate(type="LOOSE")
    bpy.ops.object.mode_set(mode="OBJECT")
    parts = [o for o in bpy.context.selected_objects]
    groups = {n: [] for n in names}
    for o in parts:
        c = sum((o.matrix_world @ v.co for v in o.data.vertices), Vector()) / max(1, len(o.data.vertices))
        i = int(round(c.x / 3.5)) + 4 * int(round(-c.y / 3.5))
        groups[names[max(0, min(len(names) - 1, i))]].append(o)
    out = []
    for i, n in enumerate(names):
        ob = join(groups[n], n, loc=True)
        ob.data.materials.clear()
        ob.data.materials.append(m)
        # Origin back to the piece's own footprint centre.
        off = V((i % 4) * 3.5, 0, (i // 4) * 3.5)
        ob.data.transform(__import__("mathutils").Matrix.Translation(-off))
        ob.location = (0, 0, 0)
        out.append(ob)
    export_glb(out, os.path.join(OUT, "furniture.glb"))
