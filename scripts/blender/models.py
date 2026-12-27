"""The three project models for assistant G (Blender version), in the white architectural-model look
with ambient occlusion baked into their colour texture. The browser lights them with the live sun.

blender.sh -b --factory-startup --python scripts/blender/models.py -- [green-yard] [vasilisko] [varketili] [preview] [bake]

Each model is authored in real metres in G's model frame (scene.ts buildModels: the group is scaled
by MODEL_SCALE and set on its table), so the browser places it exactly like the drawn one. The SEU
Varketili blocks stay generated from the plan data in the browser; only their site comes from here
(the blocks are present as hidden stand-ins during the bake so the ground gets their contact shade).
"""
import math
import os
import random
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import (OUT, SCRATCH, V, args, bake, box, camera, cylinder, denoise, export_glb, join,
                    link, mat, preview, reset, sphere, unwrap)

A = args()
STOREY = 3.3
BLOCK_L, BLOCK_D = 35.0, 18.0
BLOCKS = [("v2", 20, -56, -36), ("v3", 10, -8, -40), ("v6", 16, 40, -36), ("v9", 14, 86, -4), ("v7", 11, -56, 28), ("v4", 12, -8, 32), ("v8", 12, 40, 28)]
SITE_C = (15.0, -4.0)


def materials():
    return dict(
        white=mat("white", "#f4f1eb", 0.85),
        slab=mat("slab", "#fbf9f5", 0.8),
        base=mat("base", "#e9e5de", 0.9),
        edge=mat("edge", "#5b4a3c", 0.6),
        glass=mat("glass", "#7d8a94", 0.3),
        frame=mat("frame", "#d9d5ce", 0.7),
        lawn=mat("lawn", "#bccab6", 0.95),
        path=mat("path", "#f1ede6", 0.95),
        road=mat("road", "#cbc7c0", 0.95),
        tree=mat("tree", "#a9bda6", 0.9),
        tree2=mat("tree2", "#98b195", 0.9),
        trunk=mat("trunk", "#a58a6d", 0.9),
        wood=mat("bench", "#b88c5e", 0.7),
        lamp=mat("lamp_head", "#f4efe6", 0.5),
        water=mat("water", "#a8c3cc", 0.2),
    )


def plate(M, w, d, cx=0.0, cz=0.0, coll=None):
    """Model base: a pale board with a thin dark edge, 1.2 m (model metres) thick."""
    box("plate", w, 1.2, d, M["base"], cx, 0.6, cz, coll)
    for s in (-1, 1):
        box("edge", w + 0.6, 1.2, 0.3, M["edge"], cx, 0.6, cz + s * (d / 2 + 0.15), coll)
        box("edge", 0.3, 1.2, d, M["edge"], cx + s * (w / 2 + 0.15), 0.6, cz, coll)


def tree(M, x, z, s=3.0, coll=None, y0=1.2):
    s = s * (0.8 + ((abs(x) * 13 + abs(z) * 7) % 5) / 10)
    cylinder("trunk", 0.22, 0.3, s, M["trunk"], x, y0 + s / 2, z, 8, coll)
    sphere("crown", s * 0.72, M["tree"] if int(abs(x + z)) % 2 else M["tree2"], x, y0 + s * 1.2, z, 2, coll, scale=(1, 0.92, 1))


lamp_heads = []


def lamp(M, x, z, coll=None, y0=1.2):
    cylinder("post", 0.12, 0.16, 5, M["road"], x, y0 + 2.5, z, 8, coll)
    h = sphere("lamp", 0.55, M["lamp"], x, y0 + 5.2, z, 2, coll)
    lamp_heads.append(h)


def bench(M, x, z, rot=False, coll=None, y0=1.5):
    w, d = (0.8, 2.4) if rot else (2.4, 0.8)
    box("bench", w, 0.45, d, M["wood"], x, y0 + 0.25, z, coll)


def tower(M, x, z, w, d, floors, y0=1.2, coll=None, balconies=True, crown=True):
    """A residential tower: white floor slabs, recessed dark glazing behind slim vertical fins,
    corner balconies on every floor and a parapet with a plant room on top."""
    h = floors * STOREY
    # Recessed glass volume.
    box("glazing", w - 1.0, h, d - 1.0, M["glass"], x, y0 + h / 2, z, coll)
    # Floor slabs (projecting bands).
    for f in range(floors + 1):
        box("slab", w + 0.3, 0.38, d + 0.3, M["slab"], x, y0 + f * STOREY + 0.19, z, coll)
    # Vertical fins all round, full height.
    n_w, n_d = max(3, int(w / 2.4)), max(3, int(d / 2.4))
    for i in range(n_w + 1):
        fx = x - w / 2 + i * (w / n_w)
        for s in (-1, 1):
            box("fin", 0.28, h, 0.55, M["white"], fx, y0 + h / 2, z + s * (d / 2 - 0.15), coll)
    for i in range(1, n_d):
        fz = z - d / 2 + i * (d / n_d)
        for s in (-1, 1):
            box("fin", 0.55, h, 0.28, M["white"], x + s * (w / 2 - 0.15), y0 + h / 2, fz, coll)
    # Solid corners (structure) reading as white piers.
    for sx in (-1, 1):
        for sz in (-1, 1):
            box("pier", 1.4, h, 1.4, M["white"], x + sx * (w / 2 - 0.7), y0 + h / 2, z + sz * (d / 2 - 0.7), coll)
    # Balconies on the south face (towards the viewer), alternating per floor.
    if balconies:
        for f in range(1, floors):
            for k in range(2):
                bx = x - w / 4 + k * (w / 2) + (1.2 if f % 2 else -1.2)
                box("balcony", w / 3.2, 0.3, 1.6, M["slab"], bx, y0 + f * STOREY + 0.15, z + d / 2 + 0.95, coll)
                box("rail", w / 3.2, 1.0, 0.12, M["frame"], bx, y0 + f * STOREY + 0.8, z + d / 2 + 1.7, coll)
    # Parapet and the plant room.
    box("parapet", w + 0.3, 1.1, d + 0.3, M["white"], x, y0 + h + 0.55, z, coll)
    if crown:
        box("plant_room", w * 0.45, 2.8, d * 0.4, M["white"], x, y0 + h + 1.4, z - d * 0.1, coll)
    return h


def podium(M, x, z, w, d, floors, y0=1.2, coll=None):
    h = floors * STOREY
    box("podium_glass", w - 0.6, h, d - 0.6, M["glass"], x, y0 + h / 2, z, coll)
    for f in range(floors + 1):
        box("podium_slab", w + 0.2, 0.45, d + 0.2, M["slab"], x, y0 + f * STOREY + 0.22, z, coll)
    n = int(w / 4)
    for i in range(n + 1):
        box("podium_fin", 0.4, h, 0.4, M["white"], x - w / 2 + i * (w / n), y0 + h / 2, z + d / 2 - 0.1, coll)
    # Green roof.
    box("podium_roof", w - 2, 0.3, d - 2, M["lawn"], x, y0 + h + 0.55, z, coll)


# ---------------- the models ----------------

def green_yard(M, C):
    """SEU Green Yard: two 19-storey towers on a two-storey podium around a planted courtyard."""
    plate(M, 108, 86, coll=C)
    box("court", 70, 0.3, 26, M["lawn"], 0, 1.35, 12, C)
    box("road", 104, 0.25, 10, M["road"], 0, 1.33, 37, C)
    box("walk", 70, 0.32, 3, M["path"], 0, 1.36, 0.5, C)
    for px in (-24, 0, 24):
        box("walk", 3, 0.32, 26, M["path"], px, 1.36, 12, C)
    box("pond", 12, 0.34, 6, M["water"], 12, 1.37, 18, C)
    tower(M, -20, -12, 24, 22, 19, 1.2, C)
    tower(M, 18, -10, 24, 22, 19, 1.2, C)
    podium(M, 0, -16, 66, 12, 2, 1.2, C)
    for (tx, tz) in ((-30, 14), (-18, 20), (-6, 8), (8, 22), (22, 10), (32, 20), (-40, 30), (40, 30), (-12, 24), (30, 4), (-34, 4)):
        tree(M, tx, tz, 3.0, C)
    for bx in (-12, 12):
        bench(M, bx, 3.0, False, C)
    for lx in (-36, -12, 12, 36):
        lamp(M, lx, 31, C)


def vasilisko(M, C):
    """SEU Vasilisko: two 12-storey slabs in an L around a garden."""
    plate(M, 104, 84, coll=C)
    box("garden", 40, 0.3, 30, M["lawn"], 10, 1.35, -2, C)
    box("road", 100, 0.25, 9, M["road"], 0, 1.33, 35.5, C)
    box("walk", 3, 0.32, 30, M["path"], 4, 1.36, -2, C)
    box("walk", 40, 0.32, 3, M["path"], 10, 1.36, 8, C)
    box("parking", 26, 0.28, 14, M["road"], -30, 1.34, 18, C)
    for i in range(7):
        box("bay", 0.25, 0.3, 5, M["path"], -42 + i * 4, 1.36, 15.5, C)
    tower(M, -16, -20, 52, 16, 12, 1.2, C)
    tower(M, 30, 4, 16, 40, 12, 1.2, C)
    for (tx, tz) in ((-30, 6), (-14, 12), (2, 2), (8, 16), (-36, 28), (16, 24), (-2, 26), (20, -12)):
        tree(M, tx, tz, 3.0, C)
    bench(M, 10, 10.5, False, C)
    for lx in (-34, -10, 14, 38):
        lamp(M, lx, 31, C)


def varketili(M, C, proxies):
    """The SEU Varketili site (blocks come from the plan data in the browser)."""
    sx, sz = SITE_C
    # The browser shifts the site by -SITE_C inside the model group; author in site coordinates
    # and shift here so the glb drops straight into the model group.
    ox, oz = -sx, -sz

    def P(x, z):
        return x + ox, z + oz

    cx, cz = P(sx, sz)
    plate(M, 196, 116, cx, cz, C)
    for (x, z, w, d, m, y) in (
        (sx, 51, 190, 10, "road", 1.33), (-80, sz, 10, 100, "road", 1.33),
        (-8, -4, 70, 30, "lawn", 1.35), (44, -4, 36, 26, "lawn", 1.35),
        (6, -4, 120, 3, "path", 1.37), (20, -4, 3, 40, "path", 1.37),
        (64, 12, 14, 10, "path", 1.36),
    ):
        px, pz = P(x, z)
        box(m, w, 0.3 if m != "road" else 0.25, d, M[m], px, y, pz, C)
    # A playground and a few benches in the courtyard.
    px, pz = P(-24, -12)
    box("play", 10, 0.32, 8, M["path"], px, 1.37, pz, C)
    for i in range(3):
        cylinder("play_post", 0.2, 0.2, 2.4, M["wood"], px - 3 + i * 3, 2.6, pz, 8, C)
    box("play_beam", 7, 0.3, 0.3, M["wood"], px, 3.8, pz, C)
    for (bx, bz) in ((-2, -6.5), (14, -6.5), (30, -6.5)):
        x, z = P(bx, bz)
        bench(M, x, z, False, C)
    for (tx, tz) in ((-36, -8), (-24, 2), (-12, -12), (0, 4), (10, -10), (30, 2), (52, -12), (58, 4), (-66, 50), (-40, 50), (-14, 46), (12, 46), (38, 46), (64, 46), (92, 30), (100, -30), (66, -20), (-30, -18)):
        x, z = P(tx, tz)
        tree(M, x, z, 3.0, C)
    for lx in (-70, -44, -18, 8, 34, 60, 86):
        x, z = P(lx, 46)
        lamp(M, x, z, C)
    for lz in (-40, -14, 12):
        x, z = P(-74, lz)
        lamp(M, x, z, C)
    # Stand-ins for the blocks (bake only).
    for (bid, floors, bx, bz) in BLOCKS:
        x, z = P(bx, bz)
        proxies.append(box("proxy_" + bid, BLOCK_L, floors * STOREY, BLOCK_D, M["white"], x, 1.2 + floors * STOREY / 2, z))


# ---------------- build, preview, bake, export ----------------

BUILD = {"green-yard": green_yard, "vasilisko": vasilisko, "varketili": varketili}
which = [k for k in BUILD if k in A] or list(BUILD)

for key in which:
    sc = reset()
    lamp_heads.clear()
    M = materials()
    C = bpy.data.collections.new(key)
    sc.collection.children.link(C)
    proxies = []
    if key == "varketili":
        varketili(M, C, proxies)
    else:
        BUILD[key](M, C)
    # Light for previews (the browser has its own sun).
    world = bpy.data.worlds.new("w")
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.8, 0.84, 0.9, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.8
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    link(sun)
    sun.data.energy = 3.5
    sun.data.angle = math.radians(3)
    d = Vector((-0.45, 0.55, 0.7)).normalized()
    sun.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    span = 230 if key == "varketili" else 140
    cam = camera("cam", V(span * 0.15, span * 0.55, span * 0.75), V(0, 12, 0), 40)
    if "preview" in A:
        preview(cam, os.path.join(SCRATCH, f"model_{key}.jpg"), 800, 520, 24)
    if "bake" in A:
        lamp_set = set(h.name for h in lamp_heads)
        body_objs = [o for o in C.objects if o.name not in lamp_set]
        lamps = [o for o in C.objects if o.name in lamp_set]
        body = join(body_objs, f"{key}_body")
        unwrap(body, margin=0.002, angle=60)
        size = 2048
        # Albedo and ambient occlusion, multiplied into one colour texture.
        sc.render.bake.use_pass_direct = False
        sc.render.bake.use_pass_indirect = False
        sc.render.bake.use_pass_color = True
        alb = bake(body, size, kind="DIFFUSE", samples=1, name=f"{key}_alb")
        sc.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
        ao = bake(body, size, kind="AO", samples=48, name=f"{key}_ao")
        ao = denoise(ao)
        import numpy as np
        a = np.empty(size * size * 4, np.float32)
        b = np.empty(size * size * 4, np.float32)
        alb.pixels.foreach_get(a)
        ao.pixels.foreach_get(b)
        a = a.reshape(-1, 4)
        b = b.reshape(-1, 4)
        occ = 0.35 + 0.65 * np.clip(b[:, :1], 0, 1) ** 0.8
        lin = np.clip(a[:, :3] * occ, 0, 1)
        srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1 / 2.4) - 0.055)
        img = bpy.data.images.new(f"{key}_tex", size, size, alpha=False)
        rgba = np.ones((size * size, 4), np.float32)
        rgba[:, :3] = srgb
        img.colorspace_settings.name = "sRGB"
        img.pixels.foreach_set(rgba.ravel())
        path = os.path.join(SCRATCH, f"{key}_tex.png")
        img.filepath_raw = path
        img.file_format = "PNG"
        img.save()
        tex_img = bpy.data.images.load(path)
        m = bpy.data.materials.new(f"{key}_baked")
        m.use_nodes = True
        p = m.node_tree.nodes["Principled BSDF"]
        t = m.node_tree.nodes.new("ShaderNodeTexImage")
        t.image = tex_img
        m.node_tree.links.new(t.outputs["Color"], p.inputs["Base Color"])
        p.inputs["Roughness"].default_value = 0.85
        body.data.materials.clear()
        body.data.materials.append(m)
        for pr in proxies:
            bpy.data.objects.remove(pr)
        out = [body]
        if lamps:
            lj = join(lamps, f"{key}_lamps")
            lj.data.materials.clear()
            lj.data.materials.append(M["lamp"])
            out.append(lj)
        export_glb(out, os.path.join(OUT, f"{key}.glb"))
        print("BAKED", key, flush=True)
