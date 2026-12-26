"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { withBase } from "@/data/projects";
import { unitById, unitsOn } from "@/data/inventory";
import VOICE from "@/data/voice.json";
import RECORDED_ANSWERS from "@/data/voice-answers.json";
import {
  ASSISTANT_NAME,
  CLIP_FRAME,
  freeLine,
  GOODBYE_CLIP,
  INTRO_CLIP,
  lineId,
  MARIAM_MOVES,
  MARIAM_TALK,
  litClip,
  MARIAM_X,
  MARIAM_Y,
  textVoiceId,
  LINES,
  MODELS,
  REPLIES,
  UI,
  VIEW,
  WALKS,
  type Lang,
  type Line,
  type MariamMove,
  type Model,
  type Reply,
} from "@/data/assistant";
import { BYE, CANT_ANSWER, questionLang, SUGGESTIONS, templateEngine, type ChatAct, type ChatEngine, type ChatReply, type SuggestionId } from "@/data/chat";
import { langOf, localize } from "@/lib/i18n";
import { useSunLight } from "@/lib/sunClock";
import LogoMark from "@/components/brand/LogoMark";
import Icon from "@/components/ui/Icon";
import AssistantFloorDrawer from "./AssistantFloorDrawer";
import AssistantRoom, { introCropX } from "./AssistantRoom";
import { HOLO_HANDOFF } from "@/components/project/Floor3D";
import AssistantTablet, { type TabletView } from "./AssistantTablet";

/** `bye`: the tablet handed back, Mariam takes it and says goodbye (GOODBYE_CLIP). */
type Scene = "door" | "intro" | "tablet" | "bye";
/** What the tablet shows: the projects, a block's hologram and its open floor, or a finished project's film. */
type Tab = { view: TabletView; block: string; floor: number | null; film: string | null; open?: { floor: number; n: number } };
type Message = { from: "mariam" | "you"; text?: Line; units?: string[]; suggest?: SuggestionId[] };
type Pick = { block: string; floor: number; unit?: string };

const RECORDED = new Set<string>(RECORDED_ANSWERS);

/** Mariam's frame beside a model fading back to her place in the still (ms), mirroring `.room__walk--fade` in globals.css. */
const WALK_FADE_MS = 400;
/** A floor opened: the tablet is lowered this long after the click, once the floor has begun to rise out of it (ms). */
const LOWER_MS = HOLO_HANDOFF * 1000 + 300;
/** How far the view pushes in on a project's model: pointed at on the tablet, or picked. */
const PUSH_POINTED = 0.4;
/** Mariam's pause before she says how many flats are free on the floor chosen (ms). */
const POINT_MS = 1000;
/** What Mariam says about a floor: how many of its flats are free. */
const freeOn = (block: string, floor: number) => {
  const flats = unitsOn(block, floor);
  return freeLine(floor, flats.filter((u) => u.status === "available").length, flats.length);
};

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const prefersReducedMotion = () => window.matchMedia(REDUCED_MOTION).matches;
const subscribeReducedMotion = (change: () => void) => {
  const q = window.matchMedia(REDUCED_MOTION);
  q.addEventListener("change", change);
  return () => q.removeEventListener("change", change);
};

/**
 * The assistant's showroom, self-contained: walk in while Mariam greets you, she hands you a tablet
 * without stopping (one take), and from then on you stand in the room with it (AssistantRoom): the
 * models and Mariam stay in view around it, a project picked comes towards the visitor as if on
 * rails, and she walks over to it (WALKS); the visit runs on the tablet: the projects, the
 * Varketili block as a hologram, a finished project's film, and the conversation with Mariam
 * beside them. A floor opened on the hologram rises out of the tablet and stands in the room
 * beside Mariam, to be turned any way round, while the tablet is lowered. A flat opens in a drawer. Buttons, cards and chat answers all go through `perform`, so they play the
 * same way. The language is the path's (/assistant/ Georgian, /en/assistant/ English); switching
 * rewrites the address without leaving the room. The chat answers through `engine`: the
 * templates today, an AI later (see data/chat.ts).
 */
export default function AssistantExperience({ engine = templateEngine }: { engine?: ChatEngine }) {
  const pathname = usePathname();
  const lang: Lang = langOf(pathname);
  const setLang = (l: Lang) => {
    if (l !== lang) window.history.replaceState(null, "", withBase(localize(pathname, l)));
  };
  const [offer, setOffer] = useState<ChatAct | undefined>(undefined);
  const [filmKey, setFilmKey] = useState(0);
  const [scene, setScene] = useState<Scene>("door");
  const [line, setLine] = useState<Line>(LINES.greet);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState(false);
  const [withForm, setWithForm] = useState(false);
  const chatEnd = useRef<HTMLLIElement>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const [tab, setTab] = useState<Tab>({ view: "projects", block: "v7", floor: null, film: null });
  const [callSent, setCallSent] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [said, setSaid] = useState(0);
  const { phase } = useSunLight();
  const voice = useRef<HTMLAudioElement | null>(null);
  const still = useRef(false);
  const opens = useRef(0);
  const saidCount = useRef(0);
  const dock = useRef<HTMLDivElement>(null);
  // The project pointed at on the tablet, which the view turns towards.
  const [hovered, setHovered] = useState<string | null>(null);
  // The model whose project is open, which Mariam walks over to (null: her place).
  const [walkTo, setWalkTo] = useState<string | null>(null);
  // Where Mariam is in the room: beside a model (`at`) or at her place (null), the walk under way
  // (to `clip.model`, or `back` from it to her place) and a key for each walk; `gone`: she was
  // beside that model and fades back to her place without walking.
  const [walk, setWalk] = useState<Walk>({ at: null, clip: null, n: 0, gone: null });
  // A walk clip that cannot play turns her walks off for the visit (she stays at her place).
  const [walksOn, setWalksOn] = useState(true);
  const t = (l: Line) => l[lang];
  // Reduced motion skips the intro, so the door does not load its clip (and the server render assumes it).
  const reduced = useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, () => true);

  useEffect(() => {
    still.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  const say = useCallback((text: Line, form = text === LINES.visit) => {
    setLine(text);
    setWithForm(form);
    saidCount.current += 1;
    setSaid((n) => n + 1);
    setMessages((m) => [...m, { from: "mariam", text }]);
  }, []);
  /** Mariam saying `text` aloud only (the tablet already shows it in words). */
  const speak = useCallback((text: Line) => {
    setLine(text);
    saidCount.current += 1;
    setSaid((n) => n + 1);
  }, []);

  // Mariam's voice: each line plays its recording once, in the chosen language; lines not yet
  // recorded stay silent and the words on the tablet carry them. Nothing plays before the visitor
  // walks in; the greeting starts with the walk-in and runs on through the hand-over.
  const quiet = scene === "door";
  useEffect(() => {
    const a = voice.current;
    if (!a) return;
    a.pause();
    // A scripted line by its name, a chat answer by its words (only Georgian answers are recorded).
    const id = lineId(line);
    const answerKey = lang === "ka" ? textVoiceId(line.ka) : "";
    const key = id ? `${id}-${lang}` : answerKey;
    const recorded = id ? key in VOICE : RECORDED.has(answerKey);
    // Pausing fires the element's "pause" event, which clears the speaking marker.
    if (!soundOn || quiet || !key || !recorded) return;
    a.src = withBase(`/assistant/voice/${key}.mp3`);
    // The click that opened the voice primed it muted; the greeting that follows is heard.
    a.muted = false;
    a.play().catch(() => setSpeaking(false));
    // `line` is read here but `said` decides when a line is spoken (the same line can be said twice).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [said, lang, soundOn, quiet]);
  useEffect(() => () => voice.current?.pause(), []);

  const toggleSound = () => {
    setSoundOn((on) => {
      try {
        localStorage.setItem("seu-voice", on ? "off" : "on");
      } catch {}
      return !on;
    });
  };

  /** Run `next` once Mariam has finished the line she is saying, or after `fallback` ms if she is silent. */
  const afterSpeech = useCallback((next: () => void, fallback: number) => {
    window.setTimeout(() => {
      const a = voice.current;
      if (a && !a.paused && !a.ended) {
        const done = () => {
          a.removeEventListener("ended", done);
          a.removeEventListener("pause", done);
          window.setTimeout(next, 400);
        };
        a.addEventListener("ended", done);
        a.addEventListener("pause", done);
      } else window.setTimeout(next, Math.max(0, fallback - 150));
    }, 150);
  }, []);

  /** Say `text` once Mariam has finished her current line, unless something else was said meanwhile. */
  const sayNext = useCallback(
    (text: Line) => {
      const n = saidCount.current;
      afterSpeech(() => saidCount.current === n && say(text), 0);
    },
    [afterSpeech, say],
  );

  const varketili = MODELS.find((m) => m.id === "varketili")!;

  /*
   * Mariam walks over to the model of the open project and stays beside it, also while the
   * visitor looks through the projects again; another project picked, she turns and walks on to
   * its model (through her place: back, then on). Each walk plays to its end: a project picked
   * meanwhile waits for it (nothing on the tablet waits for her). Only by
   * day (her clips are daylight takes, not regraded for the evening or night still) and not with
   * reduced motion; otherwise, or once dusk falls while she stands beside a model, she is simply
   * at her place (fading back to it).
   */
  const canWalk = walksOn && phase === "day" && !reduced && scene === "tablet";
  const target = canWalk && walkTo && WALKS[walkTo] ? walkTo : null;
  if (!walk.clip && walk.at !== target) {
    if (!canWalk) setWalk((w) => ({ ...w, at: null, gone: w.at }));
    else if (walk.at) setWalk((w) => ({ ...w, clip: { model: w.at!, back: true }, n: w.n + 1 }));
    else if (target) setWalk((w) => ({ ...w, clip: { model: target, back: false }, n: w.n + 1, gone: null }));
  }
  const walked = useCallback(() => setWalk((w) => (w.clip ? { ...w, at: w.clip.back ? null : w.clip.model, clip: null } : w)), []);
  const cantWalk = useCallback(() => {
    setWalksOn(false);
    setWalk((w) => ({ ...w, at: null, clip: null, gone: null }));
  }, []);
  const faded = useCallback(() => setWalk((w) => ({ ...w, gone: null })), []);

  /*
   * Mariam moving where she stands (MARIAM_TALK, MARIAM_MOVES): at her place or beside Varketili's
   * model, not while she walks and not with reduced motion. By dusk or night she only stands at her
   * place, and her takes there come in that light (MARIAM_LIT). She talks while her voice plays; a
   * gesture (the projects asked for, a visit, a block picked) plays once and goes before the talk.
   */
  const stand =
    walksOn && !reduced && scene === "tablet" && !walk.clip && !walk.gone ? (canWalk ? (walk.at ?? "rest") : "rest") : null;
  const standAt = useRef(stand);
  const lightAt = useRef(phase);
  useEffect(() => {
    standAt.current = stand;
    lightAt.current = phase;
  }, [stand, phase]);
  const [move, setMove] = useState<{ clip: string; at: string; n: number } | null>(null);
  const moves = useRef(0);
  const gesture = useCallback((kind: MariamMove) => {
    const m = MARIAM_MOVES[kind];
    if (standAt.current === m.at && litClip(m.clip, lightAt.current)) setMove({ clip: m.clip, at: m.at, n: ++moves.current });
  }, []);
  const moved = useCallback(() => setMove(null), []);

  /** A project from its card or the chat: Varketili's block as a hologram, a finished one's film. */
  const goToModel = useCallback(
    (m: Model) => {
      setPick(null);
      setHovered(null);
      setWalkTo(m.id);
      if (m.project === "varketili") {
        setTab((x) => ({ ...x, view: "block", floor: null, open: undefined }));
        say(LINES.varketili);
      } else {
        setTab((x) => ({ ...x, view: "film", film: m.id, floor: null, open: undefined }));
        setFilmKey((k) => k + 1);
        say(LINES.done);
      }
    },
    [say, setHovered],
  );

  const toProjects = useCallback(() => {
    setOffer(undefined);
    setPick(null);
    setHovered(null);
    setTab((x) => ({ ...x, view: "projects", floor: null, open: undefined }));
    say(LINES.showroom);
    gesture("present");
  }, [say, setHovered, gesture]);

  /*
   * Choosing a floor: a second after the visitor points at one on the hologram, Mariam says how
   * many of its flats are free (aloud; the hologram shows it in words). Once a floor opens she says
   * it in the chat too, a second after the click, unless she has just told it for that floor; then
   * she says how to open a flat.
   */
  const told = useRef<string | null>(null);
  const pointWait = useRef(0);
  const tabBlock = useRef(tab.block);
  useEffect(() => {
    tabBlock.current = tab.block;
  }, [tab.block]);
  const onPointFloor = useCallback(
    (floor: number | null) => {
      window.clearTimeout(pointWait.current);
      if (floor === null) return;
      const block = tabBlock.current;
      pointWait.current = window.setTimeout(() => {
        told.current = `${block}-${floor}`;
        speak(freeOn(block, floor));
      }, POINT_MS);
    },
    [speak],
  );
  const floorOpened = (block: string, floor: number) => {
    window.clearTimeout(pointWait.current);
    if (told.current === `${block}-${floor}`) return say(LINES.floor);
    told.current = `${block}-${floor}`;
    const n = saidCount.current;
    window.setTimeout(() => saidCount.current === n && say(freeOn(block, floor)), still.current ? 0 : POINT_MS);
  };
  useEffect(() => {
    if (tab.view !== "block") window.clearTimeout(pointWait.current);
  }, [tab.view]);

  /** A floor (and maybe one of its apartments) from the chat: on the hologram, then its flat in the drawer. */
  const showFloor = (p: Pick) => {
    if (tab.view === "block") {
      setTab((x) => ({ ...x, block: p.block, floor: p.floor, open: undefined }));
      floorOpened(p.block, p.floor);
      if (p.unit) setPick(p);
      return;
    }
    // The hologram powers on first; the tablet lifts the floor out once it is up.
    setWalkTo(varketili.id);
    opens.current += 1;
    setTab((x) => ({ ...x, view: "block", block: p.block, floor: null, open: { floor: p.floor, n: opens.current } }));
    if (p.unit) window.setTimeout(() => setPick(p), still.current ? 0 : 2200 + 1700);
  };

  /*
   * Handing back the tablet (its button on the projects, or a farewell in the chat): the tablet
   * fades from the hands as the goodbye clip comes in over the room (it starts on the intro's last
   * frame), Mariam says goodbye, takes it and waves; its last frame stays with the door's "Come in",
   * which starts a new visit. Reduced motion, or a clip that cannot play: that last frame at once.
   */
  const [byeOver, setByeOver] = useState(false);
  const goodbye = (aloud: boolean) => {
    if (scene !== "tablet") return;
    setPick(null);
    setMove(null);
    if (aloud) say(BYE);
    else speak(BYE);
    setByeOver(still.current);
    setScene("bye");
  };
  const byeEnd = useCallback(() => setByeOver(true), []);
  // One entry point for replies, cards and chat answers (and, later, an AI's tool calls).
  const perform = (a: ChatAct) => {
    if (a.type === "floor") return showFloor({ block: a.block, floor: a.floor });
    if (a.type === "unit") {
      const u = unitById(a.id);
      return u && showFloor({ block: u.block, floor: u.floor, unit: u.id });
    }
    if (a.to === "projects") toProjects();
    else if (a.to === "buy") {
      say(LINES.buy);
      afterSpeech(() => goToModel(varketili), still.current ? 0 : 2200);
    } else if (a.to === "visit") {
      say(LINES.visit);
      gesture("visit");
    } else if (a.to === "bye") goodbye(false);
    else goToModel(MODELS.find((m) => m.id === a.to) ?? varketili);
  };
  const act = (reply: Reply["id"]) => {
    const r = REPLIES.find((x) => x.id === reply);
    if (r) setMessages((m) => [...m, { from: "you", text: r.label }]);
    perform({ type: "scene", to: reply });
  };

  /** Mariam's answer: her words in the chat (spoken when recorded), then what it shows. */
  const answer = (r: ChatReply) => {
    setOffer(r.offer);
    if (r.text && !r.act) say(r.text, !!r.form);
    if (r.form) gesture("visit");
    else if (r.text) setMessages((m) => [...m, { from: "mariam", text: r.text }]);
    if (r.units?.length || r.suggest?.length) setMessages((m) => [...m, { from: "mariam", units: r.units, suggest: r.suggest }]);
    if (r.act) perform(r.act);
  };

  // A question, typed or from a chip: Mariam answers in the language it was asked in, after a short pause.
  const askText = async (q: string) => {
    if (!q || typing) return;
    setMessages((m) => [...m, { from: "you", text: { ka: q, en: q } }]);
    const asked = questionLang(q);
    const replyLang = asked ?? lang;
    if (replyLang !== lang) setLang(replyLang);
    setTyping(true);
    let r: ChatReply;
    try {
      r = await engine.reply(q, { lang: replyLang, offer });
    } catch {
      r = CANT_ANSWER;
    }
    window.setTimeout(
      () => {
        setTyping(false);
        answer(r);
      },
      still.current ? 0 : 700,
    );
  };
  const ask = (e: React.FormEvent) => {
    e.preventDefault();
    const q = draft.trim();
    setDraft("");
    askText(q);
  };

  // The newest message stays in view (inside the conversation only, the page does not move).
  useEffect(() => {
    const end = chatEnd.current;
    const list = end?.parentElement;
    if (!end || !list) return;
    list.scrollTo({ top: list.scrollHeight, behavior: still.current ? "auto" : "smooth" });
  }, [messages, typing, withForm]);

  // The intro ends on the tablet in the visitor's hands: it dissolves into the room (the same frame
  // inside the wide still, which then dips to the tablet) while the live tablet rises into place,
  // so the two read as one shot. Mariam's next line waits for her greeting to finish.
  const [clipOut, setClipOut] = useState(false);
  // The live tablet came in from the clip (its rise waits for the clip's own tablet to fade).
  const [handoff, setHandoff] = useState(false);
  const takeTablet = useCallback(
    (fromClip: boolean) => {
      setScene("tablet");
      sayNext(LINES.tablet);
      if (!fromClip) return;
      setHandoff(true);
      setClipOut(true);
      window.setTimeout(() => setClipOut(false), 900);
    },
    [sayNext],
  );
  const enter = () => {
    // Browsers allow sound only after a click: this click opens Mariam's audio for the visit.
    if (!voice.current) {
      try {
        if (localStorage.getItem("seu-voice") === "off") setSoundOn(false);
      } catch {}
      const a = new Audio();
      a.preload = "auto";
      a.addEventListener("playing", () => setSpeaking(true));
      a.addEventListener("pause", () => setSpeaking(false));
      a.addEventListener("ended", () => setSpeaking(false));
      a.muted = true;
      a.src = withBase("/assistant/voice/greet-ka.mp3");
      a.play()
        .then(() => a.pause())
        .catch(() => {})
        .finally(() => (a.muted = false));
      voice.current = a;
    }
    setMessages([{ from: "mariam", text: LINES.greet }]);
    setLine(LINES.greet);
    saidCount.current += 1;
    setSaid((n) => n + 1);
    if (still.current || !INTRO_CLIP) takeTablet(false);
    else setScene("intro");
  };

  /** A new visit after the goodbye: everything as it was at the door. */
  const again = () => {
    setByeOver(false);
    setHandoff(false);
    setOffer(undefined);
    setHovered(null);
    setWalkTo(null);
    setWalk((w) => ({ at: null, clip: null, n: w.n + 1, gone: null }));
    setTab({ view: "projects", block: "v7", floor: null, film: null });
    setCallSent(false);
    setWithForm(false);
    enter();
  };

  // On the tablet, Escape steps back: from a floor to the block, from a block or a film to the projects.
  const pickOpen = pick !== null;
  useEffect(() => {
    if (scene !== "tablet") return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || pickOpen) return;
      if (tab.view === "block" && tab.floor !== null) setTab((x) => ({ ...x, floor: null, open: undefined }));
      else if (tab.view !== "projects") toProjects();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [scene, tab.view, tab.floor, pickOpen, toProjects]);

  const fromIntro = useCallback(() => takeTablet(true), [takeTablet]);
  const skipIntro = useCallback(() => takeTablet(false), [takeTablet]);
  // On a phone the intro's crop follows Mariam (AssistantRoom's introCropX); wider screens show it whole enough.
  const introCrop = useCallback((time: number) => (window.innerWidth < 768 ? introCropX(time, window.innerWidth, window.innerHeight) : null), []);
  // The goodbye on a phone keeps the crop the intro ended on (Mariam in the middle of the band).
  const byeCrop = useCallback(() => (window.innerWidth < 768 ? introCropX(Infinity, window.innerWidth, window.innerHeight) : null), []);
  const onTabBlock = useCallback(
    (block: string) => {
      setTab((x) => ({ ...x, block, floor: null, open: undefined }));
      gesture("point");
    },
    [gesture],
  );
  const onTabFloor = (floor: number | null) => {
    setTab((x) => ({ ...x, floor, open: undefined }));
    if (floor !== null) floorOpened(tab.block, floor);
  };
  const onTabUnit = useCallback((u: { id: string; block: string; floor: number }) => setPick({ block: u.block, floor: u.floor, unit: u.id }), []);
  const onReplay = useCallback(() => setFilmKey((k) => k + 1), []);
  const closeDrawer = useCallback(() => setPick(null), []);
  // The tablet in the hands trails the view as it turns (AssistantRoom).
  const sway = useCallback((x: number, y: number) => {
    const d = dock.current;
    if (d) d.style.transform = x || y ? `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)` : "";
  }, []);
  const film = MODELS.find((m) => m.id === tab.film) ?? null;
  // The view turns to the model pointed at on the tablet, or to the open project's, and pushes in
  // on it (part of the way for one only pointed at).
  const lookId = hovered ?? (tab.view === "block" ? "varketili" : tab.view === "film" ? tab.film : null);
  const lookAt = MODELS.find((m) => m.id === lookId);
  const look = lookAt ? { x: lookAt.at.x / 100, y: lookAt.at.y / 100 } : null;
  const push = !lookAt ? 0 : hovered ? PUSH_POINTED : 1;
  // A floor out in the room: the tablet is lowered once it has begun to rise (the room frames
  // Mariam beside it), and raised again as soon as it goes back.
  const floorOut = scene === "tablet" && tab.view === "block" && tab.floor !== null;
  const [lowered, setLowered] = useState(false);
  const [wasOut, setWasOut] = useState(floorOut);
  if (wasOut !== floorOut) {
    setWasOut(floorOut);
    if (!floorOut) setLowered(false);
  }
  useEffect(() => {
    if (!floorOut) return;
    const id = window.setTimeout(() => setLowered(true), still.current ? 0 : LOWER_MS);
    return () => window.clearTimeout(id);
  }, [floorOut]);
  const low = floorOut && lowered;
  // Where the open floor stands in the room.
  const [floorStage, setFloorStage] = useState<HTMLDivElement | null>(null);
  // While Mariam walks over to a model, or back to her place on her way to another one, the view
  // stays on that model (keeping her in frame); it keeps her face in frame at her place or beside
  // the model she walks to or stands by.
  const walkingTo = walk.clip && !walk.clip.back ? walk.clip.model : null;
  const holdAt = MODELS.find((m) => m.id === (walkingTo ?? (walk.clip?.back ? target : null)));
  const spot = WALKS[walkingTo ?? (walk.clip ? "" : (walk.at ?? ""))]?.at;
  const mariam = useMemo(() => ({ x: (spot?.x ?? MARIAM_X) / 100, y: (spot?.y ?? MARIAM_Y) / 100 }), [spot]);

  // A visit is booked right here: Mariam takes the number, nothing leaves the showroom.
  const callForm = () =>
    callSent ? (
      <p role="status" className="rounded-[16px] bg-white/10 px-4 py-3 text-[14px] font-semibold text-white">
        {t(UI.thanks)}
      </p>
    ) : (
      <form
        className="grid grid-cols-1 items-end gap-3 rounded-[16px] bg-white/10 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          setCallSent(true);
        }}
      >
        <label className="block">
          <span className="field-label text-white/85">{t(UI.name)}</span>
          <input name="name" autoComplete="name" className="field" />
        </label>
        <label className="block">
          <span className="field-label text-white/85">
            {t(UI.phone)}
            <span aria-hidden> *</span>
          </span>
          <input name="phone" type="tel" required autoComplete="tel" className="field" />
        </label>
        <button type="submit" className="btn btn-primary">
          <Icon name="phone" size={16} /> {t(UI.call)}
        </button>
      </form>
    );

  // Mariam's side of the tablet: who is speaking, the conversation so far, the quick replies and a free question.
  const dialogue = (
    <>
      <div className="flex items-center gap-3 px-3 pt-3 sm:px-4 sm:pt-4">
        <img src={withBase("/media/assistant-loop.jpg")} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-white/30 sm:h-11 sm:w-11" />
        <p className="label flex items-center gap-2 text-[12px] uppercase tracking-[0.16em] text-white/80">
          {t(ASSISTANT_NAME)}
          <span className="speaking" data-on={speaking || undefined} aria-hidden>
            <span />
            <span />
            <span />
          </span>
        </p>
      </div>
      <ol role="log" tabIndex={0} aria-label={t(UI.chat)} className="mt-2 min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3 pb-2 outline-none focus-visible:outline-2 focus-visible:outline-white sm:space-y-3 sm:px-4" data-lenis-prevent>
        {messages.map((m, i) =>
          m.text ? (
            <li key={i} className={`max-w-[88%] rounded-[16px] px-3.5 py-2.5 text-[13px] leading-relaxed sm:text-[14px] ${m.from === "you" ? "ml-auto bg-seu-accent text-white" : "bg-white/10 text-white"}`}>
              {t(m.text)}
            </li>
          ) : (
            <li key={i} className="space-y-2">
              {m.units?.map((id) => {
                const u = unitById(id);
                if (!u) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => perform({ type: "unit", id })}
                    className="block w-full rounded-[16px] border border-white/15 bg-white/5 px-3.5 py-2.5 text-left text-[13px] transition hover:border-white/40 hover:bg-white/10"
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="title-m text-[17px]">
                        {t(UI.apartment)} {u.number}
                      </span>
                      <span className="text-white/75">
                        {t(UI.block)} {u.block.slice(1)} · {t(UI.floor)} {u.floor}
                      </span>
                    </span>
                    <span className="mt-1 block text-white/85">
                      {u.bedrooms === 0 ? t(UI.studio) : `${u.bedrooms} ${t(UI.bedrooms).toLowerCase()}`} · {u.totalArea} {lang === "ka" ? "მ²" : "m²"} · {u.views.map((v) => t(VIEW[v])).join(", ")}
                    </span>
                  </button>
                );
              })}
              {i === messages.length - 1 && m.suggest && (
                <span className="flex flex-wrap gap-2 pt-1">
                  {m.suggest.map((s) => (
                    <button key={s} type="button" onClick={() => askText(t(SUGGESTIONS[s]))} className="chip ctl-sm rounded-full border-white/40 px-3 text-[12px] text-white">
                      {t(SUGGESTIONS[s])}
                    </button>
                  ))}
                </span>
              )}
            </li>
          ),
        )}
        {typing && (
          <li className="w-fit rounded-[16px] bg-white/10 px-3.5 py-2.5 text-[13px] text-white/80">
            <span className="speaking mr-2" data-on aria-hidden>
              <span />
              <span />
              <span />
            </span>
            {t(UI.typing)}
          </li>
        )}
        {withForm && !typing && <li>{callForm()}</li>}
        <li ref={chatEnd} aria-hidden className="h-px" />
      </ol>
      <div className="border-t border-white/10 px-3 pb-3 pt-2 sm:px-4 sm:pb-4">
        <div className="tablet__replies -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 md:flex-wrap md:overflow-visible" data-lenis-prevent>
          {REPLIES.map((r) => (
            <button key={r.id} type="button" onClick={() => act(r.id)} className="chip ctl-sm shrink-0 rounded-full border-white/40 px-3 text-[12px] text-white">
              {t(r.label)}
            </button>
          ))}
        </div>
        <form onSubmit={ask} className="mt-2 flex gap-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t(UI.chatPlaceholder)}
            aria-label={t(UI.chat)}
            enterKeyHint="send"
            maxLength={300}
            className="field ctl-sm min-w-0 flex-1"
          />
          <button type="submit" disabled={!draft.trim() || typing} aria-label={t(UI.chatSend)} className="btn btn-primary btn-sm w-10 shrink-0 px-0 disabled:opacity-50">
            <Icon name="arrow" size={16} />
          </button>
        </form>
      </div>
    </>
  );

  return (
    <main lang={lang} data-low={low || undefined} className="showroom tone-dark fixed inset-0 overflow-clip bg-seu-ink text-white">
      {/* Door: the first frame of the intro (framed as the clip, so the clip starts on it). */}
      {(scene === "door" || scene === "intro") && (
        <div className="absolute inset-0">
          <img src={withBase("/assistant/door.jpg")} alt="" className="h-full w-full object-cover max-md:object-[42%_50%]" />
          {scene === "door" && <div className="absolute inset-0 bg-gradient-to-t from-seu-ink/80 via-seu-ink/10 to-seu-ink/40" />}
        </div>
      )}
      {/* Her greeting while she speaks it, for anyone without sound. */}
      {scene === "intro" && (
        <p className="sr-only" aria-live="polite">
          {t(LINES.greet)}
        </p>
      )}

      {/* First person with the tablet: the wide showroom around it (Mariam and the models), in its
          day, evening or night light by the site clock, and Mariam walking over to the model of the
          open project and back (her clips over her place in the still). */}
      {(scene === "tablet" || (scene === "bye" && !byeOver)) && (
        <AssistantRoom phase={phase} look={look} push={push} hold={holdAt ? holdAt.at.x / 100 : null} low={low} mariam={mariam} beside={!!walk.at && walk.at === lookId && !walk.clip} intro={clipOut} onSway={sway}>
          <MariamWalk walk={walk} onWalked={walked} onFail={cantWalk} onFaded={faded} />
          <MariamMoves at={stand} phase={phase} move={move} talk={speaking} onMoved={moved} />
        </AssistantRoom>
      )}
      {/* The intro in one take: the walk-in, Mariam's greeting and the hand-over; its last frame
          dissolves into the room. Eased into the evening or night grade as she walks up. It loads
          while the door is showing; if it cannot play through smoothly it gives way to the tablet,
          as Skip does (her greeting goes on). On a phone its crop follows her. */}
      {INTRO_CLIP && (scene === "intro" || (scene === "door" && !reduced) || (scene === "tablet" && clipOut)) && (
        <div className={`absolute inset-0 ${scene === "door" ? "invisible" : scene === "tablet" ? "clip-out" : ""}`}>
          <Clip
            name={INTRO_CLIP}
            play={scene !== "door"}
            smooth
            onEnd={fromIntro}
            onFail={skipIntro}
            crop={introCrop}
            className={`sun-img max-md:object-[42%_50%] ${scene === "door" ? "" : "intro-grade"}`}
          />
          {scene !== "door" && <span className="sun-tint intro-grade" aria-hidden />}
        </div>
      )}
      {/* Handing back the tablet: the goodbye clip comes in over the room as the live tablet fades
          from the hands (the clip starts on the intro's last frame, the tablet held out), graded
          like the intro by the site clock; its last frame stays under the door's "Come in". */}
      {scene === "bye" && (
        <div className="bye-in absolute inset-0">
          <img src={withBase(`/assistant/${GOODBYE_CLIP}-last.jpg`)} alt="" className="sun-img bye-grade absolute inset-0 h-full w-full object-cover max-md:object-[42%_50%]" />
          {!reduced && <Clip name={GOODBYE_CLIP} onEnd={byeEnd} crop={byeCrop} className="sun-img bye-grade max-md:object-[42%_50%]" />}
          <span className="sun-tint bye-grade" aria-hidden />
          {byeOver && <div className="absolute inset-0 bg-gradient-to-t from-seu-ink/80 via-seu-ink/10 to-seu-ink/40" />}
        </div>
      )}
      {(scene === "tablet" || (scene === "bye" && !byeOver)) && (
        <div ref={dock} data-handoff={handoff || undefined} data-bye={scene === "bye" || undefined} inert={scene === "bye"} className="tablet-dock absolute inset-x-0 flex justify-center md:inset-0 md:items-end md:px-4 md:pb-5">
          <AssistantTablet
            lang={lang}
            view={tab.view}
            block={tab.block}
            floor={tab.floor}
            film={film}
            filmKey={filmKey}
            open={tab.open}
            dialogue={dialogue}
            onProjects={toProjects}
            onProject={goToModel}
            onBlock={onTabBlock}
            onFloor={onTabFloor}
            onPointFloor={onPointFloor}
            onUnit={onTabUnit}
            onReplay={onReplay}
            onLook={setHovered}
            onReturn={() => goodbye(true)}
            stage={floorStage}
          />
        </div>
      )}
      {/* An open floor, out in the room beside Mariam, above the lowered tablet. */}
      {(scene === "tablet" || (scene === "bye" && !byeOver)) && <div ref={setFloorStage} className="room-floor" />}

      {/* Top bar: back to the gate, logo, voice, language. */}
      <header className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 p-4 md:p-8">
        <Link href={localize("/", lang)} className="btn btn-glass btn-sm [--ctl-h:54px]">
          <Icon name="arrow" size={16} className="rotate-180" /> {t(UI.back)}
        </Link>
        <span className="pointer-events-none hidden items-center gap-2.5 sm:flex" aria-hidden>
          <LogoMark className="h-8 w-auto overflow-visible" />
          <span className="label text-[12px] tracking-[0.3em]">SEU</span>
        </span>
        <div className="flex items-center gap-2">
          <button type="button" aria-pressed={soundOn} aria-label={t(UI.sound)} title={t(UI.sound)} onClick={toggleSound} className="btn btn-glass btn-icon [--ctl-h:54px]">
            <Icon name={soundOn ? "volume" : "mute"} size={18} />
          </button>
          <div className="segmented border-white/40 bg-seu-ink/50 backdrop-blur [--ctl-h:54px]" role="group" aria-label={lang === "ka" ? "ენა" : "Language"}>
            {(["ka", "en"] as const).map((l) => (
              <button key={l} type="button" lang={l} aria-pressed={lang === l} onClick={() => setLang(l)} className={`min-w-[52px] text-[13px] ${lang === l ? "" : "text-white"}`}>
                {l === "ka" ? "ქარ" : "EN"}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Door: one call to action (after the goodbye too, for a new visit). */}
      {(scene === "door" || (scene === "bye" && byeOver)) && (
        <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col items-center p-8 pb-14 text-center">
          <p className="eyebrow text-white">SEU Development · {t(ASSISTANT_NAME)}</p>
          <button type="button" onClick={scene === "door" ? enter : again} className="btn btn-primary btn-lg mt-6" autoFocus>
            {t(UI.enter)} <Icon name="arrow" size={18} />
          </button>
        </div>
      )}

      {scene === "intro" && (
        <button type="button" onClick={() => takeTablet(false)} className="btn btn-glass btn-sm absolute right-4 top-20 z-20 md:right-8 md:top-28">
          {t(UI.skip)}
        </button>
      )}

      <AssistantFloorDrawer pick={pick} lang={lang} onClose={closeDrawer} />
    </main>
  );
}

type Walk = { at: string | null; clip: { model: string; back: boolean } | null; n: number; gone: string | null };

/**
 * Mariam in the room, over her place in the still (CLIP_FRAME, edges feathered into it): her walk
 * clip while she walks (`to` from her place to a model, `back` from it), and the walk's last frame
 * while she stands beside the model. The clips start on the frame under them (the still at her
 * place, or the frame she stands in) and end on the next one, so each change is a cut nobody
 * sees: no fades. The frame beside the model loads with the walk there, is laid under it once it
 * plays, and stays under the walk back until that ends. `gone`: she was beside that model and fades back to her place (dusk fell,
 * or a clip failed). A clip that cannot play (missing, blocked, stalled) ends the walks (`onFail`).
 */
function MariamWalk({ walk, onWalked, onFail, onFaded }: { walk: Walk; onWalked: () => void; onFail: () => void; onFaded: () => void }) {
  const { at, clip, gone } = walk;
  // The walk (by its key) that has started playing.
  const [playing, setPlaying] = useState(-1);
  const started = useCallback(() => setPlaying(walk.n), [walk.n]);
  const stayAt = at ?? (clip && !clip.back ? clip.model : null);
  const stay = stayAt ? WALKS[stayAt] : undefined;
  const fading = gone ? WALKS[gone] : undefined;
  const box = { left: `${CLIP_FRAME.left}%`, top: `${CLIP_FRAME.top}%`, width: `${CLIP_FRAME.width}%`, height: `${CLIP_FRAME.height}%` };
  const name = clip ? WALKS[clip.model]?.[clip.back ? "back" : "to"] : undefined;
  return (
    <>
      {fading && !stay && <WalkGone key={`gone-${gone}`} src={`/assistant/${fading.to}-end.jpg`} style={box} onDone={onFaded} />}
      {stay && (
        <div className="room__walk" data-on={at || playing === walk.n || undefined} style={box}>
          <img src={withBase(`/assistant/${stay.to}-end.jpg`)} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
        </div>
      )}
      {name && (
        <div key={walk.n} className="room__walk" data-on style={box}>
          <Clip name={name} onStart={started} onEnd={onWalked} onFail={onFail} />
        </div>
      )}
    </>
  );
}

/**
 * Mariam moving where she stands (`at`: her place, `rest`, or beside a model; null while she
 * walks or with reduced motion): a gesture (`move`) once, or else her talk loop while `talk` (her
 * voice is playing), in the light of `phase` (litClip). Each take starts and ends on the frame
 * under it. When her voice stops, the loop plays out if it is nearly over, otherwise it fades back
 * into that frame.
 */
function MariamMoves({
  at,
  phase,
  move,
  talk,
  onMoved,
}: {
  at: string | null;
  phase: "day" | "dusk" | "night";
  move: { clip: string; at: string; n: number } | null;
  talk: boolean;
  onMoved: () => void;
}) {
  const talkClip = at ? litClip(MARIAM_TALK[at], phase) : undefined;
  // The talk loop on stage (it stays to play out or fade after her voice stops).
  const [talking, setTalking] = useState<string | null>(null);
  const gest = move && move.at === at ? move : null;
  if (talk && talkClip && !gest && talking !== talkClip) setTalking(talkClip);
  if (talking && (gest || !at || talking !== talkClip)) setTalking(null);
  const box = { left: `${CLIP_FRAME.left}%`, top: `${CLIP_FRAME.top}%`, width: `${CLIP_FRAME.width}%`, height: `${CLIP_FRAME.height}%` };
  const done = useCallback(() => setTalking(null), []);
  const gestClip = gest ? litClip(gest.clip, phase) : undefined;
  if (gest && gestClip) return <Moment key={`move-${gest.n}-${phase}`} name={gestClip} on loop={false} style={box} onEnd={onMoved} />;
  if (talking) return <Moment key={`talk-${talking}`} name={talking} on={talk} loop style={box} onEnd={done} />;
  return null;
}

/** How near its end a talk loop plays out rather than fade when her voice stops (s). */
const TALK_TAIL_S = 1.2;

/**
 * One take of Mariam over the frame under it: shown once it plays (it starts on that frame), off
 * at its end (a cut nobody sees). `loop`: it repeats while `on`; `on` turned off, it plays out its
 * last TALK_TAIL_S or fades back into that frame (WALK_FADE_MS). A take that cannot play, or does not start within STALL_MS, just ends.
 */
function Moment({ name, on, loop, style, onEnd }: { name: string; on: boolean; loop: boolean; style: React.CSSProperties; onEnd: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const end = useRef(onEnd);
  const playing = useRef(false);
  useEffect(() => {
    end.current = onEnd;
  }, [onEnd]);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.play().catch(() => end.current());
    const id = window.setTimeout(() => !playing.current && end.current(), STALL_MS);
    return () => window.clearTimeout(id);
  }, []);
  useEffect(() => {
    const v = ref.current;
    const w = wrap.current;
    if (!v || !w) return;
    v.loop = loop && on;
    if (on || !loop) {
      w.style.transition = "";
      if (playing.current) w.setAttribute("data-on", "");
      return;
    }
    if (!playing.current) return end.current();
    if (v.duration - v.currentTime <= TALK_TAIL_S) return;
    w.style.transition = `opacity ${WALK_FADE_MS}ms ease`;
    w.removeAttribute("data-on");
    const id = window.setTimeout(() => end.current(), WALK_FADE_MS);
    return () => window.clearTimeout(id);
  }, [on, loop]);
  const shown = () => {
    playing.current = true;
    wrap.current?.setAttribute("data-on", "");
  };
  return (
    <div ref={wrap} className="room__walk" style={style}>
      <video ref={ref} muted playsInline preload="auto" onPlaying={shown} onEnded={() => end.current()} onError={() => end.current()} aria-hidden className="absolute inset-0 h-full w-full object-cover">
        <source src={withBase(`/assistant/${name}.webm`)} type="video/webm" />
        <source src={withBase(`/assistant/${name}.mp4`)} type="video/mp4" onError={() => end.current()} />
      </video>
    </div>
  );
}

/** Mariam's frame beside a model, fading out over her place in the still; taken off once faded. */
function WalkGone({ src, style, onDone }: { src: string; style: React.CSSProperties; onDone: () => void }) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const raf = requestAnimationFrame(() => setOn(false));
    const id = window.setTimeout(onDone, WALK_FADE_MS + 250);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(id);
    };
  }, [onDone]);
  return (
    <div className="room__walk room__walk--fade" data-on={on || undefined} style={style}>
      <img src={withBase(src)} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
    </div>
  );
}

/**
 * A one-off clip (the intro, Mariam walking to a model and back). It never holds the visit on a still
 * frame: missing, blocked, or stalled (no progress for STALL_MS while the page is in view) it ends
 * at once (`onFail`, or `onEnd` when there is none). A page opened in the background waits; the
 * clip resumes when the page is shown. `onStart` fires once it is playing; `lead` ends it that many
 * ms before its last frame.
 * - `play`: false only loads it (the intro buffers while the door is showing), true plays it.
 * - `smooth`: it must play through without holding at all, or not at all: if it cannot play
 *   through within READY_MS of starting, or stalls for STALL_TOTAL_MS in all, it fails; and once
 *   it has moved, it fails as soon as it runs out of data (`waiting` with no progress for
 *   WAIT_MS) or holds a frame for HOLD_MS, so a slow line never shows a frozen frame for long.
 * - `crop`: its horizontal object-position (0..1) by clip time, or null for the stylesheet's.
 */
const STALL_MS = 2500;
const READY_MS = 3000;
const STALL_TOTAL_MS = 2500;
const WAIT_MS = 200;
const HOLD_MS = 300;

function Clip({
  name,
  onEnd,
  onStart,
  onFail,
  lead = 0,
  play = true,
  smooth = false,
  crop,
  className = "",
}: {
  name: string;
  onEnd: () => void;
  onStart?: () => void;
  onFail?: () => void;
  lead?: number;
  play?: boolean;
  smooth?: boolean;
  crop?: (t: number) => number | null;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const done = useRef(true);
  const end = useRef(onEnd);
  const begin = useRef(onStart);
  const fail = useRef(onFail);
  const cropAt = useRef(crop);
  useEffect(() => {
    end.current = onEnd;
    begin.current = onStart;
    fail.current = onFail;
    cropAt.current = crop;
  }, [onEnd, onStart, onFail, crop]);
  // Nothing ends it before it plays (`done` stays set while it only loads).
  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    end.current();
  }, []);
  const give = useCallback(() => {
    if (done.current) return;
    done.current = true;
    (fail.current ?? end.current)();
  }, []);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const place = () => {
      const x = cropAt.current?.(v.currentTime) ?? null;
      v.style.objectPosition = x === null ? "" : `${(x * 100).toFixed(2)}% 50%`;
    };
    place();
    if (!play) return;
    done.current = false;
    let last = -1;
    let since = performance.now();
    let tick = since;
    let shown = 0;
    let stalled = 0;
    let ready = false;
    let back = -Infinity;
    const start = () => {
      since = performance.now();
      if (!document.hidden) v.play().catch(give);
    };
    const near = () => lead > 0 && v.duration > 0 && v.duration - v.currentTime <= lead / 1000 && finish();
    const playing = () => begin.current?.();
    // Smooth: out of data after it started moving, it gives way almost at once rather than hold the frame.
    let waitCheck = 0;
    const waiting = () => {
      if (!smooth || document.hidden || v.currentTime <= 0 || performance.now() - back < 1000) return;
      const at = v.currentTime;
      window.clearTimeout(waitCheck);
      waitCheck = window.setTimeout(() => !document.hidden && v.currentTime <= at + 0.01 && give(), WAIT_MS);
    };
    v.addEventListener("timeupdate", near);
    v.addEventListener("playing", playing);
    v.addEventListener("waiting", waiting);
    const watch = window.setInterval(() => {
      if (done.current) return window.clearInterval(watch);
      near();
      const now = performance.now();
      const dt = now - tick;
      tick = now;
      if (document.hidden) {
        since = now;
        back = now;
        return;
      }
      shown += dt;
      if (v.currentTime > last + 0.01) {
        last = v.currentTime;
        since = now;
      } else {
        stalled += dt;
        if (now - since > STALL_MS) return give();
        // A frame held after it started moving (in case no `waiting` came); a page just shown
        // again gets a moment to resume first.
        if (smooth && v.currentTime > 0 && now - since > HOLD_MS && now - back > 1000) return give();
      }
      if (v.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA) ready = true;
      if (smooth && (stalled > STALL_TOTAL_MS || (!ready && shown > READY_MS))) give();
    }, 250);
    // On a phone the crop follows the clip frame by frame.
    let raf = 0;
    const follow = () => {
      place();
      raf = done.current ? 0 : requestAnimationFrame(follow);
    };
    if (cropAt.current) raf = requestAnimationFrame(follow);
    const onShow = () => !document.hidden && !done.current && v.paused && start();
    document.addEventListener("visibilitychange", onShow);
    start();
    return () => {
      // Taken off the stage (skipped): the play() it leaves behind must not end the scene again.
      done.current = true;
      window.clearInterval(watch);
      window.clearTimeout(waitCheck);
      cancelAnimationFrame(raf);
      v.removeEventListener("timeupdate", near);
      v.removeEventListener("playing", playing);
      v.removeEventListener("waiting", waiting);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [finish, give, lead, play, smooth]);
  return (
    <video ref={ref} muted playsInline preload="auto" onEnded={finish} onError={give} aria-hidden className={`absolute inset-0 h-full w-full object-cover ${className}`}>
      <source src={withBase(`/assistant/${name}.webm`)} type="video/webm" />
      <source src={withBase(`/assistant/${name}.mp4`)} type="video/mp4" onError={give} />
    </video>
  );
}
