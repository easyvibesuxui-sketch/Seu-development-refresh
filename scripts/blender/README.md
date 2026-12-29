# Blender assets for assistant G (/assistant-g-blender/)

Trial version of assistant G with Blender-made 3D assets (AIL-336). The route shares all of G's
logic (`src/components/assistant-g/`); only the room, the three project models, the flat furniture
and Mariam come from these scripts. `/assistant-g/` (drawn in code) and `/assistant/` (Kling) are
not affected.

Run with the portable Blender on the server (headless, `nice`):

    B=~/.local/blender/blender.sh
    $B -b --factory-startup --python scripts/blender/room.py -- preview      # quick Cycles previews
    $B -b --factory-startup --python scripts/blender/room.py -- bake         # bake light, write room.glb
    $B -b $AIL336_SCRATCH/room_baked.blend --python scripts/blender/bake_masks.py -- $AIL336_SCRATCH/masks
    python3 scripts/blender/glb_fill_bake_gaps.py public/assistant-g-blender/room.glb --masks $AIL336_SCRATCH/masks  # after every room bake
    $B -b --factory-startup --python scripts/blender/models.py -- bake       # green-yard, vasilisko, varketili
    $B -b --factory-startup --python scripts/blender/furniture.py -- bake
    $B -b --factory-startup --python scripts/blender/mariam.py -- export     # preview pose=walk@8 for stills
    ~/.local/blender/blender5.sh -b --python scripts/blender/mariam_scan.py -- export   # Mariam since AIL-382 (photo scan, Blender 5.3)
    python3 scripts/blender/lipsync.py public/assistant-g-blender/lipsync.json   # Rhubarb mouth timing

Output goes to `public/assistant-g-blender/` (about 1.7 MB in total). Renders and bake scratch go to
`$AIL336_SCRATCH` (default: the agent scratch folder), never into the repo.

- `room.glb`: floor, shell and furniture, each with Cycles light baked into one texture (shown unlit in
  the browser); the glass doors stay separate so the intro can slide them. The bake leaves the gaps
  between UV islands black, and its margin copies the neighbouring face across each edge, which at wall
  joints is the dark end face hidden inside the wall; the browser filters and mip-maps the texture, so
  run `bake_masks.py` and `glb_fill_bake_gaps.py --masks` after each bake: without them every joint
  between wall pieces (piers, lintels, the wall above the door) shows a dark line. Not baked: the scanned money
  trees in the pots (`plant_*`, lit live, leaves cut out by alpha) and the street view in the windows
  (`room_outside`, a slice of a panorama photo on a cylinder, shown as is).
  Inputs outside the repo (env `ROOM_FIX3` and `PH_TEX`; durable copy on the server in
  `/opt/projects/knowledge/artifacts/seu/blender-preview/inputs/`, `ph/` = `PH_TEX`), all CC0
  from Poly Haven: model `pachira_aquatica_01` (1k glTF; leaves colour + alpha packed into
  `textures/leaves_rgba_1k.png`), HDRI `urban_courtyard_02` (tonemapped JPG, slice u 0.14-0.58,
  elevation -25..40 deg -> `city_view.webp`), textures `wood_floor`, `painted_plaster_wall`,
  `oak_veneer_01`, `rough_linen` (`PH_TEX`).
- `green-yard.glb`, `vasilisko.glb`: full models; `varketili.glb`: the site only, because the blocks,
  floors and flats stay generated from the plan data (exact sizes, floors lift). AO is baked into the
  colour texture; the live sun lights them.
- `furniture.glb`: bed, sofa, coffee table with rug, armchair, kitchen, dining set, wardrobe, bath,
  basin, WC, plant; the browser fits them into each room of the open floor.
- `mariam.glb` (since AIL-382): photo-scanned woman, "Claudia Rigged 002" by Renderpeople, CC BY 4.0, keyed by
  `mariam_scan.py` (earlier: MakeHuman figure `mariam_real.py`, clay figurine `mariam.py`). Same clips idle, walk, talk, point, present, nod, wave and mouth
  morph targets open/wide/round; `lipsync.json` maps each recorded voice file to Rhubarb mouth cues.

Going back = delete `src/app/assistant-g-blender`, `src/app/en/assistant-g-blender`,
`src/components/assistant-g-blender`, `public/assistant-g-blender` and this folder.
