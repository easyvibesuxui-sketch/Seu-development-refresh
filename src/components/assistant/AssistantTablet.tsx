"use client";

import { useEffect, useRef, useState } from "react";
import { blockById, unitsOn, varketiliBlocks, type Unit } from "@/data/inventory";
import { UI, type Lang } from "@/data/assistant";
import Floor3D, { HOLO_HANDOFF, slabWidth } from "@/components/project/Floor3D";
import SunDial from "@/components/ui/SunDial";
import Icon from "@/components/ui/Icon";
import HoloBlock from "./HoloBlock";
import HoldingHands from "./HoldingHands";

const fill: Record<Unit["status"], string> = {
  available: "var(--seu-available)",
  reserved: "var(--seu-reserved)",
  sold: "var(--seu-sold)",
};

/*
 * The tablet Mariam hands over, seen first person: held in both hands, pressed with their thumbs
 * (the mouse pointer stays as it is). On it the block stands as a hologram; a floor opened there
 * (a click, the floor list, the chat) plays as one shot: the floor glides to the middle as the
 * block clears, turns solid and tips back flat into the floor plan seen from above (top view
 * only, it does not turn); going back plays it in reverse. A flat opens in the assistant's drawer. The
 * time-of-day bar along the bottom is the site's own.
 */
/** How long the hologram stays up after a floor opens (it hands over at HOLO_HANDOFF), and how long the plan stays after going back. */
const LIFT_MS = HOLO_HANDOFF * 1000 + 500;
const DROP_MS = 650;
/** The plan's inset on the screen (inset-2 / sm:inset-x-4), for the width the hologram floor grows to. */
const planWidth = (boxW: number) => slabWidth(boxW - (window.matchMedia("(min-width: 640px)").matches ? 32 : 16));
export default function AssistantTablet({
  lang,
  block,
  floor,
  leaving,
  autoOpen,
  onBlock,
  onFloor,
  onUnit,
}: {
  lang: Lang;
  block: string;
  /** The open floor, or null for the hologram of the whole block. */
  floor: number | null;
  /** The tablet is being handed back (plays it out). */
  leaving: boolean;
  /** A floor to lift out of the hologram as soon as the tablet is up. */
  autoOpen?: number;
  onBlock: (block: string) => void;
  onFloor: (floor: number | null) => void;
  onUnit: (u: Unit) => void;
}) {
  const t = (l: { ka: string; en: string }) => l[lang];
  const screenRef = useRef<HTMLDivElement>(null);
  const b = blockById(block);
  const floors = b?.floors ?? 12;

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
  const holo = floor === null || lift !== null;
  const plan = floor ?? drop;

  // Asked for a floor on the way (the model, the form, the chat): open it once the hologram is on.
  const first = useRef(autoOpen);
  useEffect(() => {
    const f = first.current;
    if (!f) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const id = window.setTimeout(() => onFloor(f), reduce ? 0 : 2100);
    return () => window.clearTimeout(id);
    // Once per handover (the tablet is keyed by it).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flats = floor ? unitsOn(block, floor) : [];
  const free = flats.filter((u) => u.status === "available").length;

  return (
    <div className="tablet-stage relative" style={{ width: "var(--tablet-w)", aspectRatio: "var(--tablet-ratio)" }}>
      <div className="tablet h-full" data-state={leaving ? "out" : "in"}>
        <span aria-hidden className="tablet__camera" />
        <div
          ref={screenRef}
          className="tablet__screen grid grid-rows-[auto_minmax(0,1fr)_auto]"
          data-cursor="native"
          role="region"
          aria-label={lang === "ka" ? "პლანშეტი" : "Tablet"}
        >
          {/* Top of the screen: where we are, the blocks, and a floor to jump to. */}
          <header className="relative z-20 flex flex-wrap items-center justify-between gap-2 px-3 pt-3 sm:px-5 sm:pt-4">
            <div className="flex min-w-0 items-center gap-2">
              {floor !== null && (
                <button type="button" onClick={() => onFloor(null)} className="btn btn-glass btn-sm shrink-0 [--ctl-h:40px]">
                  <Icon name="arrow" size={14} className="rotate-180" /> {t(UI.building)}
                </button>
              )}
              <p className="min-w-0 truncate">
                <span className="label block text-[11px] uppercase tracking-[0.16em] text-white/70">SEU {lang === "ka" ? "ვარკეთილი" : "Varketili"}</span>
                <span className="title-m block text-[17px] leading-tight sm:text-[20px]">
                  {t(UI.block)} {block.slice(1)}
                  {floor !== null && (
                    <span className="text-white/75">
                      {" "}
                      · {t(UI.floor)} {floor}
                    </span>
                  )}
                </span>
              </p>
            </div>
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
              <label className="glass glass-dark flex h-10 items-center gap-2 rounded-full pl-4 pr-2 text-[12px] text-white/80">
                <span className="max-sm:sr-only">{t(UI.pickFloor)}</span>
                <select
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
              </label>
            </div>
          </header>

          {/* The open floor, and over it the block as a hologram; both are up while one becomes the other. */}
          <div className="relative min-h-0">
            {plan !== null && (
              <div key={`${block}-${opens}`} className="absolute inset-2 sm:inset-x-4 sm:inset-y-2">
                <Floor3D units={unitsOn(block, plan)} fill={fill} onOpen={onUnit} fit sun={false} bare intro="holo" leaving={floor === null} flat />
                <p
                  className={`label pointer-events-none absolute left-3 top-3 rounded-full bg-seu-ink/70 px-3 py-1.5 text-[12px] text-white/90 ring-1 ring-white/15 backdrop-blur-md transition-opacity duration-500 ${floor !== null && lift === null ? "opacity-100" : "opacity-0"}`}
                >
                  {lang === "ka" ? `${flats.length}-დან ${free} თავისუფალი` : `${free} of ${flats.length} available`}
                </p>
              </div>
            )}
            {holo && <HoloBlock key={block} block={block} floors={floors} lang={lang} picked={lift} onPick={onFloor} planWidth={planWidth} />}
          </div>

          <div className="relative z-20 flex justify-center px-3 pb-3 pt-1 sm:pb-4">
            <SunDial compact lang={lang} />
          </div>
        </div>
        {/* Both hands hold it; the thumb of the nearer one presses the screen. */}
        <HoldingHands zone={screenRef} />
      </div>
    </div>
  );
}
