"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { blockById, unitsOn, varketiliBlocks, type Unit } from "@/data/inventory";
import { projects, statusIn, withBase } from "@/data/projects";
import { MODELS, UI, type Lang, type Model } from "@/data/assistant";
import Floor3D, { HOLO_HANDOFF, type RiseFrom } from "@/components/project/Floor3D";
import SunDial from "@/components/ui/SunDial";
import Icon from "@/components/ui/Icon";
import HoloBlock from "./HoloBlock";
import HoldingHands from "./HoldingHands";

const fill: Record<Unit["status"], string> = {
  available: "var(--seu-available)",
  reserved: "var(--seu-reserved)",
  sold: "var(--seu-sold)",
};

/** What the tablet shows: the projects, a block's hologram (and its floors), or a finished project's film. */
export type TabletView = "projects" | "block" | "film";

/*
 * The tablet Mariam hands over as she greets the visitor, seen first person: held in both hands,
 * pressed with their thumbs (the mouse pointer stays as it is). It is where the visit is run:
 * the projects, the block as a hologram, a floor's plan and a finished project's film on the
 * left, and the conversation with Mariam (her words, the quick replies, the question field)
 * beside it, under it on a phone. A floor opened on the hologram (a click, the floor list, the
 * chat) plays as one shot: its slice lifts as the block clears, and the floor rises from it out
 * of the tablet into the room (`stage`, beside Mariam, while the tablet is lowered), turning
 * solid as it tips into 3D; there it turns any way round, or is looked down on from above.
 * Going back sinks it into the tablet again. A flat opens in the assistant's drawer. The
 * time-of-day bar along the bottom is the site's own.
 */
/** How long the hologram stays up after a floor opens (it hands over at HOLO_HANDOFF), and how long the floor stays after going back. */
const LIFT_MS = HOLO_HANDOFF * 1000 + 500;
const DROP_MS = 750;

export default function AssistantTablet({
  lang,
  view,
  block,
  floor,
  film,
  filmKey,
  open,
  dialogue,
  onProjects,
  onProject,
  onBlock,
  onFloor,
  onUnit,
  onReplay,
  onLook,
  stage,
  air = false,
  onChooseFloor,
  onLeaveAir,
  riseAt = null,
}: {
  lang: Lang;
  view: TabletView;
  block: string;
  /** The open floor, or null for the hologram of the whole block. */
  floor: number | null;
  /** The finished project whose film is on screen. */
  film: Model | null;
  /** Changes to play the film again. */
  filmKey: number;
  /** A floor to lift out of the hologram once it is on (asked for from the chat); `n` tells requests apart. */
  open?: { floor: number; n: number };
  /** Mariam's side of the screen: her words, the replies and the question field. */
  dialogue: ReactNode;
  onProjects: () => void;
  onProject: (m: Model) => void;
  onBlock: (block: string) => void;
  onFloor: (floor: number | null) => void;
  onUnit: (u: Unit) => void;
  onReplay: () => void;
  /** A project pointed at (hover or keyboard focus) or let go: the view in the room turns to its model. */
  onLook?: (id: string | null) => void;
  /** Where an open floor stands in the room, beside Mariam. */
  stage: HTMLElement | null;
  /** Out in the air beside the blocks (AssistantAir): Back with no floor open flies back in. */
  air?: boolean;
  /** "Choose a floor": fly out to choose it on the building. */
  onChooseFloor?: () => void;
  onLeaveAir?: () => void;
  /** A floor picked on the building in the air rises from there (its band on the screen), not from the hologram. */
  riseAt?: RiseFrom | null;
}) {
  const t = (l: { ka: string; en: string }) => l[lang];
  const screenRef = useRef<HTMLDivElement>(null);
  const b = blockById(block);
  const floors = b?.floors ?? 12;
  const onBlockView = view === "block";

  // The screen trails `floor` by one transition: a floor opening keeps the hologram up while it
  // lifts out (lift), a floor closing keeps the plan while it folds back (drop).
  const [lift, setLift] = useState<number | null>(null);
  const [drop, setDrop] = useState<number | null>(null);
  const [was, setWas] = useState(floor);
  // Each opening gets its own plan, so one reopened mid-fold starts its shot afresh.
  const [opens, setOpens] = useState(0);
  if (was !== floor) {
    setWas(floor);
    if (was === null && floor !== null) {
      setDrop(null);
      setLift(floor);
      setOpens((n) => n + 1);
    } else if (was !== null && floor === null) {
      setLift(null);
      setDrop(was);
    }
  }
  useEffect(() => {
    if (lift === null) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const id = window.setTimeout(() => setLift(null), reduce ? 0 : LIFT_MS);
    return () => window.clearTimeout(id);
  }, [lift]);
  useEffect(() => {
    if (drop === null) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const id = window.setTimeout(() => setDrop(null), reduce ? 0 : DROP_MS);
    return () => window.clearTimeout(id);
  }, [drop]);
  const holo = onBlockView && (floor === null || lift !== null);
  // Where the hologram's slice was as it handed over: the floor rises from there and sinks back to it.
  const slice = useRef<RiseFrom | null>(null);
  const onLift = useCallback((r: RiseFrom) => (slice.current = r), []);
  const air0 = useRef(riseAt);
  useEffect(() => {
    air0.current = riseAt;
  }, [riseAt]);
  const riseFrom = useCallback(() => air0.current ?? slice.current, []);
  const plan = onBlockView ? (floor ?? drop) : null;

  // A floor asked for while the hologram was not up yet: open it once the hologram is on.
  useEffect(() => {
    const f = open?.floor;
    if (!open?.n || !f) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const id = window.setTimeout(() => onFloor(f), reduce ? 0 : 2100);
    return () => window.clearTimeout(id);
    // Once per request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open?.n]);

  const flats = floor ? unitsOn(block, floor) : [];
  const free = flats.filter((u) => u.status === "available").length;
  const backLabel = onBlockView && floor !== null ? t(UI.building) : air ? t(UI.back) : t(UI.projects);
  const back = onBlockView && floor !== null ? () => onFloor(null) : air && onLeaveAir ? onLeaveAir : onProjects;

  return (
    <div className="tablet-stage relative" style={{ width: "var(--tablet-w)", height: "var(--tablet-h, auto)", aspectRatio: "var(--tablet-ratio)" }}>
      <div className="tablet h-full" data-state="in">
        <span aria-hidden className="tablet__camera" />
        <div
          ref={screenRef}
          className="tablet__screen grid grid-rows-[minmax(0,1fr)_minmax(0,46%)] md:grid-cols-[minmax(0,1fr)_clamp(228px,36%,340px)] md:grid-rows-1"
          data-cursor="native"
          role="region"
          aria-label={lang === "ka" ? "პლანშეტი" : "Tablet"}
        >
          <div className="tablet__main @container/main grid min-h-0 grid-rows-[auto_minmax(0,1fr)_auto]">
            {/* Top of the screen: where we are, a step back, and on a block its blocks and floors. */}
            <header className="relative z-20 flex flex-wrap items-center justify-between gap-2 px-3 pt-3 sm:px-5 sm:pt-4">
              <div className="flex min-w-0 items-center gap-2">
                {view !== "projects" && (
                  <button type="button" onClick={back} className="btn btn-glass btn-sm shrink-0 [--ctl-h:40px]">
                    <Icon name="arrow" size={14} className="rotate-180" /> {backLabel}
                  </button>
                )}
                <p className="min-w-0 truncate">
                  <span className="label block text-[11px] uppercase tracking-[0.16em] text-white/70">{onBlockView ? `SEU ${lang === "ka" ? "ვარკეთილი" : "Varketili"}` : "SEU Development"}</span>
                  <span className="title-m block text-[17px] leading-tight sm:text-[20px]">
                    {view === "projects" && t(UI.projects)}
                    {view === "film" && film && t(film.name)}
                    {onBlockView && (
                      <>
                        {t(UI.block)} {block.slice(1)}
                        {floor !== null && (
                          <span className="text-white/75">
                            {" "}
                            · {t(UI.floor)} {floor}
                          </span>
                        )}
                      </>
                    )}
                  </span>
                </p>
              </div>
              {onBlockView && (
                <div className="flex items-center gap-2">
                  {floor === null && (
                    <div className="segmented max-sm:hidden border-white/25 bg-black/30 [--ctl-h:40px]" role="group" aria-label={t(UI.block)}>
                      {varketiliBlocks.map((x) => (
                        <button key={x.id} type="button" aria-pressed={x.id === block} onClick={() => onBlock(x.id)} className="min-w-[40px] text-[13px]">
                          {x.id.slice(1)}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="glass glass-dark flex h-10 items-center gap-2 rounded-full pl-4 pr-2 text-[12px] text-white/80">
                    {floor === null && !air && onChooseFloor ? (
                      <button type="button" onClick={onChooseFloor} className="rounded-full font-semibold text-white underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
                        {t(UI.pickFloor)}
                      </button>
                    ) : (
                      <span aria-hidden className="max-sm:hidden @max-[400px]/main:hidden">
                        {t(UI.pickFloor)}
                      </span>
                    )}
                    <select
                      aria-label={t(UI.pickFloor)}
                      value={floor ?? ""}
                      onChange={(e) => (e.target.value ? onFloor(Number(e.target.value)) : onFloor(null))}
                      className="h-8 rounded-full bg-white/10 px-2 text-[13px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                      <option value="" className="text-seu-ink">
                        —
                      </option>
                      {Array.from({ length: floors - 1 }, (_, i) => floors - i).map((f) => (
                        <option key={f} value={f} className="text-seu-ink">
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </header>

            <div className="tablet__view relative min-h-0">
              {/* The projects, as the models stand in the showroom. */}
              {view === "projects" && (
                <ul className="assistant-fade-in grid h-full grid-cols-3 content-center gap-2 p-2 sm:gap-2.5 sm:p-3 xl:gap-4 xl:p-4" aria-label={t(UI.projects)}>
                  {MODELS.map((m) => {
                    const status = projects.find((p) => p.id === m.project)?.status;
                    return (
                      <li key={m.id} className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onProject(m)}
                          onPointerEnter={(e) => e.pointerType === "mouse" && onLook?.(m.id)}
                          onPointerLeave={() => onLook?.(null)}
                          onFocus={() => onLook?.(m.id)}
                          onBlur={() => onLook?.(null)}
                          className="group @container block w-full overflow-hidden rounded-[16px] bg-white/5 text-left ring-1 ring-white/15 transition hover:bg-white/10 hover:ring-white/45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                        >
                          <span className="block overflow-hidden">
                            <img src={withBase(m.card)} alt="" className="aspect-[4/3] w-full object-cover transition duration-500 group-hover:scale-[1.04] motion-reduce:transition-none" />
                          </span>
                          <span className="block px-[clamp(6px,7cqi,12px)] py-[clamp(8px,8cqi,12px)]">
                            <span className="title-m block text-[clamp(13px,13cqi,17px)] leading-tight">{t(m.name)}</span>
                            {status && (
                              <span className="mt-1 flex items-center gap-1.5 text-[clamp(11px,10.5cqi,12px)] text-white/80">
                                <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${status === "finished" ? "bg-seu-go" : "bg-[#f2a65a]"}`} />
                                {statusIn(status, lang)}
                              </span>
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {/* A finished project: its presentation film, with the facts over it. */}
              {view === "film" && film?.film && (
                <div className="assistant-fade-in absolute inset-2 overflow-hidden rounded-[18px] bg-black sm:inset-x-4 sm:inset-y-2">
                  <video
                    key={`${film.id}-${filmKey}`}
                    autoPlay
                    muted
                    playsInline
                    preload="auto"
                    poster={withBase(`${film.film}.jpg`)}
                    aria-label={`${t(UI.film)}: ${t(film.name)}`}
                    className="absolute inset-0 h-full w-full object-cover"
                  >
                    <source src={withBase(`${film.film}.webm`)} type="video/webm" />
                    <source src={withBase(`${film.film}.mp4`)} type="video/mp4" />
                  </video>
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-seu-ink/80 via-transparent to-transparent" />
                  {film.facts && (
                    <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-end justify-between gap-3 sm:inset-x-4 sm:bottom-4">
                      <div className="min-w-0">
                        <p className="label text-[11px] uppercase tracking-[0.16em] text-white/80">
                          {t(UI.finishedIn)} · {film.facts.year}
                        </p>
                        <p className="mt-1 text-[13px] text-white/90 sm:text-[14px]">{t(film.facts.address)}</p>
                        <p className="text-[13px] text-white/90 sm:text-[14px]">
                          {film.facts.floors} {t(UI.floorsCount)}
                        </p>
                      </div>
                      <button type="button" onClick={onReplay} className="btn btn-glass btn-sm shrink-0 [--ctl-h:40px]">
                        <Icon name="reset" size={14} /> {t(UI.replay)}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* The open floor stands in the room (rising from the hologram, which stays up while one
                  becomes the other); the screen keeps how many of its flats are free. */}
              {plan !== null && (
                <div className="absolute inset-2 sm:inset-x-4 sm:inset-y-2">
                  <p
                    className={`label pointer-events-none absolute left-3 top-3 rounded-full bg-seu-ink/70 px-3 py-1.5 text-[12px] text-white/90 ring-1 ring-white/15 backdrop-blur-md transition-opacity duration-500 ${floor !== null && lift === null ? "opacity-100" : "opacity-0"}`}
                  >
                    {lang === "ka" ? `${flats.length}-დან ${free} თავისუფალი` : `${free} of ${flats.length} available`}
                  </p>
                </div>
              )}
              {plan !== null &&
                stage &&
                createPortal(
                  <div key={`${block}-${opens}`} className="h-full w-full">
                    <Floor3D units={unitsOn(block, plan)} fill={fill} onOpen={onUnit} fit sun={false} bare intro="holo" leaving={floor === null} rise={riseFrom} />
                  </div>,
                  stage,
                )}
              {holo && <HoloBlock key={block} block={block} floors={floors} lang={lang} picked={lift} onPick={onFloor} onLift={onLift} />}
            </div>

            <div className="relative z-20 flex justify-center px-3 pb-2 pt-1 sm:pb-4">
              <SunDial compact lang={lang} />
            </div>
          </div>

          {/* Mariam, on the same screen: the conversation and the choices (kept clear of the right thumb). */}
          <aside className="relative z-20 flex min-h-0 flex-col border-t border-white/10 bg-black/25 md:border-l md:border-t-0 md:pr-[calc(var(--tablet-w)*0.045)]" aria-label={lang === "ka" ? "საუბარი მარიამთან" : "Conversation with Mariam"}>
            {dialogue}
          </aside>
        </div>
        {/* Both hands hold it; the thumb of the nearer one presses the screen. */}
        <HoldingHands zone={screenRef} />
      </div>
    </div>
  );
}
