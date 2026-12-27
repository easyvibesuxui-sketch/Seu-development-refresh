/*
 * Mariam's knowledge engine for assistant G: answered in the page itself, no paid service and no
 * data leaving the browser. It reads what the visitor writes in Georgian or English, keeps the
 * context of the visit (the open apartment, the last search, the shortlist) and returns one Reply:
 * words, an optional move on the model, apartment cards, a form or follow-up chips.
 *
 * Several answers keep the exact words of the current assistant's recorded lines (data/chat.ts), so
 * Mariam's recorded voice plays for them in Georgian. She never names a price and never guesses.
 */

import { distanceKm, highlights, projects } from "@/data/projects";
import {
  BLOCKS,
  CONDITION,
  ROOM,
  SIDE,
  STATUS,
  UNITS,
  VIEW,
  viewEn,
  blockById,
  handoverText,
  unitById,
  type Lang,
  type Line,
  type ProjectId,
  type RoomKind,
  type Unit,
  type ViewId,
  L,
} from "./data";
import { hhmm, seasonDate, sunProfile, sunSentence, sunSpans, type Season } from "./sun";

export type Level = "room" | "project" | "block" | "floor" | "unit";
export type Place = { level: Level; project?: ProjectId; block?: string; floor?: number; unit?: string };

export type Act =
  | { type: "go"; place: Place }
  | { type: "form"; form: "call" | "visit"; day?: string }
  | { type: "bye" }
  | { type: "share" }
  | { type: "sun"; season?: Season }
  | { type: "save"; unit: string }
  | { type: "search"; text: Line };

export type Chip = { label: Line; act?: Act; say?: boolean };

export type Wish = {
  beds?: number[];
  minArea?: number;
  maxArea?: number;
  minFloor?: number;
  maxFloor?: number;
  block?: string;
  /** "not Block 4", "მე-4 ბლოკის გარდა". */
  notBlock?: string;
  view?: ViewId;
  sun?: "sunny" | "morning" | "evening";
  ready?: boolean;
  south?: boolean;
};

export type Reply = {
  text: Line;
  act?: Act;
  cards?: string[];
  all?: string[];
  highlight?: string[];
  chips?: Chip[];
  form?: "call" | "visit";
  day?: string;
  unitCard?: string;
  projectCard?: ProjectId;
  wish?: Wish | null;
  gesture?: "point" | "present" | "nod" | "wave";
  share?: boolean;
  shortlist?: boolean;
  /** Asks a question whose answer the engine waits for. */
  awaiting?: "bedrooms" | null;
  offer?: Act;
  /** A second message right after this one. */
  then?: Reply;
};

export type Ctx = {
  lang: Lang;
  name?: string;
  wish?: Wish | null;
  place: Place;
  shortlist: string[];
  lastResults?: string[];
  awaiting?: "bedrooms" | null;
  offer?: Act;
};

/* ---------------- reading ---------------- */

export const questionLang = (q: string): Lang | null => (/[Ⴀ-ჿ]/.test(q) ? "ka" : /[a-z]/i.test(q) ? "en" : null);
const norm = (q: string) => ` ${q.toLowerCase().replace(/[?!.,;:«»„“"()]/g, " ").replace(/\s+/g, " ")} `;
const has = (q: string, stems: string[]) => stems.some((s) => (/^[a-z]{1,3}$/.test(s) ? new RegExp(`\\b${s}\\b`).test(q) : q.includes(s)));

/* ---------------- chips ---------------- */

const C = {
  find: { label: L("Find me an apartment", "მიპოვე ბინა") },
  projects: { label: L("Show me the projects", "მაჩვენე პროექტები") },
  visit: { label: L("Book a visit", "ვიზიტის დაჯავშნა"), act: { type: "form", form: "visit" } as Act },
  call: { label: L("Call me", "დამირეკეთ"), act: { type: "form", form: "call" } as Act },
  forSale: { label: L("Show me what's for sale", "მაჩვენე, რა იყიდება") },
  room: { label: L("Back to the projects", "პროექტებთან დაბრუნება"), act: { type: "go", place: { level: "room" } } as Act },
  when: { label: L("When is it finished?", "როდის სრულდება?") },
  condition: { label: L("In what condition is it handed over?", "რა მდგომარეობაში ბარდება?") },
  sunny: { label: L("Something sunny for a family", "მზიანი ბინა ოჯახისთვის") },
  seaHigh: { label: L("2 bedrooms, high floor, sea view", "2 საძინებელი, მაღალი სართული, ზღვის ხედი") },
  higher: { label: L("Higher", "უფრო მაღლა") },
  bigger: { label: L("Bigger", "უფრო დიდი") },
  similar: { label: L("Anything similar?", "მსგავსი თუ გაქვთ?") },
  sun: { label: L("Is it sunny?", "მზიანია?") },
  parking: { label: L("Is there parking?", "პარკინგი არის?") },
  mortgage: { label: L("Mortgage?", "იპოთეკა?") },
  list: { label: L("Send me my list", "გამომიგზავნე ჩემი სია") },
} satisfies Record<string, Chip>;
export const CHIPS = C;

const bedChips = (): Chip[] => [
  { label: L("Studio", "სტუდიო") },
  { label: L("1 bedroom", "1 საძინებელი") },
  { label: L("2 bedrooms", "2 საძინებელი") },
  { label: L("3 bedrooms", "3 საძინებელი") },
  { label: L("Doesn't matter", "სულერთია") },
];

/* ---------------- facts (several in the recorded words of data/chat.ts) ---------------- */

const varketili = projects.find((p) => p.id === "varketili")!;
const km = (id: string) => {
  const h = highlights.find((x) => x.id === id);
  return h && varketili.coords ? distanceKm(varketili.coords, h.coords).toFixed(1) : "";
};

const T = {
  price: L(
    "We don't name prices in the chat; a consultant will go through each apartment with you personally.",
    "ფასებს ჩატში არ ვასახელებთ; კონსულტანტი თითოეულ ბინას პირადად გაგაცნობთ.",
  ),
  mortgage: L(
    "Yes, a mortgage is available through TBC Bank. The terms are worked out with a consultant. Shall I ask one to call you?",
    "დიახ, იპოთეკა ხელმისაწვდომია თიბისი ბანკის მეშვეობით. პირობებს კონსულტანტთან ერთად განიხილავთ. გნებავთ, დაგირეკოთ?",
  ),
  contact: L(
    "Call us on +995 596 70 70 70 or write to info@seudevelopment.ge. The office is at 32 Anna Politkovskaya Street. You can also leave your number and we will call you back.",
    "დაგვირეკეთ +995 596 70 70 70 ნომერზე ან მოგვწერეთ info@seudevelopment.ge-ზე. ოფისი ანა პოლიტკოვსკაიას 32-შია. შეგიძლიათ ნომერიც დატოვოთ და გადმოგირეკავთ.",
  ),
  who: L(
    "I'm Mariam, SEU Development's virtual consultant. I can show you our projects, find you an apartment and book a visit; our sales team will give you the exact terms.",
    "მე მარიამი ვარ, SEU Development-ის ვირტუალური კონსულტანტი. გაჩვენებთ პროექტებს, შეგირჩევთ ბინას და ვიზიტს დაგიჯავშნით; ზუსტ პირობებს კი ჩვენი გაყიდვების გუნდი გაგაცნობთ.",
  ),
  location: L(
    "SEU Varketili is at 22 Viktor Kupradze Street, close to the Tbilisi Sea and Hualing Park. The sales office is at 32 Anna Politkovskaya Street in Saburtalo.",
    "SEU ვარკეთილი ვიქტორ კუპრაძის ქუჩა 22-შია, თბილისის ზღვასთან და ჰუალინგის პარკთან ახლოს. გაყიდვების ოფისი ანა პოლიტკოვსკაიას 32-შია, საბურთალოზე.",
  ),
  reliability: L(
    "Every SEU Development project is fully funded from the start of construction — so work never stops and we keep to our dates. Green Yard and Vasilisko are lived in, and block 3 at Varketili is delivered.",
    "SEU Development-ის ყველა პროექტი მშენებლობის დაწყებიდანვე სრულადაა დაფინანსებული — ამიტომ სამუშაოები არ ჩერდება და ვადებს ვიცავთ. Green Yard და ვასილისკო უკვე დასახლებულია, ვარკეთილის მე-3 ბლოკი კი ჩაბარებულია.",
  ),
  company: L(
    "SEU Development has been in real estate since 2014. We built the old and new buildings of SEU, the Georgian National University, Green Yard and Vasilisko, and are now building a new district in Varketili, which won the East Europe Real Estate Awards.",
    "SEU Development უძრავი ქონების ბაზარზე 2014 წლიდან ოპერირებს. ჩვენ ავაშენეთ საქართველოს ეროვნული უნივერსიტეტის — სეუ-ს — ძველი და ახალი კორპუსები, Green Yard და ვასილისკო, ახლა კი ვარკეთილის ახალ უბანს ვაშენებთ. ვარკეთილის პროექტმა East Europe Real Estate Awards მოიგო.",
  ),
  amenities: L(
    "At SEU Varketili: up to 2 hectares of recreation, a secure courtyard, a lobby at every block's entrance, playgrounds and sports grounds, tennis courts, a gym, a school, and shops and offices on site.",
    "SEU ვარკეთილში: 2 ჰექტარამდე რეკრეაციული სივრცე, დაცული ეზო, ლობი ყოველი ბლოკის შესასვლელში, საბავშვო და სპორტული მოედნები, ჩოგბურთის კორტები, სავარჯიშო დარბაზი, სკოლა და სავაჭრო-საოფისე ფართები.",
  ),
  parking: L(
    "Yes, the complex has underground and surface parking. A consultant will go through the terms for a space with you.",
    "დიახ, კომპლექსს მიწისქვეშა და ზედაპირული პარკინგი აქვს. ადგილის პირობებს კონსულტანტი გაგაცნობთ.",
  ),
  infrastructure: L(
    `From SEU Varketili: Hualing Park ${km("hualing-park")} km, Hualing Tbilisi Sea Plaza ${km("hualing-plaza")} km, East Point ${km("east-point")} km, Varketili metro ${km("varketili-metro")} km. A school, shops and offices are inside the complex.`,
    `SEU ვარკეთილიდან: ჰუალინგის პარკი ${km("hualing-park")} კმ-ში, Hualing Tbilisi Sea Plaza ${km("hualing-plaza")} კმ-ში, East Point ${km("east-point")} კმ-ში, მეტრო ვარკეთილი ${km("varketili-metro")} კმ-ში. სკოლა, მაღაზიები და ოფისები კომპლექსშივეა.`,
  ),
  card: L(
    "Residents of our projects receive a personal SEU card, which brings exclusive conditions at our partner establishments.",
    "ჩვენი პროექტების მაცხოვრებლები პერსონალურ SEU ბარათს იღებენ: მასით პარტნიორ დაწესებულებებში განსაკუთრებული პირობები მოქმედებს.",
  ),
  hello: L(
    "Hello! I can show you our projects, help you choose an apartment or book you a visit. Shall we start with the projects?",
    "გამარჯობა! შემიძლია პროექტები გაჩვენოთ, ბინა შეგირჩიოთ ან ვიზიტი დაგიჯავშნოთ. დავიწყოთ პროექტებით?",
  ),
  thanks: L("You're welcome! Ask me if there is anything else.", "არაფრის! კიდევ თუ რამე გაინტერესებთ, მკითხეთ."),
  allRight: L("All right. Is there anything else I can help with?", "კარგი. სხვა რამით შემიძლია დაგეხმაროთ?"),
  howAreYou: L("Very well, thank you! How can I help you today?", "კარგად, გმადლობთ! რით შემიძლია დაგეხმაროთ?"),
  unknown: L("I'd rather not guess. A colleague will call you with the exact answer.", "გამოცნობა არ მინდა. კოლეგა დაგირეკავთ და ზუსტ პასუხს გეტყვით."),
  delivery: L(
    "Green Yard (2019) and Vasilisko (2021) are finished and lived in. At SEU Varketili, Blocks 2 and 3 are completed; Blocks 4, 6, 7, 8 and 9 are under construction, with handover from Q1 2027. Blocks 7, 8 and 9 are dated Q1 2027; the dates for Blocks 4 and 6 are still to be confirmed.",
    "Green Yard (2019) და ვასილისკო (2021) დასრულებული და დასახლებულია. SEU ვარკეთილში მე-2 და მე-3 ბლოკი დასრულებულია; მე-4, მე-6, მე-7, მე-8 და მე-9 ბლოკები შენდება და 2027 წლის პირველი კვარტლიდან ჩაბარდება. მე-7, მე-8 და მე-9 ბლოკის ვადა 2027 წლის პირველი კვარტალია; მე-4 და მე-6 ბლოკის თარიღი ჯერ დასაზუსტებელია.",
  ),
  condition: L(
    `Apartments are handed over in ${CONDITION.en}. A consultant will go through what each option includes.`,
    `ბინები ბარდება ${CONDITION.ka}. რას მოიცავს თითოეული ვარიანტი, კონსულტანტი დაწვრილებით გაგაცნობთ.`,
  ),
  upcoming: L(
    "Next come SEU Varketili II and III. Details will be published at launch; if you like, we will call you first.",
    "შემდეგი პროექტებია SEU ვარკეთილი II და III. დეტალები გაშვებისას გამოქვეყნდება; თუ გნებავთ, პირველს დაგიკავშირდებით.",
  ),
  projects: L(
    "These are our three projects: Green Yard on the left, SEU Varketili in the centre and Vasilisko on the right. Click a model to look closer.",
    "ეს ჩვენი სამი პროექტია: მარცხნივ Green Yard, ცენტრში SEU ვარკეთილი, მარჯვნივ ვასილისკო. დააჭირეთ მაკეტს და ახლოდან გაჩვენებთ.",
  ),
  askBeds: L("Gladly. How many bedrooms would you like?", "სიამოვნებით. რამდენსაძინებლიანი გნებავთ?"),
  shortlistEmpty: L("Your list is empty for now. Press “Save” on an apartment and I'll keep it here.", "თქვენი სია ჯერ ცარიელია. ბინაზე „შენახვას“ დააჭირეთ და აქ შევინახავ."),
};
export const TEXT = T;

/* ---------------- apartments ---------------- */

const FREE = UNITS.filter((u) => u.status === "available");

function bedsIn(q: string): number[] | undefined {
  if (has(q, ["სულერთ", "არ აქვს მნიშვნ", "doesn't matter", "does not matter", "any size", "whatever", "no preference"])) return [0, 1, 2, 3];
  if (has(q, ["სტუდიო", "studio"])) return [0];
  const num = q.match(/(\d)\s*-?\s*(?:საძინებ|bed|br\b)/);
  if (num) return [Math.min(3, +num[1])];
  const words: [string[], number][] = [
    [["ერთსაძინებ", "ერთოთახ", "one bed", "one-bed", "1 bed"], 1],
    [["ორსაძინებ", "სამოთახ", "two bed", "two-bed", "2 bed"], 2],
    [["სამსაძინებ", "ოთხოთახ", "three bed", "three-bed", "3 bed"], 3],
  ];
  for (const [stems, n] of words) if (has(q, stems)) return [n];
  const rooms = q.match(/(\d)\s*-?\s*ოთახ/);
  if (rooms) return [Math.max(0, Math.min(3, +rooms[1] - 1))];
  if (has(q, ["ოჯახ", "family", "kids", "children", "ბავშვ"])) return [2, 3];
  return undefined;
}

/** A block the visitor rules out: "not Block 4", "except block 4", "მე-4 ბლოკის გარდა", "არა მე-4 ბლოკი". */
const NOT_BLOCK = [
  /(?:not|except|excluding|apart from|other than|but not)\s+(?:in\s+)?(?:the\s+)?(?:block|building)\s*(?:#|№|n)?\s*(\d)/,
  /(?:მე-)?(\d)\s*(?:-?ე\s*)?(?:ბლოკ|კორპუს)\S*\s+(?:გარდა|არა|არ მინდა)/,
  /(?:არა|გარდა)\s+(?:მე-)?(\d)\s*(?:-?ე\s*)?(?:ბლოკ|კორპუს)\S*/,
];
function notBlockIn(q: string): { rest: string; block?: string } {
  for (const re of NOT_BLOCK) {
    const m = q.match(re);
    if (m && blockById(`v${m[1]}`)) return { rest: q.replace(m[0], " "), block: `v${m[1]}` };
  }
  return { rest: q };
}

/** "block 5": a block number that SEU Varketili does not have. */
const missingBlock = (q: string) => {
  const n = q.match(/(?:ბლოკ\S*|კორპუს\S*|block|building)\s*(?:#|№|n)?\s*(\d{1,2})\b/)?.[1] ?? q.match(/(?:მე-)?(\d{1,2})\s*(?:-?ე\s*|th\s*)?(?:ბლოკ|კორპუს|block)/)?.[1];
  return n && !blockById(`v${n}`) ? n : undefined;
};

const blockIn = (raw: string) => {
  const q = notBlockIn(raw).rest;
  const n = q.match(/(?:ბლოკ\S*|კორპუს\S*|block|building)\s*(?:#|№|n)?\s*(\d)/)?.[1] ?? q.match(/(?:მე-)?(\d)\s*(?:-?ე\s*|th\s*)?(?:ბლოკ|კორპუს|block)/)?.[1];
  return n && blockById(`v${n}`) ? `v${n}` : undefined;
};

function wishIn(q: string): Wish {
  const w: Wish = {};
  const beds = bedsIn(q);
  if (beds) w.beds = beds;
  const views: [string[], ViewId][] = [
    [["ზღვ", "sea"], "sea"],
    [["პარკის", "პარკზე", "პარკისკენ", "ჰუალინგ", "park view", "the park", "hualing"], "park"],
    [["მთებ", "მთის", "mountain", "hills"], "mountains"],
    [["ეზოს ხედ", "ეზოზე", "courtyard view"], "courtyard"],
    [["პანორამ", "panoram"], "panorama"],
    [["ქალაქის ხედ", "city view"], "city"],
  ];
  for (const [stems, v] of views) if (has(q, stems)) w.view = v;
  const m2 = q.match(/(\d{2,3})\s*-?\s*(?:მ²|მ2|კვ|მეტრ|m2|m²|sqm|square|sq)/);
  if (m2) [w.minArea, w.maxArea] = [+m2[1] - 8, +m2[1] + 8];
  if (has(q, ["დიდი", "ფართო", "large", "big ", "spacious"])) w.minArea = 85;
  if (has(q, ["პატარა", "small", "compact"])) w.maxArea = 56;
  if (has(q, ["მაღალ", "მაღლა", "ზედა სართ", "high floor", "top floor", "upper floor", "high up"])) w.minFloor = 9;
  if (has(q, ["დაბალ", "ქვედა სართ", "low floor", "lower floor", "ground"])) w.maxFloor = 4;
  const fl = q.match(/(?:სართულ\S*|floor)\s*(\d{1,2})/)?.[1] ?? q.match(/(\d{1,2})\s*(?:-?ე|st|nd|rd|th)?\s*(?:სართულ|floor)/)?.[1];
  if (fl) [w.minFloor, w.maxFloor] = [+fl, +fl];
  const b = blockIn(q);
  if (b) w.block = b;
  const nb = notBlockIn(q).block;
  if (nb) {
    w.notBlock = nb;
    if (w.block === nb) delete w.block;
  }
  if (has(q, ["დილის მზე", "დილით მზე", "დილას", "morning sun", "morning light", "sunrise"])) w.sun = "morning";
  else if (has(q, ["საღამოს მზე", "evening sun", "sunset", "evening light"])) w.sun = "evening";
  else if (has(q, ["მზიან", "მზის მხარ", "sunny", "sunlit", "bright", "sun "])) w.sun = "sunny";
  if (has(q, ["სამხრეთ", "south"])) w.south = true;
  if (has(q, ["ახლავე", "მზა ", "დასრულებულ ბლოკ", "ready now", "move in now", "move in right away", "already built", "completed block"])) w.ready = true;
  return w;
}

const isWish = (w: Wish) => Object.keys(w).length > 0;

function refine(q: string, prev: Wish, last: Unit[]): Wish | null {
  const w: Wish = { ...prev };
  let changed = false;
  // Absolute words first ("with a balcony to the south"), then the relative ones, so "უფრო მაღლა"
  // and "უფრო დიდი" move from the last results instead of jumping to a fixed floor or size.
  const more = wishIn(q);
  if (isWish(more)) {
    Object.assign(w, more);
    if (w.notBlock && w.block === w.notBlock) delete w.block;
    if (more.block && w.notBlock === more.block) delete w.notBlock;
    changed = true;
  }
  if (has(q, ["უფრო მაღ", "მაღლა", "higher", "upper"])) {
    w.minFloor = Math.max(prev.minFloor ?? 2, (last.length ? Math.min(...last.map((u) => u.floor)) : 6) + 2);
    delete w.maxFloor;
    changed = true;
  }
  if (has(q, ["უფრო დაბ", "დაბლა", "lower"])) {
    w.maxFloor = Math.max(2, (last.length ? Math.max(...last.map((u) => u.floor)) : 8) - 2);
    delete w.minFloor;
    changed = true;
  }
  if (has(q, ["უფრო დიდ", "მეტი ფართ", "bigger", "larger", "more space"])) {
    w.minArea = (last.length ? Math.min(...last.map((u) => u.totalArea)) : 60) + 5;
    delete w.maxArea;
    changed = true;
  }
  if (has(q, ["უფრო პატარ", "smaller"])) {
    w.maxArea = (last.length ? Math.max(...last.map((u) => u.totalArea)) : 70) - 5;
    delete w.minArea;
    changed = true;
  }
  if (has(q, ONLY)) {
    const b = blockIn(q);
    if (b) {
      w.block = b;
      changed = true;
    }
  }
  return changed ? w : null;
}

const ONLY = ["მხოლოდ", "only", "just "];
/** Words that mark a short follow-up to the last search rather than a new one. */
const FOLLOW_UP = [...ONLY, "უფრო", "მაღლა", "დაბლა", "ასევე", "თან ", "higher", "lower", "bigger", "larger", "smaller", "more space", "also", " too ", " with ", " and "];

function passes(u: Unit, w: Wish) {
  const b = blockById(u.block)!;
  if (w.beds && !w.beds.includes(u.bedrooms)) return false;
  if (w.minArea && u.totalArea < w.minArea) return false;
  if (w.maxArea && u.totalArea > w.maxArea) return false;
  if (w.minFloor && u.floor < w.minFloor) return false;
  if (w.maxFloor && u.floor > w.maxFloor) return false;
  if (w.block && u.block !== w.block) return false;
  if (w.notBlock && u.block === w.notBlock) return false;
  if (w.view && !u.views.includes(w.view)) return false;
  if (w.south && u.facing !== "S") return false;
  if (w.ready && b.status !== "delivered") return false;
  if (w.sun) {
    const p = sunProfile(u);
    if (w.sun === "sunny" && p.winter < 180) return false;
    if (w.sun === "morning" && p.morning < 60) return false;
    if (w.sun === "evening" && p.evening < 60) return false;
  }
  return true;
}

function rankUnits(list: Unit[], w: Wish) {
  const mid = w.minArea && w.maxArea ? (w.minArea + w.maxArea) / 2 : 0;
  const score = (u: Unit) => {
    let s = 0;
    if (w.sun) {
      const p = sunProfile(u);
      s += (w.sun === "morning" ? p.morning : w.sun === "evening" ? p.evening : p.winter) / 30;
    }
    if (mid) s -= Math.abs(u.totalArea - mid) / 2;
    s += w.maxFloor ? -u.floor / 2 : u.floor / 2;
    if (u.views.includes("sea")) s += 0.5;
    return s;
  };
  return [...list].sort((a, b) => score(b) - score(a));
}

export function search(w: Wish): { found: Unit[]; exact: boolean } {
  const found = rankUnits(FREE.filter((u) => passes(u, w)), w);
  if (found.length) return { found, exact: true };
  // Nothing exact: drop the softest wishes one at a time and offer the closest.
  const relax: (keyof Wish)[] = ["sun", "view", "ready", "minFloor", "maxFloor", "south", "block", "notBlock", "minArea", "maxArea"];
  const loose = { ...w };
  for (const k of relax) {
    delete loose[k];
    const near = rankUnits(FREE.filter((u) => passes(u, loose)), w);
    if (near.length) return { found: near, exact: false };
  }
  return { found: rankUnits(FREE, w), exact: false };
}

const KA_BEDS = ["სტუდიო", "ერთსაძინებლიანი", "ორსაძინებლიანი", "სამსაძინებლიანი"];
function wishWords(w: Wish, lang: Lang): string {
  const parts: string[] = [];
  const en = lang === "en";
  if (w.beds && w.beds.length < 4) parts.push(w.beds.map((b) => (en ? (b === 0 ? "studio" : `${b}-bedroom`) : KA_BEDS[b])).join(en ? " or " : " ან "));
  if (w.view) parts.push(en ? viewEn(w.view) : `${VIEW_KA_GEN[w.view]} ხედით`);
  if (w.minFloor && w.minFloor === w.maxFloor) parts.push(en ? `floor ${w.minFloor}` : `მე-${w.minFloor} სართულზე`);
  else if (w.minFloor) parts.push(en ? `floor ${w.minFloor}+` : `მე-${w.minFloor} სართულიდან ზემოთ`);
  else if (w.maxFloor) parts.push(en ? `up to floor ${w.maxFloor}` : `მე-${w.maxFloor} სართულამდე`);
  if (w.minArea && w.maxArea) parts.push(`${w.minArea}–${w.maxArea} ${en ? "m²" : "მ²"}`);
  else if (w.minArea) parts.push(en ? `from ${w.minArea} m²` : `${w.minArea} მ²-დან`);
  else if (w.maxArea) parts.push(en ? `up to ${w.maxArea} m²` : `${w.maxArea} მ²-მდე`);
  if (w.block) parts.push(en ? `Block ${w.block.slice(1)}` : `მე-${w.block.slice(1)} ბლოკში`);
  if (w.notBlock) parts.push(en ? `not in Block ${w.notBlock.slice(1)}` : `მე-${w.notBlock.slice(1)} ბლოკის გარდა`);
  if (w.sun) parts.push(en ? { sunny: "sunny", morning: "morning sun", evening: "evening sun" }[w.sun] : { sunny: "მზიანი", morning: "დილის მზით", evening: "საღამოს მზით" }[w.sun]);
  if (w.south) parts.push(en ? "south side" : "სამხრეთის მხარეს");
  if (w.ready) parts.push(en ? "in a completed block" : "დასრულებულ ბლოკში");
  return parts.join(", ");
}

const KA_NUM = ["", "ერთი", "ორი", "სამი"];
/** Georgian genitive of each view, for "… ხედით". */
const VIEW_KA_GEN: Record<ViewId, string> = {
  park: "ჰუალინგის პარკის",
  city: "ქალაქის",
  sea: "თბილისის ზღვის",
  mountains: "მთების",
  courtyard: "ეზოს",
  panorama: "პანორამული",
};
/** How many results are lit on the model and listed under "Show all". */
const LIT = 24;
function resultReply(w: Wish, lang: Lang): Reply {
  const { found, exact } = search(w);
  const best = found.slice(0, 3).map((u) => u.id);
  const n = found.length;
  const words = wishWords(w, lang);
  const top = Math.min(3, n);
  const text = exact
    ? L(
        `I found ${n}${words ? ` (${words})` : ""}. ${n > 3 ? "Here are the best 3." : n > 1 ? "Here they are." : "Here it is."} ${n > LIT ? `The best ${LIT} are lit on the model too.` : n > 1 ? "They are lit on the model too." : "It is lit on the model too."}`,
        `ვიპოვე ${n}${words ? ` (${words})` : ""}. ${n > 3 ? "აი, საუკეთესო სამი." : n > 1 ? "აი, ისინი." : "აი, ის."} ${n > LIT ? `საუკეთესო ${LIT} მაკეტზეც ავანთე.` : "მაკეტზეც ავანთე."}`,
      )
    : L(
        `Nothing matches all of that${words ? ` (${words})` : ""} right now. Here are the ${top} closest; a consultant can also call you when one comes up.`,
        `ზუსტად ასეთი${words ? ` (${words})` : ""} ახლა თავისუფალი არ გვაქვს. აი, ${KA_NUM[top] ?? top} ყველაზე ახლო ვარიანტი; კონსულტანტიც დაგირეკავთ, როგორც კი გამოჩნდება.`,
      );
  return {
    text,
    cards: best,
    all: n > 3 && exact ? found.slice(0, LIT).map((u) => u.id) : undefined,
    highlight: (exact ? found : found.slice(0, 3)).slice(0, LIT).map((u) => u.id),
    wish: w,
    gesture: "point",
    act: { type: "go", place: { level: "project", project: "varketili" } },
    chips: exact ? [C.higher, C.bigger, C.visit] : [C.call, C.find],
  };
}

/* ---------------- the open apartment ---------------- */

const roomAsked = (q: string): RoomKind | null => {
  const map: [string[], RoomKind][] = [
    [["სამზარეულ", "kitchen"], "kitchen"],
    [["მისაღებ", "living"], "living"],
    [["საძინებ", "bedroom"], "bedroom"],
    [["სააბაზან", "აბაზან", "bathroom"], "bathroom"],
    [["აივან", "balcony", "terrace"], "balcony"],
    [["დერეფ", "hall"], "hall"],
    [["სათავს", "storage"], "storage"],
  ];
  for (const [s, k] of map) if (has(q, s)) return k;
  return null;
};

const seasonIn = (q: string): Season | null =>
  has(q, ["ზამთ", "winter", "december"]) ? "winter" : has(q, ["ზაფხ", "summer", "june"]) ? "summer" : has(q, ["გაზაფხ", "შემოდგ", "spring", "autumn", "fall"]) ? "equinox" : null;

function aboutUnit(q: string, u: Unit, lang: Lang): Reply | null {
  const b = blockById(u.block)!;
  const sideText = (l: Lang) => {
    const main = SIDE[u.facing][l];
    const end = u.end ? SIDE[u.end][l] : "";
    const views = u.views.map((v) => VIEW[v][l]).join(l === "ka" ? ", " : ", ");
    return l === "ka"
      ? `ბინა ${u.number} ${main}ისკენ იყურება${end ? `, ბოლოში კი ${end}ისკენაც` : ""}. ხედები: ${views}.`
      : `Apartment ${u.number} faces ${main}${end ? `, and also ${end} at its end` : ""}. Views: ${views}.`;
  };
  if (has(q, ["მზე", "მზიან", "sun", "sunny", "sunlight", "sunshine", "sunrise", "sunset", "bright", "light", "დილ", "საღამ", "morning", "evening"])) {
    const season = seasonIn(q) ?? "today";
    if (has(q, ["დილ", "morning"]) || has(q, ["საღამ", "evening"])) {
      const morning = has(q, ["დილ", "morning"]);
      const day = seasonDate(season === "today" ? "equinox" : season);
      const spans = sunSpans(u, day, "living");
      // Only the part of the sun that falls in the morning (before 12:00) or the evening (after 15:00).
      const part = spans
        .map((s) => (morning ? { from: s.from, to: Math.min(s.to, 12 * 60) } : { from: Math.max(s.from, 15 * 60), to: s.to }))
        .filter((s) => s.to - s.from >= 15);
      const en = morning ? "morning" : "evening";
      const ka = morning ? "დილის" : "საღამოს";
      const from = part.length ? hhmm(Math.round(part[0].from / 15) * 15) : "";
      const to = part.length ? hhmm(Math.round(part[part.length - 1].to / 15) * 15) : "";
      return {
        text: part.length
          ? L(
              morning
                ? `Yes: in spring and autumn the morning sun comes into the living room from ${from}${to === "12:00" ? " and stays past noon" : ` until ${to}`}.`
                : `Yes: in spring and autumn the evening sun is in the living room ${from === "15:00" ? "through the afternoon" : `from ${from}`} until ${to}.`,
              morning
                ? `დიახ: გაზაფხულსა და შემოდგომაზე დილის მზე მისაღებ ოთახში ${from}-დან შედის${to === "12:00" ? " და შუადღის შემდეგაც რჩება" : ` და ${to}-მდე რჩება`}.`
                : `დიახ: გაზაფხულსა და შემოდგომაზე საღამოს მზე მისაღებ ოთახში ${from === "15:00" ? "შუადღიდან" : `${from}-დან`} ${to}-მდე რჩება.`,
            )
          : L(`No, the living room gets no ${en} sun. ${sunSentence(u, "equinox", "en")}`, `არა, მისაღებ ოთახში ${ka} მზე არ შედის. ${sunSentence(u, "equinox", "ka")}`),
        act: { type: "sun", season: season === "today" ? "equinox" : season },
        chips: [C.similar, C.visit],
      };
    }
    // Add the winter line only when it says something new (in December "today" and "winter" are the same).
    const two = (l: Lang) => {
      const a = sunSentence(u, season, l);
      if (season === "winter") return a;
      const w = sunSentence(u, "winter", l);
      const body = (s: string) => s.replace(/^(Today|In winter|დღეს|ზამთარში)\s*/, "");
      return body(a) === body(w) ? a : `${a} ${w}`;
    };
    return {
      text: L(two("en"), two("ka")),
      act: { type: "sun", season },
      chips: [C.similar, C.visit],
    };
  }
  if (has(q, ["მხარ", "ორიენტ", "იყურ", "side", "face", "facing", "orient", "direction", "view", "ხედ"])) return { text: L(sideText("en"), sideText("ka")), chips: [C.sun, C.similar] };
  const room = roomAsked(q);
  if (room) {
    const list = u.rooms.filter((r) => r.kind === room);
    if (!list.length) return { text: L(`Apartment ${u.number} has no ${ROOM[room].en.toLowerCase()}.`, `ბინა ${u.number}-ში ${ROOM[room].ka} არ არის.`) };
    const sizes = list.map((r) => r.area.toFixed(1)).join(" + ");
    return {
      text: L(
        list.length > 1 ? `The ${list.length} ${ROOM[room].en.toLowerCase()}s are ${sizes} m².` : `The ${ROOM[room].en.toLowerCase()} is ${sizes} m².`,
        list.length > 1 ? `${list.length} ${ROOM[room].ka}: ${sizes} მ².` : `${ROOM[room].ka} ${sizes} მ²-ია.`,
      ),
      chips: [C.sun, C.similar],
    };
  }
  if (has(q, ["რამხელ", "ფართ", "ზომ", "კვადრ", "how big", "size", "area", "m2", "m²", "square"]))
    return {
      text: L(
        `${u.number} is ${u.totalArea} m² in total: ${u.livingArea} m² of living area and a ${u.openArea} m² balcony.`,
        `${u.number} სულ ${u.totalArea} მ²-ია: ${u.livingArea} მ² საცხოვრებელი ფართი და ${u.openArea} მ² აივანი.`,
      ),
    };
  if (has(q, ["როდის", "ჩაბარ", "when", "handover", "ready", "finish", "move in"]))
    return {
      text:
        b.status === "delivered"
          ? L(`Block ${b.n} is already completed.`, `მე-${b.n} ბლოკი უკვე დასრულებულია.`)
          : L(`Block ${b.n} is under construction; handover: ${handoverText(b, "en", true)}.`, `მე-${b.n} ბლოკი შენდება; ჩაბარება: ${handoverText(b, "ka")}.`),
      chips: [C.condition, C.visit],
    };
  if (has(q, ["სართულ", "floor", "level"]))
    return { text: L(`It is on floor ${u.floor} of Block ${b.n}, which has ${b.floors} floors.`, `ის ${b.floors}-სართულიანი მე-${b.n} ბლოკის მე-${u.floor} სართულზეა.`) };
  void lang;
  return null;
}

export function similar(u: Unit): Unit[] {
  const d = (x: Unit) => Math.abs(x.totalArea - u.totalArea) + Math.abs(x.floor - u.floor) * 0.6 + (x.block === u.block ? 0 : 1.5) + (x.facing === u.facing ? 0 : 2);
  const ranked = FREE.filter((x) => x.id !== u.id && x.bedrooms === u.bedrooms).sort((a, b) => d(a) - d(b));
  // Three different-looking flats: not the same number in another block, not two of the same number and size.
  const out: Unit[] = [];
  for (const x of ranked) {
    if (out.length === 3) break;
    if (x.number === u.number || out.some((o) => o.number === x.number || (o.floor === x.floor && Math.abs(o.totalArea - x.totalArea) < 1))) continue;
    out.push(x);
  }
  for (const x of ranked) if (out.length < 3 && !out.includes(x)) out.push(x);
  return out;
}

const BLOCK_NUMS = (() => {
  const n = BLOCKS.map((b) => b.n).sort((a, b) => a - b);
  return { en: `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`, ka: `${n.slice(0, -1).map((x) => `მე-${x}`).join(", ")} და მე-${n[n.length - 1]}` };
})();

/* ---------------- days for visits ---------------- */

const DAYS_EN = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const DAYS_KA = ["კვირ", "ორშაბათ", "სამშაბათ", "ოთხშაბათ", "ხუთშაბათ", "პარასკევ", "შაბათ"];

/** Orthodox Easter Sunday (Gregorian date) for a year between 1900 and 2099. */
function orthodoxEaster(y: number): Date {
  const a = y % 4;
  const b = y % 7;
  const c = y % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  // Julian date + 13 days = Gregorian.
  return new Date(y, month - 1, day + 13);
}

/** Georgian public holidays: the office is closed, so no visits are offered. */
export function isHoliday(d: Date): boolean {
  const md = `${d.getMonth() + 1}-${d.getDate()}`;
  const fixed = ["1-1", "1-2", "1-7", "1-19", "3-3", "3-8", "4-9", "5-9", "5-12", "5-26", "8-28", "10-14", "11-23"];
  if (fixed.includes(md)) return true;
  const easter = orthodoxEaster(d.getFullYear());
  // Good Friday, Holy Saturday, Easter Sunday and Easter Monday.
  for (let k = -2; k <= 1; k++) {
    const x = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() + k);
    if (x.getMonth() === d.getMonth() && x.getDate() === d.getDate()) return true;
  }
  return false;
}

/** Today's date in Tbilisi (UTC+4, no daylight saving), whatever the visitor's clock zone. */
function tbilisiToday(now: Date): Date {
  const t = new Date(now.getTime() + 4 * 3600 * 1000);
  return new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
}

/** The visit days on offer: the next seven working days in Tbilisi (closed on Sundays and public holidays). */
export function visitDays(now = new Date()): Date[] {
  const out: Date[] = [];
  const d = tbilisiToday(now);
  while (out.length < 7) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && !isHoliday(d)) out.push(new Date(d));
  }
  return out;
}
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Does the question name a weekday that falls on a public holiday in the coming week? */
function namedHoliday(q: string): boolean {
  const d = tbilisiToday(new Date());
  for (let k = 0; k < 7; k++) {
    d.setDate(d.getDate() + 1);
    const i = d.getDay();
    if (i === 0) continue; // "კვირა" is also "week"; the office is closed on Sundays anyway.
    const ka = i === 6 ? / შაბათ/.test(q) : q.includes(DAYS_KA[i]);
    if ((q.includes(DAYS_EN[i]) || ka || (k === 0 && has(q, ["ხვალ", "tomorrow"]))) && isHoliday(d)) return true;
  }
  return false;
}

function dayIn(q: string): string | undefined {
  const days = visitDays();
  if (has(q, ["ხვალ", "tomorrow"])) return days[0] ? dayKey(days[0]) : undefined;
  for (let i = 0; i < 7; i++) {
    const en = DAYS_EN[i];
    // "შაბათ" sits inside the other weekday names: test it as a word start.
    const ka = i === 6 ? / შაბათ/.test(q) : q.includes(DAYS_KA[i]);
    if (q.includes(en) || ka) {
      const d = days.find((x) => x.getDay() === i);
      return d ? dayKey(d) : undefined;
    }
  }
  return undefined;
}

/* ---------------- introductions ---------------- */

/** Capitalise a Latin name only: upper-casing Georgian turns ნ into the capital-script Ნ. */
export const capName = (s: string) => (/^[a-z]/.test(s) ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const NOT_NAMES = new Set(["looking", "interested", "here", "fine", "good", "well", "ok", "okay", "ready", "back", "a", "an", "the", "not", "from", "sure", "just", "searching", "new", "კარგად", "აქ", "მზად", "დაინტერესებული", "ახალი"]);
/** "My name is Nika", "Hi, I'm Nika", "მე ნიკა ვარ", "გამარჯობა, ნიკა მქვია": the name, or null. */
export function introIn(text: string): string | null {
  const t = text.trim().replace(/[.!]+$/, "");
  const greet = String.raw`(?:(?:hi|hello|hey|გამარჯობა|სალამი)[,!.\s]+)?`;
  const word = String.raw`([A-Za-zႠ-ჿ][A-Za-zႠ-ჿ'-]{1,19})`;
  const res = [
    new RegExp(`^${greet}(?:my name is|my name's|i am|i'm|im|this is)\\s+${word}$`, "i"),
    new RegExp(`^${greet}მე\\s+${word}\\s+ვარ$`),
    new RegExp(`^${greet}(?:მე\\s+)?${word}\\s+მქვია$`),
    new RegExp(`^${greet}(?:მე\\s+)?მქვია\\s+${word}$`),
    new RegExp(`^${greet}ჩემი სახელია\\s+${word}$`),
  ];
  for (const re of res) {
    const m = t.match(re);
    if (m && !NOT_NAMES.has(m[1].toLowerCase())) return capName(m[1]);
  }
  return null;
}

/* ---------------- the engine ---------------- */

const YES = ["კი", "დიახ", "ჰო", "კარგი", "მაჩვენე", "გაჩვენე", "yes", "yeah", "yep", "sure", "ok", "okay", "please", "go on"];
const NO = ["არა", "no", "nope", "not now"];

export function reply(question: string, ctx: Ctx): Reply {
  const q = norm(question);
  const words = q.trim().split(" ");
  const lang = questionLang(question) ?? ctx.lang;
  const unit = ctx.place.unit ? unitById(ctx.place.unit) : undefined;

  // Waiting for the number of bedrooms.
  if (ctx.awaiting === "bedrooms") {
    const bare = q.trim().match(/^(\d)$/)?.[1];
    const word: Record<string, number> = { ერთი: 1, ორი: 2, სამი: 3, ოთხი: 3, one: 1, two: 2, three: 3, four: 3 };
    const beds = bare ? [Math.min(3, +bare)] : word[q.trim()] ? [word[q.trim()]] : bedsIn(q);
    if (beds) return resultReply({ ...(ctx.wish ?? {}), beds }, lang);
  }
  if (words.length <= 3) {
    if (ctx.offer && YES.includes(words[0])) return { text: L("Here you are.", "აი, ინებეთ."), act: ctx.offer };
    if (NO.includes(words[0])) return { text: T.allRight, chips: [C.find, C.projects, C.visit] };
  }

  if (has(q, ["ნახვამდის", "კარგად იყავით", "goodbye", "bye", "see you"])) return { text: L("Goodbye!", "ნახვამდის!"), act: { type: "bye" } };
  if (has(q, ["მადლობ", "გმადლობ", "thank", "thx"])) return { text: T.thanks, chips: [C.visit, C.call] };
  if (has(q, ["როგორ ხარ", "როგორ ბრძანდებით", "how are you"])) return { text: T.howAreYou, chips: [C.find, C.projects] };
  if (has(q, ["ვინ ხარ", "რა გქვია", "ვინ ბრძანდებით", "ბოტი", "რობოტ", "ადამიან", "who are you", "your name", "robot", "a bot", "are you real", "human", " ai "]))
    return { text: T.who, chips: [C.find, C.projects, C.visit] };

  if (has(q, ["ჩემი სია", "სია გამომ", "გამომიგზავნე", "send me my list", "my list", "share", "გაზიარ"])) {
    if (!ctx.shortlist.length) return { text: T.shortlistEmpty, chips: [C.find] };
    if (has(q, ["გამომ", "send", "share", "გაზიარ", "link", "ბმულ"])) return { text: L("Here is your list. You can copy the link or open it later.", "აი, თქვენი სია. ბმულის დაკოპირება ან მოგვიანებით გახსნა შეგიძლიათ."), share: true };
    return { text: L("These are the apartments you saved.", "ეს ბინები შეინახეთ."), cards: ctx.shortlist.slice(0, 6), chips: [C.list, C.visit] };
  }
  if (has(q, ["შენახულ", "შევინახე", "saved", "shortlist"])) {
    if (!ctx.shortlist.length) return { text: T.shortlistEmpty, chips: [C.find] };
    return { text: L("These are the apartments you saved.", "ეს ბინები შეინახეთ."), cards: ctx.shortlist.slice(0, 6), chips: [C.list, C.visit] };
  }

  if (has(q, ["იპოთეკ", "mortgage", "tbc", "თიბისი"])) return { text: T.mortgage, chips: [C.call, C.visit] };
  if (has(q, ["ფას", "ღირ", "იაფ", "ძვირ", "განვადებ", "ფასდაკ", "ბიუჯეტ", "გადახდ", "price", "cost", "how much", "cheap", "expensive", "instal", "discount", "budget", "afford", "$", "₾", "usd", "gel", "dollar", "ლარ", "დოლარ"]))
    return { text: T.price, form: "call" };
  if (has(q, ["დამირეკ", "გადმომირეკ", "დამიკავშირდ", "call me", "call back", "ring me"])) return { text: L("Of course. Where and when shall we call you?", "რა თქმა უნდა. სად და როდის დაგირეკოთ?"), form: "call" };
  if (has(q, ["ვიზიტ", "შეხვედრ", "მოსვლ", "მოვიდე", "მოვალ", "გესტუმრ", "ვნახო", "სანახავად", "ადგილზე ნახვ", "visit", "appointment", "come by", "come in", "can i come", "meet", "can i see", "see it in person", "see it today", "see it tomorrow", "view it"]))
  {
    const day = dayIn(q);
    const closed = !day && namedHoliday(q);
    const today = !day && has(q, ["დღეს", "today"]);
    const text = closed
      ? L("That day is a public holiday and the office is closed. Pick another day and a time:", "ის დღე უქმეა და ოფისი დაკეტილია. აირჩიეთ სხვა დღე და დრო:")
      : today
        ? L("Visits are booked from the next working day. Pick a day and a time:", "ვიზიტს მომდევნო სამუშაო დღიდან ვჯავშნით. აირჩიეთ დღე და დრო:")
        : L("With pleasure. Pick a day and a time:", "სიამოვნებით. აირჩიეთ დღე და დრო:");
    return { text, form: "visit", day, gesture: "nod" };
  }
  if (has(q, ["ტელეფ", "ნომერ", "მეილ", "კონტაქტ", "phone", "number", "email", "e-mail", "contact"])) return { text: T.contact, chips: [C.call, C.visit] };

  // A full new search ("something sunny for a family", "a studio in Block 7") starts over; only short
  // follow-ups ("higher", "only Block 4", "with a balcony to the south") refine the last one.
  const fresh = wishIn(q);
  const wantNew = has(q, ["მიპოვ", "მოძებნ", "მინდა", "მჭირდება", "find", "looking for", "search", "want", "need", "show me", "something"]);
  const notInfra = !has(q, ["მეტრო", "სკოლ", "metro", "school"]);
  const newSearch =
    isWish(fresh) && notInfra && ((!!fresh.beds && !has(q, [...ONLY, "ასევე", "also", " too "])) || (wantNew && !has(q, FOLLOW_UP)));

  // Questions about the apartment that is open.
  if (unit && !newSearch) {
    if (has(q, ["მსგავს", "სხვა ვარიანტ", "similar", "alternative", "something like", "anything else like"])) {
      const alt = similar(unit);
      return {
        text: L(`Here are ${alt.length} close alternatives to ${unit.number}.`, `აი, ${unit.number}-ის ${KA_NUM[alt.length] ?? alt.length} მსგავსი ვარიანტი.`),
        cards: alt.map((u) => u.id),
        highlight: alt.map((u) => u.id),
      };
    }
    const a = aboutUnit(q, unit, lang);
    if (a) return a;
  }
  if (has(q, ["მზე", "მზიანია", "is it sunny", "sun and shadow", "shadows"]) && !has(q, ["მზიანი ბინ", "sunny apartment", "sunny flat", "something sunny"]))
    return {
      text: L(
        "Open an apartment and I'll tell you exactly when the sun comes in; on the model you can also run the sun through the day.",
        "გახსენით ბინა და ზუსტად გეტყვით, როდის შედის მზე; მაკეტზე კი მზის მოძრაობას მთელი დღის განმავლობაში ნახავთ.",
      ),
      act: ctx.place.level === "room" ? { type: "go", place: { level: "project", project: "varketili" } } : { type: "sun" },
    };

  // An apartment by number, a floor by name.
  const num = q.match(/(?:ბინა|ბინის|ბინას|apartment|apt|flat|unit|№|#)\s*(?:n|№|#)?\s*(\d{3,4})/)?.[1] ?? q.match(/\b(\d{3,4})\b/)?.[1];
  if (num) {
    const b = blockIn(q) ?? ctx.place.block;
    const hits = UNITS.filter((u) => String(u.number) === num && (!b || u.block === b));
    if (hits.length === 1)
      return { text: L(`Here is apartment ${hits[0].number} in Block ${hits[0].block.slice(1)}.`, `აი, ბინა ${hits[0].number}, მე-${hits[0].block.slice(1)} ბლოკი.`), act: { type: "go", place: placeOf(hits[0]) } };
    if (hits.length > 1)
      return { text: L(`There is an apartment ${num} in several blocks. Which one?`, `ბინა ${num} რამდენიმე ბლოკშია. რომელი გაინტერესებთ?`), cards: hits.slice(0, 3).map((u) => u.id), all: hits.length > 3 ? hits.map((u) => u.id) : undefined };
  }
  const nob = missingBlock(notBlockIn(q).rest);
  if (nob && !blockIn(q))
    return {
      text: L(`There is no Block ${nob}. At SEU Varketili we have Blocks ${BLOCK_NUMS.en}.`, `მე-${nob} ბლოკი არ გვაქვს. SEU ვარკეთილში არის ${BLOCK_NUMS.ka} ბლოკები.`),
      act: { type: "go", place: { level: "project", project: "varketili" } },
      chips: [C.find, C.when],
    };
  const bl = blockIn(q);
  const flm = q.match(/(?:სართულ\S*|floor)\s*(\d{1,2})/)?.[1] ?? q.match(/(\d{1,2})\s*(?:-?ე|st|nd|rd|th)?\s*(?:სართულ|floor)/)?.[1];
  const wantSearch = has(q, ["მიპოვ", "მოძებნ", "მინდა", "მჭირდება", "გაქვთ", "find", "looking for", "search", "want", "need", "show me", "something", "apartment with", "flat with"]);
  if (bl && !wantSearch && !bedsIn(q) && !(ctx.wish && has(q, ONLY))) {
    const b = blockById(bl)!;
    if (flm && +flm >= 2 && +flm <= b.floors) return { text: L(`Floor ${flm} of Block ${b.n}.`, `მე-${b.n} ბლოკის მე-${flm} სართული.`), act: { type: "go", place: { level: "floor", project: "varketili", block: bl, floor: +flm } } };
    return {
      text: L(`Block ${b.n}: ${b.floors} floors, ${b.status === "delivered" ? "completed" : `under construction, handover ${handoverText(b, "en", true)}`}.`, `მე-${b.n} ბლოკი: ${b.floors} სართული, ${b.status === "delivered" ? "დასრულებულია" : `შენდება, ჩაბარება ${handoverText(b, "ka")}`}.`),
      act: { type: "go", place: { level: "block", project: "varketili", block: bl } },
      gesture: "point",
    };
  }

  // Parking first, so "parking" is never read as a park view.
  if (has(q, ["პარკინგ", "ავტოსადგომ", "მანქან", "გარაჟ", "parking", "garage", " car "])) return { text: T.parking, chips: [C.call] };

  if (has(q, ["მეტრო", "სკოლ", "metro", "school", "how far", "distance"]) && !wantNew) return { text: T.infrastructure, chips: [C.find] };

  // Search, or refining the last search.
  const last = (ctx.lastResults ?? []).map((id) => unitById(id)).filter((u): u is Unit => !!u);
  if (newSearch) return resultReply(fresh, lang);
  if (ctx.wish) {
    const r = refine(q, ctx.wish, last);
    if (r) return resultReply(r, lang);
  }
  const wish = wishIn(q);
  if (isWish(wish) && (wantSearch || wish.beds || wish.view || wish.sun || wish.minArea || wish.maxArea || wish.minFloor || wish.maxFloor || wish.notBlock)) return resultReply(wish, lang);

  if (has(q, ["როდის", "ჩაბარ", "დასრულ", "მშენებლობ", "ვადა", "when", "handover", "hand over", "finished", "complete", "ready", "deadline", "move in"])) {
    const b = ctx.place.block ? blockById(ctx.place.block) : undefined;
    if (b)
      return {
        text:
          b.status === "delivered"
            ? L(`Block ${b.n} is already completed.`, `მე-${b.n} ბლოკი უკვე დასრულებულია.`)
            : L(`Block ${b.n} is under construction; handover: ${handoverText(b, "en", true)}.`, `მე-${b.n} ბლოკი შენდება; ჩაბარება: ${handoverText(b, "ka")}.`),
        chips: [C.condition, C.find],
      };
    return { text: T.delivery, chips: [C.condition, C.find] };
  }
  if (has(q, ["მდგომარეობ", "კარკას", "რემონტ", "მოპირკეთ", "ჭერ", "condition", "frame", "renovat", "finish level", "ceiling", "shell"])) return { text: T.condition, chips: [C.when, C.call] };
  if (has(q, ["სკოლ", "მეტრო", "ახლოს", "ტრანსპორტ", "მაღაზი", "მოლ", "school", "metro", "nearby", "transport", "mall", "shop", "distance", "how far"])) return { text: T.infrastructure, chips: [C.find] };
  if (has(q, ["ეზო", "ინფრასტრ", "სპორტ", "ჩოგბურთ", "სავარჯიშ", "საბავშვო", "დაცვ", "amenit", "facilit", "courtyard", "gym", "tennis", "playground", "sport", "security"])) return { text: T.amenities, chips: [C.parking, C.find] };
  if (has(q, ["სად ", "მდებარ", "მისამართ", "ლოკაცი", "where", "locat", "address"])) return { text: T.location, chips: [C.visit] };
  if (has(q, ["სანდო", "გარანტ", "დაფინანს", "რისკ", "reliab", "trust", "guarantee", "fund", "risk"])) return { text: T.reliability, chips: [C.when] };
  if (has(q, ["კომპანი", "დეველოპერ", "ისტორი", "about the company", "company", "developer", "history", "since when"])) return { text: T.company, chips: [C.projects] };
  if (has(q, ["ბარათ", "card"])) return { text: T.card };
  if (has(q, ["მომავალ", "ახალი პროექტ", "upcoming", "next project", "new project", "coming next"])) return { text: T.upcoming, form: "call" };

  // Projects by name.
  if (has(q, ["green", "გრინ", "იარდ"])) return goProject("green-yard");
  if (has(q, ["ვასილ", "vasil"])) return goProject("vasilisko");
  if (has(q, ["ვარკეთ", "varket"])) return goProject("varketili");
  if (has(q, ["პროექტ", "მაკეტ", "project", "model", "showroom"])) return { text: T.projects, act: { type: "go", place: { level: "room" } }, gesture: "present", chips: [C.find, C.visit] };
  if (has(q, ["ბინ", "ყიდ", "შეძენ", "იყიდება", "apartment", "flat", "buy", "for sale", "home"]) || wantSearch) return { text: T.askBeds, chips: bedChips(), awaiting: "bedrooms", wish: {} };
  if (has(q, ["გამარჯ", "სალამ", "hello", "hi", "hey", "good morning", "good afternoon"])) return { text: T.hello, chips: [C.projects, C.find, C.visit], offer: { type: "go", place: { level: "room" } } };

  return { text: T.unknown, form: "call" };
}

export function placeOf(u: Unit): Place {
  return { level: "unit", project: "varketili", block: u.block, floor: u.floor, unit: u.id };
}

export function goProject(id: ProjectId): Reply {
  return { text: L("", ""), act: { type: "go", place: { level: "project", project: id } } };
}

export { bedChips, STATUS, BLOCKS };
