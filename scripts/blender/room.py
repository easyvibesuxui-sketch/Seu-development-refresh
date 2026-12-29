"""The SEU showroom for assistant G (Blender version): the room by day with its light baked in.

blender.sh -b --factory-startup --python scripts/blender/room.py -- [preview] [bake]
Positions follow G's scene.ts (three.js metres), so the browser keeps its camera, Mariam's spots
and the model tables exactly where they were.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import (OUT, SCRATCH, V, args, bake, box, camera, cylinder, denoise, export_glb, finish_geometry, glass,
                    join, link, mat, pbr, preview, reset, save_display, sphere, tex_summary, unlit_with, unwrap)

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

coll = {k: bpy.data.collections.new(k) for k in ("floor", "shell", "furniture", "live", "glass", "plants")}
FIX3 = os.environ.get("ROOM_FIX3", os.path.expanduser("~/.hermes/profiles/ceo/cache/scratch/ail342/fix3"))
for c in coll.values():
    sc.collection.children.link(c)

# ---------------- materials ----------------
# Step 1b (AIL-342): PBR image sets first (TEXTURE_ROOT, else the CC0 Poly Haven scans), procedural
# nodes for anything missing. Roughness ranges, coat, sheen and AO follow the owner's photoreal spec.
tiles = pbr("floor_oak", "floor", "#b98d5f", set_name="oak_floor", tile=1.7, tint="#fff6ea", value=1.8, sat=0.72,
            normal=0.35, rough=(0.25, 0.6), bump=0.06, ao=0.15, coat=0.05)
# Plaster kept below white (value 1.35, warm tint, stronger relief) so its trowel marks survive the bake
# and show on the web walls the way they do in the Cycles still (owner A/B, 2026-12-28).
wall = pbr("wall_plaster", "plaster", "#efe6da", set_name="concrete_wall", tile=1.8, tint="#f6e9d8", value=1.35, sat=0.35,
           normal=0.5, rough=(0.85, 0.92), bump=0.03, ao=0.3)
ceil_m = pbr("ceiling", "plaster", "#f1efea", rough=(0.88, 0.95), bump=0.01, ao=0.25)
frame = pbr("frame", "metal", "#3e4246", rough=(0.3, 0.45), metallic=0.7, bump=0.0)
oak = pbr("oak_veneer", "wood", "#b98d5f", set_name="wood_desk", tile=0.9, value=1.1, sat=0.95, normal=0.3,
          rough=(0.35, 0.65), bump=0.06, coat=0.15)
oak_dark = pbr("oak_dark", "wood", "#8c6844", rough=(0.4, 0.65), bump=0.08, coat=0.1)
plinth = pbr("plinth", "plain", "#f4f1ec", rough=(0.6, 0.75), bump=0.01, ao=0.15)
stone = pbr("stone", "stone", "#e6e0d6", rough=(0.45, 0.7), bump=0.02)
fabric = pbr("fabric", "fabric", "#9aa79b", set_name="fabric_chair", tile=0.45, tint="#c2d3c3", sat=0.5,
             normal=0.6, rough=(0.9, 1.0), bump=0.03, sheen=0.6)
fabric2 = pbr("fabric2", "fabric", "#d9cfc0", set_name="fabric_chair", tile=0.45, tint="#ffffff", sat=0.8,
              normal=0.6, rough=(0.9, 1.0), bump=0.03, sheen=0.5)
rug_m = pbr("rug", "fabric", "#cfc6b7", rough=(0.92, 1.0), bump=0.05, sheen=0.4)
pot_m = pbr("pot", "stone", "#d8d0c4", rough=(0.7, 0.85), bump=0.02)
light_m = mat("light", "#ffffff", 0.5, emit="#fff7ea", emit_strength=9.0)
skirt = pbr("skirting", "plain", "#e7e2da", rough=(0.6, 0.8), bump=0.0)
metal = pbr("metal", "metal", "#2f3236", rough=(0.18, 0.38), metallic=1.0, bump=0.0)
paving = pbr("paving", "stone", "#cfc9bf", rough=(0.8, 0.95), bump=0.05)
glass_m = glass("window_glass")
lamp_shade = pbr("lamp_shade", "fabric", "#efe6d6", rough=(0.9, 1.0), bump=0.0, sheen=0.3)
bulb_m = mat("bulb", "#ffffff", 0.5, emit="#ffd9a8", emit_strength=25.0)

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


def wall_with_holes(name, w, h, d, x, z, holes):
    """One wall box with rectangular openings cut out (boolean, exact solver). The wall faces are single
    welded faces around each opening, so there are no box-to-box joints (and no T-junction cracks) at the
    door head or the window lintels/sills (AIL-342 L1/L2). holes: (centre x, width, y bottom, y top)."""
    ob = box(name, w, h, d, wall, x, h / 2, z, S)
    for i, (hx, hw, y0, y1) in enumerate(holes):
        cut = box(f"{name}_cut{i}", hw, y1 - y0, d + 0.4, wall, hx, (y0 + y1) / 2, z, S)
        mod = ob.modifiers.new(f"cut{i}", "BOOLEAN")
        mod.operation = "DIFFERENCE"
        mod.solver = "EXACT"
        mod.object = cut
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(cut, do_unlink=True)
    return ob


wall_with_holes("wall_back", 18.0, H, 0.3, 0.0, WZ, [(c, WW, SILL, HEAD) for c in WINS])
for c in WINS:
    # Slim dark frame and one mullion.
    box("win_f_l", 0.06, HEAD - SILL, 0.12, frame, c - WW / 2 + 0.03, (SILL + HEAD) / 2, WZ + 0.1, S)
    box("win_f_r", 0.06, HEAD - SILL, 0.12, frame, c + WW / 2 - 0.03, (SILL + HEAD) / 2, WZ + 0.1, S)
    box("win_f_b", WW, 0.06, 0.12, frame, c, SILL + 0.03, WZ + 0.1, S)
    box("win_f_t", WW, 0.06, 0.12, frame, c, HEAD - 0.03, WZ + 0.1, S)
    box("win_mull", 0.05, HEAD - SILL, 0.1, frame, c, (SILL + HEAD) / 2, WZ + 0.1, S)
    box("win_trans", WW, 0.04, 0.1, frame, c, 2.6, WZ + 0.1, S)
    # Glass (step 1b): in the Cycles still and present while baking, never baked or exported.
    box("win_glass", WW - 0.08, HEAD - SILL - 0.08, 0.012, glass_m, c, (SILL + HEAD) / 2, WZ + 0.08, coll["glass"])
    # Deep stone sill inside.
    box("win_board", WW + 0.1, 0.04, 0.32, stone, c, SILL + 0.02, WZ + 0.26, S)
box("wall_left", 0.3, H, FZ - WZ + 0.3, wall, -9.15, H / 2, (FZ + WZ) / 2, S)
box("wall_right", 0.3, H, FZ - WZ + 0.3, wall, 9.15, H / 2, (FZ + WZ) / 2, S)
box("ceiling", 18.6, 0.2, FZ - WZ + 0.6, ceil_m, 0, H + 0.1, (FZ + WZ) / 2, S)
# Recessed linear lights.
for lx in (-4.5, 0.0, 4.5):
    for lz in (-2.6, 0.6, 3.8):
        # Live (not baked): the browser draws them bright and blooms them (step 1b).
        box("glow_light", 2.2, 0.03, 0.18, light_m, lx, H - 0.01, lz, coll["live"])
# Front wall with the door opening.
wall_with_holes("wall_front", 18.0, H, 0.3, 0.0, FZ, [(0.0, 2.4, -0.2, 2.6)])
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
# Warm desk lamp on the reception (step 1b practical): metal base and stem, linen shade, warm bulb.
LX, LY, LZ = -5.55, 1.09, -3.78
cylinder("lamp_base", 0.075, 0.075, 0.018, metal, LX, LY + 0.009, LZ, 32, F)
cylinder("lamp_stem", 0.008, 0.008, 0.42, metal, LX, LY + 0.22, LZ, 12, F)
cylinder("lamp_shade", 0.06, 0.13, 0.15, lamp_shade, LX, LY + 0.47, LZ, 40, F)
sphere("lamp_bulb", 0.028, bulb_m, LX, LY + 0.38, LZ, 2, F)
# Plants in stone pots: by the right window and between the windows. The trees are Poly Haven's
# scanned money tree (pachira_aquatica_01, CC0): exported live with their own textures (alpha-cut
# leaves cannot go into a bake atlas) and present during the bake so their shadows land in it.
PACHIRA = os.environ.get("ROOM_PLANT", os.path.join(FIX3, "pachira", "pachira_aquatica_01_1k.gltf"))
_trees = {}


def _tree(letter):
    """The bark + leaves objects of one of the four pachira trees, as a fresh linked copy."""
    if not _trees:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=PACHIRA)
        rgba = os.path.join(os.path.dirname(PACHIRA), "textures", "leaves_rgba_1k.png")
        for ob in set(bpy.data.objects) - before:
            for c in list(ob.users_collection):
                c.objects.unlink(ob)
            ob.parent = None
            _trees.setdefault(ob.name.rsplit("_", 1)[-1][0], []).append(ob)
        # Leaf cut-outs: the leaves' colour map with the alpha map packed in (prepared next to the model).
        lm = bpy.data.materials.get("pachira_aquatica_01_leaves")
        if lm and os.path.exists(rgba):
            nt = lm.node_tree
            p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
            t = next(l.from_node for l in nt.links if l.to_socket == p.inputs["Base Color"])
            t.image = bpy.data.images.load(rgba, check_existing=True)
            nt.links.new(t.outputs["Alpha"], p.inputs["Alpha"])
            lm.blend_method = "CLIP"
    out = []
    for src in _trees[letter]:
        ob = src.copy()  # shares the mesh: the glTF stores each tree once
        out.append(ob)
    return out


def plant(px, pz, h=1.9, r=0.27, letter="d", turn=0.0):
    """Stone pot with soil (baked with the furniture) and a real pachira tree standing in it."""
    cylinder("pot", r, r * 0.78, 0.55, pot_m, px, 0.275, pz, 32, F)
    cylinder("soil", r - 0.02, r - 0.02, 0.02, oak_dark, px, 0.54, pz, 24, F)
    parts = _tree(letter)
    for ob in parts:
        coll["plants"].objects.link(ob)
    bpy.context.view_layer.update()
    pts = [ob.matrix_world @ Vector(c) for ob in parts for c in ob.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    bark = [ob for ob in parts if "bark" in ob.name][0]
    bpts = [bark.matrix_world @ Vector(c) for c in bark.bound_box]
    base = Vector((sum(p.x for p in bpts) / 8, sum(p.y for p in bpts) / 8, lo.z))
    s = (h - 0.54) / (hi.z - lo.z)
    for ob in parts:
        ob.matrix_world = (Matrix.Translation(V(px, 0.53, pz)) @ Matrix.Rotation(turn, 4, "Z")
                           @ Matrix.Scale(s, 4) @ Matrix.Translation(-base) @ ob.matrix_world)
        ob.name = f"plant_{ob.name}"
    print("PLANT", letter, "height %.2f" % h, "scale %.3f" % s, flush=True)


plant(7.6, -4.3, 2.1, letter="d")
plant(-3.7, -4.6, 1.85, 0.22, letter="c", turn=0.6)
plant(3.7, -4.6, 1.85, 0.22, letter="c", turn=2.6)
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
# A real street view in the windows: Poly Haven's urban_courtyard_02 (CC0; apartment blocks and trees),
# a slice of its equirectangular photo laid on a cylinder around the room so it reads with the right
# perspective from the visitor's eye. Not baked: exported with its picture and shown as is.
import bmesh as _bm
# The photo's eye sits 2 m below the floor (the showroom reads as a raised ground floor): through the
# windows the visitor sees the apartment blocks and trees, not the courtyard fence right outside.
EYE = (0.0, -2.0, 1.0)
R_VIEW = 30.0
U0, U1, UC = 0.14, 0.58, 0.34  # slice of the panorama (u), and the u straight out of the back windows
TOP, BOT = 40.0, -25.0  # elevations of the slice's top and bottom rows (degrees)
city_img = bpy.data.images.load(os.environ.get("ROOM_VIEW", os.path.join(FIX3, "city_view.webp")), check_existing=True)
view_m = bpy.data.materials.new("city_view")
view_m.use_nodes = True
_nt = view_m.node_tree
_p = _nt.nodes["Principled BSDF"]
_t = _nt.nodes.new("ShaderNodeTexImage")
_t.image = city_img
_t.extension = "EXTEND"
_nt.links.new(_t.outputs["Color"], _p.inputs["Base Color"])
_nt.links.new(_t.outputs["Color"], _p.inputs["Emission Color"])
_p.inputs["Emission Strength"].default_value = float(os.environ.get("ROOM_VIEW_GLOW", "1.3"))
_p.inputs["Roughness"].default_value = 1.0
bm = _bm.new()
uvl = bm.loops.layers.uv.new("UVMap")
NA, NE = 48, 14
grid = []
for j in range(NE + 1):
    el = math.radians(BOT + (TOP - BOT) * j / NE)
    row = []
    for i in range(NA + 1):
        u = U0 + (U1 - U0) * i / NA
        az = (u - UC) * math.tau  # right of the back windows = larger u
        p = V(EYE[0] + math.sin(az) * R_VIEW, EYE[1] + math.tan(el) * R_VIEW, EYE[2] - math.cos(az) * R_VIEW)
        row.append((bm.verts.new(p), ((u - U0) / (U1 - U0), j / NE)))
    grid.append(row)
for j in range(NE):
    for i in range(NA):
        q = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]]
        f = bm.faces.new([v for v, _ in q])
        for loop, (_, uv) in zip(f.loops, q):
            loop[uvl].uv = uv
bm.normal_update()
me = bpy.data.meshes.new("room_outside")
bm.to_mesh(me)
bm.free()
view = bpy.data.objects.new("room_outside", me)
view.data.materials.append(view_m)
coll["live"].objects.link(view)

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
bg.inputs["Strength"].default_value = float(os.environ.get("ROOM_SKY", "0.35"))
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
    # Light only: the camera (also through the glass) sees the street photo behind, not the lamp.
    a.visible_camera = False
    a.visible_transmission = False
    a.visible_glossy = False
    link(a)
# Step 1b: Nishita sky lined up with the sun (no disc: the sun lamp gives the crisp window patches).
sky = world.node_tree.nodes.new("ShaderNodeTexSky")
sky.sky_type = "NISHITA"
sky.sun_disc = False
sky.sun_elevation = alt
sky.sun_rotation = sun.rotation_euler.z
sky.altitude = 450.0
sky.air_density, sky.dust_density = 1.0, 1.5
world.node_tree.links.new(sky.outputs["Color"], bg.inputs["Color"])
# Warm practicals: a soft area light under every linear ceiling light, pointing down.
for lx in (-4.5, 0.0, 4.5):
    for lz in (-2.6, 0.6, 3.8):
        a = bpy.data.objects.new("ceil_light", bpy.data.lights.new("ceil_light", "AREA"))
        a.data.shape = "RECTANGLE"
        a.data.size, a.data.size_y = 2.2, 0.18
        a.data.energy = 28
        a.data.color = (1.0, 0.86, 0.7)
        a.data.spread = math.radians(120)
        a.location = V(lx, H - 0.03, lz)
        link(a)
lamp = bpy.data.objects.new("desk_lamp", bpy.data.lights.new("desk_lamp", "AREA"))
lamp.data.shape = "DISK"
lamp.data.size = 0.11
lamp.data.energy = 14
lamp.data.color = (1.0, 0.8, 0.58)
lamp.location = V(LX, LY + 0.36, LZ)
link(lamp)
sc.cycles.max_bounces = 6
sc.cycles.diffuse_bounces = 4
sc.cycles.transmission_bounces = 4
sc.cycles.glossy_bounces = 3
# Bevels on sharp edges, weighted normals on curved parts (walls stay crisp where they meet).
finish_geometry([o for k in ("shell", "furniture") for o in coll[k].objects],
                skip=("wall_", "sill", "lintel", "ceiling", "light", "floor", "pavement", "skirt"))
tex_summary()

cam_room = camera("cam_room", V(0, 0.85 + math.sin(0.22) * 6.5, -1.2 + math.cos(0.22) * 6.5), V(0, 0.85, -1.2), 50)
cam_door = camera("cam_door", V(0, 1.6, 10.2), V(0, 1.5, 0), 50)
cam_wide = camera("cam_wide", V(6.5, 3.2, 6.2), V(-1.5, 0.6, -2.5), 62)

if "render" in A:
    # Photoreal reference still at the web room framing: G's target (0, 0.85, -1.2), elevation 0.22, and
    # the same picture height as its 45 deg view at 5.31 m, taken with a 35 mm lens from further back.
    try:
        sc.view_settings.look = "AgX - Medium High Contrast"
    except TypeError:
        pass
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for kind in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"):
            try:
                prefs.compute_device_type = kind
                prefs.get_devices()
                if any(d.type == kind for d in prefs.devices):
                    for d in prefs.devices:
                        d.use = True
                    sc.cycles.device = "GPU"
                    break
            except TypeError:
                continue
    except Exception:
        pass
    print("DEVICE", sc.cycles.device, flush=True)
    dist = 5.31 * math.tan(math.radians(22.5)) / (12 / 35)
    tgt = V(0, 0.85, -1.2)
    cam = camera("cam_still", V(0, 0.85 + math.sin(0.22) * dist, -1.2 + math.cos(0.22) * dist), tgt, 45)
    cam.data.sensor_fit = "VERTICAL"
    cam.data.sensor_height = 24
    cam.data.lens = 35
    focus = bpy.data.objects.new("focus", None)
    focus.location = V(0, TABLE_H, -1.45)
    link(focus)
    cam.data.dof.use_dof = True
    cam.data.dof.focus_object = focus
    cam.data.dof.aperture_fstop = float(os.environ.get("RENDER_FSTOP", "4.0"))
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = 1920, 1080
    sc.render.resolution_percentage = int(os.environ.get("RENDER_SCALE", "100"))
    sc.cycles.samples = int(os.environ.get("RENDER_SAMPLES", "128"))
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = "OPENIMAGEDENOISE"
    # Faint Fog Glow on the lamp and window highlights.
    sc.use_nodes = True
    nt = sc.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    rl = nt.nodes.new("CompositorNodeRLayers")
    gl = nt.nodes.new("CompositorNodeGlare")
    gl.glare_type = "FOG_GLOW"
    gl.quality = "HIGH"
    gl.mix = -0.88
    gl.threshold = 1.0
    gl.size = 7
    co = nt.nodes.new("CompositorNodeComposite")
    nt.links.new(rl.outputs["Image"], gl.inputs["Image"])
    nt.links.new(gl.outputs["Image"], co.inputs["Image"])
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    out = os.environ.get("RENDER_OUT", os.path.join(SCRATCH, "room_render.png"))
    sc.render.filepath = out
    bpy.ops.render.render(write_still=True)
    print("RENDER", out, flush=True)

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
    furn = int(os.environ.get("ROOM_BAKE_FURN", "2048"))  # lower it when the box is short of RAM
    groups = [("floor", big, 64), ("shell", big, 40), ("furniture", furn, 64)]
    # The walls bake a little darker than the rest so the plaster keeps its marks instead of reading white.
    expo = {"shell": float(os.environ.get("ROOM_SHELL_EXPO", "-0.45"))}
    only = [g for g in groups if g[0] in A] or groups
    obs, paths = {}, {}
    for name, size, samples in only:
        ob = join(list(coll[name].objects), f"room_{name}")
        cull(ob, name)
        unwrap(ob, margin=0.003 if name != "outside" else 0.01)
        obs[name] = ob
    # Bake every group with the original materials in place, then swap them for the bakes.
    # ROOM_REUSE="floor,shell" keeps those groups' earlier bakes from SCRATCH (resume after a killed bake;
    # the unwrap above is deterministic for unchanged geometry).
    reuse = {s for s in os.environ.get("ROOM_REUSE", "").split(",") if s}
    for name, size, samples in only:
        paths[name] = os.path.join(SCRATCH, f"room_{name}.webp")
        if name in reuse and os.path.exists(paths[name]):
            print("REUSED", name, flush=True)
            continue
        img = bake(obs[name], size, samples=samples, name=f"room_{name}")
        img = denoise(img)
        save_display(img, paths[name], exposure=expo.get(name, -0.2))
        print("BAKED", name, flush=True)
    for name, _, _ in only:
        unlit_with(obs[name], paths[name], f"baked_{name}")
    keep = list(obs.values()) + list(coll["live"].objects) + list(coll["plants"].objects)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCRATCH, "room_baked.blend"))
    export_glb(keep, os.path.join(OUT, "room.glb"))
