"""UV coverage masks of the baked room groups, for glb_fill_bake_gaps.py --masks (AIL-342).

Blender's bake margin copies the neighbouring face across each mesh edge into the margin around an
island. On the walls that neighbour is the end face hidden inside the wall, which bakes almost black,
so the margin next to a joint (pier to lintel, the wall above the door) is dark and the browser's
filtering draws it as a thin dark line along the joint. With a mask of where the islands really are,
the fill script throws the whole margin away and pads every island with its own edge colour.

Run on the saved bake (room.py bake writes room_baked.blend into AIL336_SCRATCH):
    blender -b <scratch>/room_baked.blend --python scripts/blender/bake_masks.py -- <out_dir>
Writes <out_dir>/room_<group>.npy (uint8, 1 = texel centre inside an island; row 0 = top of the image)
for room_floor (2048), room_shell (2048) and room_furniture (1536), or the sizes given by
ROOM_MASK_SIZES="floor=2048,shell=2048,furniture=1536".
"""

import os
import sys

import bpy
import numpy as np

out = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "."
os.makedirs(out, exist_ok=True)
sizes = {"floor": 2048, "shell": 2048, "furniture": 1536}
for kv in filter(None, os.environ.get("ROOM_MASK_SIZES", "").split(",")):
    k, v = kv.split("=")
    sizes[k] = int(v)


def mask(ob, n):
    m = np.zeros((n, n), dtype=np.uint8)
    me = ob.data
    me.calc_loop_triangles()
    uv = me.uv_layers.active.data
    for tri in me.loop_triangles:
        p = np.array([uv[li].uv[:] for li in tri.loops]) * n  # texel units, v up
        x0, y0 = np.floor(p.min(0)).astype(int)
        x1, y1 = np.ceil(p.max(0)).astype(int)
        x0, y0 = max(x0, 0), max(y0, 0)
        x1, y1 = min(x1, n - 1), min(y1, n - 1)
        if x1 < x0 or y1 < y0:
            continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        (ax, ay), (bx, by), (cx, cy) = p
        d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(d) < 1e-12:
            continue
        w0 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / d
        w1 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / d
        w2 = 1 - w0 - w1
        e = -1e-6
        inside = (w0 >= e) & (w1 >= e) & (w2 >= e)
        m[y0 : y1 + 1, x0 : x1 + 1] |= inside.astype(np.uint8)
    return m[::-1].copy()  # image rows from the top


for group, n in sizes.items():
    ob = bpy.data.objects.get(f"room_{group}")
    if ob is None or ob.type != "MESH":
        print(f"MASK room_{group}: no such mesh")
        continue
    m = mask(ob, n)
    np.save(os.path.join(out, f"room_{group}.npy"), m)
    print(f"MASK room_{group}: {n}x{n}, {m.mean():.1%} covered")
