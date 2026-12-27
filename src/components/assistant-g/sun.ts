/*
 * Sun for assistant G: the real sun over SEU Varketili (Tbilisi, 41.71 N, 44.88 E, UTC+4) for any
 * date and hour, and when each room of an apartment gets direct sun: through its real window
 * openings, under the balcony slab above it, and not behind another block of the model.
 */

import { atMinutes, sunPosition, sunTimes } from "@/lib/sun";
import { BLOCKS, BLOCK_D, BLOCK_L, BALCONY_D, CEILING, ROOM, SITE, STOREY, blockById, unitPlan, type Lang, type Line, type PlanRoom, type Side, type Unit } from "./data";

export type Season = "winter" | "equinox" | "summer" | "today";

export function seasonDate(s: Season, now = new Date()): Date {
  const y = now.getUTCFullYear();
  if (s === "winter") return new Date(Date.UTC(y, 11, 21));
  if (s === "equinox") return new Date(Date.UTC(y, 2, 20));
  if (s === "summer") return new Date(Date.UTC(y, 5, 21));
  // Today in Tbilisi.
  const t = new Date(now.valueOf() + SITE.utc * 3_600_000);
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()));
}

/** Local minutes after midnight right now in Tbilisi. */
export const nowMinutes = (now = new Date()) => ((now.getUTCHours() + SITE.utc) % 24) * 60 + now.getUTCMinutes();

export function sunAt(day: Date, minutes: number) {
  return sunPosition(atMinutes(day, minutes, SITE.utc), SITE.lat, SITE.lng);
}

/** World direction towards the sun (north = -z, east = +x, up = +y). */
export function sunVector(azimuth: number, altitude: number): [number, number, number] {
  const a = (azimuth * Math.PI) / 180;
  const h = (altitude * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)];
}

export const daylight = (day: Date) => sunTimes(day, SITE.lat, SITE.lng, SITE.utc);

const NORMAL: Record<Side, number> = { N: 0, E: 90, S: 180, W: 270 };

/** Does a ray from (x, y, z) towards `dir` hit another block of the site? Slab-box test. */
function blocked(p: [number, number, number], dir: [number, number, number], own: string) {
  for (const b of BLOCKS) {
    if (b.id === own) continue;
    const min = [b.x - BLOCK_L / 2 - BALCONY_D, 0, b.z - BLOCK_D / 2 - BALCONY_D];
    const max = [b.x + BLOCK_L / 2 + BALCONY_D, b.floors * STOREY + 1.2, b.z + BLOCK_D / 2 + BALCONY_D];
    let t0 = 0;
    let t1 = 1e6;
    let hit = true;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(dir[i]) < 1e-9) {
        if (p[i] < min[i] || p[i] > max[i]) {
          hit = false;
          break;
        }
        continue;
      }
      let a = (min[i] - p[i]) / dir[i];
      let c = (max[i] - p[i]) / dir[i];
      if (a > c) [a, c] = [c, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, c);
      if (t0 > t1) {
        hit = false;
        break;
      }
    }
    if (hit) return true;
  }
  return false;
}

/** Is any window of the room in direct sun at this moment? */
export function roomLit(u: Unit, room: PlanRoom, az: number, alt: number) {
  if (alt <= 2) return false;
  const b = blockById(u.block)!;
  const dir = sunVector(az, alt);
  for (const w of room.windows) {
    let d = Math.abs(((az - NORMAL[w.side] + 540) % 360) - 180);
    if (d >= 88) continue;
    d = (d * Math.PI) / 180;
    // Profile angle of the sun in the plane square to the facade; the slab above cuts off high sun.
    const tanP = Math.tan((alt * Math.PI) / 180) / Math.cos(d);
    if (room.overhang > 0 && w.side === (u.facing as Side) && tanP > (CEILING + 0.1 - w.sill) / room.overhang) continue;
    // From the middle of the opening, is another block in the way?
    const out = 0.3;
    const lx = w.side === "N" || w.side === "S" ? w.c : w.side === "E" ? room.rect.x1 + out : room.rect.x0 - out;
    const lz = w.side === "E" || w.side === "W" ? w.c : w.side === "N" ? room.rect.z0 - out : room.rect.z1 + out;
    const y = (u.floor - 1) * STOREY + (w.sill + w.head) / 2;
    if (!blocked([b.x + lx, y, b.z + lz], dir, b.id)) return true;
  }
  return false;
}

export type SunSpan = { from: number; to: number };

/** Minutes of the day each room is in direct sun on `day` (5-minute steps), merged into spans. */
export function sunSpans(u: Unit, day: Date, kind: PlanRoom["kind"] = "living"): SunSpan[] {
  const b = blockById(u.block)!;
  const plan = unitPlan(u, b.floors);
  const rooms = plan.rooms.filter((r) => r.kind === kind);
  const { rise, set } = daylight(day);
  const spans: SunSpan[] = [];
  let open: number | null = null;
  for (let m = Math.ceil(rise / 5) * 5; m <= set; m += 5) {
    const { azimuth, altitude } = sunAt(day, m);
    const lit = rooms.some((r) => roomLit(u, r, azimuth, altitude));
    if (lit && open === null) open = m;
    if (!lit && open !== null) {
      spans.push({ from: open, to: m });
      open = null;
    }
  }
  if (open !== null) spans.push({ from: open, to: set });
  return spans.filter((s) => s.to - s.from >= 15);
}

export const sunMinutes = (spans: SunSpan[]) => spans.reduce((a, s) => a + s.to - s.from, 0);

const hhmm = (m: number) => {
  const t = Math.round(m);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};
const round15 = (m: number) => Math.round(m / 15) * 15;

/** Spans rounded to the quarter hour; spans that touch after rounding are joined, empty ones dropped. */
export function roundSpans(spans: SunSpan[]): SunSpan[] {
  const out: SunSpan[] = [];
  for (const s of spans) {
    const from = round15(s.from);
    const to = round15(s.to);
    if (to <= from) continue;
    const prev = out[out.length - 1];
    if (prev && from <= prev.to) prev.to = Math.max(prev.to, to);
    else out.push({ from, to });
  }
  return out;
}

/** "from 05:45 to 07:45 and again from 18:15 to 20:30" / "05:45-დან 07:45-მდე და 18:15-დან 20:30-მდე". */
export function spanWords(spans: SunSpan[], lang: Lang): string {
  const list = roundSpans(spans);
  if (lang === "ka") {
    const parts = list.map((s) => `${hhmm(s.from)}-დან ${hhmm(s.to)}-მდე`);
    return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} და ${parts[parts.length - 1]}` : (parts[0] ?? "");
  }
  const parts = list.map((s) => `from ${hhmm(s.from)} to ${hhmm(s.to)}`);
  if (parts.length === 2) return `${parts[0]} and again ${parts[1]}`;
  return parts.length > 2 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : (parts[0] ?? "");
}

const SEASON_WORD: Record<Season, Line> = {
  winter: { en: "In winter", ka: "ზამთარში" },
  equinox: { en: "In spring and autumn", ka: "გაზაფხულსა და შემოდგომაზე" },
  summer: { en: "In summer", ka: "ზაფხულში" },
  today: { en: "Today", ka: "დღეს" },
};
const KA_ROOM_GEN: Partial<Record<PlanRoom["kind"], string>> = { living: "მისაღებ ოთახში", kitchen: "სამზარეულოში", bedroom: "საძინებელში" };

/** The sentence without its season word: which room gets direct sun, and when. */
export function sunBody(u: Unit, season: Season, lang: Lang, now = new Date()): string {
  const day = seasonDate(season, now);
  const kinds: PlanRoom["kind"][] = ["living", "bedroom", "kitchen"];
  const found = kinds.map((k) => ({ k, s: sunSpans(u, day, k) })).filter((x) => roundSpans(x.s).length);
  if (!found.length) {
    if (u.facing === "S")
      return lang === "ka" ? "ამ ბინაში პირდაპირი მზე არ შედის: ფანჯრებს მეზობელი ბლოკები ჩრდილავს." : "this apartment gets no direct sun: the neighbouring blocks shade its windows.";
    return lang === "ka"
      ? "ამ ბინაში პირდაპირი მზე არ შედის: ფანჯრები ჩრდილოეთისკენაა. სამაგიეროდ, შუქი თანაბარია მთელი დღე."
      : "this apartment gets no direct sun: its windows face north. The light is soft and even all day.";
  }
  const best = found.sort((a, b) => sunMinutes(b.s) - sunMinutes(a.s))[0];
  // Separate periods stay separate: a north room with early and late sun is not sunny all day.
  const when = spanWords(best.s, lang);
  if (lang === "ka") return `${KA_ROOM_GEN[best.k] ?? ROOM[best.k].ka} პირდაპირი მზე ${when} შედის.`;
  return `the ${ROOM[best.k].en.toLowerCase()} gets direct sun ${when}.`;
}

/** "In winter the living room gets direct sun from 10:30 to 15:00." from the computation. */
export function sunSentence(u: Unit, season: Season, lang: Lang, now = new Date()): string {
  return `${SEASON_WORD[season][lang]} ${sunBody(u, season, lang, now)}`;
}

/** Morning and evening sun of the living room on the equinox, for "morning sun" searches. */
const cache = new Map<string, { morning: number; evening: number; total: number; winter: number }>();
export function sunProfile(u: Unit) {
  const hit = cache.get(u.id);
  if (hit) return hit;
  const eq = sunSpans(u, seasonDate("equinox"), "living");
  const win = sunSpans(u, seasonDate("winter"), "living");
  const part = (lo: number, hi: number) => eq.reduce((a, s) => a + Math.max(0, Math.min(s.to, hi) - Math.max(s.from, lo)), 0);
  const p = { morning: part(0, 12 * 60), evening: part(15 * 60, 24 * 60), total: sunMinutes(eq), winter: sunMinutes(win) };
  cache.set(u.id, p);
  return p;
}

export { hhmm };
