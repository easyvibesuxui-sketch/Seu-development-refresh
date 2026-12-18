import { SUN_MODEL, SUN_ROOMS, type SunOpening, type SunRoom } from "@/data/sunlight";
import { atMinutes, sunPosition, sunTimes } from "./sun";
import { dayOf, SITE, UTC_OFFSET, type SunClock } from "./sunClock";

/*
 * Sun patches: the floor a window lights. A point of the opening at height h throws its light
 * h / tan(altitude) further along the sun's direction, so the lit patch runs from the sill line to
 * the head line, both pushed into the room. The balcony slab above lowers the head as the sun
 * climbs (h = slab underside − slab depth × tan(altitude) / cos(angle to the facade)); in high
 * summer no direct sun gets past it.
 */

const rad = Math.PI / 180;
const MAX_REACH = 30; // metres; the room clips long morning and evening patches anyway

/** The lit head height of an opening for this sun, or null when no direct sun gets in. */
function litSpan(o: SunOpening, azimuth: number, altitude: number) {
  if (altitude <= 0) return null;
  const sx = Math.sin(azimuth * rad);
  const sy = Math.cos(azimuth * rad);
  const facing = sx * Math.sin(o.facade * rad) + sy * Math.cos(o.facade * rad);
  if (facing <= 0.01) return null;
  const tanAlt = Math.tan(altitude * rad);
  const head = o.overhang ? Math.min(o.head, o.overhang.height - (o.overhang.depth * tanAlt) / facing) : o.head;
  if (head <= o.sill + 0.02) return null;
  // Shift along the wall (b0 → b1 points to facade − 90°) and into the room, per metre of height.
  const t = (o.facade - 90) * rad;
  return { head, along: -(sx * Math.sin(t) + sy * Math.cos(t)) / tanAlt, depth: facing / tanAlt };
}

/** The patch of floor an opening lights, as picture points, or null. */
export function sunPatch(o: SunOpening, azimuth: number, altitude: number): [number, number][] | null {
  const lit = litSpan(o, azimuth, altitude);
  if (!lit) return null;
  const { head, along, depth } = lit;
  const at = (u: number, v: number): [number, number] => {
    const k = u / o.width;
    const d = Math.min(v, MAX_REACH);
    return [o.b0[0] + (o.b1[0] - o.b0[0]) * k + o.inward[0] * d, o.b0[1] + (o.b1[1] - o.b0[1]) * k + o.inward[1] * d];
  };
  return [at(along * o.sill, depth * o.sill), at(o.width + along * o.sill, depth * o.sill), at(o.width + along * head, depth * head), at(along * head, depth * head)];
}

/** Which rooms of the plan get direct sun at this moment. */
export function litRooms(azimuth: number, altitude: number) {
  const lit = new Set<SunRoom>();
  for (const o of SUN_MODEL["2d"].openings) if (litSpan(o, azimuth, altitude)) lit.add(o.room);
  return lit;
}

/** For each room, the spans of the day (local minutes) with direct sun, read off the plan. */
export function sunHours(s: Pick<SunClock, "doy" | "year">) {
  const day = dayOf({ ...s, minutes: 0 });
  const { rise, set } = sunTimes(day, SITE[1], SITE[0], UTC_OFFSET);
  const spans = Object.fromEntries(SUN_ROOMS.map((r) => [r, [] as [number, number][]])) as Record<SunRoom, [number, number][]>;
  const open: Partial<Record<SunRoom, number>> = {};
  const step = 5;
  for (let m = rise - (rise % step); m <= set + step; m += step) {
    const { azimuth, altitude } = sunPosition(atMinutes(day, m, UTC_OFFSET), SITE[1], SITE[0]);
    const lit = litRooms(azimuth, altitude);
    for (const r of SUN_ROOMS) {
      if (lit.has(r) && open[r] === undefined) open[r] = m;
      if (!lit.has(r) && open[r] !== undefined) {
        spans[r].push([open[r]!, m]);
        delete open[r];
      }
    }
  }
  for (const r of SUN_ROOMS) if (open[r] !== undefined) spans[r].push([open[r]!, set]);
  return spans;
}
