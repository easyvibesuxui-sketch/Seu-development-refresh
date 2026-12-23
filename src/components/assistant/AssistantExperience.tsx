"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { withBase } from "@/data/projects";
import { unitById } from "@/data/inventory";
import VOICE from "@/data/voice.json";
import RECORDED_ANSWERS from "@/data/voice-answers.json";
import { ASSISTANT_NAME, CLIP_FRAME, INTRO_CLIP, lineId, textVoiceId, LINES, MODELS, REPLIES, TURN_CLIPS, UI, VIEW, type Lang, type Line, type Model, type Reply } from "@/data/assistant";
import { CANT_ANSWER, questionLang, SUGGESTIONS, templateEngine, type ChatAct, type ChatEngine, type ChatReply, type SuggestionId } from "@/data/chat";
import { langOf, localize } from "@/lib/i18n";
import { useSunLight } from "@/lib/sunClock";
import LogoMark from "@/components/brand/LogoMark";
import Icon from "@/components/ui/Icon";
import AssistantFloorDrawer from "./AssistantFloorDrawer";
import AssistantRoom from "./AssistantRoom";
import AssistantTablet, { type TabletView } from "./AssistantTablet";

type Scene = "door" | "intro" | "tablet";
/** What the tablet shows: the projects, a block's hologram and its open floor, or a finished project's film. */
type Tab = { view: TabletView; block: string; floor: number | null; film: string | null; open?: { floor: number; n: number } };
type Message = { from: "mariam" | "you"; text?: Line; units?: string[]; suggest?: SuggestionId[] };
type Pick = { block: string; floor: number; unit?: string };

const RECORDED = new Set<string>(RECORDED_ANSWERS);

/** The cross-fade of Mariam's clips in the room over the still (ms), mirroring `.room__turn` in globals.css. */
const TURN_FADE_MS = 400;

/**
 * The assistant's showroom, self-contained: walk in while Mariam greets you, she hands you a tablet
 * without stopping (one take), and from then on you stand in the room with it (AssistantRoom): the
 * models and Mariam stay in view around it, and she presents a project when it opens (TURN_CLIPS),
 * and the visit runs on the tablet: the projects, the Varketili block as a hologram,
 * a floor's plan, a finished project's film, and the conversation with Mariam beside them. A flat
 * opens in a drawer. Buttons, cards and chat answers all go through `perform`, so they play the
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
  const turns = useRef(0);
  const saidCount = useRef(0);
  const dock = useRef<HTMLDivElement>(null);
  // The project pointed at on the tablet, which the view turns towards.
  const [hovered, setHovered] = useState<string | null>(null);
  // Mariam presenting a model in the room: which one, and a new key for each time it plays.
  const [turn, setTurn] = useState<{ model: string; n: number } | null>(null);
  const t = (l: Line) => l[lang];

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

  /**
   * Mariam turns and presents the model of the project just opened, behind the tablet, once. Only
   * by day: her clips are daylight takes and are not regraded to sit in the evening or night still.
   * Not with reduced motion, nor in a hidden page (it would play unseen); one at a time.
   */
  const present = useCallback(
    (model: string) => {
      if (!TURN_CLIPS[model] || still.current || phase !== "day" || document.hidden) return;
      turns.current += 1;
      const n = turns.current;
      setTurn((x) => x ?? { model, n });
    },
    [phase],
  );
  const presented = useCallback(() => setTurn(null), []);

  /** A project from its card or the chat: Varketili's block as a hologram, a finished one's film. */
  const goToModel = useCallback(
    (m: Model) => {
      setPick(null);
      setHovered(null);
      if (m.project === "varketili") {
        if (tab.view !== "block") present(m.id);
        setTab((x) => ({ ...x, view: "block", floor: null, open: undefined }));
        say(LINES.varketili);
      } else {
        setTab((x) => ({ ...x, view: "film", film: m.id, floor: null, open: undefined }));
        setFilmKey((k) => k + 1);
        say(LINES.done);
      }
    },
    [say, setHovered, present, tab.view],
  );

  const toProjects = useCallback(() => {
    setOffer(undefined);
    setPick(null);
    setHovered(null);
    setTab((x) => ({ ...x, view: "projects", floor: null, open: undefined }));
    say(LINES.showroom);
  }, [say, setHovered]);

  /** A floor (and maybe one of its apartments) from the chat: on the hologram, then its flat in the drawer. */
  const showFloor = (p: Pick) => {
    if (tab.view === "block") {
      setTab((x) => ({ ...x, block: p.block, floor: p.floor, open: undefined }));
      say(LINES.floor);
      if (p.unit) setPick(p);
      return;
    }
    // The hologram powers on first; the tablet lifts the floor out once it is up.
    present(varketili.id);
    opens.current += 1;
    setTab((x) => ({ ...x, view: "block", block: p.block, floor: null, open: { floor: p.floor, n: opens.current } }));
    if (p.unit) window.setTimeout(() => setPick(p), still.current ? 0 : 2200 + 1700);
  };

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
    } else if (a.to === "visit") say(LINES.visit);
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
  const takeTablet = useCallback(
    (fromClip: boolean) => {
      setScene("tablet");
      sayNext(LINES.tablet);
      if (!fromClip) return;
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
  const onTabBlock = useCallback((block: string) => setTab((x) => ({ ...x, block, floor: null, open: undefined })), []);
  const onTabFloor = useCallback(
    (floor: number | null) => {
      setTab((x) => ({ ...x, floor, open: undefined }));
      if (floor !== null) say(LINES.floor);
    },
    [say],
  );
  const onTabUnit = useCallback((u: { id: string; block: string; floor: number }) => setPick({ block: u.block, floor: u.floor, unit: u.id }), []);
  const onReplay = useCallback(() => setFilmKey((k) => k + 1), []);
  const closeDrawer = useCallback(() => setPick(null), []);
  // The tablet in the hands trails the view as it turns (AssistantRoom).
  const sway = useCallback((x: number, y: number) => {
    const d = dock.current;
    if (d) d.style.transform = x || y ? `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)` : "";
  }, []);
  const film = MODELS.find((m) => m.id === tab.film) ?? null;
  // The view turns to the model pointed at on the tablet, or to the open project's.
  const lookId = hovered ?? (tab.view === "block" ? "varketili" : tab.view === "film" ? tab.film : null);
  const lookAt = MODELS.find((m) => m.id === lookId);
  const turnModel = turn ? MODELS.find((m) => m.id === turn.model) : undefined;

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
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 md:flex-wrap md:overflow-visible" data-lenis-prevent>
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
    <main lang={lang} className="tone-dark fixed inset-0 overflow-clip bg-seu-ink text-white">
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
          day, evening or night light by the site clock, and Mariam presenting a model when its
          project opens (her clip over her place in the still, cross-faded in and out). */}
      {scene === "tablet" && (
        <AssistantRoom phase={phase} look={lookAt ? lookAt.at.x / 100 : null} hold={turnModel ? turnModel.at.x / 100 : null} intro={clipOut} onSway={sway}>
          {turn && TURN_CLIPS[turn.model] && <TurnClip key={turn.n} name={TURN_CLIPS[turn.model]!} onDone={presented} />}
        </AssistantRoom>
      )}
      {/* The intro in one take: the walk-in, Mariam's greeting and the hand-over; its last frame
          dissolves into the room. Eased into the evening or night grade as she walks up. */}
      {(scene === "intro" || (scene === "tablet" && clipOut)) && INTRO_CLIP && (
        <div className={`absolute inset-0 ${scene === "tablet" ? "clip-out" : ""}`}>
          <Clip name={INTRO_CLIP} onEnd={fromIntro} className="sun-img intro-grade max-md:object-[42%_50%]" />
          <span className="sun-tint intro-grade" aria-hidden />
        </div>
      )}
      {scene === "tablet" && (
        <div ref={dock} className="tablet-dock absolute inset-x-0 flex justify-center md:inset-0 md:items-end md:px-4 md:pb-5">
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
            onUnit={onTabUnit}
            onReplay={onReplay}
            onLook={setHovered}
          />
        </div>
      )}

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

      {/* Door: one call to action. */}
      {scene === "door" && (
        <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col items-center p-8 pb-14 text-center">
          <p className="eyebrow text-white">SEU Development · {t(ASSISTANT_NAME)}</p>
          <button type="button" onClick={enter} className="btn btn-primary btn-lg mt-6" autoFocus>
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

/**
 * Mariam's clip in the room (TURN_CLIPS), over her place in the still (CLIP_FRAME): it fades in
 * once it plays and fades out over its last frames, which match the still, so the small
 * differences between the takes blend over the fade instead of cutting. Missing or stalled, it
 * simply fades away.
 */
function TurnClip({ name, onDone }: { name: string; onDone: () => void }) {
  const [shown, setShown] = useState(false);
  const left = useRef(0);
  const start = useCallback(() => setShown(true), []);
  const leave = useCallback(() => {
    setShown(false);
    left.current = window.setTimeout(onDone, TURN_FADE_MS);
  }, [onDone]);
  useEffect(() => () => window.clearTimeout(left.current), []);
  const at = { left: `${CLIP_FRAME.left}%`, top: `${CLIP_FRAME.top}%`, width: `${CLIP_FRAME.width}%`, height: `${CLIP_FRAME.height}%` };
  return (
    <div className="room__turn" data-on={shown || undefined} style={at}>
      <Clip name={name} onStart={start} onEnd={leave} lead={TURN_FADE_MS} />
    </div>
  );
}

/**
 * A one-off clip (the intro, Mariam presenting a model). It never holds the visit on a still
 * frame: missing, blocked, or stalled (no progress for STALL_MS while the page is in view) it ends
 * at once. A page opened in the background waits; the clip resumes when the page is shown.
 * `onStart` fires once it is playing; `lead` ends it that many ms before its last frame.
 */
const STALL_MS = 2500;

function Clip({ name, onEnd, onStart, lead = 0, className = "" }: { name: string; onEnd: () => void; onStart?: () => void; lead?: number; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const done = useRef(false);
  const end = useRef(onEnd);
  const begin = useRef(onStart);
  useEffect(() => {
    end.current = onEnd;
    begin.current = onStart;
  }, [onEnd, onStart]);
  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    end.current();
  }, []);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    done.current = false;
    let last = -1;
    let since = performance.now();
    const start = () => {
      since = performance.now();
      if (!document.hidden) v.play().catch(finish);
    };
    const near = () => lead > 0 && v.duration > 0 && v.duration - v.currentTime <= lead / 1000 && finish();
    const playing = () => begin.current?.();
    v.addEventListener("timeupdate", near);
    v.addEventListener("playing", playing);
    const watch = window.setInterval(() => {
      if (done.current) return window.clearInterval(watch);
      near();
      const now = performance.now();
      if (document.hidden || v.currentTime > last + 0.01) {
        last = v.currentTime;
        since = now;
      } else if (now - since > STALL_MS) finish();
    }, 250);
    const onShow = () => !document.hidden && !done.current && v.paused && start();
    document.addEventListener("visibilitychange", onShow);
    start();
    return () => {
      // Taken off the stage (skipped): the play() it leaves behind must not end the scene again.
      done.current = true;
      window.clearInterval(watch);
      v.removeEventListener("timeupdate", near);
      v.removeEventListener("playing", playing);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [finish, lead]);
  return (
    <video ref={ref} muted playsInline preload="auto" onEnded={finish} onError={finish} aria-hidden className={`absolute inset-0 h-full w-full object-cover ${className}`}>
      <source src={withBase(`/assistant/${name}.webm`)} type="video/webm" />
      <source src={withBase(`/assistant/${name}.mp4`)} type="video/mp4" onError={finish} />
    </video>
  );
}
