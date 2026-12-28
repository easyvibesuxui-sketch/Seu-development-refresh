/*
 * Everything Mariam can say on /assistant-g-blender/, split into sentences, for recording (AIL-342).
 * Static lines (G's TEXT, the Blender knowledge K) plus replies the engine builds for a broad set of
 * questions at every level of the visit. Writes the sentence list to the path given (JSON).
 *
 *   npx tsx scripts/blender-voice-corpus.ts out.json [extra.json]
 *
 * extra.json (optional): {"ka": [...], "en": [...]} texts collected in the browser (the page's own flows).
 */
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { reply, TEXT, CHIPS, BLOCKS, bedChips, type Ctx, type Place, type Reply } from "@/components/assistant-g/engine";
import { blockLine, freeIn, unitsOn } from "@/components/assistant-g/data";
import { LINES, freeLine } from "@/data/assistant";
import { enableBlenderKnowledge, K } from "@/components/assistant-g-blender/knowledge";
import { splitSpoken } from "@/components/assistant-g-blender/voice";

enableBlenderKnowledge(true);
const out = { ka: new Map<string, number>(), en: new Map<string, number>() };
const add = (lang: "ka" | "en", text: string | undefined) => {
  if (!text) return;
  for (const s of splitSpoken(text)) out[lang].set(s, (out[lang].get(s) ?? 0) + 1);
};
const addLine = (l: unknown) => {
  if (l && typeof l === "object" && "en" in l && "ka" in l) {
    add("en", (l as { en: string }).en);
    add("ka", (l as { ka: string }).ka);
  }
};
Object.values(TEXT).forEach(addLine);
Object.values(K).forEach(addLine);
// Navigation lines the page says (AIL-372 S2): project lines, the block line, the floor lines.
Object.values(LINES).forEach(addLine);
for (const b of BLOCKS) {
  for (const lang of ["ka", "en"] as const) add(lang, blockLine(b, freeIn(b.id), lang));
  for (let f = 1; f <= b.floors; f++) {
    const list = unitsOn(b.id, f);
    addLine(freeLine(f, list.filter((u) => u.status === "available").length, list.length));
    if (f >= 2) {
      add("en", `Floor ${f} of Block ${b.n}.`);
      add("ka", `მე-${b.n} ბლოკის მე-${f} სართული.`);
    }
  }
}
// "Nice to meet you, <name>." is said without the name.
add("en", "Nice to meet you.");
add("ka", "სასიამოვნოა.");
// AIL-376 N3: the search tail, the empty visit summary and the idle nudge.
add("en", "The first 24 are lit on the model.");
add("ka", "პირველი 24 მაკეტზე ავანთე.");
add("en", "Your visit: nothing saved this time. You're always welcome.");
add("ka", "თქვენი ვიზიტი: ამჯერად არაფერი შეგვინახავს. ყოველთვის მობრძანდით.");
add("en", "Shall I find something for you?");
add("ka", "მოგიძებნოთ რამე?");

const qs = new Set<string>([
  "How much is a flat?", "Mortgage?", "Is there parking?", "When is it finished?", "In what condition is it handed over?",
  "Is the metro close?", "Schools nearby?", "What about heating?", "Can I keep a dog?", "Who is the CEO?", "Tell me about the company",
  "awards", "Can foreigners buy?", "How many apartments are there?", "lifts?", "is it safe? security", "what is the construction made of",
  "commercial space?", "SEU card", "Hello", "How are you?", "Thanks", "Who are you?", "Where is it?", "Contact", "amenities",
  "infrastructure", "upcoming projects", "reliability", "ceiling height", "black frame", "white frame", "green frame", "airport",
  "bus", "kindergarten", "service fee", "permit", "instalment", "discount", "sizes", "Tbilisi Sea", "hospital", "gym",
  "რა ღირს ბინა?", "იპოთეკა?", "პარკინგი არის?", "როდის სრულდება?", "რა მდგომარეობაში ბარდება?", "მეტრო ახლოსაა?", "სკოლა ახლოსაა?",
  "გათბობა?", "ძაღლი შეიძლება?", "ვინ არის დირექტორი?", "მომიყევი კომპანიაზე", "ჯილდოები", "უცხოელს შეუძლია ყიდვა?", "რამდენი ბინაა?",
  "ლიფტი?", "უსაფრთხოა?", "კონსტრუქცია", "კომერციული ფართი?", "SEU ბარათი", "გამარჯობა", "როგორ ხარ?", "მადლობა", "ვინ ხარ?",
  "სად მდებარეობს?", "კონტაქტი", "ჭერის სიმაღლე", "შავი კარკასი", "თეთრი კარკასი", "მწვანე კარკასი", "აეროპორტი", "ავტობუსი",
  "საბავშვო ბაღი", "განვადება", "ფასდაკლება", "ზომები", "თბილისის ზღვა",
  // AIL-372 M2-M4: questions with their own answer per project.
  "Where is Green Yard?", "Where is Vasilisko?", "What is the address of Vasilisko?", "How many floors?", "Is there a playground?",
  "What is there in the complex?", "Is the window view good?", "Is the apartment complete with furniture?", "Is it ready to move in?",
  "What is nearby?", "Is there a shop nearby?", "Is there a school nearby?", "What are the service fees?",
  "სად არის გრინ იარდი?", "ვასილისკოს მისამართი?", "რამდენსართულიანია?", "სათამაშო მოედანი არის?", "კომპლექსში რა არის?",
  "ფანჯრიდან ხედი კარგია?", "ბინა ავეჯით სრულდება?", "საცხოვრებლად მზადაა?", "რა არის ახლოს?", "მაღაზია ახლოსაა?",
  "მომსახურების საფასური რამდენია?",
]);
const chipLabels = [...Object.values(CHIPS), ...bedChips()].map((c) => c.label);
for (const l of chipLabels) {
  qs.add(l.en);
  qs.add(l.ka);
}
const places: Place[] = [
  { level: "room" },
  { level: "project", project: "varketili" },
  { level: "project", project: "green-yard" },
  { level: "project", project: "vasilisko" },
  ...BLOCKS.map((b) => ({ level: "block" as const, project: "varketili" as const, block: b.id })),
];
const walk = (r: Reply | undefined, lang: "ka" | "en") => {
  for (let x = r; x; x = x.then) add(lang, x.text?.[lang]);
};
for (const place of places)
  for (const q of qs)
    for (const lang of ["ka", "en"] as const) {
      // A question is answered in its own language (an English question on the Georgian page gets English).
      if ((lang === "ka") !== /[Ⴀ-ჿ]/.test(q)) continue;
      const ctx: Ctx = { lang, place, shortlist: [] };
      try {
        walk(reply(q, ctx), lang);
      } catch {}
    }

// Fixed lines the page itself writes (greeting, name, visit and call steps): "ka ? ... : ..." pairs
// and template sentences without placeholders, read from the component source.
const page = readFileSync("src/components/assistant-g/AssistantG.tsx", "utf8");
for (const m of page.matchAll(/l(?:ang)? === "ka" \? ("|`)((?:(?!\1).)+)\1 : ("|`)((?:(?!\3).)+)\3/g)) {
  for (const [lang, raw] of [["ka", m[2]], ["en", m[4]]] as const) {
    // Sentences of a template that hold no ${...} are fixed and worth recording too.
    for (const s of splitSpoken(raw)) if (!s.includes("${")) add(lang, s);
  }
}
for (const m of page.matchAll(/text: L\(\s*"([^"]+)",\s*"([^"]+)"\s*\)/g)) {
  add("en", m[1]);
  add("ka", m[2]);
}

const extra = process.argv[3];
if (extra && existsSync(extra)) {
  const e = JSON.parse(readFileSync(extra, "utf8")) as { ka?: string[]; en?: string[] };
  e.ka?.forEach((t) => add("ka", t));
  e.en?.forEach((t) => add("en", t));
}

const res = {
  ka: [...out.ka.keys()].sort(),
  en: [...out.en.keys()].sort(),
};
const chars = (a: string[]) => a.reduce((n, s) => n + s.length, 0);
writeFileSync(process.argv[2] ?? "voice-corpus.json", JSON.stringify(res, null, 1));
console.log(`ka ${res.ka.length} sentences ${chars(res.ka)} chars; en ${res.en.length} sentences ${chars(res.en)} chars`);
