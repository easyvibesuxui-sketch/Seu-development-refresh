/*
 * The name step: Mariam's first question is the visitor's name. A short reply is taken as a name only
 * when, read word by word, it asks for nothing; otherwise she answers it.
 */

import { TEXT, reply, replyWholeWords, type Ctx } from "./engine";

/** Georgian has no capital letters: only Latin and Cyrillic names get one. */
export const capName = (n: string) => (/^[a-zа-яё]/i.test(n) ? n.charAt(0).toUpperCase() + n.slice(1) : n);

const NOT_NAMES = new Set(["looking", "interested", "here", "fine", "good", "ok", "okay", "back", "just", "not", "sure", "ready", "new", "buying", "searching", "კარგად", "ცუდად", "აქ", "მზად", "დაინტერესებული"]);

/** Whole words that make a short reply at the name step a request, not a name. */
export const NOT_A_NAME = new Set(
  (
    "how what where when why who which can could do does is are tell show want need looking i i'm im yes no ok okay thanks thank bye hello hi hey " +
    "price prices cost parking garage car visit book booking project projects apartment apartments flat flats home mortgage contact phone email address " +
    "location card condition metro school amenities gym sun sunny family studio block floor help call model models sea view " +
    "bedroom bedrooms room rooms green yard vasilisko varketili skip start over cheap cheaper big bigger small large high higher low south north " +
    "რა რამდენი სად როდის როგორ რატომ ვინ რომელი შეიძლება მინდა მაჩვენე მითხარი გაქვთ კი არა დიახ მადლობა ნახვამდის გამარჯობა სალამი " +
    "ფასი ფასები ღირს ღირებულება განვადება ფასდაკლება ლარი ლარში დოლარი პარკინგი ავტოსადგომი ვიზიტი პროექტი პროექტები ბინა ბინები იპოთეკა " +
    "კონტაქტი ტელეფონი ნომერი მისამართი ლოკაცია მეტრო სკოლა ეზო ოჯახი ოჯახისთვის სტუდიო მზე მზიანი ბლოკი სართული მაკეტი მაკეტები ბარათი " +
    "საძინებელი საძინებლიანი ოთახი ოთახიანი ვასილისკო ვარკეთილი გრინ იარდი გამოტოვება იაფი დიდი პატარა მაღალი " +
    // Words she has no answer for, but that are never a name ("Balcony", "Pets", "Later").
    "pet pets dog dogs cat cats balcony balconies terrace pool kindergarten garden brochure catalog catalogue penthouse duplex completion " +
    "map office later now not english georgian russian plan plans layout rent installment installments instalment instalments " +
    "აივანი აივნით ტერასა ბაღი ცხოველი ცხოველები ძაღლი კატა აუზი მოგვიანებით ახლა პენტჰაუსი დუპლექსი ბროშურა კატალოგი რუკა ოფისი " +
    "ქართული ინგლისური რუსული გეგმა ნახაზი ქირა " +
    // Everyday words typed instead of a name ("Payment", "Saturday", "Stop", "ხვალ").
    "payment payments pricing sunlight sunshine view views companies thanx bank loan credit lift elevator heating security " +
    "today tomorrow tonight weekend monday tuesday wednesday thursday friday saturday sunday stop end exit quit restart menu options " +
    "cheers offer offers sale sales tour schedule whatsapp viber send list hmm hm " +
    "ხვალ ზეგ დღეს საღამოს შაბათ-კვირა ორშაბათი სამშაბათი ოთხშაბათი ხუთშაბათი პარასკევი შაბათი კვირა შაბათს კვირას " +
    "ბანკი სესხი კრედიტი ლიფტი გათბობა დაცვა გადახდა ხედი ზღვა კარგად კარგი ჰო გასვლა დასრულება მენიუ " +
    "დარეკეთ დამირეკე ზარი აქცია აქციები ტური შოურუმი ვაიბერი ვოთსაპი დროებით"
  ).split(" "),
);

/** "My name is Nika", "I'm Nika", "მე ნიკა ვარ", "ნიკა მქვია": the name, if the message introduces the visitor. */
export function introName(text: string): string | null {
  const t = text.trim().replace(/[.!]+$/, "");
  const m =
    t.match(/^(?:(?:hi|hello|hey)[,!]?\s+)?(?:my name is|my name's|i am|i'm|this is)\s+([\p{L}][\p{L}'-]{1,20})$/iu) ??
    t.match(/^(?:(?:გამარჯობა|სალამი)[,!]?\s+)?მე\s+([ა-ჰ]{2,20})\s+ვარ$/u) ??
    t.match(/^(?:(?:გამარჯობა|სალამი)[,!]?\s+)?(?:მქვია|ჩემი სახელია)\s+([\p{L}]{2,20})$/u) ??
    t.match(/^(?:(?:გამარჯობა|სალამი)[,!]?\s+)?([\p{L}]{2,20})\s+მქვია$/u);
  const n = m?.[1];
  return n && !NOT_NAMES.has(n.toLowerCase()) ? capName(n) : null;
}

/** Georgian case endings a word in NOT_A_NAME may carry: "ორშაბათს", "ბანკით", "ბანკიდან", "ლიფტით", "პარასკევზე". */
const KA_CASE = /^(?:ი|ის|ს|ში|ით|ად|ზე|თან|სთან|დან|იდან|მდე|ამდე|თვის|ისთვის|ები|ებს|ების|ებში|ებით|ებზე|ებთან|ებიდან)$/;
const KA_STEMS = [...NOT_A_NAME].filter((w) => /^[ა-ჰ]+ი$/.test(w) && w.length >= 5).map((w) => w.slice(0, -1));

/** A word from NOT_A_NAME, also with a Georgian case ending on it. */
export function notAName(word: string): boolean {
  if (NOT_A_NAME.has(word)) return true;
  if (!/^[ა-ჰ]+$/.test(word)) return false;
  return KA_STEMS.some((s) => word.startsWith(s) && KA_CASE.test(word.slice(s.length)));
}

/** At the name step: is this short reply the visitor's name (true) or something to answer (false)? */
export function isNameAtStep(text: string, ctx: Ctx): boolean {
  const clean = text.trim().replace(/[.!,]+$/, "");
  const words = clean.toLowerCase().split(/[\s,]+/).filter(Boolean);
  const looksLikeName = clean.length <= 30 && words.length <= 3 && !/[?0-9@]/.test(clean) && !/(apartment|find|show|book|ბინ|მიპოვ|მაჩვენ|ვიზიტ)/i.test(clean);
  if (!looksLikeName || reply(text, ctx).text === TEXT.hello) return false;
  // "Goodbye", "Discount", "კომპანია", "ორშაბათს" are answered, while "Shelly", "Ricardo", "Homer", "ლარისა" (a keyword hidden inside a name) are names.
  return !words.some(notAName) && replyWholeWords(text, ctx).text === TEXT.unknown;
}
