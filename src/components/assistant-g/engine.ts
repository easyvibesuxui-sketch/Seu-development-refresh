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
  SITE,
  STATUS,
  UNITS,
  VIEW,
  viewEn,
  blockById,
  handoverMid,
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
import { roundSpans, seasonDate, spanWords, sunBody, sunProfile, sunSentence, sunSpans, type Season } from "./sun";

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
/** Whole-word reading (the name step): "Homer" is not "home", "Ricardo" is not "card", "ლარისა" is not "ლარი". */
let wholeWords = false;
const EN_END = /^(?:s|es|'s|d|ed|ing|ment|ments|ion|ions|ity|ities|able|le|les|ility|ilities)?$/;
const KA_END = /^(?:ი|ის|ს|ში|ით|ად|ზე|თან|მდე|თვის|ისთვის|ები|ებს|ების|ებში|ებით|ებზე|ებად|ებთან|ა|ო|ე|ეთ|ია|იის|იაში|ება|ებას|ების|ული)?$/;
/** A 4-letter Georgian stem ("სკოლ") may also take its stem vowel before the ending: "სკოლასთან", "სკოლიდან". */
const KA_END_4 = /^[აეიოუ]?(?:ი|ის|ს|ში|ით|ად|ზე|თან|სთან|დან|იდან|მდე|ამდე|თვის|სთვის|ისთვის|ები|ებს|ების|ებში|ებით|ებზე|ებად|ებთან|ებიდან|ა|ო|ე|თ|ეთ|ვთ|ია|იის|იაში|ება|ებას|ული)?$/;
const wordHas = (q: string, s: string) => {
  // Phrases and symbols ("how much", " car ", "$") keep their plain reading.
  if (!/^[\p{L}']+$/u.test(s)) return q.includes(s);
  const ka = /[Ⴀ-ჿ]/.test(s);
  const ok = (rest: string) => {
    if (!ka) return EN_END.test(rest);
    // A short Georgian stem takes only a case ending: "ლარი", "ლარში", but not the name "ლარა".
    if (s.length <= 3) return KA_END.test(rest) && !/^[აოე]$/.test(rest);
    if (s.length === 4) return KA_END_4.test(rest);
    // A long Georgian stem is the word itself with any ending: "ფასდაკლებები", "იპოთეკას", "მეტროსთან", "დამირეკავთ",
    // but not a surname built on it: "ბარათაშვილი", "მზიანიძე".
    // Also not a surname or name like "ბარათელი", "მზიანა", "ვასილისა".
    if (rest === "ა" && /[ნს]$/.test(s)) return false;
    return !/(?:შვილ|ძე$|ძის$|ძეს$|ია$|ავა$|უა$|ანი$|ელი$|ელს$|ოვი$|ოვა$)/.test(rest);
  };
  return q.trim().split(" ").some((w) => w.startsWith(s) && ok(w.slice(s.length)));
};
const has = (q: string, stems: string[]) =>
  stems.some((s) => (wholeWords ? wordHas(q, s) : /^[a-z]{1,3}$/.test(s) ? new RegExp(`\\b${s}\\b`).test(q) : q.includes(s)));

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

/** A whole search typed at once, offered as a chip so visitors see they can write it the way they'd say it. */
const EXAMPLE_SEARCH: Chip = { label: L("2 bedrooms, high floor, sea view", "2 საძინებელი, მაღალი სართული, ზღვის ხედი") };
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

const FAMILY = ["ოჯახ", "family", "kids", "children", "ბავშვ"];

function bedsIn(q: string, family = true): number[] | undefined {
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
  if (family && has(q, FAMILY)) return [2, 3];
  return undefined;
}

/** A bare answer to "How many bedrooms?": "3", "two", "ორი". */
function bareBeds(q: string): number[] | undefined {
  const t = q.trim();
  const n = t.match(/^(\d)$/)?.[1];
  if (n) return [Math.min(3, +n)];
  const words: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 3, "ერთი": 1, "ორი": 2, "სამი": 3, "ოთხი": 3 };
  return t in words ? [words[t]] : undefined;
}

/** A block the visitor rules out: "not Block 4", "except block 4", "anything but block 4", "block 4 no", "მე-4 ბლოკის გარდა", "არა მე-4 ბლოკი". */
const NOT_BLOCK = [
  /(?:not|except|excluding|apart from|other than|but|no)\s+(?:in\s+)?(?:the\s+)?(?:block|building)\s*(?:#|№|n)?\s*(\d)/,
  /(?:block|building)\s*(?:#|№|n)?\s*(\d)\s+(?:no|not|nope)\s*$/,
  /(?:მე-)?(\d)\s*(?:-?ე\s*)?(?:ბლოკ|კორპუს)\S*\s+(?:გარდა|არა|არ მინდა)/,
  /(?:არა|გარდა)\s+(?:მე-)?(\d)\s*(?:-?ე\s*)?(?:ბლოკ|კორპუს)\S*/,
  /(?:ბლოკ|კორპუს)\S*\s*(?:#|№|n)?\s*(\d)\s+(?:გარდა|არა|არ მინდა)/,
];
function notBlockIn(q: string): { rest: string; block?: string } {
  for (const re of NOT_BLOCK) {
    const m = q.match(re);
    if (m && blockById(`v${m[1]}`)) return { rest: q.replace(m[0], " "), block: `v${m[1]}` };
  }
  return { rest: q };
}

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
  if (nb) w.notBlock = nb;
  if (has(q, ["დილის მზე", "დილით მზე", "დილას", "morning sun", "morning light", "sunrise"])) w.sun = "morning";
  else if (has(q, ["საღამოს მზე", "evening sun", "sunset", "evening light"])) w.sun = "evening";
  else if (has(q, ["მზიან", "მზის მხარ", "sunny", "sunlit", "bright", "sun "])) w.sun = "sunny";
  if (has(q, ["სამხრეთ", "south"])) w.south = true;
  if (has(q, ["ახლავე", "მზა ", "დასრულებულ ბლოკ", "ready now", "move in now", "move in right away", "already built", "completed block"])) w.ready = true;
  return w;
}

const isWish = (w: Wish) => Object.keys(w).length > 0;

/** Words that make a message a follow-up to the last search ("higher", "only Block 4"). */
const REFINE = ["უფრო", "მხოლოდ", "ოღონდ", "ასევე", "higher", "lower", "bigger", "larger", "smaller", "only", "just ", "also", "instead", "more space", "except", "not block", "not in block", "გარდა"];

function refine(q: string, prev: Wish, last: Unit[]): Wish | null {
  const w: Wish = { ...prev };
  let changed = false;
  // Keys set here win over the plain words they contain ("უფრო მაღლა" is not just "high floor").
  const own: (keyof Wish)[] = [];
  if (has(q, ["უფრო მაღ", "მაღლა", "higher", "upper"])) {
    w.minFloor = Math.max(prev.minFloor ?? 2, (last.length ? Math.min(...last.map((u) => u.floor)) : 6) + 2);
    delete w.maxFloor;
    own.push("minFloor", "maxFloor");
    changed = true;
  }
  if (has(q, ["უფრო დაბ", "დაბლა", "lower"])) {
    w.maxFloor = Math.max(2, (last.length ? Math.max(...last.map((u) => u.floor)) : 8) - 2);
    delete w.minFloor;
    own.push("minFloor", "maxFloor");
    changed = true;
  }
  if (has(q, ["უფრო დიდ", "მეტი ფართ", "bigger", "larger", "more space"])) {
    w.minArea = (last.length ? Math.min(...last.map((u) => u.totalArea)) : 60) + 5;
    delete w.maxArea;
    own.push("minArea", "maxArea");
    changed = true;
  }
  if (has(q, ["უფრო პატარ", "smaller"])) {
    w.maxArea = (last.length ? Math.max(...last.map((u) => u.totalArea)) : 70) - 5;
    delete w.minArea;
    own.push("minArea", "maxArea");
    changed = true;
  }
  if (has(q, ["მხოლოდ", "ოღონდ", "only", "just "])) {
    const b = blockIn(q);
    if (b) {
      w.block = b;
      changed = true;
    }
  }
  const more = wishIn(q);
  for (const k of own) delete more[k];
  if (isWish(more)) {
    Object.assign(w, more);
    if (more.notBlock && w.block === more.notBlock) delete w.block;
    if (more.block && w.notBlock === more.block) delete w.notBlock;
    changed = true;
  }
  return changed ? w : null;
}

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
function resultReply(w: Wish, lang: Lang): Reply {
  const { found, exact } = search(w);
  const best = found.slice(0, 3).map((u) => u.id);
  const n = found.length;
  const words = wishWords(w, lang);
  const top = Math.min(3, n);
  // Which ones light up on the model: all of them (up to 24), so the copy says so, not just "the best 3".
  const lit =
    exact && n > 24
      ? L(" The first 24 are lit on the model.", " პირველი 24 მაკეტზე ავანთე.")
      : exact && n > 3
        ? L(` All ${n} are lit on the model.`, ` ${n}-ვე მაკეტზე ავანთე.`)
        : L(" They are lit on the model too.", " მაკეტზეც ავანთე.");
  const text = exact
    ? L(
        `I found ${n}${words ? ` (${words})` : ""}. ${n > 3 ? "Here are the best 3." : n > 1 ? "Here they are." : "Here it is."}${lit.en}`,
        `ვიპოვე ${n}${words ? ` (${words})` : ""}. ${n > 3 ? "აი, საუკეთესო სამი." : n > 1 ? "აი, ისინი." : "აი, ის."}${lit.ka}`,
      )
    : L(
        `Nothing matches all of that${words ? ` (${words})` : ""} right now. ${top === 1 ? "Here is the closest one" : `Here are the ${top} closest`}; a consultant can also call you when one comes up.`,
        `ზუსტად ასეთი${words ? ` (${words})` : ""} ახლა თავისუფალი არ გვაქვს. ${top === 1 ? "აი, ყველაზე ახლო ვარიანტი" : `აი, ${KA_NUM[top] ?? top} ყველაზე ახლო ვარიანტი`}; კონსულტანტიც დაგირეკავთ, როგორც კი გამოჩნდება.`,
      );
  return {
    text,
    cards: best,
    all: n > 3 && exact ? found.slice(0, 24).map((u) => u.id) : undefined,
    highlight: (exact ? found : found.slice(0, 3)).slice(0, 24).map((u) => u.id),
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
  if (has(q, ["მზე", "მზიან", "sun", "sunny", "sunlight", "sunshine", "shadow", "bright", "light", "დილ", "საღამ", "morning", "evening"])) {
    const season = seasonIn(q) ?? "today";
    if (has(q, ["დილ", "morning"]) || has(q, ["საღამ", "evening"])) {
      const morning = has(q, ["დილ", "morning"]);
      const day = seasonDate(season === "today" ? "equinox" : season);
      const spans = sunSpans(u, day, "living");
      // Only the part of the sun that falls in the morning (before 12:00) or the evening (after 15:00).
      const part = roundSpans(
        spans.map((s) => (morning ? { from: s.from, to: Math.min(s.to, 12 * 60) } : { from: Math.max(s.from, 15 * 60), to: s.to })).filter((s) => s.to - s.from >= 15),
      );
      const en = morning ? "morning" : "evening";
      const ka = morning ? "დილის" : "საღამოს";
      return {
        text: part.length
          ? L(
              `Yes: in spring and autumn the ${en} sun is in the living room ${spanWords(part, "en")}.`,
              `დიახ: გაზაფხულსა და შემოდგომაზე ${ka} მზე მისაღებ ოთახში ${spanWords(part, "ka")} შედის.`,
            )
          : L(`No, the living room gets no ${en} sun. ${sunSentence(u, "equinox", "en")}`, `არა, მისაღებ ოთახში ${ka} მზე არ შედის. ${sunSentence(u, "equinox", "ka")}`),
        act: { type: "sun", season: season === "today" ? "equinox" : season },
        chips: [C.similar, C.visit],
      };
    }
    // Today and winter, unless they say the same thing (in December they do).
    const both = (l: Lang) => (season !== "winter" && sunBody(u, season, l) !== sunBody(u, "winter", l) ? `${sunSentence(u, season, l)} ${sunSentence(u, "winter", l)}` : sunSentence(u, season, l));
    return {
      text: L(both("en"), both("ka")),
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
          : L(`Block ${b.n} is under construction; handover: ${handoverMid(b, "en")}.`, `მე-${b.n} ბლოკი შენდება; ჩაბარება: ${handoverText(b, "ka")}.`),
      chips: [C.condition, C.visit],
    };
  if (has(q, ["სართულ", "floor", "level"]))
    return { text: L(`It is on floor ${u.floor} of Block ${b.n}, which has ${b.floors} floors.`, `ის ${b.floors}-სართულიანი მე-${b.n} ბლოკის მე-${u.floor} სართულზეა.`) };
  void lang;
  return null;
}

export function similar(u: Unit): Unit[] {
  const cost = (a: Unit) => Math.abs(a.totalArea - u.totalArea) + Math.abs(a.floor - u.floor) * 0.6 + (a.block === u.block ? 0 : 1.5) + (a.facing === u.facing ? 0 : 2);
  const pool = FREE.filter((x) => x.id !== u.id && x.bedrooms === u.bedrooms).sort((a, b) => cost(a) - cost(b));
  // Three different-looking flats: the same number in three blocks reads like one flat three times.
  const out: Unit[] = [];
  const seen = new Set([u.number]);
  for (const x of pool) {
    if (out.length === 3) break;
    if (seen.has(x.number)) continue;
    seen.add(x.number);
    out.push(x);
  }
  for (const x of pool) if (out.length < 3 && !out.includes(x)) out.push(x);
  return out;
}

/* ---------------- days for visits ---------------- */

const DAYS_EN = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const DAYS_KA = ["კვირ", "ორშაბათ", "სამშაბათ", "ოთხშაბათ", "ხუთშაბათ", "პარასკევ", "შაბათ"];

/** Georgian public holidays (fixed dates, month-day). */
const HOLIDAYS = ["1-1", "1-2", "1-7", "1-19", "3-3", "3-8", "4-9", "5-9", "5-12", "5-26", "8-28", "10-14", "11-23"];

/** Orthodox Easter Sunday (Gregorian date) for a year, 1900-2099. */
function orthodoxEaster(y: number): Date {
  const a = y % 4;
  const b = y % 7;
  const c = y % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  return new Date(y, month - 1, day + 13);
}

export function isHoliday(d: Date): boolean {
  if (HOLIDAYS.includes(`${d.getMonth() + 1}-${d.getDate()}`)) return true;
  // Good Friday to Easter Monday.
  const e = orthodoxEaster(d.getFullYear());
  const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).valueOf() - e.valueOf()) / 86_400_000);
  return diff >= -2 && diff <= 1;
}

/** Today's date in Tbilisi, as a local Date at midnight (the office keeps Tbilisi's calendar). */
export function tbilisiToday(now = new Date()): Date {
  const t = new Date(now.valueOf() + SITE.utc * 3_600_000);
  return new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
}

/** The visit days on offer: the next seven working days (closed on Sundays and public holidays). */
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

/** "2027-01-09" back to a local Date at midnight (new Date("2027-01-09") would be UTC midnight, a day early west of London). */
export function fromDayKey(k: string): Date {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
}

const WEEKDAY_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEKDAY_KA = ["კვირა", "ორშაბათი", "სამშაბათი", "ოთხშაბათი", "ხუთშაბათი", "პარასკევი", "შაბათი"];
const MONTH_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH_KA = ["იანვარი", "თებერვალი", "მარტი", "აპრილი", "მაისი", "ივნისი", "ივლისი", "აგვისტო", "სექტემბერი", "ოქტომბერი", "ნოემბერი", "დეკემბერი"];
const longDay = (d: Date): Line => L(`${WEEKDAY_EN[d.getDay()]} ${d.getDate()} ${MONTH_EN[d.getMonth()]}`, `${WEEKDAY_KA[d.getDay()]}, ${d.getDate()} ${MONTH_KA[d.getMonth()]}`);
const isWorkday = (d: Date) => d.getDay() !== 0 && !isHoliday(d);

/** The day a visit question names, and a note when that day is closed (Sunday, public holiday). */
function dayIn(q: string): { day?: string; note?: Line } {
  const today = tbilisiToday();
  if (has(q, ["ხვალ", "tomorrow"])) {
    const t = new Date(today);
    t.setDate(t.getDate() + 1);
    if (isWorkday(t)) return { day: dayKey(t) };
    const next = visitDays()[0];
    return {
      day: dayKey(next),
      note: L(`Tomorrow the office is closed${isHoliday(t) ? " (public holiday)" : ""}. The next working day is ${longDay(next).en}; I have picked it for you.`, `ხვალ ოფისი დაკეტილია${isHoliday(t) ? " (უქმე დღეა)" : ""}. უახლოესი სამუშაო დღეა ${longDay(next).ka}, ის მოვნიშნე.`),
    };
  }
  for (let i = 0; i < 7; i++) {
    // "შაბათ" sits inside the other weekday names, and "კვირა" also means "week": test them as whole words.
    const ka = i === 6 ? /(^| )შაბათ/.test(q) : i === 0 ? /(^| )კვირას?($| )/.test(q) : q.includes(DAYS_KA[i]);
    if (!q.includes(DAYS_EN[i]) && !ka) continue;
    if (i === 0) return { note: L("The office is closed on Sundays. Pick another day:", "კვირას ოფისი დაკეტილია. აირჩიეთ სხვა დღე:") };
    // The first such weekday after today; if it is a holiday, the one after it.
    const first = new Date(today);
    do first.setDate(first.getDate() + 1);
    while (first.getDay() !== i);
    if (!isHoliday(first)) return { day: dayKey(first) };
    const next = new Date(first);
    do next.setDate(next.getDate() + 7);
    while (isHoliday(next));
    return {
      day: dayKey(next),
      note: L(
        `${longDay(first).en} is a public holiday and the office is closed. The next ${WEEKDAY_EN[i]} is ${next.getDate()} ${MONTH_EN[next.getMonth()]}; I have picked it for you. Choose a time:`,
        `${longDay(first).ka} უქმე დღეა და ოფისი დაკეტილია. შემდეგი ${WEEKDAY_KA[i]} არის ${next.getDate()} ${MONTH_KA[next.getMonth()]}, ის მოვნიშნე. აირჩიეთ დრო:`,
      ),
    };
  }
  return {};
}

/* ---------------- the engine ---------------- */

const YES = ["კი", "დიახ", "ჰო", "კარგი", "მაჩვენე", "გაჩვენე", "yes", "yeah", "yep", "sure", "ok", "okay", "please", "go on"];
const NO = ["არა", "no", "nope", "not now"];

/**
 * Extra knowledge a page variant may add (the Blender version sets it; /assistant-g/ never does).
 * Asked "early" (before price, mortgage, parking), "mid" (after apartments, searches and places,
 * before the general answers) and "late" (instead of "I'd rather not guess"). Not asked at the name
 * step's whole-word reading, so names are recognised exactly as in G.
 */
export type ExtraKnowledge = (stage: "early" | "mid" | "late", question: string, ctx: Ctx) => Reply | null;
let extra: ExtraKnowledge | null = null;
export const setExtraKnowledge = (f: ExtraKnowledge | null) => {
  extra = f;
};
const ask = (stage: "early" | "mid" | "late", question: string, ctx: Ctx) => (extra && !wholeWords ? extra(stage, question, ctx) : null);

export function reply(question: string, ctx: Ctx): Reply {
  const q = norm(question);
  const words = q.trim().split(" ");
  const lang = questionLang(question) ?? ctx.lang;
  const unit = ctx.place.unit ? unitById(ctx.place.unit) : undefined;

  // Waiting for the number of bedrooms: "2 bedrooms", or just "3".
  if (ctx.awaiting === "bedrooms") {
    const beds = bedsIn(q) ?? bareBeds(q);
    // "2 bedrooms, high floor, sea view" typed as the answer: the whole description counts, not just the bedrooms.
    if (beds) return resultReply({ ...(ctx.wish ?? {}), ...wishIn(q), beds }, lang);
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

  const early = ask("early", question, ctx);
  if (early) return early;
  if (has(q, ["იპოთეკ", "mortgage", "tbc", "თიბისი"])) return { text: T.mortgage, chips: [C.call, C.visit] };
  if (has(q, ["ფას", "ღირ", "განვადებ", "ფასდაკ", "ბიუჯეტ", "გადახდ", "იაფ", "ძვირ", "price", "cost", "how much", "cheap", "expensive", "instal", "installment", "instalment", "discount", "budget", "afford", "$", "₾", "usd", "gel", "dollar", "ლარ", "დოლარ"]))
    return { text: T.price, form: "call" };
  if (has(q, ["დამირეკ", "გადმომირეკ", "დამიკავშირდ", "call me", "call back", "ring me"])) return { text: L("Of course. Where and when shall we call you?", "რა თქმა უნდა. სად და როდის დაგირეკოთ?"), form: "call" };
  if (has(q, ["ვიზიტ", "შეხვედრ", "მოსვლ", "მოვიდე", "მოვალ", "გესტუმრ", "ნახვა შემიძლია", "ვნახო", "visit", "appointment", "come by", "come in", "can i come", "meet", "can i see", "see it in person", "see it today", "viewing"]))
  {
    const { day, note } = dayIn(q);
    return { text: note ?? (day ? L("With pleasure. I have picked the day; choose a time:", "სიამოვნებით. დღე მოვნიშნე, აირჩიეთ დრო:") : L("With pleasure. Pick a day and a time:", "სიამოვნებით. აირჩიეთ დღე და დრო:")), form: "visit", day, gesture: "nod" };
  }
  if (has(q, ["ტელეფ", "ნომერ", "მეილ", "კონტაქტ", "phone", "number", "email", "e-mail", "contact"])) return { text: T.contact, chips: [C.call, C.visit] };

  // What kind of message is this: a new search, a follow-up to the last one, or a question?
  const wish = wishIn(q);
  const wantSearch = has(q, ["მიპოვ", "მოძებნ", "მინდა", "მჭირდება", "გაქვთ", "find", "looking for", "search", "want", "need", "show me", "something", "apartment with", "flat with", "რამე", "მაჩვენე"]);
  const explicitBeds = bedsIn(q, false) !== undefined;
  const followUp = !!ctx.wish && has(q, REFINE);
  // A question about the area ("Is the metro close? I have kids") is answered, not searched.
  const areaQuestion = has(q, ["სკოლ", "მეტრო", "ახლოს", "ტრანსპორტ", "მაღაზი", "school", "metro", "nearby", "close by", "transport", "mall", "shop", "distance", "how far"]);
  const familyOnly = !wantSearch && !explicitBeds && Object.keys(wish).length === 1 && !!wish.beds && has(q, FAMILY);
  // "a sunny flat for a family", "რამე მზიანი ოჯახისთვის": a whole new description, not an addition.
  const flatNoun = has(q, ["ბინა", "ბინას", "ბინის", "რამე", "flat", "apartment", "a home", "place to live"]);
  const fullWish = !!wish.beds && Object.keys(wish).length >= 2;
  const newSearch = isWish(wish) && !followUp && (wantSearch || explicitBeds || flatNoun || fullWish);
  // "Block 4 floor 7", "show me block 4": a place on the model, not a search.
  const placeOnly = isWish(wish) && !explicitBeds && Object.keys(wish).every((k) => k === "block" || k === "minFloor" || k === "maxFloor");
  const navAsk = placeOnly && !has(q, ["მიპოვ", "მოძებნ", "find", "search", "looking for", "something"]);
  // A full search typed while an apartment is open is a search, not a question about that apartment.
  const searchy = isWish(wish) && !familyOnly && !placeOnly && (explicitBeds || Object.keys(wish).length >= 2);
  const last = (ctx.lastResults ?? []).map((id) => unitById(id)).filter((u): u is Unit => !!u);

  // "higher", "only Block 4", "უფრო დიდი": the last search, narrowed.
  if (followUp) {
    const r = refine(q, ctx.wish!, last);
    if (r) return resultReply(r, lang);
  }

  // Questions about the apartment that is open ("Block 4 floor 7" is a move, not a question about it).
  if (unit && !searchy && !(navAsk && blockIn(q))) {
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
  const num = q.match(/(?:ბინა|ბინის|ბინას|apartment|apt|flat|unit|№|#)\s*(?:n|№|#)?\s*(\d{3,4})/)?.[1] ?? (searchy ? undefined : q.match(/\b(\d{3,4})\b(?!\s*(?:m|მ|კვ|sq))/)?.[1]);
  if (num) {
    const said = blockIn(q);
    const b = said ?? ctx.place.block;
    let hits = UNITS.filter((u) => String(u.number) === num && (!b || u.block === b));
    // "apartment 1401" while Block 4 (12 floors) is open: look in the other blocks.
    const elsewhere = !hits.length && !!b && !said;
    if (elsewhere) hits = UNITS.filter((u) => String(u.number) === num);
    if (!hits.length)
      return {
        text: b
          ? L(`Block ${b.slice(1)} has no apartment ${num}.`, `მე-${b.slice(1)} ბლოკში ბინა ${num} არ არის.`)
          : L(`We have no apartment ${num}. Apartment numbers start with the floor: 701 is on floor 7.`, `ბინა ${num} არ გვაქვს. ბინის ნომერი სართულით იწყება: 701 მე-7 სართულზეა.`),
        chips: [C.find],
      };
    if (hits.length === 1)
      return { text: L(`Here is apartment ${hits[0].number} in Block ${hits[0].block.slice(1)}.`, `აი, ბინა ${hits[0].number}, მე-${hits[0].block.slice(1)} ბლოკი.`), act: { type: "go", place: placeOf(hits[0]) } };
    if (elsewhere && hits.length) {
      const nb = blockById(b!)!;
      const list = [...new Set(hits.map((u) => u.block.slice(1)))];
      const and = (xs: string[], w: string) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} ${w} ${xs[xs.length - 1]}` : xs[0]);
      return {
        text: L(
          `Block ${nb.n} has ${nb.floors} floors, so it has no apartment ${num}. There is one in Block${list.length > 1 ? "s" : ""} ${and(list, "and")}.`,
          `მე-${nb.n} ბლოკი ${nb.floors}-სართულიანია, ამიტომ ბინა ${num} მასში არ არის. ასეთი ბინა არის ${and(list.map((n) => `მე-${n}`), "და")} ბლოკში.`,
        ),
        cards: hits.slice(0, 3).map((u) => u.id),
        all: hits.length > 3 ? hits.map((u) => u.id) : undefined,
      };
    }
    if (hits.length > 1)
      return { text: L(`There is an apartment ${num} in several blocks. Which one?`, `ბინა ${num} რამდენიმე ბლოკშია. რომელი გაინტერესებთ?`), cards: hits.slice(0, 3).map((u) => u.id), all: hits.length > 3 ? hits.map((u) => u.id) : undefined };
  }
  const bl = blockIn(q);
  const flm = q.match(/(?:სართულ\S*|floor)\s*(\d{1,2})/)?.[1] ?? q.match(/(\d{1,2})\s*(?:-?ე|st|nd|rd|th)?\s*(?:სართულ|floor)/)?.[1];
  if (bl && (navAsk || (!newSearch && !searchy))) {
    const b = blockById(bl)!;
    if (flm && +flm >= 2 && +flm <= b.floors) return { text: L(`Floor ${flm} of Block ${b.n}.`, `მე-${b.n} ბლოკის მე-${flm} სართული.`), act: { type: "go", place: { level: "floor", project: "varketili", block: bl, floor: +flm } } };
    // The block's own message (floors, status, free flats) follows the move, so no second line here.
    return { text: L("", ""), act: { type: "go", place: { level: "block", project: "varketili", block: bl } }, gesture: "point" };
  }
  // A block that does not exist ("block 5").
  if (!bl && /(?:ბლოკ|კორპუს|block|building)\S*\s*(?:#|№|n)?\s*\d|\d\s*(?:-?ე\s*|th\s*)?(?:ბლოკ|კორპუს|block)/.test(notBlockIn(q).rest))
    return {
      text: L("SEU Varketili has Blocks 2, 3, 4, 6, 7, 8 and 9. Which one shall I show you?", "SEU ვარკეთილში არის მე-2, მე-3, მე-4, მე-6, მე-7, მე-8 და მე-9 ბლოკები. რომელი გაჩვენოთ?"),
      chips: [C.find, C.when],
    };

  // Parking first, so "parking" is never read as a park view.
  if (has(q, ["პარკინგ", "ავტოსადგომ", "მანქან", "გარაჟ", "parking", "garage", " car "])) return { text: T.parking, chips: [C.call] };

  // A short addition to the last search ("sea view", "with a balcony to the south").
  if (ctx.wish && !newSearch && !areaQuestion) {
    const r = refine(q, ctx.wish, last);
    if (r) return resultReply(r, lang);
  }
  // A new search starts from scratch: nothing is kept from the last one.
  if (isWish(wish) && !familyOnly && !(areaQuestion && !wantSearch && !explicitBeds) && (wantSearch || wish.beds || wish.view || wish.sun || wish.minArea || wish.maxArea || wish.minFloor || wish.maxFloor || wish.notBlock)) return resultReply(wish, lang);
  const mid = ask("mid", question, ctx);
  if (mid) return mid;

  if (has(q, ["როდის", "ჩაბარ", "დასრულ", "მშენებლობ", "ვადა", "when", "handover", "hand over", "finished", "complete", "ready", "deadline", "move in"])) {
    const b = ctx.place.block ? blockById(ctx.place.block) : undefined;
    if (b)
      return {
        text:
          b.status === "delivered"
            ? L(`Block ${b.n} is already completed.`, `მე-${b.n} ბლოკი უკვე დასრულებულია.`)
            : L(`Block ${b.n} is under construction; handover: ${handoverMid(b, "en")}.`, `მე-${b.n} ბლოკი შენდება; ჩაბარება: ${handoverText(b, "ka")}.`),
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
  // "For a family", with no question in it: a search for 2-3 bedrooms.
  if (familyOnly) return resultReply(wish, lang);

  // Projects by name.
  if (has(q, ["green", "გრინ", "იარდ"])) return goProject("green-yard");
  // "ვასილის", not "ვასილ": the name Vasili (ვასილი, Vasil) is not the project.
  // Read as whole words (the name step), only the full name is the project: "Vasilis", "ვასილისა" are names.
  if (has(q, wholeWords ? ["ვასილისკო", "vasilisko"] : ["ვასილის", "vasilis"])) return goProject("vasilisko");
  if (has(q, ["ვარკეთ", "varket"])) return goProject("varketili");
  if (has(q, ["პროექტ", "მაკეტ", "project", "model", "showroom"])) return { text: T.projects, act: { type: "go", place: { level: "room" } }, gesture: "present", chips: [C.find, C.visit] };
  if (has(q, ["ბინ", "ყიდ", "შეძენ", "იყიდება", "apartment", "flat", "buy", "for sale", "home"]) || wantSearch) return { text: T.askBeds, chips: [...bedChips(), EXAMPLE_SEARCH], awaiting: "bedrooms", wish: {} };
  if (has(q, ["გამარჯ", "სალამ", "hello", "hi", "hey", "good morning", "good afternoon"])) return { text: T.hello, chips: [C.projects, C.find, C.visit], offer: { type: "go", place: { level: "room" } } };

  return ask("late", question, ctx) ?? { text: T.unknown, form: "call" };
}

/** The same reply, but every keyword must be a whole word (with its usual ending). Used at the name step. */
export function replyWholeWords(question: string, ctx: Ctx): Reply {
  wholeWords = true;
  try {
    return reply(question, ctx);
  } finally {
    wholeWords = false;
  }
}

export function placeOf(u: Unit): Place {
  return { level: "unit", project: "varketili", block: u.block, floor: u.floor, unit: u.id };
}

export function goProject(id: ProjectId): Reply {
  return { text: L("", ""), act: { type: "go", place: { level: "project", project: id } } };
}

export { bedChips, STATUS, BLOCKS };
