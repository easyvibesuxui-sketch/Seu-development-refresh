"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import { withBase } from "@/data/projects";
import { bedroomsIn, unitStatusIn, type Unit } from "@/data/inventory";
import { useHref, useLang } from "@/lib/useLang";
import Icon from "@/components/ui/Icon";
import SunDial from "@/components/ui/SunDial";
import { UNIT_SHAPES, centre } from "@/data/floorplan";
import { MIDDAY, useSunLight } from "@/lib/sunClock";

/*
 * 3D floor: the Kling cutaway of the top floor (public/images/floor-cutaway.jpg) opens the
 * view, then the same render, straightened onto the plan grid (public/images/floor-3d.webp,
 * 2:1 like floor-plan.jpg), becomes a slab the visitor turns through 360° by dragging.
 * UNIT_SHAPES line up with it, so each flat is picked straight on the slab.
 * The site's clock lights it: sunlight falls from the sun's side, the slab's shadow swings
 * with it, and at night the flats light up. "Top view" tips it flat into a plan; `flat`
 * settles it there and keeps it still. `rise` (the assistant's showroom) lifts it out of the
 * tablet's hologram into the room, where it stands free of any frame, and sinks it back there.
 */
const PHOTO = "/images/floor-cutaway.jpg";
const SLAB = "/images/floor-3d.webp";
const narrow = () => window.matchMedia("(max-width: 639px)").matches;
const rest = () => ({ a: -24, t: 54, ox: 0, oy: 0, ...(narrow() ? { s: 0.9, y: 6 } : { s: 0.8, y: 7 }) });
const PHOTO_RATIO = 2000 / 1116;
// The slab in the cutaway photo: share of the photo's width, and centre height.
const PHOTO_SLAB = { w: 0.84, cy: 0.433 };
const ZOOM = 1.12;
// Reduced motion: view changes jump instead of easing (and never crawl on a slow renderer).
const ease = (seconds: number) => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : seconds);
// Where the slab sits inside the plate image, in percent (the rest is transparent).
const EDGE = { left: 1.2, top: 2.5, right: 0.7, bottom: 7.5 };

/** Turn and tilt (deg), scale, lift (% of the slab's height) and a shift on the screen (px, the rise from the tablet). */
type View = { a: number; t: number; s: number; y: number; ox: number; oy: number };
/** Where a floor rises from: the middle and width of the hologram's slice on the screen (px). */
export type RiseFrom = { x: number; y: number; w: number };

/** Edge-on, centred: the pose the tablet's hologram hands a floor over in (and takes it back from). */
const EDGE_ON = 80;
/** On the tablet the hologram's floor reaches the middle of the screen this long after the click. */
export const HOLO_HANDOFF = 0.7;
/** How wide the slab is, seen edge-on at its resting scale, on a stage this wide (px). */
export const slabWidth = (stageW: number) => stageW * (narrow() ? 0.92 : 0.8) * rest().s * (1 - (EDGE.left + EDGE.right) / 100);

export default function Floor3D({
  units,
  fill,
  onOpen,
  fit = false,
  sun = true,
  intro = "photo",
  leaving = false,
  bare = false,
  flat = false,
  rise,
}: {
  units: Unit[];
  fill: Record<Unit["status"], string>;
  /** Open a flat here instead of going to its page (the assistant's tablet). */
  onOpen?: (u: Unit) => void;
  /** Fill the parent's height instead of keeping the stage's own proportions. */
  fit?: boolean;
  /** Follow the site's clock and show its time-of-day bar; false: always lit by day, no bar (the assistant). */
  sun?: boolean;
  /**
   * "photo": the cutaway photo pushes in and hands over to the slab. "holo": the slab arrives
   * edge-on in the middle, where the tablet's hologram floor has just risen to, and tips into 3D.
   */
  intro?: "photo" | "holo";
  /** Going back to the hologram: the slab tips edge-on again and fades. */
  leaving?: boolean;
  /** No stage of its own (background, frame): the slab stands on the parent's screen. */
  bare?: boolean;
  /** Top view only: the slab settles flat and stays still, no turning. */
  flat?: boolean;
  /**
   * With the "holo" intro: where the floor rises from, read as it starts (the hologram's slice on
   * the tablet). The slab starts edge-on over that slice, rises into the middle of the stage as it
   * tips into 3D, and sinks back there when it leaves; it is not clipped by the stage, and a
   * finger tips it as well as turns it (nothing scrolls under it).
   */
  rise?: () => RiseFrom | null;
}) {
  const lang = useLang();
  const h = useHref();
  const router = useRouter();
  const t = (en: string, ka: string) => (lang === "ka" ? ka : en);
  const stageRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLImageElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const view = useRef<View>({ a: 0, t: 0, s: 1, y: 0, ox: 0, oy: 0 });
  // Where it rose from, to sink back there.
  const risen = useRef<Pick<View, "s" | "ox" | "oy"> | null>(null);
  const spin = useRef(0); // degrees per frame while coasting or idling
  const touched = useRef(false);
  const moved = useRef(false);
  const resting = useRef(false); // pointer over the stage: hold the idle turn so flats are easy to pick
  const [hover, setHover] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [top, setTop] = useState(false);
  const clockLight = useSunLight();
  const light = sun ? clockLight : MIDDAY;
  // Where the slab settles after its intro: the turned 3D view, or flat under the camera.
  const settle = (): View => (flat ? { a: 0, t: 0, s: rest().s, y: 0, ox: 0, oy: 0 } : rest());

  const paint = () => {
    const el = stageRef.current;
    if (!el) return;
    const v = view.current;
    el.style.setProperty("--a", `${v.a}deg`);
    el.style.setProperty("--t", `${v.t}deg`);
    el.style.setProperty("--s", `${v.s}`);
    el.style.setProperty("--y", `${v.y}%`);
    el.style.setProperty("--ox", `${v.ox}px`);
    el.style.setProperty("--oy", `${v.oy}px`);
  };

  // Intro: the cutaway photo pushes in, hands over to the slab, and the slab tips into 3D.
  const introTl = useRef<gsap.core.Timeline | null>(null);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      view.current = settle();
      paint();
      if (photoRef.current) photoRef.current.style.opacity = "0";
      if (worldRef.current) worldRef.current.style.opacity = "1";
      const id = requestAnimationFrame(() => setLive(true));
      return () => cancelAnimationFrame(id);
    }
    if (intro === "holo") {
      // One move with the hologram: the floor it lifted lands edge-on in the middle, takes on
      // its real surface while it tips back, and settles into the resting 3D view.
      view.current = { a: 0, t: EDGE_ON, s: rest().s, y: 0, ox: 0, oy: 0 };
      paint();
      // Rising from the tablet: start edge-on over the hologram's slice, as wide as it.
      const begin = () => {
        const from = rise?.();
        const st = stageRef.current?.getBoundingClientRect();
        const ww = worldRef.current?.offsetWidth ?? 0;
        if (!from || !st || !ww) return;
        risen.current = { s: from.w / (ww * (1 - (EDGE.left + EDGE.right) / 100)), ox: from.x - (st.left + st.width / 2), oy: from.y - (st.top + st.height / 2) };
        Object.assign(view.current, risen.current);
        paint();
      };
      const onComplete = () => {
        setLive(true);
        // Opened from the keyboard: the hologram that had the focus is gone, the slab takes it (the arrows turn it).
        if (rise && document.activeElement === document.body) stageRef.current?.focus({ preventScroll: true });
      };
      const tl = gsap.timeline({ delay: HOLO_HANDOFF, onComplete });
      tl.call(begin)
        .to(worldRef.current, { opacity: 1, duration: rise ? 0.3 : 0.45, ease: "power1.out" })
        .to(view.current, { ...settle(), duration: rise ? 1.6 : 1.5, ease: "power3.inOut", onUpdate: paint }, "<");
      introTl.current = tl;
      return () => {
        tl.kill();
      };
    }
    // Start the slab exactly over the slab in the (zoomed) photo, so the hand-over is seamless.
    const st = stageRef.current!.getBoundingClientRect();
    const ww = worldRef.current!.offsetWidth;
    const wh = ww / 2;
    const photoW = st.width / st.height < PHOTO_RATIO ? st.height * PHOTO_RATIO : st.width;
    const photoH = photoW / PHOTO_RATIO;
    const s0 = (ZOOM * PHOTO_SLAB.w * photoW) / ((1 - (EDGE.left + EDGE.right) / 100) * ww);
    const cy = st.height / 2 + (PHOTO_SLAB.cy - 0.5) * photoH;
    const zoomed = 0.43 * st.height + (cy - 0.43 * st.height) * ZOOM - st.height / 2;
    const inWorld = ((EDGE.top + (100 - EDGE.bottom)) / 200 - 0.5) * wh * s0;
    view.current = { a: 0, t: 0, s: s0, y: ((zoomed - inWorld) / wh) * 100, ox: 0, oy: 0 };
    paint();
    const tl = gsap.timeline({ onComplete: () => setLive(true) });
    tl.fromTo(photoRef.current, { scale: 1, opacity: 1 }, { scale: ZOOM, duration: 1.1, ease: "power2.inOut" })
      .to(worldRef.current, { opacity: 1, duration: 0.45, ease: "power1.out" }, ">-0.15")
      .to(photoRef.current, { opacity: 0, duration: 0.6, ease: "power1.out" }, "<")
      .to(view.current, { ...settle(), duration: 1.6, ease: "power3.inOut", onUpdate: paint }, "<0.1");
    return () => {
      tl.kill();
    };
    // Once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Outro: the slab turns back to face front, tips edge-on and fades into the hologram.
  useEffect(() => {
    if (!leaving) return;
    introTl.current?.kill();
    spin.current = 0;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tl = gsap.timeline({ onStart: () => setLive(false) });
    // Risen into the room, it sinks back into the tablet where it came from.
    const back = risen.current ?? { s: rest().s, ox: 0, oy: 0 };
    const long = risen.current ? 0.65 : 0.55;
    tl.to(view.current, { a: Math.round(view.current.a / 360) * 360, t: EDGE_ON, y: 0, ...back, duration: reduce ? 0 : long, ease: risen.current ? "power2.inOut" : "power2.in", onUpdate: paint }).to(
      worldRef.current,
      { opacity: 0, duration: reduce ? 0 : 0.35, ease: "power1.in" },
      reduce ? 0 : long - 0.35,
    );
    return () => {
      tl.kill();
    };
  }, [leaving]);

  // After the intro the slab turns slowly until the visitor takes over; a released drag coasts.
  useEffect(() => {
    if (!live || flat) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const tick = () => {
      if (!touched.current) spin.current = reduce || resting.current ? 0 : 0.08;
      if (Math.abs(spin.current) > 0.01) {
        view.current.a += spin.current;
        if (touched.current) spin.current *= 0.94;
        paint();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [live]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || flat) return;
    touched.current = true;
    moved.current = false;
    spin.current = 0;
    let x = e.clientX;
    let y = e.clientY;
    let last = performance.now();
    const isMouse = e.pointerType === "mouse";
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x;
      const dy = ev.clientY - y;
      if (Math.abs(dx) + Math.abs(dy) > 4) moved.current = true;
      const now = performance.now();
      const da = dx * 0.35;
      view.current.a += da;
      // Mouse drags also tip the slab; on touch, vertical moves stay with the page scroll (in the
      // showroom nothing scrolls, so a finger tips it too).
      if (isMouse || rise) view.current.t = Math.min(68, Math.max(0, view.current.t - dy * 0.25));
      spin.current = (da / Math.max(8, now - last)) * 16;
      last = now;
      x = ev.clientX;
      y = ev.clientY;
      paint();
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (performance.now() - last > 80) spin.current = 0;
      // The click that ends a drag is swallowed (onClickCapture); clear the flag right after it so
      // the next click (Top view, Reset view, a flat) works.
      window.setTimeout(() => (moved.current = false), 0);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step: Record<string, [number, number]> = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] };
    const s = step[e.key];
    if (!s || flat || e.target !== e.currentTarget) return;
    e.preventDefault();
    touched.current = true;
    spin.current = 0;
    gsap.to(view.current, {
      a: view.current.a + s[0],
      t: Math.min(68, Math.max(0, view.current.t + s[1])),
      duration: ease(0.3),
      ease: "power2.out",
      onUpdate: paint,
    });
  };

  const reset = () => {
    touched.current = true;
    spin.current = 0;
    setTop(false);
    const r = rest();
    const target = r.a + Math.round((view.current.a - r.a) / 360) * 360;
    gsap.to(view.current, { ...r, a: target, duration: ease(0.9), ease: "power3.inOut", onUpdate: paint });
  };

  // Top view: the slab tips flat under the camera, keeping its turn; again goes back.
  const toggleTop = () => {
    touched.current = true;
    spin.current = 0;
    const next = !top;
    setTop(next);
    gsap.to(view.current, { t: next ? 0 : rest().t, s: next ? rest().s * 0.92 : rest().s, y: next ? 0 : rest().y, duration: ease(0.9), ease: "power3.inOut", onUpdate: paint });
  };

  const open = (u: Unit) => {
    if (moved.current || u.status === "sold") return;
    if (onOpen) onOpen(u);
    else router.push(h(`/apartments/${u.id}/`));
  };

  // Sunlight: brighter on the sun's side of the slab (north is up on the plan), the shadow
  // thrown the other way, longer as the sun drops.
  const up = light.altitude > 0;
  const reach = up ? Math.min(9, 2.2 / Math.tan(Math.max(8, light.altitude) * (Math.PI / 180))) : 0;
  const shadowShift = `translate(${(-Math.sin(light.azimuth * (Math.PI / 180)) * reach).toFixed(2)}%, ${(Math.cos(light.azimuth * (Math.PI / 180)) * reach * 2).toFixed(2)}%)`;
  const sunSide = up
    ? `linear-gradient(${light.azimuth.toFixed(0)}deg, rgb(10 16 30 / ${(0.22 * (1 - light.dark)).toFixed(2)}) 0%, transparent 48%, rgb(255 ${light.warm > 0.4 ? 200 : 238} ${light.warm > 0.4 ? 150 : 205} / ${(0.3 * (1 - light.dark)).toFixed(2)}) 100%)`
    : "none";
  const pools = units.map((u) => {
    const [cx, cy] = centre(UNIT_SHAPES[u.slot]);
    return `radial-gradient(ellipse 9% 16% at ${cx}% ${cy}%, rgb(255 196 120 / 0.75), rgb(255 160 80 / 0.25) 55%, transparent)`;
  });

  const side = "absolute [backface-visibility:hidden]";
  // A face of the tower: slab edge, then terracotta with window bands, fading as it falls away.
  const facade = (down: string, across: string) =>
    `linear-gradient(${down}, rgb(246 241 232 / .96) 0 7%, transparent 7%), repeating-linear-gradient(${across}, transparent 0 9px, rgb(17 25 35 / .45) 9px 14px), linear-gradient(${down}, #a5583b 7%, rgb(140 72 46 / .5) 50%, transparent 92%)`;

  return (
    <div className={fit ? "relative h-full w-full" : "relative mx-auto w-full max-w-[1080px]"}>
      <div
        ref={stageRef}
        tabIndex={0}
        role="group"
        aria-roledescription={flat ? t("Floor plan", "სართულის გეგმა") : t("3D floor", "3D სართული")}
        aria-label={
          flat
            ? t("Floor plan, top view. Choose a flat to open it.", "სართულის გეგმა ზემოდან. აირჩიეთ ბინა გასახსნელად.")
            : t("3D floor. Drag or use the arrow keys to turn it; choose a flat to open it.", "3D სართული. გადაატრიალეთ დრაგით ან ისრებით; აირჩიეთ ბინა გასახსნელად.")
        }
        onPointerDown={onPointerDown}
        onPointerEnter={() => (resting.current = true)}
        onPointerLeave={() => (resting.current = false)}
        onKeyDown={onKeyDown}
        onClickCapture={(e) => {
          if (moved.current) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        className={`relative w-full ${fit ? "h-full" : "aspect-[4/3] sm:aspect-[2000/1116]"} ${flat ? "" : "cursor-grab"} select-none ${rise ? "outline-none [container-type:size] [touch-action:none] focus-visible:ring-2 focus-visible:ring-white/60" : "overflow-hidden [touch-action:pan-y]"} rounded-[20px] ${bare ? "" : "bg-[radial-gradient(120%_90%_at_50%_45%,#1d2836_0%,#0e141b_70%)] ring-1 ring-white/10"} ${flat ? "" : "active:cursor-grabbing"}`}
        style={{ perspective: "1700px" }}
      >
        {intro === "photo" && (
          <img
            ref={photoRef}
            src={withBase(PHOTO)}
            alt=""
            draggable={false}
            className="sun-img pointer-events-none absolute inset-0 h-full w-full object-cover"
            style={{ transformOrigin: "50% 43%" }}
          />
        )}
        <div
          ref={worldRef}
          className={`absolute left-1/2 top-1/2 opacity-0 [--d:110px] sm:[--d:170px] ${
            // Free in the room it fits the stage's height too, so it stays inside it turned any way, from above as well.
            rise ? "w-[min(92cqw,125cqh)] sm:w-[min(80cqw,125cqh)]" : "w-[92%] sm:w-[80%]"
          }`}
          style={{
            aspectRatio: "2 / 1",
            transformStyle: "preserve-3d",
            transform: "translate(-50%, -50%) translate(var(--ox, 0px), var(--oy, 0px)) translateY(var(--y)) scale(var(--s)) rotateX(var(--t)) rotateZ(var(--a))",
          }}
        >
          {/* The tower under the slab: four faces hanging down, fading out. */}
          <div
            className="absolute"
            style={{ left: `${EDGE.left}%`, right: `${EDGE.right}%`, top: `${EDGE.top}%`, bottom: `${EDGE.bottom}%`, transformStyle: "preserve-3d" }}
          >
            <div className="absolute inset-0 rounded-[6px] bg-black/50 blur-2xl" style={{ transform: `translateZ(calc(var(--d) * -1)) ${shadowShift} scale(1.05)`, transition: "transform .5s ease" }} />
            <div className={`${side} left-0 top-full h-[var(--d)] w-full origin-top`} style={{ transform: "rotateX(-90deg)", background: facade("to bottom", "to right") }} />
            <div className={`${side} bottom-full left-0 h-[var(--d)] w-full origin-bottom`} style={{ transform: "rotateX(90deg)", background: facade("to top", "to right") }} />
            <div className={`${side} right-full top-0 h-full w-[var(--d)] origin-right`} style={{ transform: "rotateY(-90deg)", background: facade("to left", "to bottom") }} />
            <div className={`${side} left-full top-0 h-full w-[var(--d)] origin-left`} style={{ transform: "rotateY(90deg)", background: facade("to right", "to bottom") }} />
          </div>
          <img src={withBase(SLAB)} alt="" draggable={false} className="sun-img pointer-events-none absolute inset-0 h-full w-full" />
          {/* Sunlight from the sun's side, and the flats' lights after dark. */}
          <div
            aria-hidden
            className="pointer-events-none absolute"
            style={{ left: `${EDGE.left}%`, right: `${EDGE.right}%`, top: `${EDGE.top}%`, bottom: `${EDGE.bottom}%`, background: sunSide, mixBlendMode: "soft-light" }}
          />
          <div aria-hidden className="sun-glow" style={{ background: pools.join(", ") }} />
          <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            {units.map((u) => (
              <polygon
                key={u.id}
                points={UNIT_SHAPES[u.slot].map((pt) => pt.join(",")).join(" ")}
                fill={fill[u.status]}
                fillOpacity={hover === u.id ? 0.42 : 0.12}
                stroke={hover === u.id ? "#f6f1e8" : fill[u.status]}
                strokeOpacity={hover === u.id ? 1 : 0.5}
                strokeWidth={hover === u.id ? 2 : 1}
                vectorEffect="non-scaling-stroke"
                onPointerEnter={() => setHover(u.id)}
                onPointerLeave={() => setHover(null)}
                onClick={() => open(u)}
                className={u.status === "sold" ? "cursor-not-allowed" : "cursor-pointer"}
                style={{ transition: "fill-opacity .25s" }}
              />
            ))}
          </svg>
          {/* Labels stand upright facing the viewer whatever the turn. */}
          {units.map((u) => {
            const [cx, cy] = centre(UNIT_SHAPES[u.slot]);
            const on = hover === u.id;
            const sold = u.status === "sold";
            const pill = (
              <span
                className="grid place-items-center rounded-full text-center shadow-[0_10px_30px_rgb(0_0_0/0.4)] transition-transform duration-300"
                style={{
                  width: "clamp(28px, 3.4vw, 46px)",
                  height: "clamp(28px, 3.4vw, 46px)",
                  background: u.status === "available" ? "#f6f1e8" : fill[u.status],
                  color: u.status === "available" ? "#111923" : "#fff",
                  transform: `scale(${on ? 1.14 : 1})`,
                }}
              >
                <span className="flex flex-col items-center leading-tight">
                  {sold && <Icon name="lock" size={12} className="mb-0.5 hidden md:block" />}
                  <span className="label block text-[12px] font-semibold md:text-[13px]">{u.number}</span>
                </span>
              </span>
            );
            const name = `${t("Apartment", "ბინა")} ${u.number}, ${bedroomsIn(u.bedrooms, lang)}, ${u.totalArea} ${t("m²", "მ²")}, ${unitStatusIn(u.status, lang)}`;
            return (
              <div
                key={u.id}
                className={`absolute transition-opacity duration-500 ${live ? "opacity-100" : "pointer-events-none opacity-0"}`}
                style={{ left: `${cx}%`, top: `${cy}%`, transformStyle: "preserve-3d", transform: "translateZ(12px) rotateZ(calc(var(--a) * -1)) rotateX(calc(var(--t) * -1))" }}
              >
                <div className="relative -translate-x-1/2 -translate-y-1/2">
                  {sold ? (
                    <span role="img" aria-label={name} onPointerEnter={() => setHover(u.id)} onPointerLeave={() => setHover(null)} className="block cursor-not-allowed">
                      {pill}
                    </span>
                  ) : onOpen ? (
                    <button
                      type="button"
                      aria-label={name}
                      onClick={() => open(u)}
                      onPointerEnter={() => setHover(u.id)}
                      onPointerLeave={() => setHover(null)}
                      onFocus={() => setHover(u.id)}
                      onBlur={() => setHover(null)}
                      className="block rounded-full"
                    >
                      {pill}
                    </button>
                  ) : (
                    <Link
                      href={h(`/apartments/${u.id}/`)}
                      aria-label={name}
                      draggable={false}
                      onPointerEnter={() => setHover(u.id)}
                      onPointerLeave={() => setHover(null)}
                      onFocus={() => setHover(u.id)}
                      onBlur={() => setHover(null)}
                      className="block rounded-full"
                    >
                      {pill}
                    </Link>
                  )}
                  {on && (
                    <span className="label pointer-events-none absolute left-1/2 top-full mt-2 w-max -translate-x-1/2 rounded-full bg-seu-ink/90 px-3 py-1.5 text-[12px] text-white ring-1 ring-white/20">
                      {sold
                        ? unitStatusIn("sold", lang)
                        : `${u.bedrooms === 0 ? t("Studio", "სტუდიო") : t(`${u.bedrooms} bd`, `${u.bedrooms} საძ.`)} · ${u.totalArea} ${t("m²", "მ²")}`}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {!flat && (
          <div
            className={`pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-3 transition-opacity duration-300 sm:p-4 ${live ? "opacity-100" : "opacity-0"}`}
          >
            <span className={`floor3d__hint label flex items-center gap-2 rounded-full bg-seu-ink/70 px-3 py-1.5 sm:py-2 text-[12px] text-white/90 ring-1 ring-white/15 backdrop-blur-md ${sun ? "max-lg:hidden" : ""}`}>
              <Icon name="reset" size={14} className="-scale-x-100" />
              {t("Drag to turn", "გაწიეთ და გადაატრიალეთ")}
            </span>
            {sun && <SunDial compact className="pointer-events-auto mx-auto max-md:hidden" />}
            <span className="flex gap-2">
              <button
                type="button"
                aria-pressed={top}
                onClick={toggleTop}
                onPointerDown={(e) => e.stopPropagation()}
                className="label pointer-events-auto whitespace-nowrap rounded-full bg-seu-ink/70 px-3 py-1.5 sm:py-2 text-[12px] text-white/90 ring-1 ring-white/15 backdrop-blur-md transition-colors hover:bg-seu-ink aria-pressed:bg-seu-paper aria-pressed:text-seu-ink"
              >
                {t("Top view", "ზემოდან")}
              </button>
              <button
                type="button"
                onClick={reset}
                onPointerDown={(e) => e.stopPropagation()}
                className="label pointer-events-auto whitespace-nowrap rounded-full bg-seu-ink/70 px-3 py-1.5 sm:py-2 text-[12px] text-white/90 ring-1 ring-white/15 backdrop-blur-md transition-colors hover:bg-seu-ink"
              >
                {t("Reset view", "საწყისი ხედი")}
              </button>
            </span>
          </div>
        )}
      </div>
      {sun && <SunDial compact className="mx-auto mt-3 md:hidden" />}
    </div>
  );
}
