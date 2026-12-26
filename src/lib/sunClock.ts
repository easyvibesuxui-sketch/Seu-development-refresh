"use client";

import { useSyncExternalStore } from "react";
import { atMinutes, sunPosition, sunTimes } from "./sun";

/*
 * One time of day for the whole site. Every visual view (the home map, the sun study, the 3D
 * floor, the apartment stage, the assistant's tablet) reads and moves the same clock, and the
 * choice follows the visitor from page to page (localStorage). Until it is moved it is "now" in
 * Tbilisi; a choice older than six hours falls back to now.
 */

export const UTC_OFFSET = 4; // Tbilisi, no daylight saving
export const SITE: [number, number] = [44.8762, 41.7121]; // SEU Varketili (lng, lat), as in data/projects
const KEY = "seu-sun";
const STALE_MS = 6 * 3_600_000;

export type SunClock = { minutes: number; doy: number; year: number };

const nowClock = (): SunClock => {
  const l = new Date(Date.now() + UTC_OFFSET * 3_600_000);
  const year = l.getUTCFullYear();
  return { year, doy: Math.floor((l.valueOf() - Date.UTC(year, 0, 1)) / 86_400_000), minutes: l.getUTCHours() * 60 + l.getUTCMinutes() };
};

let state: SunClock | null = null;
const listeners = new Set<() => void>();

function read(): SunClock {
  const now = nowClock();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as { m: number; d: number; y: number; at: number } | null;
    if (raw && Date.now() - raw.at < STALE_MS && raw.y === now.year) return { year: raw.y, doy: raw.d, minutes: raw.m };
  } catch {}
  return now;
}

function apply(s: SunClock) {
  const l = lightOf(s);
  const root = document.documentElement.style;
  root.setProperty("--sun-dark", l.dark.toFixed(3));
  root.setProperty("--sun-warm", l.warm.toFixed(3));
  root.setProperty("--sun-az", `${l.azimuth.toFixed(1)}deg`);
  root.setProperty("--sun-alt", l.altitude.toFixed(1));
}

function get(): SunClock {
  if (!state) {
    state = read();
    apply(state);
  }
  return state;
}

/** Move the site's clock (any part of it); every view follows. */
export function setSunClock(next: Partial<SunClock> | ((s: SunClock) => Partial<SunClock>)) {
  const cur = get();
  const patch = typeof next === "function" ? next(cur) : next;
  state = { ...cur, ...patch, minutes: Math.round(Math.min(1439, Math.max(0, patch.minutes ?? cur.minutes))) };
  try {
    localStorage.setItem(KEY, JSON.stringify({ m: state.minutes, d: state.doy, y: state.year, at: Date.now() }));
  } catch {}
  apply(state);
  listeners.forEach((l) => l());
}

export const sunToNow = () => setSunClock(nowClock());

function subscribe(fn: () => void) {
  listeners.add(fn);
  // Another tab moved the clock.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    state = read();
    apply(state);
    listeners.forEach((l) => l());
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

// The server and the first client render agree on midday; the stored clock takes over after hydration.
const SERVER: SunClock = { minutes: 13 * 60, doy: 171, year: 2026 };
const server = () => SERVER;

export function useSunClock(): SunClock {
  return useSyncExternalStore(subscribe, get, server);
}

export const dayOf = (s: SunClock) => new Date(Date.UTC(s.year, 0, 1) + s.doy * 86_400_000);

export type SunLight = {
  azimuth: number;
  altitude: number;
  /** 0 in daylight, 1 in full night. */
  dark: number;
  /** Strength of the low, warm light around sunrise and sunset (0–1). */
  warm: number;
  phase: "day" | "dusk" | "night";
};

export function lightOf(s: SunClock): SunLight {
  const { azimuth, altitude } = sunPosition(atMinutes(dayOf(s), s.minutes, UTC_OFFSET), SITE[1], SITE[0]);
  const dark = Math.min(1, Math.max(0, (6 - altitude) / 14));
  const warm = Math.max(0, 1 - Math.abs(altitude - 2) / 13);
  return { azimuth, altitude, dark, warm, phase: altitude > 8 ? "day" : altitude > -6 ? "dusk" : "night" };
}

export const useSunLight = () => lightOf(useSunClock());

/** Midday light, for a view the clock does not light (the assistant is always by day). */
export const MIDDAY: SunLight = lightOf(SERVER);

/** The slider's span for a day: an hour before sunrise into the night. */
export function daySpan(s: SunClock) {
  const t = sunTimes(dayOf(s), SITE[1], SITE[0], UTC_OFFSET);
  return { ...t, lo: Math.max(0, t.rise - 60), hi: Math.min(1439, t.set + 240) };
}
