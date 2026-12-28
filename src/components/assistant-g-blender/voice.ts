/*
 * Mariam's voice on /assistant-g-blender/ (AIL-342): every answer is spoken when sound is on, in
 * Georgian and English. Answers are split into sentences; each sentence is one recording, named by a
 * hash of the language and the displayed words, so fixed sentences are shared across answers and a
 * changed sentence goes silent instead of saying old words. Recordings: ElevenLabs eleven_v3
 * (premade voice "Jessica", the same voice as G's recorded answers), numbers spoken as words; made
 * by scripts/blender-voice-record.py from the list scripts/blender-voice-corpus.ts writes.
 */
import RECORDED from "@/data/blender-voice.json";
import { withBase } from "@/data/projects";

export type VoiceLang = "ka" | "en";

/** Sentences as they are recorded: split after . ! ? … when a space follows (not after "No.", "St." and the like). */
export function splitSpoken(text: string): string[] {
  const out: string[] = [];
  let cur = "";
  for (const part of text.replace(/\s+/g, " ").trim().split(/(?<=[.!?…])\s+/)) {
    cur = cur ? `${cur} ${part}` : part;
    if (!/(?:^|\s)(?:Nos?|St|Mr|Ms|Dr|approx|vs|e\.g|i\.e|ქ|მ)\.$/i.test(cur)) {
      out.push(cur.trim());
      cur = "";
    }
  }
  if (cur) out.push(cur.trim());
  return out.filter((s) => /\p{L}/u.test(s));
}

/** FNV-1a (32 bit) of language + sentence, base 36: the same in the browser and in Node. */
export function sentenceKey(lang: VoiceLang, s: string): string {
  let h = 0x811c9dc5;
  const str = `${lang}|${s}`;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${lang}-${h.toString(36)}`;
}

const HAVE = new Set<string>(RECORDED as string[]);

/** The recordings that say this text, in order (sentences without a recording are skipped). */
export function voiceFiles(text: string, lang: VoiceLang): string[] {
  return splitSpoken(text)
    .map((s) => sentenceKey(lang, s))
    .filter((k) => HAVE.has(k))
    .map((k) => withBase(`/assistant-g-blender/voice/${k}.mp3`));
}

/** Plays a list of files one after another in one audio element; a new call cuts the old one off. */
export class VoiceQueue {
  private token = 0;
  private list: string[] = [];
  private i = 0;
  private active = false;
  constructor(private a: HTMLAudioElement) {}

  /** Plays the files one after another, cutting whatever was playing. */
  play(files: string[]) {
    const t = ++this.token;
    const a = this.a;
    a.pause();
    this.list = files.slice();
    this.i = 0;
    this.active = true;
    const next = () => {
      if (t !== this.token || this.i >= this.list.length) {
        a.removeEventListener("ended", next);
        if (t === this.token) this.active = false;
        return;
      }
      a.src = this.list[this.i++];
      a.play().catch(() => {
        a.removeEventListener("ended", next);
        if (t === this.token) this.active = false;
      });
    };
    a.addEventListener("ended", next);
    next();
  }

  /** Queues the files after the ones still playing (the next message of the same reply). */
  append(files: string[]) {
    if (this.active) this.list.push(...files);
    else this.play(files);
  }

  stop() {
    this.token++;
    this.active = false;
    this.a.pause();
  }
}
