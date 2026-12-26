# Virtual assistant

The left half of the gate leads to `/assistant/`: a walk into the SEU sales showroom, where the
consultant Mariam greets the visitor and shows the scale models; on the Varketili model the
visitor picks a floor, and its plan and apartments open in a drawer. The assistant never
hands over to the website: the only way out is back to the gate. Everything runs on GitHub Pages, typed questions
included: they are answered on the page itself (below); an AI chat (stage 2) would need a small
server and is designed in but not switched on.

## The consultant must never change

Critical: Mariam is one person in every frame.

- **Character sheet** (Kling Element `323255375657562`, stored in the Kling account):
  woman in her early thirties, shoulder-length straight dark brown hair, warm smile,
  dark forest-green tailored blazer, cream silk blouse, small gold hoop earrings,
  slim black trousers, black heels.
- **Reference images** (Kling CDN, also used as the Element's cover and secondaries):
  master portrait (`public/media/assistant-loop.jpg` is its first video frame),
  three-quarter presenting pose, full length.
- **How new shots are made:** stills with `gemini-3-pro-image` image-to-image, passing the
  full-length reference as image 1 (it kept her identity in every test). Kling's
  `kling-image-v3_0_omni` with the Element ignored the binding once and drew a different
  person, so it is not used for her. Videos are image-to-video from those stills, with the
  same frame as first and last frame where the clip must loop or hand over.
- **Check every clip** against the references before it ships; anything that drifts is
  regenerated, never used.
- **Changing the set, not her:** the Green Yard vitrine (two 19-storey towers) and the Vasilisko
  vitrine (12 storeys; four surplus storeys cut out of the generated model) were redrawn with
  `gemini-3-pro-image` on the showroom still, then only the vitrine was composited back onto the
  original, so Mariam's pixels never changed. The same patch was tracked into `greet` frame by
  frame (SIFT homography, person segmentation keeps her in front). The walk-in (`entry`) was
  regenerated with the original prompt from the corrected door still to the corrected showroom
  still (the door view's vitrines were redrawn the same way, with the showroom as reference),
  because a flat patch cannot follow the moving camera; her face was checked frame by frame.
- **Voice:** laid over the clips; the clips themselves carry no audio. The greeting (`greet-ka`)
  is ElevenLabs "Sienna" through Higgsfield (`text2speech_v2`, variant `elevenlabs`), kept
  because the greeting clip's lips follow it; the deploy fetches it from the voice CDN
  (`scripts/fetch-voice.mjs`). Every other Georgian line and the fixed chat answers are the
  native Georgian Microsoft neural voice "Eka" (`ka-GE-EkaNeural`, free, recorded with
  `edge-tts -v ka-GE-EkaNeural`, one request at a time; owner's choice over the earlier
  ElevenLabs premade "Jessica"), loudness-matched to the greeting (about -13.5 LUFS, mono
  44.1 kHz, 64 kbps) and committed in `public/assistant/voice/`
  (`"local"` in `src/data/voice.json`; answers as `t-<hash>.mp3` in
  `src/data/voice-answers.json`). Numbers, dates and the e-mail were spelled out for speech and
  SEU is written "სეუ"; the words on the tablet are unchanged. `scripts/record-voice.mjs` can
  record the same set with a direct ElevenLabs key instead. A line without a file stays silent
  and the tablet carries it. The assistant,
  like the site, never states a price.

## Scenes (stage 1)

| Scene     | Media                                            | What the visitor can do                     |
|-----------|--------------------------------------------------|---------------------------------------------|
| door      | `assistant/door.jpg`                             | Come in (starts the intro), pick ქარ/EN      |
| intro     | `INTRO_CLIP`: walk-in, greeting, hand-over       | Skip                                        |
| tablet    | live tablet in the showroom (`AssistantRoom`)    | Everything else (below)                     |
| drawer    | `AssistantFloorDrawer`: floor plan → apartment   | Open a flat, request a call (inline form)   |

Owner decision (AIL-261): the visit never stops on the greeting. Since AIL-282 the intro is one
take (`INTRO_CLIP` = `walkin-greet-handover`, Kling 2.5, 10 s, 1600 x 890, no audio): its first
frame is `door.jpg` (framed the same way, so it starts on the door still), the doors open, Mariam
walks up greeting and hands over the tablet, and its last frame is the visitor's hands holding it.
Mariam's greeting voice starts with the clip; her next line waits until the greeting has
finished. The clip plays as it was made, by day (owner decision, AIL-330: no evening, night or
light change on the assistant). The standing greeting clips (`greet`,
lip-synced `greet-ka`) are no longer played. Every clip (`Clip` in
`AssistantExperience.tsx`) ends on its own if it is missing, blocked or makes no progress for
2.5 s while the page is in view; a page opened in a background tab waits and continues once shown.

Owner decision (AIL-206): Mariam hands over the tablet, and the whole visit runs on it. The tablet screen has two parts: on the left what is shown (`TabletView`:
the three projects as cards, the Varketili block as a hologram and its open floor, or a
finished project's film with its facts), on the right (under it on a phone) the conversation
with Mariam: her words, the quick replies and the question field. There is no separate chat
panel or bottom-left dialog any more. Escape steps back: floor → block → projects.

All cards, quick replies and (later) AI answers dispatch the same actions (`perform` →
`goToModel`, `showFloor`, `say`…), so the chat and the clicks always play the same way.

## Chat (templates now, AI later)

`src/data/chat.ts` holds the chat. Every answer is one `ChatReply`: Mariam's words, an
action on the showroom (`ChatAct`: a scene, a floor, or one apartment, the same actions as the
buttons), apartment cards, the call form, follow-up chips and an `offer` that a plain "yes"
accepts. `templateEngine` builds these from the site's own data:

- topics matched by Georgian and English stems, first match wins (prices before apartments,
  project names before places);
- apartment search from the words of the question: bedrooms (also "3 ოთახიანი"), view, size
  ("70 კვ.მ", large, small), high or low floor, block; the best matches come back as cards that
  open the apartment in the drawer;
- an apartment by number ("ბინა 801 ბლოკი 7") or a floor ("მე-7 ბლოკის მე-5 სართული");
- facts computed, not typed: delivery dates per block, size ranges per type, free flats per
  view, distances to the metro, parks and malls.

Mariam answers in the language the question was typed in. Prices are never named: price
questions, finishing details and anything unmatched end with the call form. Text-only answers
have no recording; the subtitles carry them.

To plug in an AI, implement `ChatEngine.reply` with a request to a server that returns a
`ChatReply` and pass it as `<AssistantExperience engine={...} />`; nothing else changes.

## The tablet (Varketili)

Mariam hands the visitor the tablet (`AssistantTablet.tsx`) and the scene turns first person:
the visitor stands in the showroom holding it (`AssistantRoom.tsx`, below). The Varketili card, a quick reply or a chat
answer that names a floor brings up the block's hologram (and lifts that floor out).

- **Intro clip.** The hand-over is the end of the one-take intro (above). Reduced motion skips
  it and the tablet rises into view with the CSS animation.
- **The room around the tablet** (`AssistantRoom.tsx`, owner AIL-261: the projects stay visible,
  first person as in a real office). `ROOM_WIDE`: the room of the intro's last frame, wider to the
  left and right (Kling Image 3.0 omni, 3104 x 1312, `room-wide-day.jpg`, always by day), shown
  sharp but for a light depth of field (1.5 px),
  at normal brightness with a light vignette. Mariam and the models are as large as in the intro's
  frame; the rest of the still is room to turn (on a computer about 0.37 of the screen width each
  way, on a phone the whole still). `CLIP_FRAME` is where the intro's last frame (the old
  `tablet-bg-day.jpg`, 16:9) sits inside `room-wide-day.jpg`, in percent: registered with SIFT +
  RANSAC and refined with ECC (scale 1.2438, no rotation). The
  tablet is held low: on a computer about 62% of the width (16:10, at most 1080 px) at the bottom
  edge, so Mariam and the three models stay in view above and beside it; on a phone it fills the
  screen below a band of the room. The room takes over from the clip's last frame (`CLIP_FRAME`
  scaled up to cover the screen as the clip did) and the view dips to the tablet. The mouse turns the view a little (the room pans, eased) and the tablet
  trails the turn; on a phone the device tilt (where the browser allows it) or a drag on the room
  turns it. Pointing at or opening a project turns the view towards its model (`MODELS[].at.x`,
  measured on `room-wide-day.jpg`: Green Yard left, Varketili centre, Vasilisko right). Reduced
  motion: the room stands still.
- **Mariam presents a model** (`TURN_CLIPS`, AIL-282). Opening Varketili (its card, a quick reply
  or a chat answer that opens its block) plays `turn-varketili` (Kling 2.5, 5 s, from her rest
  pose back to it) once in the room, at `CLIP_FRAME` over the wide still, cross-faded in and out
  in 0.4 s with feathered edges; meanwhile the view turns to Varketili and holds there (on a phone
  halfway between Mariam and the model, so both stay in view). With reduced motion or in a hidden
  page it is skipped. Green Yard and Vasilisko have no clip yet
  (the takes made for them point at Varketili); the view only turns to their models.
  `tabletTop()` mirrors the `.tablet-dock` sizes in globals.css.
- **Hologram.** `HoloBlock.tsx`: the block as a stack of cyan floors (CSS 3D, scanline faces, an
  emitter of rings), turning slowly. Pointing at a floor lights it and names it with its free
  flats; a click lifts it out of the stack and opens it. Drag turns the stack (and tips it with a
  mouse). Keyboard: up/down pick a floor, Enter opens it, left/right turn it.
  Owner decision (AIL-328): everything happens at the models in the room (the flight out of the
  window was taken out again). A second after a floor is pointed at (`POINT_MS`), Mariam says
  aloud how many of its flats are free (`freeLine()`, Georgian in words, 52 Eka recordings as
  `t-<hash>.mp3`); once a floor opens she says it in the chat a second after the click, or, if
  she has just told it, how to open a flat. The open floor rises out of the tablet into the room
  in 3D, to be turned and its flats picked.
- **Mariam walks with the visitor** (`WALKS`, AIL-327/328). A project opened, she walks over to
  its model and stays there, also while the projects list is open again; another project opened,
  she turns and walks on to it (back through her place, then on: there are no model-to-model
  takes yet). The room is always by day, so she walks at any hour.
- **Open floor.** The tablet shows `Floor3D` for that floor as a flat top view only (AIL-190),
  flats open the apartment in the drawer as before. A floor switcher and "Building" step back;
  Escape steps back one level (drawer → floor → building → projects).
- **Holding hands, thumb press** (`HoldingHands.tsx`). Owner rule: no free finger moving over the
  tablet; the screen is pressed by the thumb of the hand that holds it. Both hands (cut from Kling
  Image 4.0 renders of the clip's last frame, green keyed, `public/assistant/hand-{left,right}-
  {rest,press}.webp`) hold the tablet's sides; the mouse pointer stays native. A press on the left
  half of the screen swaps the left hand to its pressing render and rolls it slightly inwards, the
  right half the right hand; the screen rings at the pressed spot. Placement comes from the render
  (shares of the tablet width, `.grip--left/right` in globals.css, `--s` scales about the grip).
  Phones (portrait tablet) show no hands: the real finger presses, with the ring only.
  Reduced motion: the thumb swaps without the roll.
- **Floor plan and virtual tour in the drawer.** `AssistantFloorDrawer` uses `PLAN_FURNISHED`
  (`public/images/floor-plan-assistant.jpg`, Kling Image 4.0 redraw of `floor-plan.jpg`: oak floors,
  tiled baths, furniture, walls unchanged, so `UNIT_SHAPES` line up as before; other pages keep
  `PLAN`). A flat's stage has a fourth tab, Tour, plus a "Virtual tour" action: the apartment
  profile's `VirtualTour` (same sample apartment, rooms, wall colours and floor finishes).
- **Performance.** The tablet screen is opaque, so controls on it drop `backdrop-filter`
  (re-blurring under a moving hologram every frame costs a lot on weak GPUs), and the scan line
  moves by `transform`, not `background-position`.

## Time of day (whole site)

`src/lib/sunClock.ts` holds one time of day for every visual view: the home map, the project
sun study, the block's 3D floor and the apartment stage. The assistant is not lit by it (owner
decision, AIL-330): its tablet has no time-of-day bar, the room, Mariam's clips, the intro and the
goodbye are always the day takes, `main.showroom` holds `--sun-dark` and `--sun-warm` at 0 for
the hologram and the open floor, and `Floor3D sun={false}` lights the floor at `MIDDAY`. It starts at
"now" in Tbilisi, is saved in `localStorage` (`seu-sun`, falls back to now after six hours) and
syncs across tabs. It writes `--sun-dark` (0 day … 1 night), `--sun-warm` (low sun) and
`--sun-az` on `<html>`.

- The control is `ui/SunDial.tsx`: a glass bar with the sun at one end and the moon at the
  other, the clock above the thumb (compact on phones). Maps (`HeroMap`, `SunStudy`) move their
  sun light and shadows with it.
- Pictures follow it with CSS for now: `.sun-img` (exposure and tint), `.sun-tint` (night blue
  and low-sun warmth) and `.sun-glow` (warm window light at night). Day, dusk and night renders
  made from the existing images can replace the grade later.

## Finished projects

Green Yard and Vasilisko have no apartments for sale, so their card on the tablet plays a presentation
film (`public/assistant/film-*.mp4|webm|jpg`, Kling, made from close-ups of the same showroom
models) with the project's facts. Mariam says only that the project is finished and lived in;
she does not send the visitor elsewhere.

## Media jobs (voice-dependent)

The voice CDN is unreachable from the development container, so work that needs the
recordings runs on GitHub Actions: edit `media/job.json` (`probe`, `trim`, `lipsync`, see
`scripts/media.py`) and push; `.github/workflows/media.yml` commits the results back
(`media/out/probe.json`, cut lines in `public/assistant/voice/`, synced clips in
`public/assistant/`). Lip sync is Wav2Lip (GAN weights) on the greeting clip (`greet-ka`, not
played since AIL-261).

## Virtual tour (apartment profile)

The apartment stage on the profile has one switcher, 3D / 2D / Plan / Tour, for a
Matterport-style tour of one sample apartment (`src/data/tour.ts`,
`src/components/apartment/VirtualTour.tsx`): 3D is its dollhouse and 2D its top-down view, both
with room markers that open the tour in that room; Plan is the line drawing; Tour has six places
to look around in, rings on the floor that walk you on, and wall colours. All media in
`public/tour/` comes from Kling:

- places: Gemini 3 Pro image edits in the style of the living-room panorama (21:9);
- walk clips `walk-<from>-<to>.mp4|webm`: Kling 2.6 with first and last frames, which are 16:9
  crops of the two places (`media/tour/frames/`), so still, clip and still meet;
- wall masks `<place>-walls.png`: the place repainted with flat magenta walls, the mask cut
  from that copy; the page multiplies the chosen colour through it over the white paint.

Kling reads its inputs from `raw.githubusercontent.com` (`media/tour/ref/`, `frames/`).

## Stage 2: AI chat

`POST /chat` on a Cloudflare Worker holding the Anthropic API key. The model gets the
project and inventory data and tools that map onto the actions above; it answers only from
that data and hands anything else to a human. The site keeps working without it.
