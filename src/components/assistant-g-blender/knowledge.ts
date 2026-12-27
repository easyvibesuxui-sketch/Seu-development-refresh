/*
 * Mariam's fuller knowledge for the Blender version of assistant G (AIL-342). G's engine asks this
 * module first (see setExtraKnowledge in assistant-g/engine.ts); /assistant-g/ never sets it, so G
 * answers as before.
 *
 * Every fact below is public. Sources, read 2026-12-27 (full list with confidence in the AIL-342
 * facts file):
 * - seudevelopment.ge: the apartment search and the data behind it (/api/units, /api/buildings:
 *   690 units = 671 flats + 19 commercial, sizes 31.5-183.2 m2, commercial 12.9-343.4 m2), the flat
 *   presentation (amenities, underground and surface parking), news (awards 2017/2018/2019, Green Yard
 *   109 flats sold in 4 months, 4-level car park, 1,500 m2 yard, co-founder and CEO Zurab
 *   Mekvabishvili, part of SEU Group), /card (SEU Card, Five Points up to 10% off renovation).
 * - korter.ge (SEU Varketili, Green Yard, Vasilisko): Block 3 completed 2023, Block 2 Q2 2026,
 *   Blocks 7-9 Q1 2027, no date for 4 and 6; black or white frame, 3.0 m ceilings, double-glazed
 *   metal-plastic windows, front door, balcony railings; monolithic frame, brick outer walls with
 *   heat and sound insulation; security (24/7 guard, CCTV, gated courtyard, intercom, fire
 *   suppression, step-free entrances); Varketili metro 1.5-2 km, buses 101/303/309/346, Tbilisi Sea
 *   about 4 km, airport 20-30 min; schools 139/176/90, kindergartens 37/163; Green Yard green frame,
 *   Otis lifts, State University metro about 800 m; Vasilisko white frame contents, 3 buildings of
 *   5, 8 and 12 floors, 116 flats, metro about 1 km, bus stop 100 m. Also aimap.ge, sivrce.ge,
 *   residence-estate.ge, home.ge (passenger and freight lifts), aimap.ge (foreign buyers).
 * Not public (heating, service fees, pets, permits, parking spaces, instalment terms, exact frame
 * contents, dates of Blocks 4 and 6): Mariam asks for a number instead of guessing.
 * Years of Green Yard (2019) and Vasilisko (2021) follow the site's own data (src/data/projects.ts);
 * public listings give 2017 for Green Yard and no year for Vasilisko, so she does not add one there.
 */

import type { Ctx, Reply } from "@/components/assistant-g/engine";
import { CHIPS as C, setExtraKnowledge } from "@/components/assistant-g/engine";
import { L, type Lang, type Line } from "@/components/assistant-g/data";

const LEAVE = L("Leave us your number and we'll tell you everything.", "დაგვიტოვეთ ნომერი და ყველაფერს გეტყვით.");
const join = (...lines: Line[]): Line => L(lines.map((l) => l.en).join(" "), lines.map((l) => l.ka).join(" "));

export const K = {
  price: L(
    "We don't publish prices here. Leave us your number and we'll tell you everything: prices, payment options and which apartments are free right now.",
    "ფასებს აქ არ ვაქვეყნებთ. დაგვიტოვეთ ნომერი და ყველაფერს გეტყვით: ფასებს, გადახდის პირობებს და რომელი ბინებია ახლა თავისუფალი.",
  ),
  mortgage: join(
    L("Yes. You can pay in full or take a TBC Bank mortgage.", "დიახ. შეგიძლიათ სრულად გადაიხადოთ ან თიბისი ბანკის იპოთეკით ისარგებლოთ."),
    L("The terms depend on the apartment.", "პირობები ბინაზეა დამოკიდებული."),
    LEAVE,
  ),
  notPublic: L("I don't have that in writing. Leave us your number and we'll tell you everything.", "ეს ინფორმაცია ხელთ არ მაქვს. დაგვიტოვეთ ნომერი და ყველაფერს გეტყვით."),
  unknown: L("I don't have that answer written down. Leave us your number and we'll tell you everything.", "ეს პასუხი ჩანიშნული არ მაქვს. დაგვიტოვეთ ნომერი და ყველაფერს გეტყვით."),
  parking: join(
    L("Yes. SEU Varketili has underground and surface parking, and Green Yard has a four-level car park.", "დიახ. SEU ვარკეთილში მიწისქვეშა და მიწისზედა პარკინგია, Green Yard-ში კი ოთხდონიანი პარკინგი."),
    L("The number of spaces and the terms are not published.", "ადგილების რაოდენობა და პირობები გამოქვეყნებული არ არის."),
    LEAVE,
  ),
  whenAll: L(
    "Green Yard and Vasilisko are finished and lived in. At SEU Varketili, Block 3 was completed in 2023 and Block 2 in 2026. Blocks 7, 8 and 9 are due in the first quarter of 2027. Blocks 4 and 6 are under construction, and their dates are not published yet. Leave us your number and we'll tell you as soon as they are set.",
    "Green Yard და ვასილისკო დასრულებული და დასახლებულია. SEU ვარკეთილში მე-3 ბლოკი 2023 წელს დასრულდა, მე-2 კი 2026 წელს. მე-7, მე-8 და მე-9 ბლოკები 2027 წლის პირველ კვარტალში ჩაბარდება. მე-4 და მე-6 ბლოკები შენდება და მათი ვადა ჯერ გამოქვეყნებული არ არის. დაგვიტოვეთ ნომერი და გაცნობებთ, როგორც კი დაზუსტდება.",
  ),
  whenGreenYard: L(
    "Green Yard was finished in 2019 and people already live there. All 109 apartments sold within four months, so only resale is possible now.",
    "Green Yard 2019 წელს დასრულდა და უკვე დასახლებულია. 109-ვე ბინა ოთხ თვეში გაიყიდა, ამიტომ ახლა მხოლოდ მეორადი ბინის შეძენაა შესაძლებელი.",
  ),
  whenVasilisko: L(
    "Vasilisko is finished and lived in: three buildings of 5, 8 and 12 floors with 116 apartments. All of them are sold, so only resale is possible now.",
    "ვასილისკო დასრულებული და დასახლებულია: სამი კორპუსი, 5, 8 და 12 სართულით, 116 ბინით. ყველა ბინა გაყიდულია, ამიტომ ახლა მხოლოდ მეორადი ბინის შეძენაა შესაძლებელი.",
  ),
  conditionVarketili: L(
    "At SEU Varketili, apartments are handed over in black frame or white frame, with 3-metre ceilings. Every apartment gets energy-efficient double-glazed windows, a secure front door and a balcony with a railing. Black frame is the shell; white frame usually adds plastered walls and a floor screed. Leave us your number and we'll tell you exactly what your apartment includes.",
    "SEU ვარკეთილში ბინები შავ ან თეთრ კარკასში ბარდება, სამმეტრიანი ჭერით. ყველა ბინას აქვს ენერგოეფექტური ორმაგი მინაპაკეტი, საიმედო შესასვლელი კარი და აივანი მოაჯირით. შავი კარკასი კონსტრუქციაა, თეთრ კარკასს კი, როგორც წესი, ემატება გალესილი კედლები და მოჭიმული იატაკი. დაგვიტოვეთ ნომერი და ზუსტად გეტყვით, რას მოიცავს თქვენი ბინა.",
  ),
  conditionGreenYard: L(
    "Green Yard was handed over in green frame, almost ready to move into, with Otis lifts, panoramic windows and wide balconies.",
    "Green Yard მწვანე კარკასში ჩაბარდა, თითქმის საცხოვრებლად მზა, Otis-ის ლიფტებით, პანორამული ფანჯრებითა და ფართო აივნებით.",
  ),
  conditionVasilisko: L(
    "Vasilisko was handed over in white frame: double-glazed windows and balcony doors, a steel front door, copper wiring, plastered walls and a floor screed ready for laminate.",
    "ვასილისკო თეთრ კარკასში ჩაბარდა: ორმაგი მინაპაკეტით ფანჯრები და აივნის კარები, ფოლადის შესასვლელი კარი, სპილენძის გაყვანილობა, გალესილი კედლები და ლამინატისთვის მზად მოჭიმული იატაკი.",
  ),
  construction: L(
    "The buildings have a monolithic reinforced-concrete frame and brick outer walls with improved heat and sound insulation.",
    "შენობებს მონოლითური რკინაბეტონის კარკასი და აგურის გარე კედლები აქვს, გაუმჯობესებული თბო- და ხმაიზოლაციით.",
  ),
  security: L(
    "The courtyard is for residents only, with 24-hour security and CCTV. The blocks have intercoms, smoke detectors, an automatic fire-suppression system and step-free entrances.",
    "ეზო მხოლოდ მცხოვრებლებისთვისაა, 24-საათიანი დაცვითა და ვიდეოთვალთვალით. კორპუსებში არის დომოფონი, კვამლის დეტექტორები, ავტომატური ხანძარსაწინააღმდეგო სისტემა და უბარიერო შესასვლელები.",
  ),
  lifts: L("Every block has lifts, both passenger and freight. At Green Yard they are Otis.", "ყველა კორპუსში არის ლიფტები, სამგზავრო და სატვირთო. Green Yard-ში Otis-ის ლიფტებია."),
  transportVarketili: L(
    "Varketili metro is 1.5 to 2 km away, about a 15-minute walk. Buses 101, 303, 309 and 346 stop on Kupradze Street, about 150 metres from the complex. The Tbilisi Sea is about 4 km away, and the airport is 20 to 30 minutes by car.",
    "მეტრო „ვარკეთილი“ 1.5–2 კილომეტრშია, ფეხით დაახლოებით 15 წუთში. კუპრაძის ქუჩაზე, კომპლექსიდან დაახლოებით 150 მეტრში, ჩერდება ავტობუსები 101, 303, 309 და 346. თბილისის ზღვა დაახლოებით 4 კილომეტრშია, აეროპორტი კი მანქანით 20–30 წუთში.",
  ),
  transportGreenYard: L("From Green Yard, State University metro is about 800 metres away, a 7-minute walk.", "Green Yard-იდან მეტრო „სახელმწიფო უნივერსიტეტი“ დაახლოებით 800 მეტრშია, ფეხით 7 წუთში."),
  transportVasilisko: L(
    "From Vasilisko, State University metro is about 1 km away, and a bus stop is 100 metres away on Anna Politkovskaya Street.",
    "ვასილისკოდან მეტრო „სახელმწიფო უნივერსიტეტი“ დაახლოებით 1 კილომეტრშია, ავტობუსის გაჩერება კი 100 მეტრში, ანა პოლიტკოვსკაიას ქუჩაზე.",
  ),
  schools: L(
    "There is a school inside SEU Varketili. Nearby are public schools Nos. 139, 176 and 90 and kindergartens Nos. 37 and 163. Carrefour City, Spar and Nikora are within walking distance.",
    "SEU ვარკეთილშივეა სკოლა. ახლოსაა საჯარო სკოლები №139, №176 და №90 და საბავშვო ბაღები №37 და №163. ფეხით სავალ მანძილზეა Carrefour City, Spar და ნიკორა.",
  ),
  units: L(
    "SEU Varketili has about 690 units: 671 apartments and 19 shops and offices. Apartments range from 31.5 m² studios to four-bedroom flats of 183 m², and most have a balcony.",
    "SEU ვარკეთილში დაახლოებით 690 ფართია: 671 ბინა და 19 კომერციული ფართი. ბინები 31.5 მ² სტუდიოდან 183 მ² ოთხსაძინებლიან ბინამდეა და უმეტესობას აივანი აქვს.",
  ),
  commercial: join(
    L("There are 19 commercial units on the lower floors of Blocks 2, 3, 7, 8 and 9, from 12.9 to 343.4 m².", "მე-2, მე-3, მე-7, მე-8 და მე-9 ბლოკების ქვედა სართულებზე 19 კომერციული ფართია, 12.9-დან 343.4 მ²-მდე."),
    LEAVE,
  ),
  awards: L(
    "SEU Development has three Eastern Europe Real Estate awards: best sales of 2017 for Green Yard, best residential project of 2018 for Vasilisko, and best future project of 2019 for SEU Varketili.",
    "SEU Development-ს აღმოსავლეთ ევროპის უძრავი ქონების სამი ჯილდო აქვს: 2017 წლის საუკეთესო გაყიდვები Green Yard-ისთვის, 2018 წლის საუკეთესო საცხოვრებელი პროექტი ვასილისკოსთვის და 2019 წლის საუკეთესო მომავლის პროექტი SEU ვარკეთილისთვის.",
  ),
  company: L(
    "SEU Development has been in real estate since 2014. It is part of SEU Group, together with SEU, the Georgian National University, and its co-founder and CEO is Zurab Mekvabishvili. We built Green Yard, Vasilisko and both SEU university buildings, and we are now building SEU Varketili. The company has three Eastern Europe Real Estate awards.",
    "SEU Development უძრავი ქონების ბაზარზე 2014 წლიდანაა. ის SEU ჯგუფის წევრია, საქართველოს ეროვნულ უნივერსიტეტ სეუ-სთან ერთად, თანადამფუძნებელი და აღმასრულებელი დირექტორი კი ზურაბ მექვაბიშვილია. ჩვენ ავაშენეთ Green Yard, ვასილისკო და სეუ-ს ორივე სასწავლო კორპუსი, ახლა კი SEU ვარკეთილს ვაშენებთ. კომპანიას აღმოსავლეთ ევროპის უძრავი ქონების სამი ჯილდო აქვს.",
  ),
  foreign: L(
    "Yes. Foreign citizens can buy on the same terms as Georgian citizens, and the purchase is registered at the National Public Registry.",
    "დიახ. უცხოელს ბინის შეძენა საქართველოს მოქალაქის თანაბარ პირობებში შეუძლია, შეძენა კი საჯარო რეესტრში რეგისტრირდება.",
  ),
  card: L(
    "Every buyer gets a personal SEU Card with discounts at partner companies for furniture, doors, tiles and renovation. For example, Five Points gives up to 10% off renovation.",
    "ყველა მყიდველი პერსონალურ SEU ბარათს იღებს, რომლითაც პარტნიორ კომპანიებში ავეჯზე, კარებზე, კაფელსა და რემონტზე ფასდაკლება მოქმედებს. მაგალითად, Five Points რემონტზე 10%-მდე ფასდაკლებას გთავაზობთ.",
  ),
  started: L("Construction of SEU Varketili started in September 2020.", "SEU ვარკეთილის მშენებლობა 2020 წლის სექტემბერში დაიწყო."),
};

/** Handover of one Varketili block (completed year, Q1 2027, or not published yet). */
export function blockWhen(n: number): Line {
  if (n === 3) return L("Block 3 was completed in 2023, and people already live there.", "მე-3 ბლოკი 2023 წელს დასრულდა და უკვე დასახლებულია.");
  if (n === 2) return L("Block 2 was completed in 2026.", "მე-2 ბლოკი 2026 წელს დასრულდა.");
  if (n === 7 || n === 8 || n === 9) return L(`Block ${n} is under construction and is due in the first quarter of 2027.`, `მე-${n} ბლოკი შენდება და 2027 წლის პირველ კვარტალში ჩაბარდება.`);
  return join(L(`Block ${n} is under construction, and its date is not published yet.`, `მე-${n} ბლოკი შენდება და მისი ვადა ჯერ გამოქვეყნებული არ არის.`), L("Leave us your number and we'll tell you as soon as it is set.", "დაგვიტოვეთ ნომერი და გაცნობებთ, როგორც კი დაზუსტდება."));
}

/** The same reading as the engine: lower case, punctuation as spaces, padded with spaces. */
const norm = (q: string) => ` ${q.toLowerCase().replace(/[?!.,;:«»„“"()]/g, " ").replace(/\s+/g, " ")} `;
const has = (q: string, stems: string[]) => stems.some((s) => (/^[a-z]{1,3}$/.test(s) ? new RegExp(`\\b${s}\\b`).test(q) : q.includes(s)));

const PRICE = ["ფას", "ღირ", "განვადებ", "ფასდაკ", "ბიუჯეტ", "გადახდ", "იაფ", "ძვირ", "price", "cost", "how much", "cheap", "expensive", "instal", "discount", "budget", "afford", "payment", "pay ", "down payment", "$", "₾", "usd", "gel", "dollar", "ლარ", "დოლარ", "წინასწარ შენატან", "შენატან"];
const NOT_PUBLIC = ["გათბობ", "ქვაბ", "heating", "boiler", "მომსახურების საფასურ", "მომსახურების გადასახად", "service fee", "service charge", "maintenance fee", "monthly fee", "condo fee", "ცხოველ", "ძაღლ", "კატა", "კატის", "pet", "pets", "dog", "cat", "ნებართვ", "permit", "energy class", "energy rating", "ენერგოკლას", "მრიცხველ", "utility meter", "water meter", "electricity meter", "gas meter", "gas ", "გაზი", "გაზის", "შიდა კარ", "interior door", "კონდიციონ", "air condition"];
const CARD_SKIP = ["credit card", "საკრედიტო"];

const projectOf = (ctx: Ctx) => ctx.place.project;

/** Early: before G's own price, mortgage and parking answers. */
function early(q: string, ctx: Ctx): Reply | null {
  if (has(q, ["იპოთეკ", "mortgage", "tbc", "თიბისი"])) return { text: K.mortgage, chips: [C.call, C.visit] };
  if (has(q, PRICE)) return { text: K.price, form: "call" };
  if (has(q, ["პარკინგ", "ავტოსადგომ", "გარაჟ", "parking", "garage", " car park"])) return { text: K.parking, chips: [C.call, C.visit] };
  if (has(q, NOT_PUBLIC)) return { text: K.notPublic, form: "call" };
  return null;
}

/** Mid: after the apartment, search and place handling, before G's general answers. */
function mid(q: string, ctx: Ctx): Reply | null {
  const p = projectOf(ctx);
  if (has(q, ["როდის", "ჩაბარ", "დასრულ", "ვადა", "when", "handover", "hand over", "finished", "complete", "ready", "deadline", "move in"])) {
    if (p === "green-yard") return { text: K.whenGreenYard, chips: [C.condition, C.projects] };
    if (p === "vasilisko") return { text: K.whenVasilisko, chips: [C.condition, C.projects] };
    const b = ctx.place.block;
    if (b) return { text: blockWhen(+b.slice(1)), chips: [C.condition, C.find] };
    if (has(q, ["დაიწყ", "start", "began"])) return { text: K.started, chips: [C.when] };
    return { text: K.whenAll, chips: [C.condition, C.find] };
  }
  if (has(q, ["დაიწყ", "started", "start building", "construction start"]) && has(q, ["მშენებლობ", "construction", "build"])) return { text: K.started, chips: [C.when] };
  if (has(q, ["მდგომარეობ", "კარკას", "რემონტ", "მოპირკეთ", "ჭერ", "ფანჯ", "condition", "frame", "renovat", "finish level", "finishing", "ceiling", "shell", "window"])) {
    if (p === "green-yard") return { text: K.conditionGreenYard, chips: [C.when, C.projects] };
    if (p === "vasilisko") return { text: K.conditionVasilisko, chips: [C.when, C.projects] };
    return { text: K.conditionVarketili, form: "call" };
  }
  if (has(q, ["ლიფტ", "lift", "elevator", "otis"])) return { text: K.lifts, chips: [C.find] };
  if (has(q, ["კონსტრუქც", "მონოლით", "აგურ", "სეისმ", "მიწისძვრ", "მასალ", "კედლ", "construction", "concrete", "brick", "material", "earthquake", "seismic", "walls", "insulation", "იზოლაც"])) return { text: K.construction, chips: [C.condition] };
  if (has(q, ["დაცვ", "უსაფრთხ", "კამერ", "ვიდეოთვალ", "ხანძ", "security", "safe", "cctv", "camera", "guard", "fire"])) return { text: K.security, chips: [C.parking, C.find] };
  if (has(q, ["მეტრო", "ავტობუს", "აეროპორტ", "ტრანსპორტ", "გაჩერებ", "metro", "subway", "bus", "airport", "transport", "commute"])) {
    if (p === "green-yard") return { text: K.transportGreenYard, chips: [C.find] };
    if (p === "vasilisko") return { text: K.transportVasilisko, chips: [C.find] };
    return { text: K.transportVarketili, chips: [C.find, C.visit] };
  }
  if (has(q, ["სკოლ", "ბაღ", "მაღაზი", "სუპერმარკ", "school", "kindergarten", "nursery", "shop", "supermarket", "grocer"]) && p !== "green-yard" && p !== "vasilisko") return { text: K.schools, chips: [C.find] };
  if (has(q, ["კომერციულ", "საოფისე ფართ", "სავაჭრო ფართ", "commercial", "office space", "retail", "shop space"])) return { text: K.commercial, form: "call" };
  if (!has(q, ["თავისუფ", "free", "available", "left"]) && has(q, ["რამდენი ბინა", "რამდენი ფართ", "ბინების რაოდენობ", "how many apartments", "how many flats", "how many units", "number of apartments", "how big", "what sizes", "size range", "რა ზომის", "რა ფართის"])) {
    if (p === "green-yard") return { text: K.whenGreenYard, chips: [C.projects] };
    if (p === "vasilisko") return { text: K.whenVasilisko, chips: [C.projects] };
    return { text: K.units, chips: [C.find] };
  }
  if (has(q, ["ჯილდო", "award", "prize"])) return { text: K.awards, chips: [C.projects] };
  if (has(q, ["დირექტორ", "დამფუძნ", "მფლობელ", "ceo", "director", "founder", "owner of", "who owns", "კომპანი", "დეველოპერ", "ისტორი", "company", "developer", "history", "since when"])) return { text: K.company, chips: [C.projects] };
  if (has(q, ["უცხოელ", "უცხო ქვეყ", "foreign", "non-resident", "nonresident", "expat"])) return { text: K.foreign, chips: [C.call, C.visit] };
  if (has(q, ["ბარათ", "card"]) && !has(q, CARD_SKIP)) return { text: K.card };
  return null;
}

/** Late: what G would answer with "I'd rather not guess". */
function late(): Reply {
  return { text: K.unknown, form: "call" };
}

export function enableBlenderKnowledge(on: boolean) {
  setExtraKnowledge(
    on
      ? (stage, question, ctx) => {
          const q = norm(question);
          return stage === "early" ? early(q, ctx) : stage === "mid" ? mid(q, ctx) : late();
        }
      : null,
  );
}

export type { Lang };
