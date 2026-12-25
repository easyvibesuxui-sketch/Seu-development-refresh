"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { withBase } from "@/data/projects";
import { CLIP_FRAME, ROOM_WIDE } from "@/data/assistant";

/*
 * The showroom around the tablet, first person, as if standing in it: Mariam and the three scale
 * models stay in view above and beside the tablet, only a touch out of focus. The room is a wide
 * Kling still of the room the intro ends in (day, evening or night by the site clock), wider than
 * the screen so the view can turn left and right; code only places and moves it.
 *
 * - Taking the tablet: the room starts where the intro clip left it (its frame inside the wide
 *   still, CLIP_FRAME) and the view dips to the tablet.
 * - Looking around: on a computer the mouse turns the view (the room pans, eased) and the tablet
 *   in the hands lags behind the turn; on a phone the device tilt turns it where the browser
 *   allows it, and a drag on the room does the same.
 * - `look` turns the view towards one model (its middle on the still, 0..1) while that project
 *   is pointed at or open on the tablet, and `push` dollies in on it as if on rails (0 none, 1 a
 *   picked project): the model glides to the middle and comes towards the visitor; letting go
 *   glides back. `hold` keeps the view there whatever the mouse, tilt or drag do (while Mariam
 *   walks over to that model): on a phone, whose view is narrow, it stops halfway between her and
 *   the model so both stay in view, and on a wider screen it turns only as far as keeps her in the
 *   left part of the view (HOLD_MARIAM), pushing in only as far as keeps her face and the model
 *   in view; once she is there it pushes in the rest of the way.
 * - `mariam` is where her face is on the still (her place, or beside the model she walks to): the
 *   view keeps it in frame. `beside`: she stands by the model faced; on a phone the view then rests
 *   halfway between her and the model (as while she walks there), still free to drag or tilt.
 * - `low`: the tablet is lowered (a floor stands out in the room beside Mariam): the view frames
 *   her on the left, her face in view, with the room open to her right for the floor.
 * - `children` are laid over the still, moving with it (Mariam's clips, placed at CLIP_FRAME).
 * - Reduced motion: the view jumps to where it is headed (no glide) and does not follow the mouse,
 *   tilt or drag.
 */

/** The wide stills' shape (3104 x 1312). */
const BG_RATIO = ROOM_WIDE.ratio;
/** The intro clip's shape (1600 x 890): its last frame covers the screen as the room takes over. */
const CLIP_RATIO = 1600 / 890;
/** The intro's last frame inside the still (shares of its width and height). */
const FRAME = { x: CLIP_FRAME.left / 100, y: CLIP_FRAME.top / 100, w: CLIP_FRAME.width / 100, h: CLIP_FRAME.height / 100 };
/** Heights on the still (share of its height): the top of Mariam's head at her place, and the middle of the models. */
const HEAD_Y = 0.255;
const MODELS_Y = 0.552;
/** A model is framed by a point this far above its middle (the buildings rather than the plinth). */
const MODEL_UP = 0.04;
/** How far the rails push in on a picked project's model (a pointed-at one goes part of the way). */
const PUSH = { wide: 1.3, phone: 1.2 };
/** While a floor is out the view keeps Mariam's face this far across the screen (share of its width). */
const LOW_MARIAM = { wide: 0.19, phone: 0.15 };
/** The room reaches down to the tablet by this share of its height (its mask fades below 82%). */
const ROOM_FOOT = 0.86;
/** Where the view rests across the still on a phone (between Mariam and the middle model). */
const PHONE_X = 0.435;
/** While Mariam presents a model the view keeps her head at least this far in from the left (share of the screen's width). */
const HOLD_MARIAM = 0.22;
/** On a computer the intro's frame is this many screen widths wide, as before the room was widened. */
const FRAME_VW = 1.12;

/** The tablet's height while a floor is out in the room, as a share of its own (`.showroom[data-low]`). */
export const TABLET_LOW = 0.6;

/** The tablet's top edge, mirroring `.showroom` and `.tablet-dock` in globals.css; `low` while a floor is out. */
export function tabletTop(vw: number, vh: number, low = false) {
  if (vw < 768) {
    const top = 78 + Math.min(240, Math.max(64, Math.min(vh * 0.24, vh - 580)));
    return low ? Math.max(top, vh * 0.5) : top;
  }
  const w = Math.min(Math.max(vw * 0.4, 600), vw - 64, 760, Math.max(520, (vh - 340) * 1.6));
  return vh - 20 - (w / 1.6) * (low ? TABLET_LOW : 1);
}

/*
 * On a phone the intro clip is cropped to a narrow band of its width; the band follows Mariam as
 * she walks up (her face's middle across the clip, as shares of its width, by clip time in s). It
 * starts on the door still's crop and ends on the frame the room takes over from.
 */
const PHONE_DOOR_X = 0.42;
const PHONE_TRACK: [number, number][] = [
  [1.2, -1],
  [3.2, 0.62],
  [4.4, 0.62],
  [5.6, 0.55],
  [6.6, 0.5],
  [7.5, 0.49],
  [8.5, 0.43],
  [9.6, 0.38],
];

/** The intro clip's horizontal crop on a phone (its object-position, 0..1) at clip time `t` (s). */
export function introCropX(t: number, vw: number, vh: number) {
  const band = vw / Math.max(vw, vh * CLIP_RATIO);
  if (band >= 1) return 0.5;
  const toCrop = (mid: number) => clamp((mid - band / 2) / (1 - band), 0, 1);
  const keys = PHONE_TRACK.map(([at, mid]) => [at, mid < 0 ? PHONE_DOOR_X : toCrop(mid)] as const);
  if (t <= keys[0][0]) return PHONE_DOOR_X;
  for (let i = 1; i < keys.length; i++) {
    const [t1, x1] = keys[i];
    if (t > t1) continue;
    const [t0, x0] = keys[i - 1];
    const p = (t - t0) / (t1 - t0);
    return x0 + (x1 - x0) * p * p * (3 - 2 * p);
  }
  return keys[keys.length - 1][1];
}

type Box = { w: number; h: number; left: number; top: number; minX: number; maxX: number; panUp: number; panDown: number; phone: boolean };

/** The room's resting place: the models' middle just above the tablet, Mariam's head inside the top edge. */
function layout(vw: number, vh: number): Box {
  const top0 = tabletTop(vw, vh);
  if (vw < 768) {
    // Her head just under the top bar's buttons, the models above the tablet.
    const h = Math.max((top0 - 64) / (MODELS_Y - HEAD_Y), vw / BG_RATIO);
    const w = h * BG_RATIO;
    const left = Math.min(0, Math.max(vw - w, vw / 2 - PHONE_X * w));
    return { w, h, left, top: 64 - HEAD_Y * h, minX: vw - w - left, maxX: -left, panUp: 0, panDown: 0, phone: true };
  }
  // Mariam and the models as large as in the intro's frame; the rest of the still is room to turn.
  const w = (vw * FRAME_VW) / FRAME.w;
  const h = w / BG_RATIO;
  const top = Math.min(0, Math.max(top0 - MODELS_Y * h, 12 - HEAD_Y * h));
  const left = (vw - w) / 2;
  // Looking up or down moves the room only as far as the still reaches: its top edge never comes
  // below the top of the screen, its bottom edge never rises above the tablet's top.
  const pan = vh * 0.035;
  return { w, h, left, top, minX: left, maxX: -left, panUp: clamp(top + h - top0, 0, pan), panDown: clamp(-top, 0, pan), phone: false };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A place across and down the still (shares of its width and height). */
export type Spot = { x: number; y: number };
type Focus = { look: Spot | null; hold: number | null; push: number; low: boolean; mariam: Spot; beside: boolean };
/** Where the view is headed: the room's offset from its resting place (px) and how far it is pushed in. */
type Aim = { x: number; y: number; z: number };

/**
 * Where the view goes for what is open (null: nowhere in particular, the mouse or a drag decides).
 * The still sits at (box.left, box.top) scaled by z from its top-left corner, so a point (fx, fy)
 * on it lands at box.left + x + z * fx * box.w across and box.top + y + z * fy * box.h down.
 */
function framing(box: Box, vw: number, vh: number, f: Focus): Aim | null {
  if (!f.low && !f.look) return null;
  const T = tabletTop(vw, vh, f.low);
  const bar = box.phone ? 70 : 86;
  // Her face never under the top bar's buttons (on a phone they span the width).
  const faceMin = box.phone ? bar + 30 : Math.max(bar - 24, vh * 0.08);
  const at = (fx: number, fy: number, z: number) => ({ x: box.left + z * fx * box.w, y: box.top + z * fy * box.h });
  const { x: mariam, y: FACE_Y } = f.mariam;
  let x: number;
  let y: number;
  let z: number;
  if (f.low) {
    // Mariam on the left, her face just under the top bar, and pushed in far enough that the
    // room still reaches down to the lowered tablet.
    const faceY = Math.max(faceMin, bar + 0.1 * (T - bar));
    z = Math.max(1, (T - faceY) / ((ROOM_FOOT - FACE_Y) * box.h));
    const face = at(mariam, FACE_Y, z);
    x = (box.phone ? LOW_MARIAM.phone : LOW_MARIAM.wide) * vw - face.x;
    y = faceY - face.y;
  } else {
    const { x: fx, y: my } = f.look!;
    const fy = my - MODEL_UP;
    const keep = f.hold !== null || (box.phone && f.beside);
    // The model's buildings a little below the middle of the room's band above the tablet.
    const Y = bar + 0.62 * (T - bar);
    const full = 1 + ((box.phone ? PUSH.phone : PUSH.wide) - 1) * f.push;
    z = full;
    const span = Math.abs(fx - mariam) * box.w;
    // Mariam's face is kept in view wherever she stands in the frame: while she presents the
    // model well inside it, otherwise at least her eyes under the top edge, the model then sitting
    // a little lower behind the tablet rather than her face being cut. A model far from her
    // (she is out of the frame) gets the whole push.
    const inFrame = keep || span < vw * 0.55;
    const faceLim = keep || box.phone ? faceMin : Math.max(bar * 0.7, vh * 0.075);
    if (keep && span > 0) z = Math.min(z, ((box.phone ? 0.84 : 0.86 - HOLD_MARIAM) * vw) / span);
    if (inFrame && fy > FACE_Y) z = Math.min(z, (Y - faceLim) / ((fy - FACE_Y) * box.h));
    // Picked, it always comes some way towards the visitor.
    if (!keep) z = Math.max(z, 1 + (full - 1) * 0.4);
    z = Math.max(1, z);
    x = vw / 2 - at(keep && box.phone ? (fx + mariam) / 2 : fx, 0, z).x;
    if (keep && !box.phone) x = Math.max(x, HOLD_MARIAM * vw - at(mariam, 0, z).x);
    // In the frame, her face is never cut by its side either (the model then sits a little off the middle).
    const edge = (box.phone ? 0.14 : 0.08) * vw;
    if (inFrame && !keep) x = mariam > fx ? Math.min(x, vw - edge - at(mariam, 0, z).x) : Math.max(x, edge - at(mariam, 0, z).x);
    y = Y - at(0, fy, z).y;
    if (inFrame) y = Math.max(y, faceLim - at(0, FACE_Y, z).y);
  }
  // The still always covers the screen across, its top edge never comes below the top of the
  // screen and its foot reaches the tablet.
  x = clamp(x, vw - box.left - z * box.w, -box.left);
  y = Math.min(-box.top, Math.max(T - box.top - ROOM_FOOT * z * box.h, y));
  return { x, y, z };
}

export default function AssistantRoom({
  phase,
  look,
  push = 0,
  hold = null,
  low = false,
  mariam,
  beside = false,
  intro,
  onSway,
  children,
}: {
  phase: "day" | "dusk" | "night";
  /** The model to face, as its middle on the still (0..1 across and down), or null. */
  look: Spot | null;
  /** How far to push in on that model: 0 not at all, 1 all the way (a picked project). */
  push?: number;
  /** The model to turn to and stay on, over the mouse, tilt and drag (0..1 across), or null. */
  hold?: number | null;
  /** The tablet is lowered: a floor stands out in the room beside Mariam. */
  low?: boolean;
  /** The middle of Mariam's face on the still (0..1 across and down): at her place or beside a model. */
  mariam: Spot;
  /** Mariam stands beside the model faced (`look`). */
  beside?: boolean;
  /** True when the room takes over from the intro clip's last frame. */
  intro: boolean;
  /** Moves the tablet in the hands (px) as it trails the turn; 0, 0 at rest. */
  onSway: (x: number, y: number) => void;
  children?: ReactNode;
}) {
  const room = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const focus = useRef<Focus>({ look, hold, push, low, mariam, beside });
  const wake = useRef<() => void>(() => {});

  useEffect(() => {
    const fit = () => setBox(layout(window.innerWidth, window.innerHeight));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  const lookX = look?.x ?? null;
  const lookY = look?.y ?? null;
  const { x: mariamX, y: mariamY } = mariam;
  useEffect(() => {
    focus.current = { look: lookX === null || lookY === null ? null : { x: lookX, y: lookY }, hold, push, low, mariam: { x: mariamX, y: mariamY }, beside };
    wake.current();
  }, [lookX, lookY, hold, push, low, mariamX, mariamY, beside]);

  useEffect(() => {
    const el = room.current;
    if (!box || !el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const minX = (z: number) => vw - box.left - z * box.w;
    const place = (x: number, y: number, s: number) => (el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${s.toFixed(4)})`);

    // Reduced motion: the view jumps to what is open and stays put otherwise.
    if (still) {
      const jump = () => {
        const f = framing(box, vw, vh, focus.current);
        if (f) place(f.x, f.y, f.z);
        else el.style.transform = "none";
      };
      wake.current = jump;
      jump();
      return () => {
        wake.current = () => {};
      };
    }

    // Where the view is headed (px from rest, and the push-in) and where the room and the hands are now.
    const aim = { x: 0, y: 0, z: 1 };
    // Where the mouse alone would turn it (a computer).
    const mouse = { x: 0, y: 0 };
    const cam = { x: 0, y: 0, z: 1 };
    const hands = { x: 0, y: 0 };
    let drag = 0;
    let tilt = 0;
    let framed: number | null = null;
    // How the view is turned, by the input, whatever the screen's width: a mouse turns it by
    // pointing, a finger drags it and the device's tilt turns it (a phone, a touch tablet). A
    // device with both switches to the one used last.
    let touch = box.phone || window.matchMedia("(pointer: coarse)").matches;
    // Mariam walking over to a model, or a floor out beside her: the view stays where it is put.
    const locked = () => focus.current.hold !== null || focus.current.low;

    // The intro clip's last frame fills the viewport (cover): start with the still's matching
    // frame scaled up over it, the frame's width on the clip's width, centred on it vertically.
    const cw = Math.max(vw, vh * CLIP_RATIO);
    const ch = cw / CLIP_RATIO;
    const s0 = cw / (FRAME.w * box.w);
    const from = {
      s: s0,
      x: (vw - cw) * (box.phone ? introCropX(Infinity, vw, vh) : 0.5) - box.left - s0 * FRAME.x * box.w,
      y: (vh - ch) / 2 + ch / 2 - box.top - s0 * (FRAME.y + FRAME.h / 2) * box.h,
    };
    let t0 = intro ? performance.now() + 200 : -Infinity;
    const INTRO_MS = 1400;

    const update = () => {
      const f = framing(box, vw, vh, focus.current);
      if (f && locked()) {
        aim.x = f.x;
        aim.y = f.y;
        aim.z = f.z;
        // Touch keeps this view as the resting point a drag or tilt starts from afterwards
        // (and does not turn again to the model it is already facing when the hold ends).
        drag = f.x - tilt;
        framed = f.x;
        return;
      }
      // With touch a new framing (a model picked, or pushed in further) becomes the resting point a
      // drag starts from; leaving the project glides the view back to where it rests.
      if (f && (framed === null || Math.abs(f.x - framed) > 0.5)) drag = f.x - tilt;
      else if (!f && framed !== null) drag = -tilt;
      framed = f ? f.x : null;
      aim.z = f ? f.z : 1;
      if (touch) {
        aim.x = clamp(drag + tilt, minX(aim.z), box.maxX);
        aim.y = f ? f.y : 0;
      } else {
        aim.x = f ? f.x : mouse.x;
        // Looking up never brings the top edge of a pushed-in still below the top of the screen.
        aim.y = f ? Math.min(-box.top, f.y + mouse.y) : mouse.y;
      }
    };

    let raf = 0;
    const frame = (now: number) => {
      raf = 0;
      update();
      cam.x += (aim.x - cam.x) * 0.07;
      cam.y += (aim.y - cam.y) * 0.07;
      cam.z += (aim.z - cam.z) * 0.06;
      // The hands follow more slowly, so the tablet trails the turn and settles back.
      hands.x += (cam.x - hands.x) * 0.05;
      hands.y += (cam.y - hands.y) * 0.05;
      const p = clamp((now - t0) / INTRO_MS, 0, 1);
      const e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
      place(from.x + (cam.x - from.x) * e, from.y + (cam.y - from.y) * e, from.s + (cam.z - from.s) * e);
      if (!box.phone) onSway(clamp((hands.x - cam.x) * 0.35, -14, 14), clamp((hands.y - cam.y) * 0.35, -8, 8));
      const moving =
        p < 1 || Math.abs(aim.x - cam.x) + Math.abs(aim.y - cam.y) + Math.abs(cam.x - hands.x) + Math.abs(cam.y - hands.y) > 0.3 || Math.abs(aim.z - cam.z) > 0.0005;
      if (moving) raf = requestAnimationFrame(frame);
    };
    const go = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    wake.current = go;
    if (!intro) t0 = -Infinity;
    go();

    // A mouse: pointing turns the view (looking right pans the room left). Not on a phone's
    // layout, whose narrow view is dragged.
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || box.phone) return;
      touch = false;
      const mx = clamp((e.clientX / vw) * 2 - 1, -1, 1);
      const my = clamp((e.clientY / vh) * 2 - 1, -1, 1);
      mouse.x = -mx * box.maxX * 0.85;
      mouse.y = -my * (my < 0 ? box.panDown : box.panUp);
      go();
    };
    // A finger (or, on a phone's layout, a mouse too) drags the room; the device's tilt turns it
    // where the browser reports it. The tablet itself and the controls keep their own touches.
    let start: { x: number; d: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && !box.phone) return;
      if (e.pointerType !== "mouse" && !touch) {
        touch = true;
        drag = cam.x - tilt;
      }
      start = { x: e.clientX, d: drag };
      el.setPointerCapture?.(e.pointerId);
    };
    const onDrag = (e: PointerEvent) => {
      if (!start) return;
      if (locked()) {
        start = { x: e.clientX, d: drag };
        return;
      }
      drag = clamp(start.d + (e.clientX - start.x), minX(aim.z) - tilt, box.maxX - tilt);
      go();
    };
    const onUp = () => (start = null);
    let g0: number | null = null;
    const onTilt = (e: DeviceOrientationEvent) => {
      if (!touch || e.gamma === null) return;
      g0 ??= e.gamma;
      tilt = clamp((e.gamma - g0) / 25, -1, 1) * Math.max(box.maxX, -box.minX) * -0.8;
      go();
    };

    window.addEventListener("pointermove", onMove);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onDrag);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    window.addEventListener("deviceorientation", onTilt);
    return () => {
      cancelAnimationFrame(raf);
      wake.current = () => {};
      window.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onDrag);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      window.removeEventListener("deviceorientation", onTilt);
      onSway(0, 0);
    };
    // `intro` only matters when the room first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box, onSway]);

  return (
    <div className="absolute inset-0 overflow-hidden" aria-hidden>
      {box && (
        <div ref={room} className="room" style={{ width: box.w, height: box.h, left: box.left, top: box.top }}>
          {(["day", "dusk", "night"] as const).map((p) => (
            <img key={p} src={withBase(ROOM_WIDE.src[p])} alt="" draggable={false} className="room__img" style={{ opacity: phase === p ? 1 : 0 }} />
          ))}
          {children}
        </div>
      )}
      <div className="room__vignette" />
    </div>
  );
}
