"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { unitsOn } from "@/data/inventory";
import { withBase } from "@/data/projects";
import type { Lang } from "@/data/assistant";
import { HOLO_HANDOFF } from "@/components/project/Floor3D";

/*
 * The block as a hologram on the tablet, made with Kling: one render of the Varketili tower as
 * cyan light over an emitter (public/assistant/holo.webp) and a seamless idle loop of it
 * (holo-loop.webm|mp4: the light shimmers, a scan band climbs, the rings pulse). The render has
 * twelve floors above the ground floor; every block is built from its own horizontal slices
 * (roof, the balcony floors, the floors with fins, the ground floor, the emitter) so the stack
 * on screen always has the block's real floor count. It powers on like a projector: the disc,
 * the beam, then the floors bottom up. Pointing at a floor lights its slice and names it; a click
 * (or Enter) lifts that slice a little out of the block as the rest clears, and the floor rises
 * from it out of the tablet into the room (Floor3D's "holo" intro takes over in the same spot,
 * reported by `onLift`). The arrow keys walk the floors. Reduced motion shows the still render,
 * no power-on.
 */
const REDUCE = "(prefers-reduced-motion: reduce)";

function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** The media are cropped to this box of the Kling render; slice positions are in its pixels. */
const SRC_W = 1360;
type Band = [top: number, bottom: number];
const ROOF: Band = [0, 82];
const TOP_FLOOR: Band = [82, 189];
/** Balcony floors, bottom up (under the top floor). */
const BALCONY: Band[] = [
  [621, 728],
  [513, 621],
  [404, 513],
  [297, 404],
  [189, 297],
];
/** Floors with fins, bottom up (the top one carries the line where the balconies start). */
const FINS: Band[] = [
  [1301, 1418],
  [1188, 1301],
  [1073, 1188],
  [960, 1073],
  [849, 960],
  [728, 849],
];
const GROUND: Band = [1418, 1508];
/** The cone of light under the block (squeezed on screen) and the emitter disc. */
const BEAM: Band = [1508, 1800];
const DISC: Band = [1800, 2070];
const BEAM_SQUEEZE = 0.45;
/** The tower's own width in the crop (the disc is wider), for hit areas and the highlight. */
const TOWER: [left: number, right: number] = [60, 1301];
/** Soft edge, in render pixels, along the sides and the foot of the crop. */
const FEATHER = 56;

/** The render's floors above the ground floor, bottom up. */
const SRC_FLOORS: Band[] = [...FINS, ...BALCONY, TOP_FLOOR];

/**
 * The stack for a block, bottom up: the ground floor, then each floor mapped in order onto the
 * render's floors (some repeat on a tall block, some are left out on a short one). Kept in order
 * so the loop's scan band still climbs the block floor by floor.
 */
function stackOf(floors: number): Band[] {
  const upper = Math.max(1, floors - 1);
  const last = SRC_FLOORS.length - 1;
  return [GROUND, ...Array.from({ length: upper }, (_, j) => SRC_FLOORS[upper === 1 ? last : Math.round((j * last) / (upper - 1))])];
}

type Layout = {
  k: number;
  x: number;
  /** Screen top of each floor band (index 0 = floor 1) and its height, in CSS px. */
  floors: { y: number; h: number }[];
  roofY: number;
  beamY: number;
  discY: number;
};

/** Power-on, in seconds: the disc, then the beam, then the floors bottom up, the roof last. */
const ON_DISC = 0.35;
const ON_BEAM: [start: number, length: number] = [0.2, 0.35];
const ON_FLOORS: [start: number, spread: number, each: number] = [0.45, 0.85, 0.2];
/** A pick, in ms: the floor lifts out of the block as the rest clears, then hands over. */
const LIFT = 800;
/** How far the picked slice lifts, in floor heights. */
const LIFT_BY = 0.5;
const HAND_AT = HOLO_HANDOFF * 1000;
const HAND = 450;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const inOut = (v: number) => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2);

export default function HoloBlock({
  block,
  floors,
  lang,
  picked,
  onPick,
  onLift,
  onPoint,
}: {
  block: string;
  floors: number;
  lang: Lang;
  /** A floor being opened: it glides to the middle while the rest clears, and becomes the plan. */
  picked: number | null;
  onPick: (floor: number) => void;
  /** Where the picked slice is as it hands over (its middle and width on the screen, px), for the floor to rise from. */
  onLift?: (slice: { x: number; y: number; w: number }) => void;
  /** The floor pointed at (pointer or arrow keys), or null once let go or a floor opens. */
  onPoint?: (floor: number | null) => void;
}) {
  const t = (en: string, ka: string) => (lang === "ka" ? ka : en);
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<number | null>(null);
  const reduce = useMedia(REDUCE);
  const touch = useMedia("(pointer: coarse)");
  const stack = useMemo(() => stackOf(floors), [floors]);
  const pointed = picked === null ? hover : null;
  // Only a floor the visitor points at counts (a moving pointer or the arrow keys), not one that
  // turns under a pointer resting where the hologram came up.
  const moved = useRef(0);
  const told = useRef<number | null>(null);
  const tell = useCallback(
    (f: number | null) => {
      if (f === told.current) return;
      told.current = f;
      onPoint?.(f);
    },
    [onPoint],
  );
  useEffect(() => {
    if (pointed === null || performance.now() - moved.current < 400) tell(pointed);
  }, [pointed, tell]);
  useEffect(() => () => tell(null), [tell]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Fit the whole stack (roof to disc) into the screen, centred; on a phone the label line
  // under it keeps its own strip.
  const layout = useMemo<Layout | null>(() => {
    if (!box.w || !box.h) return null;
    const hOf = (b: Band) => b[1] - b[0];
    const tall = hOf(ROOF) + stack.reduce((s, b) => s + hOf(b), 0) + hOf(BEAM) * BEAM_SQUEEZE + hOf(DISC);
    const top = 6;
    const room = box.h - top - (box.w < 640 ? 44 : 10);
    const k = Math.min((box.w * 0.92) / SRC_W, room / tall);
    const x = (box.w - SRC_W * k) / 2;
    let y = top + (room - tall * k) / 2;
    const roofY = y;
    y += hOf(ROOF) * k;
    const tops: { y: number; h: number }[] = [];
    for (let i = stack.length - 1; i >= 0; i--) {
      const h = hOf(stack[i]) * k;
      tops[i] = { y, h };
      y += h;
    }
    const beamY = y;
    y += hOf(BEAM) * BEAM_SQUEEZE * k;
    return { k, x, floors: tops, roofY, beamY, discY: y };
  }, [box, stack]);

  // What the frame shows, read by the drawing loop without restarting it.
  const live = useRef({ hover, picked, layout, stack, pickedAt: 0, bornAt: 0 });
  useEffect(() => {
    const prev = live.current.picked;
    live.current = { ...live.current, hover, picked, layout, stack };
    if (picked === null || prev !== null) return;
    live.current.pickedAt = performance.now();
    // Tell where the slice will be as it hands over, so the floor rises from that very spot.
    const fl = layout?.floors[picked - 1];
    const root = rootRef.current;
    if (!fl || !layout || !root) return;
    const r = root.getBoundingClientRect();
    const w = (TOWER[1] - TOWER[0]) * layout.k;
    onLift?.({ x: r.left + layout.x + (TOWER[0] + TOWER[1]) * 0.5 * layout.k, y: r.top + fl.y + fl.h * (0.5 - LIFT_BY), w });
  }, [hover, picked, layout, stack, onLift]);

  useEffect(() => {
    const cv = canvasRef.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx || !layout) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(box.w * dpr);
    cv.height = Math.round(box.h * dpr);

    const media = (): { el: CanvasImageSource; w: number } | null => {
      const v = videoRef.current;
      if (!reduce && v && v.readyState >= 2 && v.videoWidth) return { el: v, w: v.videoWidth };
      const im = imgRef.current;
      if (im && im.complete && im.naturalWidth) return { el: im, w: im.naturalWidth };
      return null;
    };

    const draw = () => {
      const src = media();
      const s = live.current;
      const L = s.layout;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, box.w, box.h);
      if (!src || !L) return;
      const now = performance.now();
      // The power-on starts with the first frame there is something to show.
      if (!s.bornAt) s.bornAt = now;
      const age = reduce ? 99 : (now - s.bornAt) / 1000;
      const n = s.stack.length;
      const on = (j: number) => clamp01((age - (ON_FLOORS[0] + (j / (n + 1)) * ON_FLOORS[1])) / ON_FLOORS[2]);
      const m = src.w / SRC_W;
      const blit = (b: Band, y: number, h: number, alpha = 1, dx = 0, grow = 1) => {
        if (alpha <= 0.01) return;
        ctx.globalAlpha = Math.min(1, alpha);
        const w = SRC_W * L.k * grow;
        ctx.drawImage(src.el, 0, b[0] * m, SRC_W * m, (b[1] - b[0]) * m, L.x - (w - SRC_W * L.k) / 2 + dx, y, w, h * grow);
      };
      // A floor coming on carries a bright edge of light for a moment.
      const flare = (b: Band, y: number, h: number, a: number) => {
        if (a <= 0 || a >= 1) return;
        ctx.globalCompositeOperation = "lighter";
        blit(b, y, h, 3.2 * a * (1 - a));
        ctx.globalCompositeOperation = "source-over";
      };
      // A pick: the floor lifts a little while the rest clears (floors above drift up, those below
      // sink), then fades as the floor rising into the room takes over from it.
      const since = s.picked === null || reduce ? 0 : now - s.pickedAt;
      const e = s.picked === null ? 0 : reduce ? 1 : inOut(clamp01(since / LIFT));
      const rest = 1 - e;
      const bandA = s.picked === null || reduce ? 1 : 1 - clamp01((since - HAND_AT) / HAND);
      const unit = L.floors[0]?.h ?? 10;
      const drift = (f: number) => (s.picked === null ? 0 : f > s.picked ? -unit * 3 * e : unit * 2 * e);
      ctx.globalCompositeOperation = "source-over";
      blit(DISC, L.discY, (DISC[1] - DISC[0]) * L.k, clamp01(age / ON_DISC) * rest);
      blit(BEAM, L.beamY, (BEAM[1] - BEAM[0]) * L.k * BEAM_SQUEEZE, clamp01((age - ON_BEAM[0]) / ON_BEAM[1]) * rest);
      const roofY = L.roofY + (s.picked === null ? 0 : -unit * 3 * e);
      blit(ROOF, roofY, (ROOF[1] - ROOF[0]) * L.k, on(n) * rest);
      flare(ROOF, roofY, (ROOF[1] - ROOF[0]) * L.k, on(n));
      s.stack.forEach((b, i) => {
        const f = i + 1;
        if (f === s.picked) return;
        const fl = L.floors[i];
        const y = fl.y + drift(f);
        blit(b, y, fl.h, (f < 2 ? 0.75 : 1) * on(i) * rest);
        flare(b, y, fl.h, on(i));
      });
      // The lit floor: its own slice again, added on top, with a bright outline.
      const lit = s.picked ?? s.hover;
      if (lit && L.floors[lit - 1]) {
        const fl = L.floors[lit - 1];
        const b = s.stack[lit - 1];
        const towerW = (TOWER[1] - TOWER[0]) * L.k;
        const y = fl.y - (s.picked !== null ? fl.h * LIFT_BY * e : 0);
        const a = s.picked !== null ? bandA : on(lit - 1);
        if (s.picked !== null) blit(b, y, fl.h, a);
        ctx.globalCompositeOperation = "lighter";
        blit(b, y, fl.h, (s.picked !== null ? 0.9 : 0.75) * a);
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = a;
        const tw = towerW;
        const tx = L.x + (SRC_W * L.k - tw) / 2;
        ctx.strokeStyle = "rgb(255 255 255 / 0.95)";
        ctx.lineWidth = 1.5;
        ctx.shadowColor = "rgb(104 240 255 / 0.95)";
        ctx.shadowBlur = 14;
        ctx.strokeRect(tx, y + 0.75, tw, fl.h - 1.5);
        ctx.shadowBlur = 0;
      }
      ctx.globalAlpha = 1;
      // Feather the render's edges so the glow around the disc never shows the crop as a box.
      const fx = FEATHER * L.k;
      const left = L.x;
      const right = L.x + SRC_W * L.k;
      const bottom = L.discY + (DISC[1] - DISC[0]) * L.k;
      ctx.globalCompositeOperation = "destination-out";
      const edge = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number) => {
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, "rgb(0 0 0 / 1)");
        g.addColorStop(1, "rgb(0 0 0 / 0)");
        ctx.fillStyle = g;
        ctx.fillRect(rx, ry, rw, rh);
      };
      // The sides let go as the block clears for a pick.
      ctx.globalAlpha = rest;
      edge(left, 0, left + fx, 0, left - 1, 0, fx + 1, box.h);
      edge(right, 0, right - fx, 0, right - fx, 0, fx + 1, box.h);
      ctx.globalAlpha = 1;
      edge(0, bottom, 0, bottom - fx, 0, bottom - fx, box.w, fx + 1);
      ctx.globalCompositeOperation = "source-over";
    };

    let raf = 0;
    const loop = () => {
      draw();
      raf = requestAnimationFrame(loop);
    };
    if (reduce) {
      draw();
      const im = imgRef.current;
      im?.addEventListener("load", draw);
      // Redraw on hover or pick (no loop with reduced motion).
      const id = window.setInterval(draw, 120);
      return () => {
        im?.removeEventListener("load", draw);
        window.clearInterval(id);
      };
    }
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [layout, box, reduce]);

  // The still render: shown with reduced motion and until the loop can play.
  useEffect(() => {
    const im = new Image();
    im.decoding = "async";
    im.src = withBase("/assistant/holo.webp");
    imgRef.current = im;
  }, []);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (reduce) v.pause();
    else v.play().catch(() => {});
  }, [reduce]);

  const pick = (f: number) => {
    if (f < 2 || picked !== null) return;
    onPick(f);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    moved.current = performance.now();
    const cur = hover ?? Math.max(2, Math.round(floors / 2));
    if (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const up = e.key === "ArrowUp" || e.key === "ArrowRight";
      setHover(hover === null ? cur : Math.min(floors, Math.max(2, cur + (up ? 1 : -1))));
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      setHover(e.key === "Home" ? 2 : floors);
    } else if ((e.key === "Enter" || e.key === " ") && hover) {
      e.preventDefault();
      pick(hover);
    }
  };

  const shown = picked ?? hover;
  const flats = shown ? unitsOn(block, shown) : [];
  const free = flats.filter((f) => f.status === "available").length;
  const tower = layout ? { left: layout.x + TOWER[0] * layout.k, width: (TOWER[1] - TOWER[0]) * layout.k } : null;

  return (
    <div
      ref={rootRef}
      className="holo @container/holo absolute inset-0 select-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/70"
      tabIndex={0}
      role="group"
      aria-roledescription={t("hologram", "ჰოლოგრამა")}
      aria-label={t(
        `Block ${block.slice(1)}, ${floors} floors. Up and down arrows choose a floor, Enter opens it.`,
        `ბლოკი ${block.slice(1)}, ${floors} სართული. ზემოთ და ქვემოთ ისრებით აირჩიეთ სართული, Enter-ით გახსენით.`,
      )}
      onPointerLeave={() => setHover(null)}
      onPointerMove={() => {
        moved.current = performance.now();
        tell(pointed);
      }}
      onKeyDown={onKeyDown}
    >
      <div aria-hidden className="holo__glow" style={picked !== null ? { opacity: 0 } : undefined} />
      <video
        ref={videoRef}
        className="holo__media"
        muted
        loop
        playsInline
        autoPlay={!reduce}
        preload="auto"
        aria-hidden
        tabIndex={-1}
        poster={withBase("/assistant/holo.webp")}
      >
        <source src={withBase("/assistant/holo-loop.webm")} type="video/webm" />
        <source src={withBase("/assistant/holo-loop.mp4")} type="video/mp4" />
      </video>
      <canvas ref={canvasRef} aria-hidden className="holo__canvas" />

      {/* One hit area per floor over its slice of the render. */}
      {layout &&
        tower &&
        layout.floors.map((fl, i) => {
          const f = i + 1;
          return (
            <div
              key={f}
              aria-hidden
              className={`absolute ${f < 2 ? "cursor-default" : "cursor-pointer"}`}
              style={{ left: tower.left, width: tower.width, top: fl.y, height: fl.h }}
              onPointerEnter={() => picked === null && setHover(f >= 2 ? f : null)}
              onClick={() => pick(f)}
            />
          );
        })}

      {/* The floor under the finger, named, as on a sales tower card (a line under it on phones). */}
      <p className="sr-only" aria-live="polite">
        {shown ? `${t("Floor", "სართული")} ${shown}, ${lang === "ka" ? `${flats.length}-დან ${free} თავისუფალი` : `${free} of ${flats.length} available`}` : ""}
      </p>
      <div
        aria-hidden
        className={`pointer-events-none absolute right-3 top-3 w-[min(220px,44%)] rounded-[16px] border border-[rgb(104_240_255/0.35)] bg-[#06121c]/75 p-3 text-white shadow-[0_0_30px_rgb(104_240_255/0.15)] transition-opacity duration-300 max-sm:hidden sm:right-5 sm:top-5 sm:p-4 @max-[420px]/holo:right-2 @max-[420px]/holo:top-1 @max-[420px]/holo:w-[50%] @max-[420px]/holo:p-3 ${shown && picked === null ? "opacity-100" : "opacity-0"}`}
      >
        {shown && (
          <>
            <p className="label text-[11px] uppercase tracking-[0.18em] text-[#8ff4ff]">
              {t("Block", "ბლოკი")} {block.slice(1)}
            </p>
            <p className="title-m mt-1 text-[22px] leading-none sm:text-[26px] @max-[420px]/holo:text-[20px]">
              {t("Floor", "სართული")} {shown}
            </p>
            <p className="mt-2 text-[12px] text-white/80 sm:text-[13px]">{lang === "ka" ? `${flats.length}-დან ${free} თავისუფალი` : `${free} of ${flats.length} available`}</p>
            {picked === null && <p className="mt-2 text-[12px] text-[#8ff4ff]">{t("Click to open", "დააჭირეთ და გაიხსნება")}</p>}
          </>
        )}
      </div>
      <p
        aria-hidden
        className={`label pointer-events-none absolute bottom-2 left-1/2 max-w-[calc(100%-16px)] -translate-x-1/2 truncate rounded-full bg-[#06121c]/80 px-3 py-1.5 text-[11px] text-[#bdf8ff] ring-1 ring-[rgb(104_240_255/0.3)] transition-opacity duration-300 sm:bottom-4 sm:left-4 sm:translate-x-0 sm:text-[12px] ${picked !== null ? "opacity-0" : shown ? "sm:opacity-0" : ""}`}
      >
        <span className={shown ? "sm:hidden" : "hidden"}>
          <b className="font-semibold text-white">
            {t("Floor", "სართული")} {shown}
          </b>{" "}
          · {lang === "ka" ? `${flats.length}-დან ${free} თავისუფალი` : `${free} of ${flats.length} available`}
        </span>
        <span className={shown ? "max-sm:hidden" : ""}>
          {touch ? t("Tap a floor to open it", "შეეხეთ სართულს და გაიხსნება") : t("Point at a floor · click to open", "მიიტანეთ სართულზე · დააჭირეთ და გაიხსნება")}
        </span>
      </p>
    </div>
  );
}
