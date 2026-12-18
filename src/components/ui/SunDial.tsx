"use client";

import { useMemo } from "react";
import Icon from "@/components/ui/Icon";
import { clock } from "@/lib/sun";
import { daySpan, lightOf, setSunClock, useSunClock } from "@/lib/sunClock";
import { useLang } from "@/lib/useLang";

/**
 * The site's time-of-day bar: a glass pill with the sun at one end and the moon at the other,
 * the clock riding above the thumb. It moves the one clock every visual view shares (see
 * lib/sunClock), so a choice made here holds on the next page too.
 */
export default function SunDial({ className = "", compact = false, lang: forced }: { className?: string; compact?: boolean; lang?: "ka" | "en" }) {
  const pageLang = useLang();
  const lang = forced ?? pageLang;
  const t = (en: string, ka: string) => (lang === "ka" ? ka : en);
  const s = useSunClock();
  const span = useMemo(() => daySpan(s), [s]);
  const value = Math.min(span.hi, Math.max(span.lo, s.minutes));
  const pct = (m: number) => ((m - span.lo) / (span.hi - span.lo)) * 100;
  const noon = Math.round((span.rise + span.set) / 2);
  const phase = lightOf(s).phase;
  const track = `linear-gradient(90deg, #e9915a 0%, #ffe3a1 ${pct(span.rise + 50)}%, #fff6dc ${pct(noon)}%, #ffd27a ${pct(span.set - 50)}%, #ee8a4c ${pct(span.set)}%, #6c5fb4 ${pct(span.set + 45)}%, #232c63 100%)`;
  const phaseName = phase === "day" ? t("Day", "დღე") : phase === "dusk" ? t("Dusk", "შებინდება") : t("Night", "ღამე");

  return (
    <div className={`sun-dial glass glass-dark ${compact ? "sun-dial--compact" : ""} ${className}`} role="group" aria-label={t("Time of day", "დღის დრო")} lang={lang} data-cursor="native" onPointerDown={(e) => e.stopPropagation()}>
      <button type="button" className="sun-dial__end" onClick={() => setSunClock({ minutes: noon })} aria-label={`${t("Midday", "შუადღე")} (${clock(noon)})`} title={t("Midday", "შუადღე")}>
        <Icon name="sun" size={compact ? 16 : 18} />
      </button>
      <div className="sun-dial__rail">
        <span className="sun-dial__time" style={{ left: `clamp(24px, ${pct(value)}%, calc(100% - 24px))` }} aria-hidden>
          {clock(s.minutes)}
        </span>
        <input
          type="range"
          className="sun-dial__range"
          min={span.lo}
          max={span.hi}
          step={5}
          value={value}
          style={{ "--track": track } as React.CSSProperties}
          aria-label={t("Time of day", "დღის დრო")}
          aria-valuetext={`${clock(s.minutes)}, ${phaseName}`}
          onChange={(e) => setSunClock({ minutes: +e.target.value })}
        />
      </div>
      <button type="button" className="sun-dial__end" onClick={() => setSunClock({ minutes: Math.min(span.hi, span.set + 180) })} aria-label={`${t("Night", "ღამე")} (${clock(Math.min(span.hi, span.set + 180))})`} title={t("Night", "ღამე")}>
        <Icon name="moon" size={compact ? 15 : 17} />
      </button>
    </div>
  );
}
