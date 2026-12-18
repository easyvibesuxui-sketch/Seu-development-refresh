"use client";

import { useEffect, useRef, useState } from "react";
import { unitsOn } from "@/data/inventory";
import type { Lang } from "@/data/assistant";

/*
 * The block as a hologram on the tablet: a stack of cyan floors over a glowing emitter, turning
 * slowly. Pointing at a floor lights it and names it; clicking lifts it out of the stack and the
 * tablet opens it. Drag turns the stack (and tips it, with a mouse); the arrow keys walk the
 * floors and Enter opens one.
 */
const REDUCE = "(prefers-reduced-motion: reduce)";

export default function HoloBlock({
  block,
  floors,
  lang,
  picked,
  onPick,
}: {
  block: string;
  floors: number;
  lang: Lang;
  /** A floor being opened: it lifts out while the rest steps back. */
  picked: number | null;
  onPick: (floor: number) => void;
}) {
  const t = (en: string, ka: string) => (lang === "ka" ? ka : en);
  const rootRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const view = useRef({ a: -32, t: 62 });
  const spin = useRef(0.06);
  const resting = useRef(false);
  const moved = useRef(false);
  const [u, setU] = useState(1);
  const [hover, setHover] = useState<number | null>(null);

  // One unit scales the model to the screen it is on.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setU(Math.max(0.45, Math.min(e.contentRect.width / 560, e.contentRect.height / 520))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const paint = () => {
    const v = view.current;
    worldRef.current?.style.setProperty("--a", `${v.a}deg`);
    worldRef.current?.style.setProperty("--t", `${v.t}deg`);
  };

  // A slow turn until the visitor points at the model.
  useEffect(() => {
    paint();
    const reduce = window.matchMedia(REDUCE).matches;
    let raf = 0;
    const tick = () => {
      if (!reduce && !resting.current && Math.abs(spin.current) > 0.005) {
        view.current.a += spin.current;
        paint();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    moved.current = false;
    let x = e.clientX;
    let y = e.clientY;
    const mouse = e.pointerType === "mouse";
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x;
      const dy = ev.clientY - y;
      if (Math.abs(dx) + Math.abs(dy) > 4) moved.current = true;
      view.current.a += dx * 0.4;
      if (mouse) view.current.t = Math.min(78, Math.max(40, view.current.t - dy * 0.2));
      x = ev.clientX;
      y = ev.clientY;
      paint();
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      spin.current = 0;
      // The click that ends a drag must not open a floor; the next one (or Enter) may.
      window.setTimeout(() => (moved.current = false), 0);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const pick = (f: number) => {
    if (moved.current || f < 2 || picked !== null) return;
    onPick(f);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    const cur = hover ?? Math.max(2, Math.round(floors / 2));
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      setHover(Math.min(floors, Math.max(2, cur + (e.key === "ArrowUp" ? 1 : -1))));
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      spin.current = 0;
      view.current.a += e.key === "ArrowLeft" ? -15 : 15;
      paint();
    } else if ((e.key === "Enter" || e.key === " ") && hover) {
      e.preventDefault();
      pick(hover);
    }
  };

  const W = 300 * u;
  const D = 150 * u;
  const fh = Math.min(17 * u, (330 * u) / floors);
  const tall = fh * floors;
  const shown = picked ?? hover;
  const flats = shown ? unitsOn(block, shown) : [];
  const free = flats.filter((f) => f.status === "available").length;

  return (
    <div
      ref={rootRef}
      className="holo absolute inset-0 cursor-grab select-none outline-none [touch-action:pan-y] active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/70"
      tabIndex={0}
      role="group"
      aria-roledescription={t("hologram", "ჰოლოგრამა")}
      aria-label={t(
        `Block ${block.slice(1)}, ${floors} floors. Up and down arrows choose a floor, Enter opens it; left and right turn the block.`,
        `ბლოკი ${block.slice(1)}, ${floors} სართული. ზემოთ და ქვემოთ ისრებით აირჩიეთ სართული, Enter-ით გახსენით; მარცხნივ და მარჯვნივ ისრებით მოატრიალეთ.`,
      )}
      onPointerDown={onPointerDown}
      onPointerEnter={() => (resting.current = true)}
      onPointerLeave={() => {
        resting.current = false;
        setHover(null);
      }}
      onKeyDown={onKeyDown}
    >
      <div aria-hidden className="holo__beam" />
      <div
        ref={worldRef}
        className="holo__world"
        style={{
          width: W,
          height: D,
          marginLeft: -W / 2,
          marginTop: -D / 2 + tall * 0.32,
          transform: "rotateX(var(--t)) rotateZ(var(--a))",
        }}
      >
        {/* Emitter on the ground: rings of light under the block. */}
        <div aria-hidden className="holo__grid" style={{ left: -W * 0.45, top: -D * 1.4, width: W * 1.9, height: W * 1.9 * 1, transform: "translateZ(-2px)" }} />
        {Array.from({ length: floors }, (_, i) => {
          const f = i + 1;
          const on = shown === f;
          // While a floor opens, the ones above rise away and the rest sink and fade.
          const lift = picked === null ? 0 : f === picked ? 26 * u : f > picked ? 70 * u : -10 * u;
          const slide = picked === f ? D * 0.35 : 0;
          return (
            <div
              key={f}
              className="holo__floor"
              data-on={on || undefined}
              data-off={f < 2 || undefined}
              data-picked={picked === f || undefined}
              style={{ transform: `translateZ(${i * fh + lift}px) translateY(${slide}px)`, "--fo": picked !== null && picked !== f ? 0.2 : 1 } as React.CSSProperties}
              onPointerEnter={() => f >= 2 && picked === null && setHover(f)}
              onClick={() => pick(f)}
            >
              <div className="holo__plate" style={{ transform: `translateZ(${fh}px)` }} />
              <div className="holo__face" style={{ left: 0, top: 0, width: W, height: fh, transformOrigin: "top", transform: "rotateX(90deg)" }} />
              <div className="holo__face" style={{ left: 0, top: D - fh, width: W, height: fh, transformOrigin: "bottom", transform: "rotateX(-90deg)" }} />
              <div className="holo__face" style={{ left: 0, top: 0, width: fh, height: D, transformOrigin: "left", transform: "rotateY(-90deg)" }} />
              <div className="holo__face" style={{ left: W - fh, top: 0, width: fh, height: D, transformOrigin: "right", transform: "rotateY(90deg)" }} />
            </div>
          );
        })}
      </div>
      <div aria-hidden className="holo__scan" />

      {/* The floor under the finger, named, as on a sales tower card. */}
      <div
        className={`pointer-events-none absolute right-3 top-3 w-[min(220px,44%)] rounded-[16px] border border-[rgb(104_240_255/0.35)] bg-[#06121c]/75 p-3 text-white shadow-[0_0_30px_rgb(104_240_255/0.15)] backdrop-blur transition-opacity duration-300 sm:right-5 sm:top-5 sm:p-4 ${shown ? "opacity-100" : "opacity-0"}`}
        aria-live="polite"
      >
        {shown && (
          <>
            <p className="label text-[11px] uppercase tracking-[0.18em] text-[#8ff4ff]">
              {t("Block", "ბლოკი")} {block.slice(1)}
            </p>
            <p className="title-m mt-1 text-[22px] leading-none sm:text-[26px]">
              {t("Floor", "სართული")} {shown}
            </p>
            <p className="mt-2 text-[12px] text-white/80 sm:text-[13px]">{lang === "ka" ? `${flats.length}-დან ${free} თავისუფალი` : `${free} of ${flats.length} available`}</p>
            {picked === null && <p className="mt-2 hidden text-[12px] text-[#8ff4ff] sm:block">{t("Click to open", "დააჭირეთ და გაიხსნება")}</p>}
          </>
        )}
      </div>
      <p className="label pointer-events-none absolute bottom-3 left-3 rounded-full bg-[#06121c]/70 px-3 py-1.5 text-[11px] text-[#bdf8ff] ring-1 ring-[rgb(104_240_255/0.3)] sm:bottom-4 sm:left-4 sm:text-[12px]">
        {t("Point at a floor · drag to turn", "მიიტანეთ სართულზე · დრეგით მოატრიალეთ")}
      </p>
    </div>
  );
}
