"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { withBase } from "@/data/projects";
import { CLIP_FRAME, MARIAM_X, ROOM_WIDE } from "@/data/assistant";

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
 * - `look` turns the view towards one model (its place across the still, 0..1) while that project
 *   is pointed at or open on the tablet; `hold` turns it there and keeps it there whatever the
 *   mouse, tilt or drag do (while Mariam presents that model; on a phone, whose view is narrow,
 *   it stops halfway between her and the model so both stay in view, and on a wider screen it
 *   turns only as far as keeps her in the left part of the view, HOLD_MARIAM).
 * - `children` are laid over the still, moving with it (Mariam's clips, placed at CLIP_FRAME).
 * - Reduced motion: the room stands still.
 */

/** The wide stills' shape (3104 x 1312). */
const BG_RATIO = ROOM_WIDE.ratio;
/** The intro clip's shape (1600 x 890): its last frame covers the screen as the room takes over. */
const CLIP_RATIO = 1600 / 890;
/** The intro's last frame inside the still (shares of its width and height). */
const FRAME = { x: CLIP_FRAME.left / 100, y: CLIP_FRAME.top / 100, w: CLIP_FRAME.width / 100, h: CLIP_FRAME.height / 100 };
/** Heights on the still (share of its height): the top of Mariam's head and the middle of the models. */
const HEAD_Y = 0.255;
const MODELS_Y = 0.552;
/** Where the view rests across the still on a phone (between Mariam and the middle model). */
const PHONE_X = 0.435;
/** While Mariam presents a model the view keeps her head at least this far in from the left (share of the screen's width). */
const HOLD_MARIAM = 0.22;
/** On a computer the intro's frame is this many screen widths wide, as before the room was widened. */
const FRAME_VW = 1.12;

/** The tablet's top edge, mirroring `.tablet-dock` in globals.css. */
export function tabletTop(vw: number, vh: number) {
  if (vw < 768) return 78 + Math.min(130, Math.max(64, vh * 0.14));
  const w = Math.min(Math.max(vw * 0.62, 760), vw - 64, 1080, (vh - 200) * 1.6);
  return vh - 20 - w / 1.6;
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

export default function AssistantRoom({
  phase,
  look,
  hold = null,
  intro,
  onSway,
  children,
}: {
  phase: "day" | "dusk" | "night";
  /** The model to face, as its place across the still (0..1), or null. */
  look: number | null;
  /** The model to turn to and stay on, over the mouse, tilt and drag (0..1), or null. */
  hold?: number | null;
  /** True when the room takes over from the intro clip's last frame. */
  intro: boolean;
  /** Moves the tablet in the hands (px) as it trails the turn; 0, 0 at rest. */
  onSway: (x: number, y: number) => void;
  children?: ReactNode;
}) {
  const room = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const lookRef = useRef(look);
  const holdRef = useRef(hold);
  const wake = useRef<() => void>(() => {});

  useEffect(() => {
    const fit = () => setBox(layout(window.innerWidth, window.innerHeight));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  useEffect(() => {
    lookRef.current = look;
    holdRef.current = hold;
    wake.current();
  }, [look, hold]);

  useEffect(() => {
    const el = room.current;
    if (!box || !el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) {
      el.style.transform = "none";
      return;
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // Where the turn is headed (px from rest) and where the room and the hands are now.
    const aim = { x: 0, y: 0 };
    // Where the mouse alone would turn it (a computer).
    const mouse = { x: 0, y: 0 };
    const cam = { x: 0, y: 0 };
    const hands = { x: 0, y: 0 };
    let drag = 0;
    let tilt = 0;
    let lookAim: number | null = null;
    // How the view is turned, by the input, whatever the screen's width: a mouse turns it by
    // pointing, a finger drags it and the device's tilt turns it (a phone, a touch tablet). A
    // device with both switches to the one used last.
    let touch = box.phone || window.matchMedia("(pointer: coarse)").matches;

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

    const towards = (frac: number) => clamp(vw / 2 - (box.left + frac * box.w), box.minX, box.maxX);
    const update = () => {
      const held = holdRef.current;
      if (held !== null) {
        aim.x = box.phone
          ? towards((held + MARIAM_X / 100) / 2)
          : clamp(Math.max(towards(held), HOLD_MARIAM * vw - box.left - (MARIAM_X / 100) * box.w), box.minX, box.maxX);
        aim.y = 0;
        // Touch keeps this view as the resting point a drag or tilt starts from afterwards
        // (and does not turn again to the model it is already facing when the hold ends).
        drag = aim.x - tilt;
        lookAim = lookRef.current;
        return;
      }
      const l = lookRef.current;
      if (l !== lookAim) {
        lookAim = l;
        // With touch the turn to a model becomes the new resting point a drag starts from.
        if (l !== null) drag = towards(l) - tilt;
      }
      if (touch) {
        aim.x = clamp(drag + tilt, box.minX, box.maxX);
        aim.y = 0;
      } else {
        aim.x = lookAim !== null ? towards(lookAim) : mouse.x;
        aim.y = mouse.y;
      }
    };

    let raf = 0;
    const frame = (now: number) => {
      raf = 0;
      update();
      cam.x += (aim.x - cam.x) * 0.07;
      cam.y += (aim.y - cam.y) * 0.07;
      // The hands follow more slowly, so the tablet trails the turn and settles back.
      hands.x += (cam.x - hands.x) * 0.05;
      hands.y += (cam.y - hands.y) * 0.05;
      const p = clamp((now - t0) / INTRO_MS, 0, 1);
      const e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
      const s = from.s + (1 - from.s) * e;
      const x = from.x + (cam.x - from.x) * e;
      const y = from.y + (cam.y - from.y) * e;
      el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${s.toFixed(4)})`;
      if (!box.phone) onSway(clamp((hands.x - cam.x) * 0.35, -14, 14), clamp((hands.y - cam.y) * 0.35, -8, 8));
      const moving = p < 1 || Math.abs(aim.x - cam.x) + Math.abs(aim.y - cam.y) + Math.abs(cam.x - hands.x) + Math.abs(cam.y - hands.y) > 0.3;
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
      if (holdRef.current !== null) {
        start = { x: e.clientX, d: drag };
        return;
      }
      drag = clamp(start.d + (e.clientX - start.x), box.minX - tilt, box.maxX - tilt);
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
