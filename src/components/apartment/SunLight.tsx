"use client";

import { useId, useMemo } from "react";
import { SUN_MODEL, SUN_PICTURE, SUN_ROOMS } from "@/data/sunlight";
import { tourStop } from "@/data/tour";
import { clock } from "@/lib/sun";
import { litRooms, sunHours, sunPatch } from "@/lib/sunPatches";
import { useSunClock, useSunLight } from "@/lib/sunClock";
import { useLang } from "@/lib/useLang";

const pts = (p: [number, number][]) => p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

/*
 * The sun study over the dollhouse or the plan: the floor each window lights at the site's time of
 * day, warm and long in the morning and evening, short at noon, none on facades the sun is behind.
 * Two layers over the picture: the rooms a little in shade (multiply) and the sun patches (screen),
 * both soft-edged and clipped to the visible floor of their room. Night is left to .sun-tint.
 */
export default function SunLight({ view }: { view: "3d" | "2d" }) {
  const { azimuth, altitude } = useSunLight();
  const uid = useId().replace(/:/g, "");
  const model = SUN_MODEL[view];
  const patches = useMemo(
    () => model.openings.map((o, i) => ({ key: i, room: o.room, poly: sunPatch(o, azimuth, altitude) })).filter((p) => p.poly),
    [model, azimuth, altitude],
  );
  // Fades in over the first degrees after sunrise and out before sunset.
  const ramp = Math.min(1, Math.max(0, altitude / 4));
  if (ramp === 0) return null;
  // Warm and golden near the horizon, pale yellow-white high up.
  const warm = Math.min(1, Math.max(0, 1 - (altitude - 2) / 25));
  const mix = (a: number, b: number) => Math.round(a + (b - a) * warm);
  const colour = `rgb(${mix(255, 255)} ${mix(246, 176)} ${mix(222, 100)})`;
  const id = (s: string) => `sun-${uid}-${view}-${s}`;
  const viewBox = `0 0 ${SUN_PICTURE.w} ${SUN_PICTURE.h}`;
  const lit = patches.map((p) => (
    <polygon key={p.key} points={pts(p.poly!)} clipPath={`url(#${id(`room-${p.room}`)})`} />
  ));

  return (
    <>
      <svg aria-hidden className="sun-light sun-light--shade" viewBox={viewBox} preserveAspectRatio="none" style={{ opacity: 0.55 * ramp }}>
        <defs>
          <filter id={id("soft")} x="-5%" y="-5%" width="110%" height="110%">
            <feGaussianBlur stdDeviation="6" />
          </filter>
          {SUN_ROOMS.map((r) => (
            <clipPath key={r} id={id(`room-${r}`)}>
              <polygon points={pts(model.rooms[r])} />
            </clipPath>
          ))}
          <mask id={id("shade")} maskUnits="userSpaceOnUse" x="0" y="0" width={SUN_PICTURE.w} height={SUN_PICTURE.h}>
            <g filter={`url(#${id("soft")})`}>
              {SUN_ROOMS.map((r) => (
                <polygon key={r} points={pts(model.rooms[r])} fill="#fff" />
              ))}
              <g fill="#000">{lit}</g>
            </g>
          </mask>
        </defs>
        <rect width={SUN_PICTURE.w} height={SUN_PICTURE.h} fill="rgb(196 200 218)" mask={`url(#${id("shade")})`} />
      </svg>
      <svg aria-hidden className="sun-light sun-light--sun" viewBox={viewBox} preserveAspectRatio="none" style={{ opacity: 0.8 * ramp }}>
        <defs>
          <filter id={id("soft2")} x="-5%" y="-5%" width="110%" height="110%">
            <feGaussianBlur stdDeviation="5" />
          </filter>
          {SUN_ROOMS.map((r) => (
            <clipPath key={r} id={id(`room-${r}`) + "-2"}>
              <polygon points={pts(model.rooms[r])} />
            </clipPath>
          ))}
        </defs>
        <g filter={`url(#${id("soft2")})`} fill={colour}>
          {patches.map((p) => (
            <polygon key={p.key} points={pts(p.poly!)} clipPath={`url(#${id(`room-${p.room}`)}-2)`} />
          ))}
        </g>
      </svg>
    </>
  );
}

/**
 * One line under the stage: when direct sun reaches each room on the chosen day (rooms with the
 * same hours share one entry); rooms in sun right now are brighter.
 */
export function SunHours({ className = "" }: { className?: string }) {
  const lang = useLang();
  const t = (en: string, ka: string) => (lang === "ka" ? ka : en);
  const s = useSunClock();
  const { azimuth, altitude } = useSunLight();
  const hours = useMemo(() => sunHours({ doy: s.doy, year: s.year }), [s.doy, s.year]);
  const now = litRooms(azimuth, altitude);
  const groups: { when: string; rooms: typeof SUN_ROOMS }[] = [];
  for (const r of SUN_ROOMS) {
    const spans = hours[r];
    const when = spans.length ? spans.map(([a, b]) => `${clock(a)}–${clock(b)}`).join(", ") : t("no direct sun", "მზე არ შედის");
    const g = groups.find((x) => x.when === when);
    if (g) g.rooms.push(r);
    else groups.push({ when, rooms: [r] });
  }
  return (
    <p className={`text-[12px] leading-[1.6] text-seu-muted ${className}`}>
      <span className="font-semibold uppercase tracking-[0.12em]">{t("Direct sun this day", "პირდაპირი მზე ამ დღეს")}:</span>{" "}
      {groups.map((g, i) => (
        <span key={g.when}>
          {i > 0 && <span aria-hidden> · </span>}
          {g.rooms.map((r, j) => (
            <span key={r} className={now.has(r) ? "text-seu-fg" : undefined}>
              {j > 0 && ", "}
              {tourStop(r).name[lang === "ka" ? 1 : 0]}
              {now.has(r) && <span className="sr-only"> {t("(in sun now)", "(ახლა მზეა)")}</span>}
            </span>
          ))}{" "}
          <span className="whitespace-nowrap tabular-nums">{g.when}</span>
        </span>
      ))}
    </p>
  );
}
