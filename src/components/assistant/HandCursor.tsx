"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HAND_TIP, PointingHand } from "./hands";

/*
 * Over the tablet the mouse becomes the visitor's hand: the pointer is hidden and a right hand
 * follows with its fingertip on the spot, a touch behind. Pressing dips the finger and rings the
 * screen; dragging trails a little more and the hand leans with the turn; leaving the tablet
 * slides it away and the pointer comes back. On touch screens there is no hand, only a ripple
 * and a fingertip flash where the screen was touched. Reduced motion: no lag, no lean.
 */
const REDUCE = "(prefers-reduced-motion: reduce)";
type Ripple = { id: number; x: number; y: number; touch: boolean };

export default function HandCursor({ zone }: { zone: React.RefObject<HTMLElement | null> }) {
  const handRef = useRef<HTMLDivElement>(null);
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const el = zone.current;
    const hand = handRef.current;
    if (!el || !hand) return;
    const reduce = window.matchMedia(REDUCE).matches;
    let seq = 0;
    let raf = 0;
    let inside = false;
    let down = false;
    let dragging = false;
    let tx = 0;
    let ty = 0;
    let x = 0;
    let y = 0;
    let sx = 0;
    let sy = 0;
    let tilt = 0;
    const timers: number[] = [];

    const place = () => {
      const w = hand.offsetWidth;
      const h = w * 1.3;
      hand.style.transformOrigin = `${w * HAND_TIP.x}px ${h * HAND_TIP.y}px`;
      hand.style.transform = `translate3d(${x - w * HAND_TIP.x}px, ${y - h * HAND_TIP.y}px, 0) rotate(${tilt}deg)`;
    };
    const tick = () => {
      const k = reduce ? 1 : dragging ? 0.18 : 0.4;
      const px = x;
      x += (tx - x) * k;
      y += (ty - y) * k;
      const lean = reduce ? 0 : Math.max(-16, Math.min(16, (x - px) * (dragging ? 1.4 : 0.5)));
      tilt += (lean - tilt) * 0.18;
      place();
      raf = inside || Math.abs(tx - x) + Math.abs(ty - y) > 0.5 ? requestAnimationFrame(tick) : 0;
    };
    const run = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const ripple = (cx: number, cy: number, touch: boolean) => {
      const id = ++seq;
      setRipples((r) => [...r, { id, x: cx, y: cy, touch }]);
      timers.push(window.setTimeout(() => setRipples((r) => r.filter((q) => q.id !== id)), 700));
    };

    const enter = (e: PointerEvent) => {
      inside = true;
      tx = e.clientX;
      ty = e.clientY;
      if (hand.dataset.out !== undefined) {
        x = tx;
        y = ty;
      }
      delete hand.dataset.out;
      el.dataset.hand = "on";
      run();
    };
    const onEnter = (e: PointerEvent) => e.pointerType === "mouse" && enter(e);
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      if (!inside) enter(e);
      tx = e.clientX;
      ty = e.clientY;
      if (down && !dragging && Math.hypot(tx - sx, ty - sy) > 5) {
        dragging = true;
        hand.dataset.drag = "";
      }
      run();
    };
    const onLeave = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      inside = false;
      hand.dataset.out = "";
      el.dataset.hand = "off";
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return ripple(e.clientX, e.clientY, true);
      if (e.button !== 0) return;
      down = true;
      sx = e.clientX;
      sy = e.clientY;
      hand.dataset.press = "";
      ripple(e.clientX, e.clientY, false);
    };
    const onUp = () => {
      down = false;
      dragging = false;
      delete hand.dataset.press;
      delete hand.dataset.drag;
    };

    el.addEventListener("pointerenter", onEnter);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    // Capture: controls inside the tablet stop their own pointerdown from bubbling.
    el.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      cancelAnimationFrame(raf);
      timers.forEach((id) => window.clearTimeout(id));
      el.removeEventListener("pointerenter", onEnter);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      delete el.dataset.hand;
    };
  }, [zone, mounted]);

  if (!mounted) return null;
  return createPortal(
    <>
      {ripples.map((r) => (
        <span key={r.id} className="tap-ripple" data-touch={r.touch || undefined} style={{ left: r.x, top: r.y }} aria-hidden />
      ))}
      <div ref={handRef} className="hand" data-out="" aria-hidden>
        <PointingHand className="hand__img" />
      </div>
    </>,
    document.body,
  );
}
