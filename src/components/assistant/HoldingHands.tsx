"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { withBase } from "@/data/projects";

/*
 * The visitor's own two hands holding the tablet, first person, the same hands (Kling renders)
 * that take it from Mariam at the end of the handover clip, as if talking to Mariam through it:
 * the left hand holds it and stays still, the right one presses. The mouse pointer stays as it
 * is; every press anywhere on the screen, mouse or finger, dips the right thumb and rings the
 * screen where it was pressed. Reduced motion: the thumb swaps without the dip.
 */
type Ripple = { id: number; x: number; y: number; touch: boolean };

export default function HoldingHands({ zone }: { zone: React.RefObject<HTMLElement | null> }) {
  const [press, setPress] = useState(false);
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const [mounted, setMounted] = useState(false);
  const since = useRef(0);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const el = zone.current;
    if (!el) return;
    let seq = 0;
    const timers: number[] = [];
    const ripple = (x: number, y: number, touch: boolean) => {
      const id = ++seq;
      setRipples((r) => [...r, { id, x, y, touch }]);
      timers.push(window.setTimeout(() => setRipples((r) => r.filter((q) => q.id !== id)), 700));
    };
    const onDown = (e: PointerEvent) => {
      const touch = e.pointerType !== "mouse";
      if (!touch && e.button !== 0) return;
      ripple(e.clientX, e.clientY, touch);
      since.current = performance.now();
      setPress(true);
    };
    // A quick click still shows the whole press.
    const onUp = () => {
      const left = Math.max(0, 220 - (performance.now() - since.current));
      timers.push(window.setTimeout(() => setPress(false), left));
    };
    // Capture: controls inside the tablet stop their own pointerdown from bubbling.
    el.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      el.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [zone]);

  return (
    <>
      <span aria-hidden className="grip grip--left">
        <img src={withBase("/assistant/hand-left-rest.webp")} alt="" className="grip__img" draggable={false} />
      </span>
      <span aria-hidden className="grip grip--right" data-press={press || undefined}>
        <img src={withBase("/assistant/hand-right-rest.webp")} alt="" className="grip__img" draggable={false} />
        <img src={withBase("/assistant/hand-right-press.webp")} alt="" className="grip__img grip__img--press" draggable={false} />
      </span>
      {mounted &&
        createPortal(
          ripples.map((r) => <span key={r.id} className="tap-ripple" data-touch={r.touch || undefined} style={{ left: r.x, top: r.y }} aria-hidden />),
          document.body,
        )}
    </>
  );
}
