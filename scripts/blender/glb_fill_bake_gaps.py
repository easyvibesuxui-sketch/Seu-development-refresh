"""Fill the empty gaps between UV islands of the baked textures inside a GLB (run after room.py export).

The bake leaves the space between islands black, and the islands are packed only a few texels apart.
On the page the GPU mip-maps the bake, so at any distance those black gaps bleed into the island
edges and every joint between wall pieces (piers, lintels, corners) shows a thin dark line.
This pads each island outwards with its own edge colour (push-pull fill), so the mip levels keep the
island colour at the borders. Island content is not changed, apart from a thin ring at each island
edge (--ring texels, default 2) that the WebP encoder and the bake had already darkened.

Usage (system Python with Pillow + numpy, not Blender's):
    python3 scripts/blender/glb_fill_bake_gaps.py public/assistant-g-blender/room.glb [--quality 88] [--ring 2] [--masks DIR]
With --masks (island masks from bake_masks.py, run on the saved bake) the whole bake margin is replaced,
not only its black part: Blender fills the margin from the neighbouring face, which at wall joints is
the dark end face inside the wall, and that strip showed as a thin line along the joint (door, piers).
Run it once on the glb room.py exported (a second run finds no background left to fill).
Only images used by materials named baked_* are touched.
"""

import argparse
import io
import json
import os
import struct

import numpy as np
from PIL import Image

EMPTY_MAX = 6  # a texel whose brightest channel is at most this is bake background (lit surfaces never get this dark)


def push_pull(rgb, valid):
    """Fill invalid texels from valid neighbours through an image pyramid (push-pull)."""
    levels = [(rgb * valid[..., None], valid.astype(np.float64))]
    while min(levels[-1][1].shape) > 1:
        c, w = levels[-1]
        h2, w2 = (c.shape[0] + 1) // 2, (c.shape[1] + 1) // 2
        cp = np.zeros((h2 * 2, w2 * 2, 3)); cp[: c.shape[0], : c.shape[1]] = c
        wp = np.zeros((h2 * 2, w2 * 2)); wp[: w.shape[0], : w.shape[1]] = w
        cs = cp.reshape(h2, 2, w2, 2, 3).sum((1, 3))
        ws = wp.reshape(h2, 2, w2, 2).sum((1, 3))
        levels.append((cs, ws))
    # Pull: walk back up, filling texels with no weight from the coarser level.
    c, w = levels[-1]
    col = c / np.maximum(w, 1e-9)[..., None]
    for c, w in reversed(levels[:-1]):
        up = np.repeat(np.repeat(col, 2, 0), 2, 1)[: c.shape[0], : c.shape[1]]
        own = c / np.maximum(w, 1e-9)[..., None]
        a = np.clip(w, 0.0, 1.0)[..., None]
        col = own * a + up * (1.0 - a)
    return col


DILATE = 8  # texels around each island filled from its own edge (the margin between islands is ~6)


def dilate(rgb, valid, steps):
    """Grows the valid texels outwards one texel per step (mean of the valid 4-neighbours); NaN = not reached."""
    col = np.where(valid[..., None], rgb, np.nan)
    for _ in range(steps):
        acc = np.zeros_like(rgb)
        cnt = np.zeros(valid.shape)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            sh = np.roll(np.roll(col, dy, 0), dx, 1)
            ok = ~np.isnan(sh[..., 0])
            acc[ok] += sh[ok]
            cnt += ok
        todo = np.isnan(col[..., 0]) & (cnt > 0)
        col[todo] = acc[todo] / cnt[todo][:, None]
    return col


def fill(img_bytes, quality, ring_texels, cover=None):
    im = Image.open(io.BytesIO(img_bytes)).convert("RGB")
    rgb = np.asarray(im).astype(np.float64)
    empty = rgb.max(2) <= EMPTY_MAX
    if cover is not None and cover.shape == empty.shape:
        # Everything outside the islands is margin, including the strips Blender's bake margin copied
        # from the hidden end faces next to each joint (dark, but brighter than EMPTY_MAX).
        empty |= cover == 0
        ring_texels = min(ring_texels, 1)  # only the inner texel the WebP encoder blurred
    # Also drop a ring of texels around each gap: the encoder blurred black into the first one, and the
    # bake darkens island borders where their samples fall just inside the neighbouring wall piece
    # (the joints between piers, lintels and the door surround). Two texels clear both at the shell's
    # and the facade's bake size.
    ring = empty.copy()
    for _ in range(ring_texels):
        grown = ring.copy()
        grown[1:] |= ring[:-1]; grown[:-1] |= ring[1:]; grown[:, 1:] |= ring[:, :-1]; grown[:, :-1] |= ring[:, 1:]
        ring = grown
    out = rgb.copy()
    filled = push_pull(rgb, ~ring)
    out[ring] = filled[ring]
    # The texels next to each island take that island's own edge colour (the push-pull cells are
    # aligned to powers of two, so on their own they can pull a neighbouring island's colour in).
    near = dilate(rgb, ~ring, DILATE)
    got = ~np.isnan(near[..., 0])
    out[got & ring] = near[got & ring]
    buf = io.BytesIO()
    Image.fromarray(np.clip(out + 0.5, 0, 255).astype(np.uint8)).save(buf, "WEBP", quality=quality, method=6)
    return buf.getvalue(), float(empty.mean())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("glb")
    ap.add_argument("--quality", type=int, default=88)
    ap.add_argument("--ring", type=int, default=2, help="texels dropped and refilled at each island border (default 2)")
    ap.add_argument("--masks", help="folder with room_<group>.npy island masks from bake_masks.py (then --ring is not needed)")
    args = ap.parse_args()

    data = open(args.glb, "rb").read()
    jlen = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20 : 20 + jlen])
    bo = 20 + jlen
    blen = struct.unpack("<I", data[bo : bo + 4])[0]
    binary = data[bo + 8 : bo + 8 + blen]

    def source(tex_index):
        t = gltf["textures"][tex_index]
        return t.get("extensions", {}).get("EXT_texture_webp", {}).get("source", t.get("source"))

    targets = {}
    for m in gltf["materials"]:
        bct = m.get("pbrMetallicRoughness", {}).get("baseColorTexture")
        if m.get("name", "").startswith("baked_") and bct:
            targets[source(bct["index"])] = m["name"][len("baked_") :]

    views = [binary[v.get("byteOffset", 0) : v.get("byteOffset", 0) + v["byteLength"]] for v in gltf["bufferViews"]]
    for i in sorted(targets):
        img = gltf["images"][i]
        cover = None
        if args.masks:
            path = os.path.join(args.masks, f"room_{targets[i]}.npy")
            cover = np.load(path) if os.path.exists(path) else None
            print(f"{img.get('name', i)}: mask {'room_' + targets[i] + '.npy' if cover is not None else 'missing, colour test only'}")
        new, frac = fill(views[img["bufferView"]], args.quality, args.ring, cover)
        print(f"{img.get('name', i)}: {frac:.1%} background filled, {len(views[img['bufferView']])} -> {len(new)} bytes")
        views[img["bufferView"]] = new

    # Re-pack the binary chunk (4-byte aligned views).
    out = bytearray()
    for v, b in zip(gltf["bufferViews"], views):
        out += b"\0" * (-len(out) % 4)
        v["byteOffset"] = len(out)
        v["byteLength"] = len(b)
        out += b
    out += b"\0" * (-len(out) % 4)
    gltf["buffers"][0]["byteLength"] = len(out)
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    total = 12 + 8 + len(js) + 8 + len(out)
    with open(args.glb, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
        f.write(struct.pack("<II", len(out), 0x004E4942) + bytes(out))


if __name__ == "__main__":
    main()
