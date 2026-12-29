"use client";

/*
 * Mariam's messenger on the visitor's phone (assistant G): bubbles, a typing indicator, read ticks,
 * quick-reply chips, apartment and project cards, the call and visit forms, and the text field.
 * On desktop it is a phone held at the bottom right (minimises to a round bubble with an unread
 * counter); on a real phone it is a bottom sheet with three heights.
 */

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { withBase } from "@/data/projects";
import { BLOCKS, CONDITION, ROOM, STATUS, VIEW, blockById, handoverText, projectById, unitById, bedroomsText, type Lang, type Line, type ProjectId, type Unit } from "./data";
import { dayKey, fromDayKey, visitDays, type Chip } from "./engine";
import s from "./g.module.css";

export type Msg = {
  id: number;
  from: "mariam" | "me" | "note";
  text?: string;
  lang: Lang;
  time: string;
  read?: boolean;
  cards?: string[];
  all?: string[];
  unitCard?: string;
  projectCard?: ProjectId;
  form?: "call" | "visit";
  day?: string;
  chips?: Chip[];
  share?: string;
  links?: { href: string; label: string; download?: string }[];
  done?: boolean;
};

export type SheetMode = "peek" | "half" | "full";

type Props = {
  lang: Lang;
  messages: Msg[];
  typing: boolean;
  open: boolean;
  mobile: boolean;
  sheet: SheetMode;
  unread: number;
  shortlist: string[];
  name: string;
  flat?: boolean;
  /** The chip that steps one level back ("Back to Block 3"), pinned above the text field. */
  back?: string;
  onBack?: () => void;
  /** Blender variant: the desktop phone wears the Kling-made frame instead of the CSS bezel. */
  frame?: boolean;
  /** After the visit, at the door: the chat stays readable (the summary, the map and calendar links) but takes no input. */
  readOnly?: boolean;
  onSheet: (m: SheetMode) => void;
  onOpen: (open: boolean) => void;
  onSend: (text: string) => void;
  onChip: (c: Chip, lang?: Lang) => void;
  onUnit: (id: string) => void;
  onSave: (id: string) => void;
  onSun: (id: string) => void;
  onPdf: (id: string) => void;
  onForm: (form: "call" | "visit", id?: number) => void;
  onCall: (msgId: number, v: { name: string; phone: string; when: string }) => void;
  onVisit: (msgId: number, v: { name: string; phone: string; day: string; time: string }) => void;
  onProject: (id: ProjectId) => void;
  plan?: (u: Unit) => ReactNode;
};

const t = (l: Line, lang: Lang) => l[lang];
const UI = {
  online: { en: "online", ka: "ონლაინ" },
  typing: { en: "Mariam is typing…", ka: "მარიამი წერს…" },
  placeholder: { en: "Ask or search: 2 bedrooms, high floor…", ka: "მკითხეთ ან მოძებნეთ: 2 საძინებელი, მაღალი სართული…" },
  send: { en: "Send", ka: "გაგზავნა" },
  minimise: { en: "Minimise the chat", ka: "ჩატის ჩაკეცვა" },
  openChat: { en: "Open the chat with Mariam", ka: "მარიამთან ჩატის გახსნა" },
  unread: { en: "unread", ka: "წაუკითხავი" },
  showAll: { en: "Show all", ka: "ყველას ჩვენება" },
  sun: { en: "Sun and shadows", ka: "მზე და ჩრდილები" },
  pdf: { en: "Floor plan PDF", ka: "გეგმა PDF-ად" },
  save: { en: "Save", ka: "შენახვა" },
  saved: { en: "Saved", ka: "შენახულია" },
  visit: { en: "Book a visit", ka: "ვიზიტის დაჯავშნა" },
  call: { en: "Call me", ka: "დამირეკეთ" },
  open: { en: "Open on the model", ka: "მაკეტზე ნახვა" },
  name: { en: "Your name", ka: "თქვენი სახელი" },
  phone: { en: "Phone", ka: "ტელეფონი" },
  when: { en: "Best time to call", ka: "როდის დაგირეკოთ" },
  day: { en: "Day", ka: "დღე" },
  hour: { en: "Time", ka: "დრო" },
  sendForm: { en: "Send", ka: "გაგზავნა" },
  book: { en: "Book the visit", ka: "ვიზიტის დაჯავშნა" },
  sentForm: { en: "Sent", ka: "გაიგზავნა" },
  phoneHelp: { en: "Please enter a phone number (at least 9 digits).", ka: "გთხოვთ, მიუთითოთ ტელეფონის ნომერი (მინიმუმ 9 ციფრი)." },
  pick: { en: "Please choose a day and a time.", ka: "გთხოვთ, აირჩიოთ დღე და დრო." },
  copy: { en: "Copy", ka: "კოპირება" },
  copied: { en: "Copied", ka: "დაკოპირდა" },
  film: { en: "Watch the film", ka: "ფილმის ნახვა" },
  filmYt: { en: "Watch the film on YouTube", ka: "ფილმი YouTube-ზე" },
  floors: { en: "Floors", ka: "სართულები" },
  status: { en: "Status", ka: "სტატუსი" },
  address: { en: "Address", ka: "მისამართი" },
  total: { en: "Total", ka: "საერთო" },
  living: { en: "Living", ka: "საცხოვრებელი" },
  balcony: { en: "Balcony", ka: "აივანი" },
  views: { en: "Views", ka: "ხედები" },
  handover: { en: "Handover", ka: "ჩაბარება" },
  condition: { en: "Condition", ka: "მდგომარეობა" },
  rooms: { en: "Rooms", ka: "ოთახები" },
  floorW: { en: "floor", ka: "სართული" },
  list: { en: "My list", ka: "ჩემი სია" },
  delivered: { en: "Delivered", ka: "მიწოდებულია" },
  read: { en: "Read", ka: "წაკითხულია" },
  sheetUp: { en: "Show more of the chat", ka: "ჩატის გაშლა" },
  sheetDown: { en: "Show less of the chat", ka: "ჩატის შეკეცვა" },
};
const WHEN: Line[] = [
  { en: "As soon as possible", ka: "რაც შეიძლება მალე" },
  { en: "In the morning", ka: "დილით" },
  { en: "In the afternoon", ka: "შუადღისას" },
  { en: "In the evening", ka: "საღამოს" },
];
export const HOURS = ["11:00", "13:00", "15:00", "17:00"];

export default function Phone(p: Props) {
  const { lang } = p;
  const listRef = useRef<HTMLOListElement>(null);
  const [text, setText] = useState("");
  const inputId = useId();

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [p.messages.length, p.typing, p.open, p.sheet]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    if (!v) return;
    setText("");
    p.onSend(v);
  };

  const lastMariam = [...p.messages].reverse().find((m) => m.from === "mariam");

  if (!p.open && !p.mobile && !p.flat)
    return (
      <button type="button" className={s.bubble} onClick={() => p.onOpen(true)} aria-label={t(UI.openChat, lang)} data-g-avoid="">
        <span className={s.avatar} aria-hidden>
          M
        </span>
        <span className={s.bubbleName}>{lang === "ka" ? "მარიამი" : "Mariam"}</span>
        {p.unread > 0 && (
          <span className={s.badge}>
            {p.unread}
            <span className={s.sr}> {t(UI.unread, lang)}</span>
          </span>
        )}
      </button>
    );

  const sheetNext: Record<SheetMode, SheetMode> = { peek: "half", half: "full", full: "half" };
  const kframe = p.frame && !p.mobile && !p.flat;
  return (
    <section className={`${s.phone} ${p.mobile ? s.sheet : ""} ${p.flat ? s.flat : ""} ${kframe ? s.kframe : ""}`} data-sheet={p.mobile ? p.sheet : undefined} data-g-avoid="" aria-label={lang === "ka" ? "ჩატი მარიამთან" : "Chat with Mariam"}>
      {kframe && (
        <>
          <span className={s.kframeArt} style={{ borderImageSource: `url(${withBase("/assistant-g-blender/phone-frame.webp")})` }} aria-hidden />
          <span className={s.kframeIsland} style={{ backgroundImage: `url(${withBase("/assistant-g-blender/phone-island.webp")})` }} aria-hidden />
        </>
      )}
      {p.mobile && (
        <div className={s.handleRow}>
          <button type="button" className={s.handle} onClick={() => p.onSheet(sheetNext[p.sheet])} aria-label={t(p.sheet === "full" ? UI.sheetDown : UI.sheetUp, lang)}>
            <span aria-hidden />
          </button>
        </div>
      )}
      <header className={s.chatHead} onClick={p.mobile && p.sheet === "peek" ? () => p.onSheet("half") : undefined}>
        <span className={s.avatar} aria-hidden>
          M
        </span>
        <div className={s.who}>
          <strong>{lang === "ka" ? "მარიამი" : "Mariam"}</strong>
          <span>
            <i className={s.dot} aria-hidden />{" "}
            {p.typing ? (
              t(UI.typing, lang)
            ) : (
              <>
                <span className={s.co}>SEU Development · </span>
                {t(UI.online, lang)}
              </>
            )}
          </span>
          {p.mobile && p.sheet === "peek" && lastMariam?.text && <span className={s.peekLine}>{lastMariam.text}</span>}
        </div>
        {p.shortlist.length > 0 && (
          <button type="button" className={s.listCount} onClick={(e) => (e.stopPropagation(), p.onChip({ label: { en: "My list", ka: "ჩემი სია" } }))} aria-label={`${t(UI.list, lang)}: ${p.shortlist.length}`}>
            <span aria-hidden>♥</span> {p.shortlist.length}
          </button>
        )}
        {!p.mobile && !p.flat && (
          <button type="button" className={s.iconBtn} onClick={() => p.onOpen(false)} aria-label={t(UI.minimise, lang)}>
            <span aria-hidden>–</span>
          </button>
        )}
      </header>

      <ol ref={listRef} className={s.log} role="log" aria-live="polite" aria-relevant="additions">
        {p.messages.map((m) => (
          <li key={m.id} className={m.from === "me" ? s.me : m.from === "note" ? s.note : s.her} lang={m.lang}>
            {m.text && (
              <div className={s.msg}>
                <span>{m.text}</span>
                <span className={s.meta}>
                  {m.time}
                  {m.from === "me" && (
                    <span className={m.read ? s.ticksRead : s.ticks} aria-label={t(m.read ? UI.read : UI.delivered, lang)}>
                      ✓✓
                    </span>
                  )}
                </span>
              </div>
            )}
            {m.projectCard && <ProjectCard id={m.projectCard} lang={lang} onOpen={p.onProject} />}
            {m.unitCard && (
              <UnitCard id={m.unitCard} lang={lang} saved={p.shortlist.includes(m.unitCard)} onSun={p.onSun} onPdf={p.onPdf} onSave={p.onSave} onForm={p.onForm} plan={p.plan} />
            )}
            {m.cards && <Cards ids={m.cards} lang={lang} onUnit={p.onUnit} />}
            {m.all && <ShowAll ids={m.all} lang={lang} onUnit={p.onUnit} />}
            {m.form === "call" && <CallForm msg={m} lang={lang} name={p.name} onCall={p.onCall} latest={m === p.messages[p.messages.length - 1]} />}
            {m.form === "visit" && <VisitForm msg={m} lang={lang} name={p.name} onVisit={p.onVisit} latest={m === p.messages[p.messages.length - 1]} />}
            {m.share && <Share url={m.share} lang={lang} />}
            {m.links && (
              <div className={s.links}>
                {m.links.map((l) => (
                  <a key={l.href} className={s.linkBtn} href={l.href} download={l.download} target={l.download ? undefined : "_blank"} rel="noreferrer">
                    {l.label}
                  </a>
                ))}
              </div>
            )}
            {m.chips && m === p.messages[p.messages.length - 1] && !p.typing && (
              <div className={s.chips} lang={m.lang}>
                {/* Chips speak the language of the message they answer. */}
                {m.chips.map((c, i) => (
                  <button key={i} type="button" className={s.chip} onClick={() => p.onChip(c, m.lang)}>
                    {t(c.label, m.lang)}
                  </button>
                ))}
              </div>
            )}
          </li>
        ))}
        {p.typing && (
          <li className={s.her} aria-hidden>
            <div className={`${s.msg} ${s.typingDots}`}>
              <i />
              <i />
              <i />
            </div>
          </li>
        )}
      </ol>

      {p.back && p.onBack && (
        <div className={s.backRow}>
          <button type="button" className={`${s.chip} ${s.backChip}`} onClick={p.onBack}>
            <span aria-hidden>‹ </span>
            {p.back}
          </button>
        </div>
      )}

      {!p.readOnly && (
      <form className={s.composer} onSubmit={submit}>
        <label htmlFor={inputId} className={s.sr}>
          {t(UI.placeholder, lang)}
        </label>
        <input
          id={inputId}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => p.mobile && p.sheet === "peek" && p.onSheet("half")}
          placeholder={t(UI.placeholder, lang)}
          autoComplete="off"
          enterKeyHint="send"
        />
        <button type="submit" className={s.send} aria-label={t(UI.send, lang)} disabled={!text.trim()}>
          <span aria-hidden>➤</span>
        </button>
      </form>
      )}
    </section>
  );
}

/* ---------------- cards ---------------- */

function unitLine(u: Unit, lang: Lang) {
  const view = u.views[0] ? ` · ${VIEW[u.views[0]][lang]}` : "";
  return `${bedroomsText(u.bedrooms, lang)} · ${u.totalArea} ${lang === "ka" ? "მ²" : "m²"}${view}`;
}

function Cards({ ids, lang, onUnit }: { ids: string[]; lang: Lang; onUnit: (id: string) => void }) {
  return (
    <ul className={s.cards}>
      {ids.map((id) => {
        const u = unitById(id);
        if (!u) return null;
        return (
          <li key={id}>
            <button type="button" className={s.card} onClick={() => onUnit(id)}>
              <span className={s.cardNo}>{u.number}</span>
              <span className={s.cardBody}>
                <strong>{unitLine(u, lang)}</strong>
                <span>
                  {lang === "ka" ? `ბლოკი ${u.block.slice(1)} · სართული ${u.floor}` : `Block ${u.block.slice(1)} · floor ${u.floor}`} · {STATUS[u.status][lang]}
                </span>
              </span>
              <span className={s.cardGo} aria-hidden>
                ›
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function ShowAll({ ids, lang, onUnit }: { ids: string[]; lang: Lang; onUnit: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button type="button" className={s.chip} onClick={() => setOpen(true)}>
        {t(UI.showAll, lang)} {ids.length}
      </button>
    );
  return <Cards ids={ids} lang={lang} onUnit={onUnit} />;
}

function ProjectCard({ id, lang, onOpen }: { id: ProjectId; lang: Lang; onOpen: (id: ProjectId) => void }) {
  const pr = projectById(id)!;
  const [play, setPlay] = useState(false);
  const film = pr.film;
  return (
    <article className={s.pcard}>
      {film && "src" in film && play ? (
        <video className={s.pimg} controls autoPlay playsInline poster={withBase(film.poster)}>
          <source src={withBase(`${film.src}.webm`)} type="video/webm" />
          <source src={withBase(`${film.src}.mp4`)} type="video/mp4" />
        </video>
      ) : (
        film && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={s.pimg} src={withBase(film.poster)} alt="" loading="lazy" />
        )
      )}
      <div className={s.pbody}>
        <h3>{pr.name[lang]}</h3>
        <dl className={s.facts}>
          <dt>{t(UI.address, lang)}</dt>
          <dd>{pr.address[lang]}</dd>
          <dt>{t(UI.status, lang)}</dt>
          <dd>{pr.status[lang]}</dd>
          {id === "varketili" ? (
            <>
              <dt>{t(UI.handover, lang)}</dt>
              <dd>{lang === "ka" ? "2027 წლის I კვარტლიდან" : "From Q1 2027"}</dd>
            </>
          ) : null}
          <dt>{t(UI.floors, lang)}</dt>
          <dd>{pr.floors}</dd>
        </dl>
        {film && "src" in film && !play && (
          <button type="button" className={s.linkBtn} onClick={() => setPlay(true)}>
            ▶ {t(UI.film, lang)}
          </button>
        )}
        {film && "youtube" in film && (
          <a className={s.linkBtn} href={`https://www.youtube.com/watch?v=${film.youtube}`} target="_blank" rel="noreferrer">
            ▶ {t(UI.filmYt, lang)}
          </a>
        )}
        <button type="button" className={s.ghostBtn} onClick={() => onOpen(id)}>
          {t(UI.open, lang)}
        </button>
      </div>
    </article>
  );
}

function UnitCard(p: { id: string; lang: Lang; saved: boolean; onSun: (id: string) => void; onPdf: (id: string) => void; onSave: (id: string) => void; onForm: (f: "call" | "visit") => void; plan?: (u: Unit) => ReactNode }) {
  const { lang } = p;
  const u = unitById(p.id);
  if (!u) return null;
  const b = blockById(u.block)!;
  const m2 = lang === "ka" ? "მ²" : "m²";
  return (
    <article className={s.ucard}>
      <header>
        <span className={s.cardNo}>{u.number}</span>
        <div>
          <h3>{lang === "ka" ? `ბინა ${u.number}` : `Apartment ${u.number}`}</h3>
          <p>
            {lang === "ka" ? `ბლოკი ${b.n} · სართული ${u.floor} · ${bedroomsText(u.bedrooms, lang)}` : `Block ${b.n} · floor ${u.floor} · ${bedroomsText(u.bedrooms, lang)}`}
          </p>
        </div>
        <span className={`${s.status} ${s["st_" + u.status]}`}>{STATUS[u.status][lang]}</span>
      </header>
      {p.plan?.(u)}
      <dl className={s.facts}>
        <dt>{t(UI.total, lang)}</dt>
        <dd>
          {u.totalArea} {m2}
        </dd>
        <dt>{t(UI.living, lang)}</dt>
        <dd>
          {u.livingArea} {m2}
        </dd>
        <dt>{t(UI.balcony, lang)}</dt>
        <dd>
          {u.openArea} {m2}
        </dd>
        <dt>{t(UI.views, lang)}</dt>
        <dd>{u.views.map((v) => VIEW[v][lang]).join(", ")}</dd>
        <dt>{t(UI.handover, lang)}</dt>
        <dd>{handoverText(b, lang)}</dd>
        <dt>{t(UI.condition, lang)}</dt>
        <dd>{CONDITION[lang]}</dd>
      </dl>
      <details className={s.rooms}>
        <summary>{t(UI.rooms, lang)}</summary>
        <ul>
          {u.rooms.map((r, i) => (
            <li key={i}>
              <span>{ROOM[r.kind][lang]}</span>
              <span>
                {r.area.toFixed(1)} {m2}
              </span>
            </li>
          ))}
        </ul>
      </details>
      <div className={s.ubtns}>
        <button type="button" className={s.ubtnMain} onClick={() => p.onForm("visit")}>
          {t(UI.visit, lang)}
        </button>
        <button type="button" className={s.ubtnSun} onClick={() => p.onSun(u.id)}>
          ☀ {t(UI.sun, lang)}
        </button>
        <button type="button" aria-pressed={p.saved} onClick={() => p.onSave(u.id)}>
          {p.saved ? `♥ ${t(UI.saved, lang)}` : `♡ ${t(UI.save, lang)}`}
        </button>
        <button type="button" onClick={() => p.onPdf(u.id)}>
          {t(UI.pdf, lang)}
        </button>
        <button type="button" onClick={() => p.onForm("call")}>
          {t(UI.call, lang)}
        </button>
      </div>
    </article>
  );
}

/* ---------------- forms ---------------- */

const digits = (v: string) => v.replace(/\D/g, "").length;

/** A form that has just appeared in the chat takes the focus on its first field (and scrolls it into view). */
function useFirstField(done?: boolean) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (done) return;
    const id = window.setTimeout(() => {
      const first = ref.current?.querySelector<HTMLElement>("button, input");
      first?.focus({ preventScroll: true });
      ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, 350);
    return () => window.clearTimeout(id);
  }, [done]);
  return ref;
}

function CallForm({ msg, lang, name, onCall, latest }: { msg: Msg; lang: Lang; name: string; onCall: Props["onCall"]; latest: boolean }) {
  const [when, setWhen] = useState(0);
  const [err, setErr] = useState("");
  const id = useId();
  const formRef = useFirstField(msg.done || !latest);
  if (msg.done) return <p className={s.formDone}>✓ {t(UI.sentForm, lang)}</p>;
  return (
    <form
      ref={formRef}
      className={s.form}
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const phone = String(f.get("phone") ?? "");
        if (digits(phone) < 9) {
          setErr(t(UI.phoneHelp, lang));
          // The field to fix gets the focus, not the button.
          (e.currentTarget.elements.namedItem("phone") as HTMLInputElement | null)?.focus();
          return;
        }
        onCall(msg.id, { name: String(f.get("name") ?? "").trim(), phone, when: t(WHEN[when], lang) });
      }}
    >
      <label htmlFor={`${id}n`}>{t(UI.name, lang)}</label>
      <input id={`${id}n`} name="name" defaultValue={name} autoComplete="name" />
      <label htmlFor={`${id}p`}>{t(UI.phone, lang)}</label>
      <input
        id={`${id}p`}
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="+995 5__ __ __ __"
        aria-invalid={!!err}
        aria-describedby={err ? `${id}e` : undefined}
        onChange={(e) => err && digits(e.target.value) >= 9 && setErr("")}
      />
      <fieldset>
        <legend>{t(UI.when, lang)}</legend>
        <div className={s.chips}>
          {WHEN.map((w, i) => (
            <button key={i} type="button" className={s.chip} aria-pressed={when === i} onClick={() => setWhen(i)}>
              {t(w, lang)}
            </button>
          ))}
        </div>
      </fieldset>
      {err && (
        <p id={`${id}e`} className={s.err} role="alert">
          {err}
        </p>
      )}
      <button type="submit" className={s.primary}>
        {t(UI.sendForm, lang)}
      </button>
    </form>
  );
}

const KA_DAYS = ["კვი", "ორშ", "სამ", "ოთხ", "ხუთ", "პარ", "შაბ"];
const KA_MONTHS = ["იან", "თებ", "მარ", "აპრ", "მაი", "ივნ", "ივლ", "აგვ", "სექ", "ოქტ", "ნოე", "დეკ"];
/** "Mon 28 Dec" / "ორშ, 28 დეკ": own Georgian names, so phones without Georgian date data still read right. */
const DAY_FMT = (d: Date, lang: Lang) =>
  lang === "ka" ? `${KA_DAYS[d.getDay()]}, ${d.getDate()} ${KA_MONTHS[d.getMonth()]}` : d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

function VisitForm({ msg, lang, name, onVisit, latest }: { msg: Msg; lang: Lang; name: string; onVisit: Props["onVisit"]; latest: boolean }) {
  // A day she picked from the question (e.g. the Saturday after a holiday) may lie past the seven chips: add it.
  const base = visitDays();
  const days = msg.day && !base.some((d) => dayKey(d) === msg.day) ? [...base, fromDayKey(msg.day)] : base;
  const [day, setDay] = useState(msg.day && days.some((d) => dayKey(d) === msg.day) ? msg.day : "");
  const [time, setTime] = useState("");
  const [err, setErr] = useState("");
  const [phoneOk, setPhoneOk] = useState(false);
  const id = useId();
  const formRef = useFirstField(msg.done || !latest);
  // The message goes as soon as what it asks for is fixed.
  const shown = err === t(UI.pick, lang) && day && time ? "" : err === t(UI.phoneHelp, lang) && phoneOk ? "" : err;
  if (msg.done) return <p className={s.formDone}>✓ {t(UI.sentForm, lang)}</p>;
  return (
    <form
      ref={formRef}
      className={s.form}
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        const phone = String(f.get("phone") ?? "");
        // The first thing to fix gets the focus, not the button.
        if (!day || !time) {
          setErr(t(UI.pick, lang));
          form.querySelectorAll<HTMLButtonElement>("fieldset")[day ? 1 : 0]?.querySelector("button")?.focus();
          return;
        }
        if (digits(phone) < 9) {
          setErr(t(UI.phoneHelp, lang));
          (form.elements.namedItem("phone") as HTMLInputElement | null)?.focus();
          return;
        }
        onVisit(msg.id, { name: String(f.get("name") ?? "").trim(), phone, day, time });
      }}
    >
      <fieldset>
        <legend>{t(UI.day, lang)}</legend>
        <div className={s.chips}>
          {days.map((d) => (
            <button key={dayKey(d)} type="button" className={s.chip} aria-pressed={day === dayKey(d)} onClick={() => setDay(dayKey(d))}>
              {DAY_FMT(d, lang)}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>{t(UI.hour, lang)}</legend>
        <div className={s.chips}>
          {HOURS.map((h) => (
            <button key={h} type="button" className={s.chip} aria-pressed={time === h} onClick={() => setTime(h)}>
              {h}
            </button>
          ))}
        </div>
      </fieldset>
      <label htmlFor={`${id}n`}>{t(UI.name, lang)}</label>
      <input id={`${id}n`} name="name" defaultValue={name} autoComplete="name" />
      <label htmlFor={`${id}p`}>{t(UI.phone, lang)}</label>
      <input id={`${id}p`} name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+995 5__ __ __ __" aria-invalid={!!shown} onChange={(e) => setPhoneOk(digits(e.target.value) >= 9)} />
      {shown && (
        <p className={s.err} role="alert">
          {shown}
        </p>
      )}
      <button type="submit" className={s.primary}>
        {t(UI.book, lang)}
      </button>
    </form>
  );
}

function Share({ url, lang }: { url: string; lang: Lang }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={s.share}>
      <a href={url} target="_blank" rel="noreferrer">
        {url.replace(/^https?:\/\//, "")}
      </a>
      <button
        type="button"
        className={s.chip}
        onClick={() => {
          navigator.clipboard?.writeText(url).then(
            () => setCopied(true),
            () => setCopied(false),
          );
        }}
      >
        {copied ? `✓ ${t(UI.copied, lang)}` : t(UI.copy, lang)}
      </button>
      <span className={s.sr} role="status">
        {copied ? t(UI.copied, lang) : ""}
      </span>
    </div>
  );
}

export { DAY_FMT, BLOCKS };
