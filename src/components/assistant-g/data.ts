/*
 * Assistant G: its own copy of the showroom's facts, so the current assistant (/assistant/) and the
 * website keep theirs untouched.
 *
 * Public facts (read 2026-12-26, to be checked by the team before launch): Green Yard finished in
 * 2019 and Vasilisko in 2021, both lived in. SEU Varketili: Blocks 2 and 3 completed; Blocks 4, 6,
 * 7, 8 and 9 under construction, handover from Q1 2027 (Blocks 7 to 9 dated Q1 2027 on korter.ge,
 * no public date yet for 4 and 6; aimap.ge, avi.ge). Handover in black frame or white frame, 3.0 m
 * ceilings (aimap.ge, residence-estate.ge). Mortgage through TBC Bank.
 *
 * Apartment numbers, layouts and statuses are SAMPLE DATA (the same generator as the website's
 * inventory, so Blocks 2 to 7 keep their flats); storey counts of Blocks 8 and 9 are samples too.
 * No prices anywhere: pricing is given in person.
 */

import type { Lang } from "@/lib/i18n";

export type { Lang };
export type Line = Record<Lang, string>;
export const L = (en: string, ka: string): Line => ({ en, ka });

export type UnitStatus = "available" | "reserved" | "sold";
export type RoomKind = "living" | "kitchen" | "bedroom" | "bathroom" | "wc" | "hall" | "balcony" | "storage";
export type ViewId = "park" | "city" | "sea" | "mountains" | "courtyard" | "panorama";
export type Side = "N" | "S" | "E" | "W";

/* ---------------- projects and the room ---------------- */

export type ProjectId = "green-yard" | "varketili" | "vasilisko";

export type Project = {
  id: ProjectId;
  name: Line;
  status: Line;
  /** Short label above the model in the room. */
  label: Line;
  address: Line;
  floors: string;
  year?: string;
  film?: { poster: string; src: string } | { youtube: string; poster: string };
  /** Table centre in the room (metres). */
  table: { x: number; z: number; w: number; d: number };
};

export const PROJECTS: Project[] = [
  {
    id: "green-yard",
    name: L("SEU Green Yard", "SEU Green Yard"),
    status: L("Finished in 2019, people already live here", "დასრულდა 2019 წელს, უკვე დასახლებულია"),
    label: L("Finished 2019", "დასრულდა 2019"),
    address: L("32 Anna Politkovskaya St, Saburtalo", "ანა პოლიტკოვსკაიას ქ. 32, საბურთალო"),
    floors: "19",
    year: "2019",
    film: { poster: "/assistant/film-green-yard.jpg", src: "/assistant/film-green-yard" },
    table: { x: -2.35, z: -1.2, w: 1.15, d: 0.95 },
  },
  {
    id: "varketili",
    name: L("SEU Varketili", "SEU ვარკეთილი"),
    status: L("Blocks 2 and 3 completed; Blocks 4, 6, 7, 8 and 9 under construction", "მე-2 და მე-3 ბლოკი დასრულებულია; მე-4, მე-6, მე-7, მე-8 და მე-9 შენდება"),
    label: L("Under construction, from Q1 2027", "შენდება, 2027 წლის I კვარტლიდან"),
    address: L("22 Viktor Kupradze St, Varketili", "ვიქტორ კუპრაძის ქ. 22, ვარკეთილი"),
    floors: "10–20",
    film: { youtube: "6dCWXfB7nvc", poster: "/images/choose-varketili.jpg" },
    table: { x: 0, z: -1.45, w: 1.75, d: 1.2 },
  },
  {
    id: "vasilisko",
    name: L("SEU Vasilisko", "SEU ვასილისკო"),
    status: L("Finished in 2021, people already live here", "დასრულდა 2021 წელს, უკვე დასახლებულია"),
    label: L("Finished 2021", "დასრულდა 2021"),
    address: L("1–3 Holy Martyr Vasilisko St, Saburtalo", "წმ. მოწამე ვასილისკოს ქ. 1–3, საბურთალო"),
    floors: "12",
    year: "2021",
    film: { poster: "/assistant/film-vasilisko.jpg", src: "/assistant/film-vasilisko" },
    table: { x: 2.35, z: -1.2, w: 1.15, d: 0.95 },
  },
];
export const projectById = (id: string) => PROJECTS.find((p) => p.id === id);

/** Model scale: 1 m of building is this many metres of model. */
export const MODEL_SCALE = 1 / 190;
/** Floor-to-floor height and clear ceiling height (m). */
export const STOREY = 3.3;
export const CEILING = 3.0;
export const TABLE_H = 0.78;

/* Site: Tbilisi, for the sun. */
export const SITE = { lat: 41.71, lng: 44.88, utc: 4 };

export const OFFICE = {
  address: L("32 Anna Politkovskaya St, Tbilisi", "ანა პოლიტკოვსკაიას ქ. 32, თბილისი"),
  map: "https://www.google.com/maps/search/?api=1&query=32+Anna+Politkovskaya+St,+Tbilisi",
  phone: "+995 596 70 70 70",
  email: "info@seudevelopment.ge",
};

/* ---------------- SEU Varketili blocks ---------------- */

export type Block = {
  id: string;
  n: number;
  floors: number;
  status: "delivered" | "under_construction";
  /** Handover: "Q1 2027", or null when there is no public date yet. */
  handover: string | null;
  /** Centre of the block on the site (m), the long side runs east-west. */
  x: number;
  z: number;
  /** Generator seed slot (Blocks 2-7 keep the website's sample flats). */
  seed: number;
};

/** Block footprint (m): length east-west, depth north-south. */
export const BLOCK_L = 35;
export const BLOCK_D = 18;

export const BLOCKS: Block[] = [
  { id: "v2", n: 2, floors: 20, status: "delivered", handover: null, x: -56, z: -36, seed: 0 },
  { id: "v3", n: 3, floors: 10, status: "delivered", handover: null, x: -8, z: -40, seed: 1 },
  { id: "v6", n: 6, floors: 16, status: "under_construction", handover: null, x: 40, z: -36, seed: 3 },
  { id: "v9", n: 9, floors: 14, status: "under_construction", handover: "Q1 2027", x: 86, z: -4, seed: 6 },
  { id: "v7", n: 7, floors: 11, status: "under_construction", handover: "Q1 2027", x: -56, z: 28, seed: 4 },
  { id: "v4", n: 4, floors: 12, status: "under_construction", handover: null, x: -8, z: 32, seed: 2 },
  { id: "v8", n: 8, floors: 12, status: "under_construction", handover: "Q1 2027", x: 40, z: 28, seed: 5 },
];
/** Tab order on the model: left to right, back row first. */
export const BLOCK_ORDER = ["v2", "v3", "v6", "v7", "v4", "v8", "v9"];
export const blockById = (id: string) => BLOCKS.find((b) => b.id === id);

/* ---------------- apartments ---------------- */

export type Unit = {
  id: string;
  number: number;
  block: string;
  floor: number;
  slot: number;
  bedrooms: number;
  totalArea: number;
  livingArea: number;
  openArea: number;
  status: UnitStatus;
  views: ViewId[];
  rooms: { kind: RoomKind; area: number }[];
  /** Main facade the flat faces, and the gable it also opens to (end flats). */
  facing: "N" | "S";
  end: "E" | "W" | null;
};

const LAYOUTS = [
  { bedrooms: 0, total: 43.6 },
  { bedrooms: 1, total: 52.8 },
  { bedrooms: 2, total: 69.4 },
  { bedrooms: 3, total: 96.2 },
  { bedrooms: 2, total: 74.1 },
  { bedrooms: 1, total: 58.3 },
  { bedrooms: 3, total: 116.2 },
];

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function viewsFor(slot: number, floor: number): ViewId[] {
  const v: ViewId[] = slot < 4 ? [slot < 2 ? "park" : "city"] : ["sea"];
  if (slot === 6) v.push("mountains");
  if (slot === 1 || slot === 5) v.push("courtyard");
  if (floor >= 9) v.push("panorama");
  return v;
}

/** Rooms of a flat: the balcony is the flat's open area, and the other rooms add up to its living area. */
function roomsFor(bedrooms: number, total: number, living: number, balcony: number, rand: () => number) {
  const r = (n: number) => Math.round(n * 10) / 10;
  const raw: { kind: RoomKind; area: number }[] = [];
  const bedroomArea = bedrooms ? (total * 0.42) / bedrooms : 0;
  for (let i = 0; i < bedrooms; i++) raw.push({ kind: "bedroom", area: bedroomArea * (0.9 + rand() * 0.2) });
  raw.push({ kind: "living", area: total * (bedrooms ? 0.22 : 0.5) });
  raw.push({ kind: "kitchen", area: total * 0.1 });
  raw.push({ kind: "bathroom", area: 4.2 + rand() * 1.5 });
  if (bedrooms >= 2) raw.push({ kind: "wc", area: 2.1 + rand() * 0.6 });
  raw.push({ kind: "hall", area: total * 0.07 });
  rand(); // the balcony's own size used to be drawn here; kept so every flat keeps its status
  if (bedrooms >= 3) raw.push({ kind: "storage", area: 2 + rand() });
  // Scale the indoor rooms to the living area; the living room takes the rounding.
  const sum = raw.reduce((a, x) => a + x.area, 0);
  const rooms = raw.map((x) => ({ kind: x.kind, area: r((x.area * living) / sum) }));
  const lv = rooms.find((x) => x.kind === "living")!;
  lv.area = r(lv.area + living - rooms.reduce((a, x) => a + x.area, 0));
  const at = rooms.findIndex((x) => x.kind === "storage");
  rooms.splice(at < 0 ? rooms.length : at, 0, { kind: "balcony", area: balcony });
  return rooms;
}

function build(): Unit[] {
  const out: Unit[] = [];
  for (const block of BLOCKS) {
    const rand = seeded(1000 + block.seed * 97);
    for (let floor = 2; floor <= block.floors; floor++) {
      LAYOUTS.forEach((layout, slot) => {
        const number = floor * 100 + slot + 1;
        const roll = rand();
        const soldShare = block.status === "delivered" ? 0.82 : 0.18 + floor / 60;
        const status: UnitStatus = roll < soldShare ? "sold" : roll < soldShare + 0.14 ? "reserved" : "available";
        rand();
        const openArea = Math.round((3.5 + rand() * 6) * 10) / 10;
        const livingArea = Math.round((layout.total - openArea) * 10) / 10;
        if (status === "available") rand();
        out.push({
          id: `${block.id}-${number}`,
          number,
          block: block.id,
          floor,
          slot,
          bedrooms: layout.bedrooms,
          totalArea: layout.total,
          livingArea,
          openArea,
          status,
          views: viewsFor(slot, floor),
          rooms: roomsFor(layout.bedrooms, layout.total, livingArea, openArea, rand),
          facing: slot < 4 ? "N" : "S",
          end: slot === 0 || slot === 4 ? "W" : slot === 3 || slot === 6 ? "E" : null,
        });
      });
    }
  }
  return out;
}

export const UNITS: Unit[] = build();
export const unitById = (id: string) => UNITS.find((u) => u.id === id);
export const unitsOn = (block: string, floor: number) => UNITS.filter((u) => u.block === block && u.floor === floor);
export const freeIn = (block: string) => UNITS.filter((u) => u.block === block && u.status === "available").length;

/* ---------------- floor plate geometry (block-local metres, north = -z) ---------------- */

export type Rect = { x0: number; x1: number; z0: number; z1: number };
export type Opening = { side: Side; /** Centre along the wall (x for N/S, z for E/W). */ c: number; w: number; sill: number; head: number };
export type PlanRoom = { kind: RoomKind; area: number; rect: Rect; windows: Opening[]; overhang: number };
export type UnitPlan = { rect: Rect; rooms: PlanRoom[]; balcony: Rect; door: { x: number; z: number } };

const CORRIDOR = 1.5; // half width
const FRONT_D = 4.4;
export const BALCONY_D = 1.6;

/** Where each slot sits along its row. */
function slotSpan(slot: number): [number, number] {
  const row = slot < 4 ? [0, 1, 2, 3] : [4, 5, 6];
  const widths = row.map((s) => LAYOUTS[s].total);
  const sum = widths.reduce((a, b) => a + b, 0);
  let x = -BLOCK_L / 2;
  for (let i = 0; i < row.length; i++) {
    const w = (widths[i] / sum) * BLOCK_L;
    if (row[i] === slot) return [x, x + w];
    x += w;
  }
  return [0, 0];
}

export function unitRect(slot: number): Rect {
  const [x0, x1] = slotSpan(slot);
  return slot < 4 ? { x0, x1, z0: -BLOCK_D / 2, z1: -CORRIDOR } : { x0, x1, z0: CORRIDOR, z1: BLOCK_D / 2 };
}

const FRONT: RoomKind[] = ["living", "kitchen", "bedroom"];

export function unitPlan(u: Unit, topFloor: number): UnitPlan {
  const rect = unitRect(u.slot);
  const north = u.facing === "N";
  const facadeZ = north ? rect.z0 : rect.z1;
  const frontZ: [number, number] = north ? [rect.z0, rect.z0 + FRONT_D] : [rect.z1 - FRONT_D, rect.z1];
  const backZ: [number, number] = north ? [rect.z0 + FRONT_D, rect.z1] : [rect.z0, rect.z1 - FRONT_D];
  const front = u.rooms.filter((r) => FRONT.includes(r.kind));
  // Living room in the middle of the facade, kitchen beside it, bedrooms at the ends.
  const order = [...front].sort((a, b) => rank(a.kind) - rank(b.kind));
  const beds = order.filter((r) => r.kind === "bedroom");
  const arranged = [...beds.slice(0, Math.ceil(beds.length / 2)), ...order.filter((r) => r.kind !== "bedroom"), ...beds.slice(Math.ceil(beds.length / 2))];
  const back = u.rooms.filter((r) => !FRONT.includes(r.kind) && r.kind !== "balcony");
  const width = rect.x1 - rect.x0;
  const rooms: PlanRoom[] = [];
  const strip = (list: typeof front, z: [number, number], isFront: boolean) => {
    const sum = list.reduce((a, r) => a + r.area, 0);
    let x = rect.x0;
    list.forEach((r, i) => {
      const w = i === list.length - 1 ? rect.x1 - x : (r.area / sum) * width;
      const room: PlanRoom = { kind: r.kind, area: r.area, rect: { x0: x, x1: x + w, z0: z[0], z1: z[1] }, windows: [], overhang: 0 };
      if (isFront) {
        const side: Side = north ? "N" : "S";
        const ww = r.kind === "living" ? Math.min(w - 0.6, 3.2) : r.kind === "kitchen" ? Math.min(w - 0.6, 1.6) : Math.min(w - 0.6, 1.8);
        room.windows.push({ side, c: x + w / 2, w: Math.max(0.8, ww), sill: r.kind === "living" ? 0 : r.kind === "kitchen" ? 0.9 : 0.6, head: 2.5 });
        const gable = (u.end === "W" && i === 0) || (u.end === "E" && i === list.length - 1);
        if (gable) room.windows.push({ side: u.end as Side, c: (z[0] + z[1]) / 2, w: Math.min(FRONT_D - 1, 1.6), sill: 0.6, head: 2.5 });
      }
      rooms.push(room);
      x += w;
    });
  };
  strip(arranged, frontZ, true);
  strip(back, backZ, false);
  // The balcony runs in front of the living room and the kitchen; the next floor's balcony shades them.
  const covered = rooms.filter((r) => r.kind === "living" || r.kind === "kitchen");
  const bx0 = Math.min(...covered.map((r) => r.rect.x0));
  const bx1 = Math.max(...covered.map((r) => r.rect.x1));
  const balcony: Rect = north ? { x0: bx0, x1: bx1, z0: facadeZ - BALCONY_D, z1: facadeZ } : { x0: bx0, x1: bx1, z0: facadeZ, z1: facadeZ + BALCONY_D };
  if (u.floor < topFloor) covered.forEach((r) => (r.overhang = BALCONY_D));
  const hall = rooms.find((r) => r.kind === "hall")!.rect;
  return { rect, rooms, balcony, door: { x: (hall.x0 + hall.x1) / 2, z: north ? rect.z1 : rect.z0 } };
}
const rank = (k: RoomKind) => (k === "bedroom" ? 0 : k === "kitchen" ? 2 : 1);

/* ---------------- words ---------------- */

export const STATUS: Record<UnitStatus, Line> = {
  available: L("Free", "თავისუფალი"),
  reserved: L("Reserved", "დაჯავშნილი"),
  sold: L("Sold", "გაყიდული"),
};
export const ROOM: Record<RoomKind, Line> = {
  living: L("Living room", "მისაღები"),
  kitchen: L("Kitchen", "სამზარეულო"),
  bedroom: L("Bedroom", "საძინებელი"),
  bathroom: L("Bathroom", "სააბაზანო"),
  wc: L("WC", "სველი წერტილი"),
  hall: L("Hall", "დერეფანი"),
  balcony: L("Balcony", "აივანი"),
  storage: L("Storage", "სათავსო"),
};
export const VIEW: Record<ViewId, Line> = {
  park: L("Hualing Park", "ჰუალინგის პარკი"),
  city: L("City", "ქალაქი"),
  sea: L("Tbilisi Sea", "თბილისის ზღვა"),
  mountains: L("Mountains", "მთები"),
  courtyard: L("Courtyard", "ეზო"),
  panorama: L("Panorama", "პანორამა"),
};
export const SIDE: Record<Side, Line> = { N: L("north", "ჩრდილოეთ"), S: L("south", "სამხრეთ"), E: L("east", "აღმოსავლეთ"), W: L("west", "დასავლეთ") };
/** "Hualing Park view", "Tbilisi Sea view", "city view": names keep their capitals. */
export const viewEn = (v: ViewId) => `${v === "park" || v === "sea" ? VIEW[v].en : VIEW[v].en.toLowerCase()} view`;

export const bedroomsText = (n: number, lang: Lang) =>
  lang === "ka" ? (n === 0 ? "სტუდიო" : `${n} საძინებელი`) : n === 0 ? "Studio" : `${n} bedroom${n > 1 ? "s" : ""}`;
export const blockName = (id: string, lang: Lang) => (lang === "ka" ? `ბლოკი ${id.slice(1)}` : `Block ${id.slice(1)}`);
export const floorName = (n: number, lang: Lang) => (lang === "ka" ? `სართული ${n}` : `Floor ${n}`);

/** "Q1 2027" / "2027 წლის I კვარტალი"; no date: "from Q1 2027, date to be confirmed". */
export function handoverText(b: Block, lang: Lang): string {
  if (b.status === "delivered") return lang === "ka" ? "დასრულებულია" : "Completed";
  if (b.handover) {
    const m = b.handover.match(/^Q(\d) (\d{4})$/)!;
    return lang === "ka" ? `${m[2]} წლის ${["", "I", "II", "III", "IV"][+m[1]]} კვარტალი` : b.handover;
  }
  return lang === "ka" ? "2027 წლის I კვარტლიდან, ზუსტი თარიღი დაზუსტდება" : "From Q1 2027, exact date to be confirmed";
}
/** The same, inside a sentence ("handover from Q1 2027, …"). */
export const handoverMid = (b: Block, lang: Lang) => handoverText(b, lang).replace(/^(From|Completed)\b/, (w) => w.toLowerCase());
export const blockStatus = (b: Block, lang: Lang) =>
  b.status === "delivered" ? (lang === "ka" ? "დასრულებული" : "completed") : lang === "ka" ? "შენდება" : "under construction";
/** What Mariam says when a block opens (floors, status, handover, free flats). */
export const blockLine = (b: Block, free: number, lang: Lang) =>
  lang === "ka"
    ? `ბლოკი ${b.n}: ${b.floors} სართული, ${blockStatus(b, lang)}${b.status === "delivered" ? "" : `, ჩაბარება: ${handoverText(b, lang)}`}. თავისუფალია ${free} ბინა. შეეხეთ სართულს ან მიიტანეთ მასზე კურსორი — გეტყვით, რა არის თავისუფალი.`
    : `Block ${b.n}: ${b.floors} floors, ${blockStatus(b, lang)}${b.status === "delivered" ? "" : `, handover ${handoverMid(b, lang)}`}. ${free} apartments are free. Tap a floor, or point at it, to see what is free.`;

export const CONDITION = L("black frame or white frame, with 3.0 m ceilings", "შავი ან თეთრი კარკასი, 3.0 მ ჭერით");
