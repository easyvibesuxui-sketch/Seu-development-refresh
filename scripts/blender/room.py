"""The SEU showroom for assistant G (Blender version): the room by day with its light baked in.

blender.sh -b --factory-startup --python scripts/blender/room.py -- [preview] [bake]
Positions follow G's scene.ts (three.js metres), so the browser keeps its camera, Mariam's spots
and the model tables exactly where they were.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import (OUT, SCRATCH, V, args, bake, box, camera, cylinder, denoise, export_glb, hex_rgba, join,
                    link, mat, preview, reset, save_display, sphere, unlit_with, unwrap)

A = args()
sc = reset()

H = 4.2  # ceiling height
WZ = -5.2  # back wall
FZ = 7.0  # front wall with the glass door
WINS = [-5.4, -2.0, 2.0, 5.4]
WW = 2.3
SILL, HEAD = 0.45, H - 0.5
TABLE_H = 0.78
TABLES = [(-2.35, -1.2, 1.15, 0.95), (0.0, -1.45, 1.75, 1.2), (2.35, -1.2, 1.15, 0.95)]

coll = {k: bpy.data.collections.new(k) for k in ("floor", "shell", "furniture", "outside", "live")}
for c in coll.values():
    sc.collection.children.link(c)

# ---------------- materials ----------------
wall = mat("wall", "#f3efe8", 0.92)
ceil_m = mat("ceiling", "#f1efea", 0.95)
frame = mat("frame", "#3e4246", 0.45)
oak = mat("oak", "#b98d5f", 0.55)
oak_dark = mat("oak_dark", "#8c6844", 0.6)
plinth = mat("plinth", "#f4f1ec", 0.75)
stone = mat("stone", "#e6e0d6", 0.85)
fabric = mat("fabric", "#9aa79b", 0.95)
fabric2 = mat("fabric2", "#d9cfc0", 0.95)
rug_m = mat("rug", "#cfc6b7", 1.0)
leaf = mat("leaf", "#7f9a7c", 0.8)
leaf2 = mat("leaf2", "#6c8a6c", 0.8)
pot_m = mat("pot", "#d8d0c4", 0.85)
light_m = mat("light", "#ffffff", 0.5, emit="#fff7ea", emit_strength=9.0)
skirt = mat("skirting", "#e7e2da", 0.8)
metal = mat("metal", "#2f3236", 0.35, metallic=0.6)
paving = mat("paving", "#cfc9bf", 0.95)


def floor_material():
    """Large pale stone tiles (60 x 120 cm) with fine joints, a little variation per tile."""
    m = bpy.data.materials.new("floor_tiles")
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    p.inputs["Roughness"].default_value = 0.55
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1 / 1.2, 1 / 0.6, 1)
    br = nt.nodes.new("ShaderNodeTexBrick")
    br.offset = 0.5
    br.inputs["Scale"].default_value = 1.0
    br.inputs["Mortar Size"].default_value = 0.004
    br.inputs["Mortar Smooth"].default_value = 0.3
    br.inputs["Brick Width"].default_value = 1.0
    br.inputs["Row Height"].default_value = 1.0
    br.inputs["Color1"].default_value = (0.60, 0.56, 0.50, 1)
    br.inputs["Color2"].default_value = (0.565, 0.53, 0.475, 1)
    br.inputs["Mortar"].default_value = (0.42, 0.40, 0.37, 1)
    nz = nt.nodes.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value = 3.0
    nz.inputs["Detail"].default_value = 6.0
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 0.12
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], br.inputs["Vector"])
    nt.links.new(tc.outputs["Object"], nz.inputs["Vector"])
    nt.links.new(br.outputs["Color"], mix.inputs["A"])
    nt.links.new(nz.outputs["Color"], mix.inputs["B"])
    nt.links.new(mix.outputs["Result"], p.inputs["Base Color"])
    return m


# Real surfaces (AIL-342): CC0 scans from Poly Haven (polyhaven.com, CC0), box-projected in object space
# so the bake atlas UVs don't matter. Downloads live in PH (fetch: api.polyhaven.com/files/<asset>, 2k jpg).
PH = os.environ.get("PH_TEX", os.path.expanduser("~/.hermes/profiles/ceo/cache/scratch/ail342/ph"))


def scanned(name, asset, tile, tint="#ffffff", value=1.0, sat=1.0, normal=0.5, rough_mul=1.0):
    """Principled material from a scanned texture set (diff, nor_gl, rough), tile = metres per repeat."""
    if not os.path.exists(os.path.join(PH, f"{asset}_diff_2k.jpg")):
        return None
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1 / tile, 1 / tile, 1 / tile)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    def tex(kind, cs):
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(os.path.join(PH, f"{asset}_{kind}_2k.jpg"), check_existing=True)
        t.image.colorspace_settings.name = cs
        t.projection = "BOX"
        t.projection_blend = 0.15
        nt.links.new(mp.outputs["Vector"], t.inputs["Vector"])
        return t

    d = tex("diff", "sRGB")
    hsv = nt.nodes.new("ShaderNodeHueSaturation")
    hsv.inputs["Saturation"].default_value = sat
    hsv.inputs["Value"].default_value = value
    nt.links.new(d.outputs["Color"], hsv.inputs["Color"])
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 1.0
    nt.links.new(hsv.outputs["Color"], mix.inputs["A"])
    mix.inputs["B"].default_value = hex_rgba(tint)
    nt.links.new(mix.outputs["Result"], p.inputs["Base Color"])
    r = tex("rough", "Non-Color")
    rm = nt.nodes.new("ShaderNodeMath")
    rm.operation = "MULTIPLY"
    rm.inputs[1].default_value = rough_mul
    nt.links.new(r.outputs["Color"], rm.inputs[0])
    nt.links.new(rm.outputs["Value"], p.inputs["Roughness"])
    n = tex("nor_gl", "Non-Color")
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = normal
    nt.links.new(n.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], p.inputs["Normal"])
    return m


# Light oak planks like the Kling showroom; plaster with a soft hand-trowelled texture; oak veneer.
tiles = scanned("floor_oak", "wood_floor", 1.7, tint="#fff6ea", value=1.8, sat=0.72, normal=0.35) or floor_material()
wall = scanned("wall_plaster", "painted_plaster_wall", 2.4, tint="#fbf6ef", value=1.75, sat=0.1, normal=0.4) or wall
oak = scanned("oak_veneer", "oak_veneer_01", 0.9, tint="#ffffff", value=1.1, sat=0.95, normal=0.3) or oak

# ---------------- floor ----------------
def plane(name, w, d, material, x, y, z, c):
    import bmesh
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5)
    bmesh.ops.scale(bm, vec=Vector((w, d, 1)), verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(material)
    c.objects.link(ob)
    ob.location = V(x, y, z)
    return ob


# Only the top faces: the bake atlas is spent on what the visitor can see.
plane("floor", 18.0, FZ - WZ + 0.3, tiles, 0, 0, (FZ + WZ) / 2, coll["floor"])
plane("pavement", 24.0, 7.0, paving, 0, -0.02, FZ + 3.65, coll["floor"])

# ---------------- shell ----------------
S = coll["shell"]
x = -9.0
for c in WINS:
    w = c - WW / 2 - x
    box("wall_back", w, H, 0.3, wall, x + w / 2, H / 2, WZ, S)
    box("sill", WW, SILL, 0.3, wall, c, SILL / 2, WZ, S)
    box("lintel", WW, H - HEAD, 0.3, wall, c, HEAD + (H - HEAD) / 2, WZ, S)
    # Slim dark frame and one mullion.
    box("win_f_l", 0.06, HEAD - SILL, 0.12, frame, c - WW / 2 + 0.03, (SILL + HEAD) / 2, WZ + 0.1, S)
    box("win_f_r", 0.06, HEAD - SILL, 0.12, frame, c + WW / 2 - 0.03, (SILL + HEAD) / 2, WZ + 0.1, S)
    box("win_f_b", WW, 0.06, 0.12, frame, c, SILL + 0.03, WZ + 0.1, S)
    box("win_f_t", WW, 0.06, 0.12, frame, c, HEAD - 0.03, WZ + 0.1, S)
    box("win_mull", 0.05, HEAD - SILL, 0.1, frame, c, (SILL + HEAD) / 2, WZ + 0.1, S)
    box("win_trans", WW, 0.04, 0.1, frame, c, 2.6, WZ + 0.1, S)
    # Deep stone sill inside.
    box("win_board", WW + 0.1, 0.04, 0.32, stone, c, SILL + 0.02, WZ + 0.26, S)
    x = c + WW / 2
box("wall_back", 9 - x, H, 0.3, wall, x + (9 - x) / 2, H / 2, WZ, S)
box("wall_left", 0.3, H, FZ - WZ + 0.3, wall, -9.15, H / 2, (FZ + WZ) / 2, S)
box("wall_right", 0.3, H, FZ - WZ + 0.3, wall, 9.15, H / 2, (FZ + WZ) / 2, S)
box("ceiling", 18.6, 0.2, FZ - WZ + 0.6, ceil_m, 0, H + 0.1, (FZ + WZ) / 2, S)
# Recessed linear lights.
for lx in (-4.5, 0.0, 4.5):
    for lz in (-2.6, 0.6, 3.8):
        box("light", 2.2, 0.03, 0.18, light_m, lx, H - 0.01, lz, S)
# Front wall with the door opening.
box("wall_front_l", 7.8, H, 0.3, wall, -5.1, H / 2, FZ, S)
box("wall_front_r", 7.8, H, 0.3, wall, 5.1, H / 2, FZ, S)
box("wall_front_top", 2.4, H - 2.6, 0.3, wall, 0, 2.6 + (H - 2.6) / 2, FZ, S)
for s in (-1, 1):
    box("door_jamb", 0.08, 2.6, 0.34, frame, s * 1.2, 1.3, FZ, S)
box("door_head", 2.48, 0.08, 0.34, frame, 0, 2.6, FZ, S)
# Skirting all round.
box("skirt_back", 18, 0.08, 0.02, skirt, 0, 0.04, WZ + 0.16, S)
box("skirt_l", 0.02, 0.08, FZ - WZ, skirt, -8.99, 0.04, (FZ + WZ) / 2, S)
box("skirt_r", 0.02, 0.08, FZ - WZ, skirt, 8.99, 0.04, (FZ + WZ) / 2, S)
# Oak slat wall behind the reception (left of the first window).
for i in range(22):
    sx = -8.95 + 0.11 + i * 0.105
    if sx > -6.65:
        break
    box("slat", 0.05, H - 0.3, 0.04, oak, sx, (H - 0.3) / 2 + 0.15, WZ + 0.2, S)

# ---------------- furniture ----------------
F = coll["furniture"]
# Model tables: white plinths with an oak top whose surface is exactly at TABLE_H.
for (tx, tz, tw, td) in TABLES:
    box("table_top", tw, 0.05, td, oak, tx, TABLE_H - 0.025, tz, F, bevel=0.008)
    box("table_body", tw - 0.08, TABLE_H - 0.13, td - 0.08, plinth, tx, 0.08 + (TABLE_H - 0.13) / 2, tz, F, bevel=0.01)
    box("table_toe", tw - 0.2, 0.08, td - 0.2, oak_dark, tx, 0.04, tz, F)
# Reception desk (curved front made of a few slabs) with an oak top.
box("desk_body", 2.3, 1.02, 0.7, plinth, -6.3, 0.51, -3.6, F, bevel=0.03)
box("desk_top", 2.45, 0.05, 0.82, oak, -6.3, 1.065, -3.6, F, bevel=0.01)
box("desk_low", 1.6, 0.04, 0.5, stone, -6.3, 0.74, -3.95, F)
box("desk_toe", 2.1, 0.06, 0.5, oak_dark, -6.3, 0.03, -3.6, F)
# Plants in stone pots: by the right window and between the windows.
import random
random.seed(4)


def plant(px, pz, h=1.9, n=70, r=0.27):
    """A small olive-like tree: trunk, a few branches and a loose crown of leaf clusters."""
    cylinder("pot", r, r * 0.78, 0.55, pot_m, px, 0.275, pz, 32, F)
    cylinder("soil", r - 0.02, r - 0.02, 0.02, oak_dark, px, 0.54, pz, 24, F)
    cylinder("stem", 0.018, 0.028, h - 0.75, oak_dark, px, 0.55 + (h - 0.75) / 2, pz, 8, F)
    cy = h - 0.45  # crown centre
    for i in range(n):
        u, v = random.random(), random.random()
        a = u * math.tau
        el = math.acos(2 * v - 1)
        rad = 0.42 * (0.55 + 0.45 * random.random())
        lx = px + math.cos(a) * math.sin(el) * rad
        lz = pz + math.sin(a) * math.sin(el) * rad
        ly = cy + math.cos(el) * rad * 0.75
        sphere("leaf", 0.07 + random.random() * 0.05, leaf if i % 3 else leaf2, lx, ly, lz, 1, F, scale=(1.0, 0.55, 0.8))


plant(7.6, -4.3)
plant(-3.7, -4.6, 1.7, 60, 0.22)
plant(3.7, -4.6, 1.7, 60, 0.22)
# Low oak sideboard with two ceramic vases on the wall between the middle windows.
box("sideboard", 1.5, 0.5, 0.42, oak, 0, 0.29, WZ + 0.38, F, bevel=0.01)
box("sideboard_plinth", 1.4, 0.04, 0.36, oak_dark, 0, 0.02, WZ + 0.38, F)
cylinder("vase", 0.07, 0.1, 0.34, pot_m, -0.35, 0.71, WZ + 0.38, 32, F)
cylinder("vase2", 0.05, 0.08, 0.22, mat("vase2", "#8f9b8e", 0.6), -0.12, 0.65, WZ + 0.4, 32, F)
sphere("bowl", 0.11, stone, 0.38, 0.6, WZ + 0.38, 2, F, scale=(1, 0.45, 1))
# Lounge on the right: sofa, rug, low table.
box("rug", 3.2, 0.012, 2.2, rug_m, 6.4, 0.006, 2.4, F)
box("sofa_base", 2.3, 0.42, 0.9, fabric, 6.4, 0.21 + 0.05, 3.55, F, bevel=0.05, segments=3)
box("sofa_back", 2.3, 0.45, 0.22, fabric, 6.4, 0.65, 3.92, F, bevel=0.08, segments=3)
for s in (-1, 1):
    box("sofa_arm", 0.22, 0.32, 0.9, fabric, 6.4 + s * 1.12, 0.6, 3.55, F, bevel=0.08, segments=3)
for s in (-1, 1):
    box("sofa_cushion", 0.9, 0.12, 0.7, fabric2, 6.4 + s * 0.47, 0.53, 3.45, F, bevel=0.05, segments=3)
for lx in (5.3, 7.5):
    cylinder("sofa_leg", 0.02, 0.02, 0.05, metal, lx, 0.025, 3.55, 8, F)
cylinder("coffee_top", 0.45, 0.45, 0.04, oak, 6.4, 0.4, 2.3, 48, F)
cylinder("coffee_leg", 0.05, 0.05, 0.38, metal, 6.4, 0.19, 2.3, 16, F)
cylinder("coffee_base", 0.25, 0.25, 0.02, metal, 6.4, 0.01, 2.3, 32, F)
# Two lounge chairs on the left front for waiting visitors.
for cx in (-6.9, -5.6):
    box("chair_seat", 0.7, 0.14, 0.7, fabric2, cx, 0.42, 2.9, F, bevel=0.05, segments=3)
    box("chair_back", 0.7, 0.5, 0.12, fabric2, cx, 0.72, 3.22, F, bevel=0.05, segments=3)
    for (lx, lz) in ((-0.3, -0.3), (0.3, -0.3), (-0.3, 0.3), (0.3, 0.3)):
        cylinder("chair_leg", 0.015, 0.015, 0.36, oak_dark, cx + lx, 0.18, 2.9 + lz, 8, F)
cylinder("side_table", 0.25, 0.25, 0.03, oak, -6.25, 0.5, 2.6, 32, F)
cylinder("side_leg", 0.03, 0.03, 0.5, metal, -6.25, 0.25, 2.6, 12, F)

# ---------------- outside ----------------
O = coll["outside"]
sky_m = mat("sky", "#dfeaf3", 1.0, emit="#e4eef6", emit_strength=1.0)
city = mat("city", "#d5dbe0", 1.0)
city2 = mat("city2", "#c9d0d6", 1.0)
hills = mat("hills", "#b9c4bd", 1.0)
sk = box("sky", 90, 34, 0.2, sky_m, 0, 10, -48, O)
box("hills", 90, 9, 0.2, hills, 0, -1, -46, O)
for i in range(32):
    h = 4 + ((i * 37) % 13)
    box("city", 3 + (i % 3) * 1.4, h, 3, city if i % 2 else city2, -48 + i * 3.1, h / 2 - 4, -32 - (i % 5) * 3, O)
box("street", 120, 0.1, 30, paving, 0, -4.05, -25, O)

# Doors stay live (they slide open in the intro): exported plain, glass is set in the browser.
door_m = mat("door_glass", "#cfe0e8", 0.05)
for s, nm in ((-1, "door_l"), (1, "door_r")):
    d = box(nm, 1.18, 2.55, 0.05, door_m, s * 0.6, 1.3, FZ, coll["live"])
    box(nm + "_rail", 1.18, 0.06, 0.07, frame, s * 0.6, 2.55, FZ, coll["live"]).parent = None

# ---------------- light ----------------
world = bpy.data.worlds.new("sky")
sc.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.62, 0.74, 0.92, 1)
bg.inputs["Strength"].default_value = 1.0
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
link(sun)
sun.data.energy = 6.5
sun.data.angle = math.radians(2.5)
sun.data.color = (1.0, 0.95, 0.88)
# From behind the back wall, upper left: window patches fall on the floor towards the tables.
az, alt = math.radians(-28), math.radians(38)
d = Vector((math.sin(az) * math.cos(alt), math.cos(az) * math.cos(alt), math.sin(alt)))  # to the sun, Blender axes
sun.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
# Soft fill from the window wall (sky light through the glass).
for c in WINS:
    a = bpy.data.objects.new("win_light", bpy.data.lights.new("win_light", "AREA"))
    a.data.shape = "RECTANGLE"
    a.data.size, a.data.size_y = WW, HEAD - SILL
    a.data.energy = 90
    a.data.color = (0.9, 0.95, 1.0)
    a.location = V(c, (SILL + HEAD) / 2, WZ + 0.05)
    a.rotation_euler = Vector((0, -1, 0)).to_track_quat("-Z", "Z").to_euler()
    link(a)
sc.cycles.max_bounces = 6
sc.cycles.diffuse_bounces = 4

cam_room = camera("cam_room", V(0, 0.85 + math.sin(0.22) * 6.5, -1.2 + math.cos(0.22) * 6.5), V(0, 0.85, -1.2), 50)
cam_door = camera("cam_door", V(0, 1.6, 10.2), V(0, 1.5, 0), 50)
cam_wide = camera("cam_wide", V(6.5, 3.2, 6.2), V(-1.5, 0.6, -2.5), 62)

if "preview" in A:
    preview(cam_room, os.path.join(SCRATCH, "room_cam_room.jpg"), 800, 500, 24)
    preview(cam_wide, os.path.join(SCRATCH, "room_cam_wide.jpg"), 800, 500, 24)

def cull(ob, name):
    """Drop faces nobody sees (outer faces of the back and side walls, the top of the ceiling,
    undersides resting on the floor) so the bake texture goes to visible surfaces."""
    import bmesh
    if name == "outside":
        return
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    mw = ob.matrix_world
    gone = []
    for f in bm.faces:
        c = mw @ f.calc_center_median()
        n = (mw.to_3x3() @ f.normal).normalized()
        x3, y3, z3 = c.x, c.z, -c.y
        if n.z < -0.9 and y3 < 0.02:
            gone.append(f)
        elif name == "shell" and (abs(x3) > 9.2 or z3 < WZ - 0.1 or y3 > H + 0.15):
            gone.append(f)
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bm.to_mesh(ob.data)
    bm.free()


if "bake" in A:
    big = int(os.environ.get("ROOM_BAKE_BIG", "4096"))  # 2048 bakes ~4x faster on the 4-CPU server
    groups = [("floor", big, 64), ("shell", big, 40), ("furniture", 2048, 64), ("outside", 512, 12)]
    only = [g for g in groups if g[0] in A] or groups
    obs, paths = {}, {}
    for name, size, samples in only:
        ob = join(list(coll[name].objects), f"room_{name}")
        cull(ob, name)
        unwrap(ob, margin=0.003 if name != "outside" else 0.01)
        obs[name] = ob
    # Bake every group with the original materials in place, then swap them for the bakes.
    for name, size, samples in only:
        img = bake(obs[name], size, samples=samples, name=f"room_{name}")
        img = denoise(img)
        paths[name] = os.path.join(SCRATCH, f"room_{name}.webp")
        save_display(img, paths[name], exposure=-0.2)
        print("BAKED", name, flush=True)
    for name, _, _ in only:
        unlit_with(obs[name], paths[name], f"baked_{name}")
    keep = list(obs.values()) + list(coll["live"].objects)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCRATCH, "room_baked.blend"))
    export_glb(keep, os.path.join(OUT, "room.glb"))
