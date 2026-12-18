import type { TourPlace } from "./tour";

/*
 * Where the sun gets into the sample apartment, for the sun study on the 3D (dollhouse.jpg) and
 * 2D (plan.jpg) tabs. Both pictures are 1800 × 1344 px and every point below is in those pixels.
 * The plan is drawn north up (as the compass on the stage says), so the balcony and all the glass
 * doors face south.
 *
 * An opening is a glass door, window or open balcony edge, given by its two floor-level ends in the
 * picture: b0 → b1 runs towards azimuth `facade − 90°` (west to east on a south facade, south to
 * north on an east one). `inward` is one metre into the room along the floor, in picture pixels
 * (on the dollhouse it follows the picture's perspective near that opening). `overhang` is the
 * slab of the balcony above: how far it sticks out and how high its underside is, in metres; it
 * cuts off the high summer sun. Rooms are the parts of the floor the picture shows; a sun patch is
 * clipped to its room.
 */

export type SunRoom = Extract<TourPlace, "living" | "bed1" | "bed2" | "balcony">;
type Pt = [number, number];

export type SunOpening = {
  room: SunRoom;
  b0: Pt;
  b1: Pt;
  /** Opening width in metres. */
  width: number;
  /** Azimuth the opening looks out to (degrees clockwise from north). */
  facade: number;
  inward: Pt;
  /** Sill and head heights above the floor, metres. */
  sill: number;
  head: number;
  overhang?: { depth: number; height: number };
};

export type SunModel = { openings: SunOpening[]; rooms: Record<SunRoom, Pt[]> };

export const SUN_PICTURE = { w: 1800, h: 1344 };

// Plan: about 110 px to the metre; doors 2.4 m high, ceilings and the slab above the balcony 2.8 m.
const PLAN_M = 110;
const slabOverLiving = { depth: 2.2, height: 2.8 };
const slabOverBedrooms = { depth: 1.3, height: 2.8 };
// Dollhouse: one balcony depth along the whole facade.
const slabDoll = { depth: 1.6, height: 2.8 };

export const SUN_MODEL: Record<"3d" | "2d", SunModel> = {
  "2d": {
    openings: [
      { room: "living", b0: [300, 990], b1: [655, 990], width: 3.23, facade: 180, inward: [0, -PLAN_M], sill: 0, head: 2.4, overhang: slabOverLiving },
      { room: "bed1", b0: [890, 1083], b1: [1095, 1083], width: 1.86, facade: 180, inward: [0, -PLAN_M], sill: 0, head: 2.4, overhang: slabOverBedrooms },
      { room: "bed2", b0: [1300, 1085], b1: [1460, 1085], width: 1.45, facade: 180, inward: [0, -PLAN_M], sill: 0, head: 2.4, overhang: slabOverBedrooms },
      // The balcony: open to the south over the glass railing, and to the east at its end.
      { room: "balcony", b0: [215, 1232], b1: [1590, 1232], width: 12.5, facade: 180, inward: [0, -PLAN_M], sill: 0, head: 2.8 },
      { room: "balcony", b0: [1590, 1232], b1: [1590, 1095], width: 1.25, facade: 90, inward: [-PLAN_M, 0], sill: 0, head: 2.8 },
    ],
    rooms: {
      living: [[215, 185], [1020, 185], [1020, 470], [1290, 470], [1290, 600], [790, 600], [790, 985], [215, 985]],
      bed1: [[800, 615], [1190, 615], [1190, 1078], [800, 1078]],
      bed2: [[1215, 615], [1590, 615], [1590, 1080], [1215, 1080]],
      balcony: [[215, 1003], [780, 1003], [780, 1095], [1590, 1095], [1590, 1232], [215, 1232]],
    },
  },
  "3d": {
    openings: [
      { room: "living", b0: [417, 700], b1: [607, 800], width: 2.3, facade: 180, inward: [65, -56], sill: 0, head: 2.4, overhang: slabDoll },
      { room: "bed1", b0: [727, 865], b1: [897, 950], width: 2.05, facade: 180, inward: [60, -61], sill: 0, head: 2.4, overhang: slabDoll },
      { room: "bed2", b0: [1000, 1000], b1: [1150, 1075], width: 1.8, facade: 180, inward: [57, -65], sill: 0, head: 2.4, overhang: slabDoll },
      // The dollhouse also has a west window wall by the dining table.
      { room: "living", b0: [560, 345], b1: [350, 508], width: 4, facade: 270, inward: [63, 30], sill: 0, head: 2.4 },
      { room: "balcony", b0: [110, 700], b1: [1050, 1207], width: 11.5, facade: 180, inward: [62, -59], sill: 0, head: 2.8 },
    ],
    rooms: {
      living: [[417, 700], [385, 537], [355, 512], [495, 402], [600, 402], [700, 405], [760, 395], [800, 388], [970, 420], [985, 470], [960, 500], [820, 600], [735, 668], [720, 690], [612, 642], [595, 637], [607, 800]],
      bed1: [[727, 865], [1000, 592], [1183, 688], [1040, 860], [1000, 830], [900, 777], [897, 950]],
      bed2: [[1000, 1000], [992, 825], [1183, 585], [1330, 660], [1330, 700], [1470, 790], [1320, 1030], [1290, 995], [1157, 900], [1150, 1075]],
      balcony: [[110, 700], [205, 640], [1142, 1082], [1050, 1210]],
    },
  },
};

export const SUN_ROOMS: SunRoom[] = ["living", "bed1", "bed2", "balcony"];
