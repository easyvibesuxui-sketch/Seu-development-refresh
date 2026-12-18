"use client";

import { useEffect, useRef, useState } from "react";
import { blockById, unitsOn, varketiliBlocks, type Unit } from "@/data/inventory";
import { UI, type Lang } from "@/data/assistant";
import Floor3D from "@/components/project/Floor3D";
import SunDial from "@/components/ui/SunDial";
import Icon from "@/components/ui/Icon";
import HoloBlock from "./HoloBlock";
import HandCursor from "./HandCursor";
import { HoldingHand } from "./hands";

const fill: Record<Unit["status"], string> = {
  available: "var(--seu-available)",
  reserved: "var(--seu-reserved)",
  sold: "var(--seu-sold)",
};

/*
 * The tablet Mariam hands over, seen first person: held in the left hand, the right hand (the
 * mouse) working its screen. On it the block stands as a hologram; a floor clicked there lifts
 * out and opens as the 3D cutaway, which turns by drag and tips into a top view; a flat opens
 * in the assistant's drawer. The time-of-day bar along the bottom is the site's own.
 */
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
  const [picked, setPicked] = useState<number | null>(null);
  const b = blockById(block);
  const floors = b?.floors ?? 12;

  // A floor picked on the hologram lifts out first, then opens.
  const openFromHolo = (f: number) => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPicked(f);
    window.setTimeout(
      () => {
        setPicked(null);
        onFloor(f);
      },
      reduce ? 0 : 750,
    );
  };

  // Asked for a floor on the way (the model, the form, the chat): open it once the tablet is up.
  const first = useRef(autoOpen);
  useEffect(() => {
    const f = first.current;
    if (!f) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const id = window.setTimeout(() => openFromHolo(f), reduce ? 0 : 1300);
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
          className="tablet__screen hand-zone grid grid-rows-[auto_minmax(0,1fr)_auto]"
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

          {/* The block as a hologram, or the open floor. */}
          <div className="relative min-h-0">
            {floor === null ? (
              <HoloBlock key={block} block={block} floors={floors} lang={lang} picked={picked} onPick={openFromHolo} />
            ) : (
              <div key={`${block}-${floor}`} className="absolute inset-2 sm:inset-x-4 sm:inset-y-2">
                <Floor3D units={flats} fill={fill} onOpen={onUnit} fit sun={false} />
                <p className="label pointer-events-none absolute left-3 top-3 rounded-full bg-seu-ink/70 px-3 py-1.5 text-[12px] text-white/90 ring-1 ring-white/15 backdrop-blur-md">
                  {lang === "ka" ? `${flats.length}-დან ${free} თავისუფალი` : `${free} of ${flats.length} available`}
                </p>
              </div>
            )}
          </div>

          <div className="relative z-20 flex justify-center px-3 pb-3 pt-1 sm:pb-4">
            <SunDial compact lang={lang} />
          </div>
        </div>
      </div>
      {/* The left hand holding the tablet; the right one is the mouse. */}
      <HoldingHand className="pointer-events-none absolute -bottom-[16%] -left-[9%] z-10 w-[22%] max-md:hidden" />
      <HandCursor zone={screenRef} />
    </div>
  );
}
