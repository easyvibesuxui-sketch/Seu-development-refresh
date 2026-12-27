"use client";

/*
 * SEU assistant G: Mariam's showroom drawn in code. The door, the walk-in and greeting, the room
 * with the three models, zooming into a project, a block, a floor and an apartment on the model,
 * the phone messenger that finds apartments and answers questions, visits and calls, the sun study
 * by the hour, her memory of the visit and the goodbye. The current assistant (/assistant/) is a
 * separate page and is not touched by any of this.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { withBase } from "@/data/projects";
import { LINES, freeLine, textVoiceId } from "@/data/assistant";
import VOICE from "@/data/voice.json";
import RECORDED_ANSWERS from "@/data/voice-answers.json";
import { langOf } from "@/lib/i18n";
import { BLOCKS, OFFICE, PROJECTS, STATUS, VIEW, viewEn, blockById, bedroomsText, handoverText, blockStatus, freeIn, projectById, unitById, unitsOn, type Lang, type Line, type ProjectId, L } from "./data";
import { CHIPS, TEXT, bedChips, capName, dayKey, introIn, placeOf, reply as engineReply, visitDays, type Act, type Chip, type Ctx, type Place, type Reply, type Wish } from "./engine";
import { daylight, hhmm, nowMinutes, seasonDate, sunAt, sunSentence, type Season } from "./sun";
import Phone, { DAY_FMT, type Msg, type SheetMode } from "./Phone";
import { PlanSvg, PrintSheet } from "./Plan";
import type { ShowroomScene, Target } from "./scene";
import s from "./g.module.css";

const RECORDED = new Set<string>(RECORDED_ANSWERS as string[]);
const VOICE_KEYS = new Set(Object.keys(VOICE));
const G_VOICE = new Set(["greet-ka", "finished-ka"]);
type Stage = "door" | "intro" | "visit";
type Memory = { name?: string; shortlist?: string[]; last?: Place; visit?: string; call?: string };
const STORE = "seu-g-visit";
const VOICE_STORE = "seu-g-voice";

const tr = (l: Line, lang: Lang) => l[lang];
const UI = {
  site: L("Back to the site", "საიტზე დაბრუნება"),
  come: L("Come in", "შემობრძანდით"),
  skip: L("Skip", "გამოტოვება"),
  voiceOn: L("Mariam's voice: on", "მარიამის ხმა: ჩართულია"),
  voiceOff: L("Mariam's voice: off", "მარიამის ხმა: გამორთულია"),
  room: L("Room", "შოურუმი"),
  toRoom: L("Back to the room", "შოურუმში დაბრუნება"),
  end: L("End the visit", "ვიზიტის დასრულება"),
  where: L("Where you are", "სად ხართ"),
  sunTitle: L("Sun and shadows", "მზე და ჩრდილები"),
  time: L("Time of day", "დღის დრო"),
  play: L("Play the day", "დღის გაშვება"),
  pause: L("Pause", "პაუზა"),
  winter: L("Winter", "ზამთარი"),
  equinox: L("Spring/Autumn", "გაზაფხ./შემოდგ."),
  summer: L("Summer", "ზაფხული"),
  today: L("Today", "დღეს"),
  notify: L("Mariam, SEU Development", "მარიამი, SEU Development"),
  title: L("SEU Development showroom", "SEU Development-ის შოურუმი"),
  sceneLabel: L("The showroom with the project models", "შოურუმი პროექტების მაკეტებით"),
  night: L("Evening", "საღამო"),
};

/** "drawn": everything drawn in code (/assistant-g/); "blender": the same visit with Blender-made 3D assets (/assistant-g-blender/). */
export type GVariant = "drawn" | "blender";
const PATHS: Record<GVariant, Record<Lang, string>> = {
  drawn: { ka: "/assistant-g/", en: "/en/assistant-g/" },
  blender: { ka: "/assistant-g-blender/", en: "/en/assistant-g-blender/" },
};
const now = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** Which of Mariam's recordings says these Georgian words, if any. */
function voiceKey(text: string): string | null {
  const id = (Object.keys(LINES) as (keyof typeof LINES)[]).find((k) => LINES[k].ka === text);
  if (id && VOICE_KEYS.has(`${id}-ka`)) return `${id}-ka`;
  const h = textVoiceId(text);
  return RECORDED.has(h) ? h : null;
}

/** Typed "go back" words (EN + KA) that step one level up in the Blender variant. */
const BACK_WORDS = /^(?:(?:please\s+)?(?:go|take me|step)?\s*back(?:\s+please)?|უკან(?:\s+დაბრუნება)?|დაბრუნება|დამაბრუნე|უკან\s+დამაბრუნე|უკან\s+გადი|დაბრუნდი|უკან\s+წადი)[.!]*$/i;

/** One level up from a place, with the chat chip that names it ("Back to Block 3" / "ბლოკ 3-ზე დაბრუნება"). */
function parentOf(p: Place): { place: Place; label: Line } | null {
  if (p.level === "unit" && p.block && p.floor) {
    const f = p.floor;
    return { place: { level: "floor", project: "varketili", block: p.block, floor: f }, label: L(`Back to floor ${f}`, `${f === 1 ? "პირველ" : `მე-${f}`} სართულზე დაბრუნება`) };
  }
  if (p.level === "floor" && p.block) {
    const n = p.block.slice(1);
    return { place: { level: "block", project: "varketili", block: p.block }, label: L(`Back to Block ${n}`, `ბლოკ ${n}-ზე დაბრუნება`) };
  }
  if (p.level === "block") {
    const name = projectById("varketili")!.name;
    return { place: { level: "project", project: "varketili" }, label: L(`Back to ${name.en}`, `${name.ka.replace(/ი$/, "")}ზე დაბრუნება`) };
  }
  if (p.level === "project") return { place: { level: "room" }, label: L("Back to the projects", "პროექტებთან დაბრუნება") };
  return null;
}

export default function AssistantG({ variant = "drawn" }: { variant?: GVariant } = {}) {
  const LANG_PATH = PATHS[variant];
  const path = usePathname();
  const [lang, setLang] = useState<Lang>(() => langOf(path));
  const [stage, setStage] = useState<Stage>("door");
  const [place, setPlace] = useState<Place>({ level: "room" });
  const [messages, setMessages] = useState<Msg[]>([]);
  const [typing, setTyping] = useState(false);
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<SheetMode>("half");
  const [unread, setUnread] = useState(0);
  const [hover, setHover] = useState<Target | null>(null);
  const [targets, setTargets] = useState<Target[]>([]);
  const [voiceOn, setVoiceOn] = useState(true);
  const [shortlist, setShortlist] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [season, setSeason] = useState<Season>("today");
  const [minutes, setMinutes] = useState(13 * 60);
  const [playing, setPlaying] = useState(false);
  const [printUnit, setPrintUnit] = useState<string | null>(null);
  const [gl, setGl] = useState<boolean | null>(null);
  const [mobile, setMobile] = useState(false);
  const [notify, setNotify] = useState(false);
  const [vh, setVh] = useState(800);

  const sceneRef = useRef<ShowroomScene | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const idRef = useRef(1);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const ctx = useRef<{ wish: Wish | null; last: string[]; awaiting: Ctx["awaiting"]; offer?: Act; awaitingName: boolean; call?: string; visit?: string }>({ wish: null, last: [], awaiting: null, awaitingName: false });
  const placeRef = useRef<Place>(place);
  const langRef = useRef(lang);
  const voiceRef = useRef(voiceOn);
  const openRef = useRef(open);
  const stageRef = useRef(stage);
  const nameRef = useRef(name);
  const shortRef = useRef(shortlist);
  const reduced = useRef(false);
  const activity = useRef(0);
  const idleDone = useRef(false);
  const hoverTimer = useRef(0);
  const handlers = useRef<{ pick: (t: Target) => void; hover: (t: Target | null) => void; zoomOut: () => void }>({ pick: () => {}, hover: () => {}, zoomOut: () => {} });
  placeRef.current = place;
  langRef.current = lang;
  voiceRef.current = voiceOn;
  openRef.current = open;
  stageRef.current = stage;
  nameRef.current = name;
  shortRef.current = shortlist;

  /* ---------------- set-up ---------------- */

  useEffect(() => {
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const m = () => {
      setMobile(window.innerWidth < 760 || (window.innerWidth < 1000 && window.innerHeight > window.innerWidth));
      setVh(window.innerHeight);
    };
    window.addEventListener("resize", m);
    // What this browser remembers (voice choice, name, shortlist) and the hour in Tbilisi now.
    const id = requestAnimationFrame(() => {
      m();
      try {
        if (localStorage.getItem(VOICE_STORE) === "off") setVoiceOn(false);
        const mem: Memory = JSON.parse(localStorage.getItem(STORE) ?? "{}");
        if (mem.shortlist) setShortlist(mem.shortlist.filter((x) => unitById(x)));
        if (mem.name) setName(mem.name);
      } catch {}
      const n = nowMinutes();
      setMinutes(n >= 6 * 60 && n <= 21 * 60 ? Math.round(n / 15) * 15 : 13 * 60);
    });
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("resize", m);
    };
  }, []);

  // The 3D scene, or the 2D phone alone when the device cannot draw it.
  useEffect(() => {
    let alive = true;
    let sc: ShowroomScene | null = null;
    (variant === "blender" ? import("@/components/assistant-g-blender/scene") : import("./scene")).then(({ ShowroomScene, webglAvailable }) => {
      if (!alive || !canvasRef.current) return;
      if (!webglAvailable()) return setGl(false);
      try {
        sc = new ShowroomScene(
          canvasRef.current,
          {
            pick: (t) => handlers.current.pick(t),
            hover: (t) => handlers.current.hover(t),
            zoomOut: () => handlers.current.zoomOut(),
          },
          { reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches, mobile: window.innerWidth < 760 },
        );
        sc.setDoor();
        sceneRef.current = sc;
        // Test hook for the team's checks: /assistant-g/?debug exposes the scene.
        if (window.location.search.includes("debug")) (window as unknown as { __gScene?: unknown }).__gScene = sc;
        setGl(true);
      } catch {
        setGl(false);
      }
    });
    return () => {
      alive = false;
      sc?.dispose();
      sceneRef.current = null;
    };
  }, [variant]);

  // Remember the visit in this browser.
  useEffect(() => {
    if (stage !== "visit") return;
    try {
      const mem: Memory = JSON.parse(localStorage.getItem(STORE) ?? "{}");
      localStorage.setItem(STORE, JSON.stringify({ ...mem, name: name || mem.name, shortlist, last: place.level === "room" ? mem.last : place, call: ctx.current.call ?? mem.call, visit: ctx.current.visit ?? mem.visit }));
    } catch {}
  }, [stage, name, shortlist, place]);

  /* ---------------- voice ---------------- */

  const speak = useCallback((text: string, l: Lang) => {
    const a = audioRef.current;
    if (!a) return;
    a.pause();
    if (!voiceRef.current || l !== "ka") return;
    const key = voiceKey(text);
    if (!key) return;
    // The greeting and "finished" recordings live in G's own folder; the rest are read from /assistant/.
    a.src = withBase(`/${G_VOICE.has(key) ? "assistant-g" : "assistant"}/voice/${key}.mp3`);
    a.play().catch(() => {});
  }, []);

  const toggleVoice = () => {
    setVoiceOn((on) => {
      try {
        localStorage.setItem(VOICE_STORE, on ? "off" : "on");
      } catch {}
      if (on) audioRef.current?.pause();
      return !on;
    });
  };

  /* ---------------- messages ---------------- */

  const push = useCallback((m: Omit<Msg, "id" | "time">) => {
    const msg: Msg = { ...m, id: idRef.current++, time: now() };
    setMessages((list) => [...list, msg]);
    if (m.from === "mariam" && !openRef.current) setUnread((n) => n + 1);
    return msg.id;
  }, []);

  /** Mariam writes: a typing indicator, then the message; she says it aloud if it is recorded. */
  const mariam = useCallback(
    (items: (Omit<Msg, "id" | "time" | "from" | "lang"> & { lang?: Lang; voice?: boolean })[]) => {
      queue.current = queue.current.then(async () => {
        for (const it of items) {
          const len = it.text?.length ?? 20;
          setMessages((list) => list.map((m) => (m.from === "me" ? { ...m, read: true } : m)));
          setTyping(true);
          await new Promise((r) => window.setTimeout(r, reduced.current ? 250 : 450 + Math.min(1100, len * 10)));
          setTyping(false);
          const l = it.lang ?? langRef.current;
          push({ ...it, from: "mariam", lang: l });
          if (it.text && it.voice !== false) speak(it.text, l);
        }
      });
    },
    [push, speak],
  );

  const note = useCallback((text: string) => push({ from: "note", text, lang: langRef.current }), [push]);

  /* ---------------- places ---------------- */

  const placeName = useCallback((p: Place, l: Lang) => {
    if (p.level === "unit" && p.unit) return l === "ka" ? `ბინა ${unitById(p.unit)!.number}` : `apartment ${unitById(p.unit)!.number}`;
    if (p.level === "floor") return l === "ka" ? `ბლოკი ${p.block!.slice(1)}, სართული ${p.floor}` : `Block ${p.block!.slice(1)}, floor ${p.floor}`;
    if (p.level === "block") return l === "ka" ? `ბლოკი ${p.block!.slice(1)}` : `Block ${p.block!.slice(1)}`;
    if (p.level === "project") return projectById(p.project!)!.name[l];
    return l === "ka" ? "შოურუმი" : "the room";
  }, []);

  const levelMessage = useCallback(
    (p: Place) => {
      const l = langRef.current;
      if (p.level === "project" && p.project) {
        if (p.project === "varketili") mariam([{ text: LINES.varketili[l] }, { projectCard: "varketili", chips: [CHIPS.find, CHIPS.when, CHIPS.condition] }]);
        else mariam([{ text: LINES.done[l] }, { projectCard: p.project, chips: [CHIPS.forSale, CHIPS.room] }]);
      } else if (p.level === "block" && p.block) {
        const b = blockById(p.block)!;
        const free = freeIn(b.id);
        mariam([
          {
            text:
              l === "ka"
                ? `ბლოკი ${b.n}: ${b.floors} სართული, ${blockStatus(b, l)}${b.status === "delivered" ? "" : `, ჩაბარება: ${handoverText(b, l)}`}. თავისუფალია ${free} ბინა. მიიტანეთ სართულზე და გეტყვით, რა არის თავისუფალი.`
                : `Block ${b.n}: ${b.floors} floors, ${blockStatus(b, l)}${b.status === "delivered" ? "" : `, handover ${handoverText(b, l, true)}`}. ${free} apartments are free. Point at a floor and I'll tell you what is free on it.`,
          },
        ]);
      } else if (p.level === "floor" && p.block && p.floor) {
        const list = unitsOn(p.block, p.floor);
        const free = list.filter((u) => u.status === "available");
        if (free.length) mariam([{ text: LINES.floor[l] }, { cards: free.map((u) => u.id) }]);
        else mariam([{ text: freeLine(p.floor, 0, list.length)[l], chips: [CHIPS.find] }]);
      } else if (p.level === "unit" && p.unit) {
        mariam([{ unitCard: p.unit, chips: [CHIPS.sun, CHIPS.similar, CHIPS.visit] }]);
      }
    },
    [mariam],
  );

  const go = useCallback(
    (p: Place, how: "model" | "chat" | "crumb" | "back" | "silent" = "model") => {
      const prev = placeRef.current;
      placeRef.current = p;
      setPlace(p);
      const sc = sceneRef.current;
      sc?.setPlace(p);
      const proj = p.level === "room" ? null : (p.project ?? null);
      const prevProj = prev.level === "room" ? null : (prev.project ?? null);
      if (sc && proj !== prevProj) sc.mariamTo(proj);
      if (sc && p.level === "block" && p.block) sc.gesture("point", p.block);
      window.setTimeout(() => sceneRef.current && setTargets(sceneRef.current.targets()), 30);
      if (how === "silent") return;
      const l = langRef.current;
      if (how === "model" || how === "crumb" || how === "back") note(l === "ka" ? `თქვენ გახსენით: ${placeName(p, l)}` : `You opened ${placeName(p, l)}`);
      if (how === "back" || p.level === "room") return;
      levelMessage(p);
    },
    [levelMessage, note, placeName],
  );

  const back = useCallback(() => {
    const up = parentOf(placeRef.current);
    if (up) go(up.place, "back");
  }, [go]);

  /** Blender variant: going back lives in the chat (a back chip and typed "back"), not in the top bar. */
  const chatBack = variant === "blender";
  const backByChat = useCallback(
    (l: Lang, mine: boolean) => {
      const up = parentOf(placeRef.current);
      if (mine) push({ from: "me", text: up ? up.label[l] : l === "ka" ? "უკან" : "Back", lang: l });
      if (!up) {
        mariam([{ text: l === "ka" ? "ახლა შოურუმში ვართ, სამივე პროექტის წინ. აირჩიეთ მაკეტი ან მკითხეთ, რაც გაინტერესებთ." : "We're in the room, in front of all three projects. Pick a model or ask me anything.", lang: l, chips: [CHIPS.find, CHIPS.projects] }]);
        return;
      }
      go(up.place, "chat");
      if (up.place.level === "room") mariam([{ text: TEXT.projects[l], lang: l, chips: [CHIPS.find, CHIPS.visit] }]);
    },
    [go, mariam, push],
  );

  /* ---------------- answers ---------------- */

  const runAct = useCallback(
    (a: Act, how: "chat" | "silent" = "chat") => {
      if (a.type === "go") go(a.place, how);
      else if (a.type === "form") mariam([{ form: a.form, day: a.day }]);
      else if (a.type === "bye") endVisit();
      else if (a.type === "sun" && a.season) setSeason(a.season);
    },
    // endVisit is stable through its ref below.
    [go, mariam],
  );

  const post = useCallback(
    (r: Reply, l: Lang) => {
      const c = ctx.current;
      if (r.wish !== undefined) c.wish = r.wish;
      if (r.cards && r.highlight) c.last = r.cards;
      c.awaiting = r.awaiting ?? null;
      c.offer = r.offer;
      const sc = sceneRef.current;
      if (r.highlight) sc?.setHighlights(r.highlight);
      // A search shows its results on the Varketili model; the move itself stays quiet.
      if (r.act) {
        if (r.act.type === "go" && r.highlight) {
          const p = placeRef.current;
          if (!(p.level === "project" && p.project === "varketili")) go(r.act.place, "silent");
          window.setTimeout(() => sceneRef.current?.gesture("point", "varketili"), 600);
        } else if (r.act.type !== "form") runAct(r.act, r.text[l] ? "chat" : "chat");
      }
      if (r.gesture && r.gesture !== "point" && sc) sc.gesture(r.gesture);
      // "Find me an apartment": she first says where the apartments are (recorded) and shows the model.
      if (r.awaiting === "bedrooms" && r.text === TEXT.askBeds) {
        const p = placeRef.current;
        if (p.level === "room" || p.project !== "varketili") go({ level: "project", project: "varketili" }, "silent");
        mariam([{ text: LINES.buy[l], lang: l }]);
      }
      const items: Parameters<typeof mariam>[0] = [];
      const text = r.text[l];
      const share = r.share ? `${window.location.origin}${withBase(LANG_PATH[l])}?list=${shortRef.current.join(",")}` : undefined;
      if (text || r.cards || r.form || r.unitCard || r.projectCard || share)
        items.push({ text: text || undefined, lang: l, cards: r.cards, all: r.all, chips: r.form ? undefined : r.chips, unitCard: r.unitCard, projectCard: r.projectCard, share });
      if (r.form) items.push({ form: r.form, day: r.day, lang: l, chips: undefined });
      if (items.length) mariam(items);
      if (r.then) post(r.then, l);
    },
    [go, mariam, runAct, LANG_PATH],
  );

  const ask = useCallback(
    (text: string) => {
      const l = (/[Ⴀ-ჿ]/.test(text) ? "ka" : /[a-z]/i.test(text) ? "en" : langRef.current) as Lang;
      const c = ctx.current;
      if (chatBack && BACK_WORDS.test(text.trim())) {
        c.awaitingName = false;
        return backByChat(l, false);
      }
      // Her first question: the visitor's name.
      if (c.awaitingName) {
        c.awaitingName = false;
        const clean = text.trim().replace(/[.!]+$/, "");
        const looksLikeName = clean.length <= 30 && clean.split(/\s+/).length <= 3 && !/[?0-9]/.test(clean) && !/(apartment|find|show|book|ბინ|მიპოვ|მაჩვენ|ვიზიტ)/i.test(clean);
        if (looksLikeName) {
          const nm = capName(clean);
          setName(nm);
          nameRef.current = nm;
          // A name is not a language choice: many Georgians type theirs in Latin letters.
          const nl = (/[Ⴀ-ჿ]/.test(clean) ? "ka" : langRef.current) as Lang;
          mariam([{ text: nl === "ka" ? `სასიამოვნოა, ${nm}.` : `Nice to meet you, ${nm}.`, lang: nl }, { text: nl === "ka" ? "რას ეძებთ დღეს?" : "What are you looking for today?", lang: nl, chips: [CHIPS.find, CHIPS.projects, CHIPS.visit] }]);
          return;
        }
      }
      // "My name is Nika" / "მე ნიკა ვარ" later in the chat.
      const intro = introIn(text);
      if (intro) {
        setName(intro);
        nameRef.current = intro;
        mariam([{ text: l === "ka" ? `სასიამოვნოა, ${intro}. რას ეძებთ დღეს?` : `Nice to meet you, ${intro}. What are you looking for today?`, lang: l, chips: [CHIPS.find, CHIPS.projects, CHIPS.visit] }]);
        return;
      }
      const r = engineReply(text, { lang: l, name: nameRef.current, wish: c.wish, place: placeRef.current, shortlist: shortRef.current, lastResults: c.last, awaiting: c.awaiting, offer: c.offer });
      post(r, l);
    },
    [mariam, post, chatBack, backByChat],
  );

  const send = useCallback(
    (text: string) => {
      activity.current = Date.now();
      push({ from: "me", text, lang: (/[Ⴀ-ჿ]/.test(text) ? "ka" : "en") as Lang });
      ask(text);
    },
    [ask, push],
  );

  const chip = useCallback(
    (c: Chip, msgLang?: Lang) => {
      activity.current = Date.now();
      // The chip's language is the language of the answer it sits under (Georgian typed on the EN page).
      const l = msgLang ?? langRef.current;
      push({ from: "me", text: c.label[l], lang: l });
      if (ctx.current.awaitingName && c.label.en === "Skip") {
        ctx.current.awaitingName = false;
        mariam([{ text: l === "ka" ? "რას ეძებთ დღეს?" : "What are you looking for today?", chips: [CHIPS.find, CHIPS.projects, CHIPS.visit] }]);
        return;
      }
      if (c.label.en === "Start over") {
        try {
          localStorage.removeItem(STORE);
        } catch {}
        setShortlist([]);
        mariam([{ text: l === "ka" ? "კარგი, თავიდან დავიწყოთ. რას ეძებთ დღეს?" : "All right, let's start fresh. What are you looking for today?", chips: [CHIPS.find, CHIPS.projects, CHIPS.visit] }]);
        return;
      }
      if (c.act) {
        if (c.act.type === "form") mariam([{ text: l === "ka" ? (c.act.form === "call" ? "რა თქმა უნდა. სად და როდის დაგირეკოთ?" : "სიამოვნებით. აირჩიეთ დღე და დრო:") : c.act.form === "call" ? "Of course. Where and when shall we call you?" : "With pleasure. Pick a day and a time:" }, { form: c.act.form }]);
        else if (c.act.type === "go") go(c.act.place, "chat");
        else runAct(c.act);
        return;
      }
      ask(c.label[l]);
    },
    [ask, go, mariam, push, runAct],
  );

  /* ---------------- the model ---------------- */

  const labelFor = useCallback((t: Target, l: Lang) => {
    if (t.kind === "model") {
      const p = projectById(t.id)!;
      return `${p.name[l]} · ${p.label[l]}`;
    }
    if (t.kind === "block") {
      const b = blockById(t.id)!;
      return l === "ka" ? `ბლოკი ${b.n} · ${b.floors} სართული · ${blockStatus(b, l)} · ${freeIn(b.id)} თავისუფალი` : `Block ${b.n} · ${b.floors} floors · ${blockStatus(b, l)} · ${freeIn(b.id)} free`;
    }
    if (t.kind === "floor") {
      const [bid, f] = t.id.split(":");
      const list = unitsOn(bid, +f);
      const free = list.filter((u) => u.status === "available").length;
      return l === "ka" ? `სართული ${f} · ${list.length}-დან ${free} თავისუფალი` : `Floor ${f} · ${free} of ${list.length} free`;
    }
    const u = unitById(t.id)!;
    const view = u.views[0] ? ` · ${l === "ka" ? `ხედი: ${VIEW[u.views[0]].ka}` : viewEn(u.views[0])}` : "";
    return `${u.number} · ${bedroomsText(u.bedrooms, l)} · ${u.totalArea} ${l === "ka" ? "მ²" : "m²"}${view} · ${STATUS[u.status][l]}`;
  }, []);

  const pick = useCallback(
    (t: Target) => {
      activity.current = Date.now();
      const p = placeRef.current;
      if (t.kind === "model") {
        if (p.level === "project" && p.project === t.id) return;
        go({ level: "project", project: t.id as ProjectId });
      } else if (t.kind === "block") go({ level: "block", project: "varketili", block: t.id });
      else if (t.kind === "floor") {
        const [bid, f] = t.id.split(":");
        go({ level: "floor", project: "varketili", block: bid, floor: +f });
      } else if (t.kind === "unit") go(placeOf(unitById(t.id)!));
    },
    [go],
  );

  handlers.current = {
    pick,
    hover: (t) => {
      setHover(t);
      sceneRef.current?.glance(t);
      window.clearTimeout(hoverTimer.current);
      // Pointing at a floor: after a second she says how many flats are free on it.
      if (t?.kind === "floor") {
        hoverTimer.current = window.setTimeout(() => {
          const [bid, f] = t.id.split(":");
          const list = unitsOn(bid, +f);
          speak(freeLine(+f, list.filter((u) => u.status === "available").length, list.length)[langRef.current], langRef.current);
        }, 1000);
      }
    },
    zoomOut: back,
  };

  // Hover label follows its target on screen.
  const hoverEl = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sc = sceneRef.current;
    const el = hoverEl.current;
    if (!sc || !el) return;
    if (hover) sc.anchors.set("hover", { el, pos: hover.pos });
    else sc.anchors.delete("hover");
  }, [hover]);

  const anchorRef = useCallback(
    (key: string, pos: THREE_Vec) => (el: HTMLElement | null) => {
      const sc = sceneRef.current;
      if (!sc) return;
      if (el) sc.anchors.set(key, { el, pos });
      else sc.anchors.delete(key);
    },
    [],
  );

  /* ---------------- insets: the phone never covers the model ---------------- */

  const phoneW = mobile ? 0 : Math.min(340, Math.max(300, Math.round(vh * 0.5)));
  const sheetPx = sheet === "peek" ? 96 : Math.round(vh * (sheet === "half" ? 0.48 : 0.86));
  useEffect(() => {
    const sc = sceneRef.current;
    if (!sc || !gl) return;
    const visiting = stage === "visit";
    sc.setInsets({ right: visiting && open && !mobile ? phoneW + (chatBack ? 75 : 40) : 0, bottom: visiting && mobile ? (sheet === "full" ? Math.round(vh * 0.48) : sheetPx) : 0, top: 64 });
  }, [gl, open, mobile, sheet, sheetPx, phoneW, stage, vh, chatBack]);

  /* ---------------- the sun ---------------- */

  const zoomed = place.level !== "room";
  const sunDay = useMemo(() => seasonDate(season), [season]);
  const sunPos = useMemo(() => sunAt(sunDay, minutes), [sunDay, minutes]);
  useEffect(() => {
    sceneRef.current?.setSun(sunPos.azimuth, sunPos.altitude, zoomed && stage === "visit");
  }, [sunPos, zoomed, stage]);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const step = (t: number) => {
      const dt = (t - last) / 1000;
      last = t;
      let stop = false;
      setMinutes((m) => {
        const n = m + dt * ((22 - 6) * 60) / 10;
        if (n >= 22 * 60) {
          stop = true;
          return 22 * 60;
        }
        return n;
      });
      if (stop) setPlaying(false);
      else raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing]);
  const pickSeason = (v: Season) => {
    setSeason(v);
    const p = placeRef.current;
    if (p.level === "unit" && p.unit) mariam([{ text: sunSentence(unitById(p.unit)!, v, langRef.current) }]);
  };
  const night = sunPos.altitude < 0;

  /* ---------------- the visit ---------------- */

  const greet = useCallback(() => {
    const l = langRef.current;
    let mem: Memory = {};
    try {
      mem = JSON.parse(localStorage.getItem(STORE) ?? "{}");
    } catch {}
    const shared = new URLSearchParams(window.location.search).get("list");
    const sharedIds = (shared ?? "").split(",").filter((id) => unitById(id));
    const lastUnit = mem.last?.level === "unit" && mem.last.unit && unitById(mem.last.unit) ? mem.last : null;
    if (mem.name) {
      setName(mem.name);
      nameRef.current = mem.name;
      if (lastUnit)
        mariam([
          {
            text: l === "ka" ? `კეთილი იყოს თქვენი დაბრუნება, ${mem.name}. გავაგრძელოთ ბინა ${unitById(lastUnit.unit!)!.number}-დან?` : `Welcome back, ${mem.name}. Shall we continue from apartment ${unitById(lastUnit.unit!)!.number}?`,
            chips: [{ label: L("Yes, continue", "დიახ, გავაგრძელოთ"), act: { type: "go", place: lastUnit } }, { label: L("Start over", "თავიდან დაწყება") }],
          },
        ]);
      else mariam([{ text: l === "ka" ? `კეთილი იყოს თქვენი დაბრუნება, ${mem.name}. რას ვნახავთ დღეს?` : `Welcome back, ${mem.name}. What shall we look at today?`, chips: [CHIPS.find, CHIPS.projects, CHIPS.visit] }]);
    } else {
      ctx.current.awaitingName = true;
      mariam([
        { text: l === "ka" ? "გამარჯობა, კეთილი იყოს თქვენი მობრძანება SEU Development-ში! მე მარიამი ვარ. ეს შეტყობინება იმისთვის გამოგიგზავნეთ, რომ ყველაფერი ტელეფონში გქონდეთ." : "Hello and welcome to SEU Development! I'm Mariam. I've sent you this message so you can keep everything on your phone.", voice: false },
        { text: l === "ka" ? "რა გქვიათ?" : "What's your name?", chips: [{ label: L("Skip", "გამოტოვება") }], voice: false },
      ]);
    }
    if (sharedIds.length) {
      setShortlist((list) => [...new Set([...list, ...sharedIds])]);
      mariam([{ text: l === "ka" ? "აი, გაზიარებული სიის ბინები:" : "Here are the apartments from the shared list:", cards: sharedIds.slice(0, 6) }]);
    }
  }, [mariam]);

  const openPhone = useCallback(() => {
    setNotify(false);
    setOpen(true);
    setUnread(0);
  }, []);

  const enter = () => {
    activity.current = Date.now();
    idleDone.current = false;
    // Browsers allow sound only after a click: this click opens her audio for the visit.
    if (!audioRef.current) {
      const a = new Audio();
      a.preload = "auto";
      a.addEventListener("playing", () => {
        if (!sceneRef.current) return;
        sceneRef.current.mariam.voice = a;
        sceneRef.current.mariam.talking = true;
      });
      a.addEventListener("pause", () => sceneRef.current && (sceneRef.current.mariam.talking = false));
      a.addEventListener("ended", () => sceneRef.current && (sceneRef.current.mariam.talking = false));
      audioRef.current = a;
    }
    setMessages([]);
    setStage("intro");
    const sc = sceneRef.current;
    const after = () => {
      setStage("visit");
      setNotify(true);
      greet();
      window.setTimeout(openPhone, 1000);
      window.setTimeout(() => sceneRef.current && setTargets(sceneRef.current.targets()), 50);
    };
    const greetAloud = () => {
      sceneRef.current?.gesture("wave");
      speak(LINES.greet[langRef.current], langRef.current);
    };
    if (!sc || reduced.current) {
      greetAloud();
      sc?.skipIntro();
      after();
      return;
    }
    sc.playIntro(after);
    window.setTimeout(() => stageRef.current === "intro" && greetAloud(), 4300);
  };

  const skip = () => {
    sceneRef.current?.skipIntro();
  };

  const endVisitImpl = () => {
    const l = langRef.current;
    const sc = sceneRef.current;
    if (placeRef.current.level !== "room") go({ level: "room" }, "silent");
    sc?.gesture("wave");
    const parts: string[] = [];
    const list = shortRef.current.map((id) => unitById(id)?.number).filter(Boolean);
    if (list.length) parts.push(l === "ka" ? `შენახული ბინები: ${list.join(", ")}` : `Saved apartments: ${list.join(", ")}`);
    if (ctx.current.visit) parts.push(l === "ka" ? `ვიზიტი: ${ctx.current.visit}` : `Visit: ${ctx.current.visit}`);
    if (ctx.current.call) parts.push(l === "ka" ? `ზარი: ${ctx.current.call}` : `Call: ${ctx.current.call}`);
    mariam([
      { text: l === "ka" ? "ნახვამდის! მოხარული ვიქნები, თუ ოფისში გვესტუმრებით." : "Goodbye! I'd be glad to see you at our office." },
      { text: (l === "ka" ? "თქვენი ვიზიტი: " : "Your visit: ") + (parts.length ? parts.join("; ") + "." : l === "ka" ? "ამჯერად არაფერი შეგვინახავს. ყოველთვის მობრძანდით." : "nothing saved this time. You're always welcome.") },
    ]);
    queue.current = queue.current.then(
      () =>
        new Promise<void>((r) =>
          window.setTimeout(() => {
            setOpen(false);
            setStage("door");
            setPlace({ level: "room" });
            placeRef.current = { level: "room" };
            setHover(null);
            sceneRef.current?.setHighlights([]);
            sceneRef.current?.setDoor();
            ctx.current = { wish: null, last: [], awaiting: null, awaitingName: false };
            r();
          }, reduced.current ? 1200 : 3800),
        ),
    );
  };
  const endRef = useRef(endVisitImpl);
  endRef.current = endVisitImpl;
  function endVisit() {
    endRef.current();
  }

  // Idle for a minute: she offers help once.
  useEffect(() => {
    if (stage !== "visit") return;
    const mark = () => (activity.current = Date.now());
    window.addEventListener("pointerdown", mark);
    window.addEventListener("keydown", mark);
    const iv = window.setInterval(() => {
      if (!idleDone.current && Date.now() - activity.current > 60_000) {
        idleDone.current = true;
        mariam([{ text: langRef.current === "ka" ? "მოგიძებნოთ რამე?" : "Shall I find something for you?", chips: [CHIPS.find, CHIPS.projects] }]);
      }
    }, 5000);
    return () => {
      window.removeEventListener("pointerdown", mark);
      window.removeEventListener("keydown", mark);
      window.clearInterval(iv);
    };
  }, [stage, mariam]);

  // Esc: one step back (never closes the visit).
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (printUnit) return setPrintUnit(null);
      if (stageRef.current === "intro") return skip();
      if (stageRef.current === "visit") back();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [back, printUnit]);

  // Printing the floor plan.
  useEffect(() => {
    if (!printUnit) return;
    const done = () => setPrintUnit(null);
    window.addEventListener("afterprint", done);
    const id = window.setTimeout(() => window.print(), 120);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener("afterprint", done);
    };
  }, [printUnit]);

  /* ---------------- phone actions ---------------- */

  const save = (id: string) => {
    const l = langRef.current;
    const u = unitById(id)!;
    setShortlist((list) => {
      const has = list.includes(id);
      note(has ? (l === "ka" ? `ბინა ${u.number} სიიდან ამოიშალა` : `Apartment ${u.number} removed from your list`) : l === "ka" ? `ბინა ${u.number} შენახულია` : `Apartment ${u.number} saved to your list`);
      return has ? list.filter((x) => x !== id) : [...list, id];
    });
  };

  const onSun = (id: string) => {
    const u = unitById(id)!;
    const p = placeRef.current;
    if (p.unit !== id) go(placeOf(u), "silent");
    setSeason("winter");
    const l = langRef.current;
    mariam([{ text: `${sunSentence(u, "winter", l)} ${sunSentence(u, "summer", l)}`, chips: [CHIPS.similar, CHIPS.visit] }]);
    if (mobile) setSheet("peek");
  };

  const onCall = (msgId: number, v: { name: string; phone: string; when: string }) => {
    setMessages((list) => list.map((m) => (m.id === msgId ? { ...m, done: true } : m)));
    const l = langRef.current;
    if (v.name) setName(v.name);
    const nm = v.name || nameRef.current;
    ctx.current.call = v.when;
    mariam([{ text: l === "ka" ? `გმადლობთ${nm ? `, ${nm}` : ""}! კონსულტანტი დაგირეკავთ — ${v.when.toLowerCase()}.` : `Thank you${nm ? `, ${nm}` : ""}! A consultant will call you ${v.when.toLowerCase()}.` }]);
  };

  const onVisit = (msgId: number, v: { name: string; phone: string; day: string; time: string }) => {
    setMessages((list) => list.map((m) => (m.id === msgId ? { ...m, done: true } : m)));
    const l = langRef.current;
    if (v.name) setName(v.name);
    const d = visitDays().find((x) => dayKey(x) === v.day) ?? new Date(v.day);
    const when = `${DAY_FMT(d, l)}, ${v.time}`;
    ctx.current.visit = when;
    sceneRef.current?.gesture("nod");
    const [hh, mm] = v.time.split(":").map(Number);
    // The office is in Tbilisi (UTC+4, no daylight saving): write the visit in Tbilisi time for every visitor.
    const start = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), hh - 4, mm));
    const end = new Date(start.valueOf() + 60 * 60_000);
    const f = (x: Date) => x.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const list = shortRef.current.map((id) => unitById(id)).filter(Boolean);
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//SEU Development//Showroom//EN",
      "BEGIN:VEVENT",
      `UID:${Date.now()}@seudevelopment.ge`,
      `DTSTAMP:${f(new Date())}`,
      `DTSTART:${f(start)}`,
      `DTEND:${f(end)}`,
      `SUMMARY:${l === "ka" ? "ვიზიტი SEU Development-ში" : "Visit to SEU Development"}`,
      `LOCATION:${OFFICE.address.en.replace(/([,;\\])/g, "\\$1")}`,
      `DESCRIPTION:${list.length ? (l === "ka" ? "ბინები: " : "Apartments: ") + list.map((u) => u!.number).join(", ") : ""}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const nm = v.name || nameRef.current;
    mariam([
      {
        text:
          l === "ka"
            ? `დაჯავშნილია${nm ? `, ${nm}` : ""}: ${when}, ჩვენს ოფისში — ${OFFICE.address.ka}.${list.length ? " კონსულტანტს თქვენი სიის ბინები მზად ექნება:" : ""}`
            : `Booked${nm ? `, ${nm}` : ""}: ${when}, at our office, ${OFFICE.address.en}.${list.length ? " The consultant will have the apartments on your list ready:" : ""}`,
        cards: list.length ? list.map((u) => u!.id) : undefined,
        links: [
          { href: OFFICE.map, label: l === "ka" ? "რუკაზე ნახვა" : "Open the map" },
          { href: `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`, label: l === "ka" ? "კალენდარში დამატება" : "Add to calendar", download: "seu-visit.ics" },
        ],
      },
    ]);
  };

  /* ---------------- language ---------------- */

  const switchLang = () => {
    const l: Lang = lang === "ka" ? "en" : "ka";
    setLang(l);
    langRef.current = l;
    document.documentElement.lang = l;
    window.history.replaceState(null, "", withBase(LANG_PATH[l]) + window.location.search);
    if (hover) setHover({ ...hover });
  };

  /* ---------------- rendering ---------------- */

  const crumbs: { label: string; place: Place }[] = [{ label: tr(UI.room, lang), place: { level: "room" } }];
  if (place.level !== "room" && place.project) crumbs.push({ label: projectById(place.project)!.name[lang], place: { level: "project", project: place.project } });
  if (place.block && (place.level === "block" || place.level === "floor" || place.level === "unit")) crumbs.push({ label: lang === "ka" ? `ბლოკი ${place.block.slice(1)}` : `Block ${place.block.slice(1)}`, place: { level: "block", project: "varketili", block: place.block } });
  if (place.floor && (place.level === "floor" || place.level === "unit")) crumbs.push({ label: lang === "ka" ? `სართული ${place.floor}` : `Floor ${place.floor}`, place: { level: "floor", project: "varketili", block: place.block, floor: place.floor } });
  if (place.unit && place.level === "unit") crumbs.push({ label: String(unitById(place.unit)!.number), place });

  const openUnit = place.level === "unit" && place.unit ? unitById(place.unit) : undefined;
  const roomLabels = openUnit && sceneRef.current ? sceneRef.current.roomAnchors(openUnit) : [];
  const { rise, set } = useMemo(() => daylight(sunDay), [sunDay]);
  const visiting = stage === "visit";
  const flat = gl === false;

  return (
    <main className={`${s.root} ${mobile ? s.mobile : ""} ${flat ? s.flatRoot : ""}`} lang={lang} data-cursor="native" style={{ "--phone-w": `${phoneW}px`, "--sheet-h": `${sheetPx}px` } as CSSProperties}>
      <h1 className={s.sr}>{tr(UI.title, lang)}</h1>
      <div className={s.stage} aria-hidden={flat}>
        <canvas ref={canvasRef} className={s.canvas} aria-label={tr(UI.sceneLabel, lang)} role="img" />
        {/* Hit areas over the models, blocks, floors and flats: Tab moves through them, Enter opens. */}
        {visiting && gl && (
          <div className={s.hits}>
            {targets.map((t) => (
              <button
                key={t.key}
                ref={anchorRef(t.key, t.pos)}
                type="button"
                className={`${s.hit} ${t.kind === "unit" ? s.hitUnit : ""} ${t.kind === "unit" ? s["st_" + unitById(t.id)!.status] : ""}`}
                aria-label={labelFor(t, lang)}
                onFocus={() => sceneRef.current?.hoverTarget(t)}
                onBlur={() => sceneRef.current?.hoverTarget(null)}
                onClick={() => pick(t)}
              >
                {t.kind === "unit" && (
                  <span aria-hidden>
                    {unitById(t.id)!.number}
                    <i className={s.unitSt}>
                      <b className={s.unitSep}> · </b>
                      {STATUS[unitById(t.id)!.status][lang]}
                    </i>
                  </span>
                )}
              </button>
            ))}
            {roomLabels.map((r) => (
              <span key={`${openUnit!.id}-${r.key}`} ref={anchorRef(`${openUnit!.id}-${r.key}`, r.pos)} className={s.roomLabel}>
                <span>
                  <strong>{tr({ en: ROOM_EN[r.kind], ka: ROOM_KA[r.kind] }, lang)}</strong> {r.area.toFixed(1)} {lang === "ka" ? "მ²" : "m²"}
                </span>
              </span>
            ))}
          </div>
        )}
        <div ref={hoverEl} className={s.hoverLabel} hidden={!hover || !visiting} aria-hidden>
          <span>{hover && labelFor(hover, lang)}</span>
        </div>
      </div>

      {/* Top bar. */}
      <header className={s.top}>
        <Link className={s.topBtn} href={lang === "ka" ? "/" : "/en/"}>
          <span aria-hidden>←</span> <span className={s.hideSm}>{tr(UI.site, lang)}</span>
          <span className={s.sr}>{tr(UI.site, lang)}</span>
        </Link>
        <span className={s.brand}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={s.logo} src={withBase("/brand/logo-wire-green.svg")} alt="" />
          <span>SEU Development</span>
        </span>
        {visiting && !chatBack && (
          <nav className={s.crumbs} aria-label={tr(UI.where, lang)}>
            <ol>
              {crumbs.map((c, i) => (
                <li key={i}>
                  {i === crumbs.length - 1 ? (
                    <span aria-current="location">{c.label}</span>
                  ) : (
                    <button type="button" onClick={() => go(c.place, "crumb")}>
                      {c.label}
                    </button>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        )}
        <div className={s.topRight}>
          {visiting && !chatBack && place.level !== "room" && (
            <button type="button" className={s.topBtn} onClick={() => go({ level: "room" }, "crumb")}>
              <span className={s.hideSm}>{tr(UI.toRoom, lang)}</span>
              <span className={s.showSm} aria-hidden>
                ⌂
              </span>
              <span className={`${s.sr} ${s.showSmSr}`}>{tr(UI.toRoom, lang)}</span>
            </button>
          )}
          {visiting && (
            <button type="button" className={s.topBtn} onClick={endVisit}>
              {tr(UI.end, lang)}
            </button>
          )}
          <button type="button" className={s.topBtn} aria-pressed={voiceOn} onClick={toggleVoice} aria-label={tr(voiceOn ? UI.voiceOn : UI.voiceOff, lang)}>
            <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 9v6h4l5 4V5L8 9H4z" />
              {voiceOn ? <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /> : <path d="M17 9l5 6M22 9l-5 6" />}
            </svg>
          </button>
          <button type="button" className={s.topBtn} onClick={switchLang} lang={lang === "ka" ? "en" : "ka"} aria-label={lang === "ka" ? "English" : "ქართული"}>
            {lang === "ka" ? "EN" : "ქარ"}
          </button>
        </div>
      </header>

      {/* The door. */}
      {stage === "door" && (
        <div className={s.door}>
          <button type="button" className={s.come} onClick={enter} disabled={gl === null}>
            {tr(UI.come, lang)}
          </button>
        </div>
      )}
      {stage === "intro" && (
        <button type="button" className={s.skip} onClick={skip}>
          {tr(UI.skip, lang)}
        </button>
      )}

      {/* The phone's notification. */}
      {notify && visiting && !open && (
        <button type="button" className={s.notify} onClick={openPhone}>
          <span className={s.avatar} aria-hidden>
            M
          </span>
          <span>
            <strong>{tr(UI.notify, lang)}</strong>
            <span>{lang === "ka" ? "გამარჯობა! ახალი შეტყობინება" : "Hello! You have a new message"}</span>
          </span>
        </button>
      )}

      {/* Sun and shadows, on the model when zoomed in. */}
      {visiting && zoomed && gl && (
        <section className={s.sun} aria-label={tr(UI.sunTitle, lang)}>
          <div className={s.sunRow}>
            <strong>☀ {tr(UI.sunTitle, lang)}</strong>
            <output className={s.sunTime} aria-live="off">
              {hhmm(minutes)}
              {night ? ` · ${tr(UI.night, lang)}` : ""}
            </output>
          </div>
          <div className={s.sunRow}>
            <button type="button" className={s.playBtn} onClick={() => (playing ? setPlaying(false) : (minutes >= 22 * 60 - 1 && setMinutes(6 * 60), setPlaying(true)))} aria-label={tr(playing ? UI.pause : UI.play, lang)}>
              <span aria-hidden>{playing ? "❚❚" : "▶"}</span>
            </button>
            <input
              type="range"
              className={s.range}
              min={6 * 60}
              max={22 * 60}
              step={15}
              value={Math.round(minutes)}
              onChange={(e) => {
                setPlaying(false);
                setMinutes(+e.target.value);
              }}
              aria-label={tr(UI.time, lang)}
              aria-valuetext={hhmm(minutes)}
              style={{ "--rise": `${((Math.max(rise, 360) - 360) / 960) * 100}%`, "--set": `${((Math.min(set, 1320) - 360) / 960) * 100}%` } as CSSProperties}
            />
          </div>
          <div className={s.seasons} role="group" aria-label={lang === "ka" ? "სეზონი" : "Season"}>
            {(["winter", "equinox", "summer", "today"] as Season[]).map((v) => (
              <button key={v} type="button" className={s.seasonBtn} aria-pressed={season === v} onClick={() => pickSeason(v)}>
                {tr(UI[v], lang)}
              </button>
            ))}
          </div>
        </section>
      )}

      {(visiting || (flat && stage !== "door")) && (
        <Phone
          lang={lang}
          messages={messages}
          typing={typing}
          open={open || flat}
          mobile={mobile && !flat}
          sheet={sheet}
          unread={unread}
          shortlist={shortlist}
          name={name}
          flat={flat}
          back={chatBack && visiting && !typing ? parentOf(place)?.label[lang] : undefined}
          onBack={() => backByChat(langRef.current, true)}
          frame={chatBack}
          onSheet={setSheet}
          onOpen={(o) => (o ? openPhone() : setOpen(false))}
          onSend={send}
          onChip={chip}
          onUnit={(id) => {
            go(placeOf(unitById(id)!), "model");
            if (mobile) setSheet("peek");
          }}
          onSave={save}
          onSun={onSun}
          onPdf={(id) => setPrintUnit(id)}
          onForm={(f) => chip({ label: f === "call" ? CHIPS.call.label : CHIPS.visit.label, act: { type: "form", form: f } })}
          onCall={onCall}
          onVisit={onVisit}
          onProject={(id) => {
            go({ level: "project", project: id }, "silent");
            if (mobile) setSheet("peek");
          }}
          plan={flat ? (u) => <PlanSvg u={u} lang={lang} /> : undefined}
        />
      )}

      {printUnit && unitById(printUnit) && <PrintSheet u={unitById(printUnit)!} lang={lang} />}
      <noscript>{lang === "ka" ? "შოურუმს JavaScript სჭირდება." : "The showroom needs JavaScript."}</noscript>
    </main>
  );
}

type THREE_Vec = import("three").Vector3;
const ROOM_EN: Record<string, string> = { living: "Living room", kitchen: "Kitchen", bedroom: "Bedroom", bathroom: "Bathroom", wc: "WC", hall: "Hall", balcony: "Balcony", storage: "Storage" };
const ROOM_KA: Record<string, string> = { living: "მისაღები", kitchen: "სამზარეულო", bedroom: "საძინებელი", bathroom: "სააბაზანო", wc: "სველი წერტილი", hall: "დერეფანი", balcony: "აივანი", storage: "სათავსო" };
export { BLOCKS, PROJECTS, bedChips };
