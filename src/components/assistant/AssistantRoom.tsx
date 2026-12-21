"use client";

import { useEffect, useRef, useState } from "react";
import { withBase } from "@/data/projects";
import { TABLET_BACKDROP } from "@/data/assistant";

/*
 * The showroom around the tablet, first person, as if standing in it: Mariam and the three scale
 * models stay in view above and beside the tablet, only a touch out of focus. The room is the
 * Kling still of the hand-over clip's last frame (day, evening or night by the site clock); code
 * only places and moves it.
 *
 * - Taking the tablet: the room starts where the clip left it and the view dips to the tablet.
 * - Looking around: on a computer the mouse turns the view a little (the room pans, eased) and the
 *   tablet in the hands lags behind the turn; on a phone the device tilt turns it where the browser
 *   allows it, and a drag on the room does the same.
 * - `look` turns the view towards one model (its place across the still, 0..1) while that project
 *   is pointed at or open on the tablet.
 * - Reduced motion: the room stands still.
 */

/** tablet-bg-*.jpg are 1600 x 900. */
const BG_RATIO = 16 / 9;
/** Heights on the still (share of its height): the top of Mariam's head and the middle of the models. */
const HEAD_Y = 0.17;
const MODELS_Y = 0.52;
/** Where the view rests across the still on a phone (between Mariam and the middle model). */
const PHONE_X = 0.4;

/** The tablet's top edge, mirroring `.tablet-dock` in globals.css. */
export function tabletTop(vw: number, vh: number) {
  if (vw < 768) return 78 + Math.min(130, Math.max(64, vh * 0.14));
  const w = Math.min(Math.max(vw * 0.62, 760), vw - 64, 1080, (vh - 200) * 1.6);
  return vh - 20 - w / 1.6;
}

type Box = { w: number; h: number; left: number; top: number; minX: number; maxX: number; panY: number; phone: boolean };

/** The room's resting place: the models' middle just above the tablet, Mariam's head inside the top edge. */
function layout(vw: number, vh: number): Box {
  const top0 = tabletTop(vw, vh);
  if (vw < 768) {
    // Her head just under the top bar's buttons, the models above the tablet.
    const h = Math.max((top0 - 64) / (MODELS_Y - HEAD_Y), vw / BG_RATIO);
    const w = h * BG_RATIO;
    const left = Math.min(0, Math.max(vw - w, vw / 2 - PHONE_X * w));
    return { w, h, left, top: 64 - HEAD_Y * h, minX: vw - w - left, maxX: -left, panY: 0, phone: true };
  }
  const w = vw * 1.12;
  const h = w / BG_RATIO;
  const top = Math.min(0, Math.max(top0 - MODELS_Y * h, 12 - HEAD_Y * h));
  const left = (vw - w) / 2;
  return { w, h, left, top, minX: left, maxX: -left, panY: vh * 0.035, phone: false };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export default function AssistantRoom({
  phase,
  look,
  intro,
  onSway,
}: {
  phase: "day" | "dusk" | "night";
  /** The model to face, as its place across the still (0..1), or null. */
  look: number | null;
  /** True when the room takes over from the hand-over clip's last frame. */
  intro: boolean;
  /** Moves the tablet in the hands (px) as it trails the turn; 0, 0 at rest. */
  onSway: (x: number, y: number) => void;
}) {
  const room = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const lookRef = useRef(look);
  const wake = useRef<() => void>(() => {});

  useEffect(() => {
    const fit = () => setBox(layout(window.innerWidth, window.innerHeight));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  useEffect(() => {
    lookRef.current = look;
    wake.current();
  }, [look]);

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

    // The hand-over clip's last frame fills the viewport (cover, as the clip): start from it.
    const cw = Math.max(vw, vh * BG_RATIO);
    const ch = cw / BG_RATIO;
    const from = { s: cw / box.w, x: (vw - cw) * (box.phone ? 0.42 : 0.5) - box.left, y: (vh - ch) / 2 - box.top };
    let t0 = intro ? performance.now() + 200 : -Infinity;
    const INTRO_MS = 1400;

    const towards = (frac: number) => clamp(vw / 2 - (box.left + frac * box.w), box.minX, box.maxX);
    const update = () => {
      const l = lookRef.current;
      if (l !== lookAim) {
        lookAim = l;
        // On a phone the turn to a model becomes the new resting point a drag starts from.
        if (l !== null && box.phone) drag = towards(l) - tilt;
      }
      if (box.phone) aim.x = clamp(drag + tilt, box.minX, box.maxX);
      else {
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

    // A computer: the pointer turns the view (looking right pans the room left).
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || box.phone) return;
      const mx = clamp((e.clientX / vw) * 2 - 1, -1, 1);
      const my = clamp((e.clientY / vh) * 2 - 1, -1, 1);
      mouse.x = -mx * box.maxX * 0.85;
      mouse.y = -my * box.panY;
      go();
    };
    // A phone: drag the room, or tilt the phone where the browser reports it.
    let start: { x: number; d: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (!box.phone) return;
      start = { x: e.clientX, d: drag };
      el.setPointerCapture?.(e.pointerId);
    };
    const onDrag = (e: PointerEvent) => {
      if (!start) return;
      drag = clamp(start.d + (e.clientX - start.x), box.minX - tilt, box.maxX - tilt);
      go();
    };
    const onUp = () => (start = null);
    let g0: number | null = null;
    const onTilt = (e: DeviceOrientationEvent) => {
      if (!box.phone || e.gamma === null) return;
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
            <img key={p} src={withBase(TABLET_BACKDROP[p])} alt="" draggable={false} className="room__img" style={{ opacity: phase === p ? 1 : 0 }} />
          ))}
        </div>
      )}
      <div className="room__vignette" />
    </div>
  );
}
