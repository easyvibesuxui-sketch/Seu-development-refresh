# Blender assets for assistant G (/assistant-g-blender/)

Trial version of assistant G with Blender-made 3D assets (AIL-336). The route shares all of G's
logic (`src/components/assistant-g/`); only the room, the three project models, the flat furniture
and Mariam come from these scripts. `/assistant-g/` (drawn in code) and `/assistant/` (Kling) are
not affected.

Run with the portable Blender on the server (headless, `nice`):

    B=~/.local/blender/blender.sh
    $B -b --factory-startup --python scripts/blender/room.py -- preview      # quick Cycles previews
    $B -b --factory-startup --python scripts/blender/room.py -- bake         # bake light, write room.glb
    $B -b --factory-startup --python scripts/blender/models.py -- bake       # green-yard, vasilisko, varketili
    $B -b --factory-startup --python scripts/blender/furniture.py -- bake
    $B -b --factory-startup --python scripts/blender/mariam.py -- export     # preview pose=walk@8 for stills
    python3 scripts/blender/lipsync.py public/assistant-g-blender/lipsync.json   # Rhubarb mouth timing

Output goes to `public/assistant-g-blender/` (about 1.7 MB in total). Renders and bake scratch go to
`$AIL336_SCRATCH` (default: the agent scratch folder), never into the repo.

- `room.glb`: floor, shell, furniture and the view outside, each with Cycles light baked into one
  texture (shown unlit in the browser); the glass doors stay separate so the intro can slide them.
- `green-yard.glb`, `vasilisko.glb`: full models; `varketili.glb`: the site only, because the blocks,
  floors and flats stay generated from the plan data (exact sizes, floors lift). AO is baked into the
  colour texture; the live sun lights them.
- `furniture.glb`: bed, sofa, coffee table with rug, armchair, kitchen, dining set, wardrobe, bath,
  basin, WC, plant; the browser fits them into each room of the open floor.
- `mariam.glb`: rigged clay figurine with clips idle, walk, talk, point, present, nod, wave and mouth
  morph targets open/wide/round; `lipsync.json` maps each recorded voice file to Rhubarb mouth cues.

Going back = delete `src/app/assistant-g-blender`, `src/app/en/assistant-g-blender`,
`src/components/assistant-g-blender`, `public/assistant-g-blender` and this folder.
