/*
 * The showroom of assistant G-Kling as Kling pictures and clips (the same room, Mariam and models as
 * /assistant/), laid in the page under G's 3D canvas. Code only places, pans and swaps Kling pixels.
 *
 * - The wide daylight still (room-wide-day, 3104 x 1312) covers the screen ("room" layout); the mouse,
 *   a drag or a pointed model turn the view a little along it.
 * - Mariam's clips and her stills are 16:9 frames at CLIP_FRAME inside the wide still. At her place she
 *   is a frame of her own clips (rest.jpg), not the wide still: the clips were rendered a little softer
 *   and warmer than the still, so a clip starting or ending over the still made the whole room blink.
 * - Two video elements take turns: the next take is shown only once its first frame is on screen, so
 *   there is never an empty frame between two takes. Each still is its own decoded <img> (no src swaps).
 * - "frame" layout: the still grows until CLIP_FRAME covers the screen (the door, the walk-in).
 * - The still moves only by transform (never width/height), eased in code every frame, so the labels on
 *   the models move with the picture. The scene can also drive it directly (the zoom into a model).
 */

import { CLIP_FRAME, ROOM_WIDE, WALKS } from "@/data/assistant";
import { withBase } from "@/data/projects";
import type { ProjectId } from "@/components/assistant-g/data";

const RATIO = ROOM_WIDE.ratio;
const F = { x: CLIP_FRAME.left / 100, y: CLIP_FRAME.top / 100, w: CLIP_FRAME.width / 100, h: CLIP_FRAME.height / 100 };
/** The still's own pixel size: the box is laid out at this size and only scaled, so it stays sharp. */
const NW = 3104;
const NH = NW / RATIO;
/** The widest the still is ever drawn (px). The browser keeps a moving layer's pixels at the scale it was first
 * drawn at: a still first shown far bigger (going back from a flat) would need a huge picture and paint in tiles. */
export const MAX_STILL_W = NW * 1.6;

/** The models on the wide still (shares of its width and height): their glass cases, for pointing and labels. */
export const MODEL_RECTS: Record<ProjectId, { x0: number; x1: number; y0: number; y1: number }> = {
  "green-yard": { x0: 0.184, x1: 0.329, y0: 0.3, y1: 0.65 },
  varketili: { x0: 0.419, x1: 0.651, y0: 0.33, y1: 0.69 },
  vasilisko: { x0: 0.686, x1: 0.799, y0: 0.37, y1: 0.64 },
};

/** Where the room view rests across the still: Mariam, Green Yard and Varketili in the free part of the screen. */
const REST_X = 0.43;
const PHONE_X = 0.44;
/** The three glass cases across the still (shares): the room view always keeps this band in the free part of the screen. */
const SPAN = { x0: 0.17, x1: 0.815 };

/** Mariam at her place: the first frame of her talk take (her takes at her place start and end on it). */
const REST = "/assistant-g-kling/rest.jpg";
/** The strip of room-wide-day.jpg (px of 3104 x 1312) under her frame where her legs go on: public/assistant-g-kling/foot.jpg. */
const FOOT = { x: 900, y: 1222, w: 420, h: 90 };
/** Her legs below the frame when she is not at her place (beside a model, walking back, pointing): columns of her
 * 1600 x 900 Kling frames that her legs can be in, the frame row the strip starts at (just above the frame's soft
 * bottom edge) and the rows whose trouser pixels carry on to the still's bottom edge (AIL-391 M-3); the frames' last
 * ~12 rows are a little darker (encoder edge), so the strip carries on from just above them. */
const LEGS = { x0: 300, x1: 700, y0: 866, carry: 884, carryH: 4, srcW: 1600, srcH: 900 };
/** Her takes at her place: foot.jpg carries her legs on under them. */
const REST_TAKES = /^(talk-rest|present|visit|wave)$/;
const DOOR = "/assistant-g-kling/door.jpg";

/** "frame": the 16:9 takes cover the screen (the door, the walk-in). */
export type Layout = "room" | "frame";
export type Rect = { x: number; y: number; w: number; h: number };
type Clip = { src: string; loop?: boolean; end?: string | null; hold?: boolean; token: number };

const asset = (name: string, dir = "assistant") => withBase(`/${dir}/${name}`);
const poseUrl = (src: string) => (src.startsWith("/") ? withBase(src) : asset(src));

export class KlingRoom {
  el: HTMLDivElement;
  private box: HTMLDivElement;
  private frame: HTMLDivElement;
  /** Mariam (her stills and takes) inside the frame, over the empty room. */
  private fig!: HTMLDivElement;
  private figAlpha = 1;
  private foot: HTMLImageElement;
  /** Her own trouser pixels carried down from the frame to the still's bottom edge when she is not at her place. */
  private legs: HTMLCanvasElement;
  private legsCtx: CanvasRenderingContext2D | null;
  private legsOn = false;
  private legsRaf = 0;
  private legsKey = "";
  /** The door picture fading in over the room at the end of a visit. */
  private doorCover: HTMLDivElement | null = null;
  private poses = new Map<string, HTMLImageElement>();
  private poseOn: HTMLImageElement | null = null;
  private clips: [HTMLVideoElement, HTMLVideoElement];
  private active = 0; // the clip element on screen (or last on screen)
  private size = { w: 1, h: 1 };
  private layoutNow: Layout = "room";
  private pan = 0; // -1..1 along the free part of the still
  private focus: number | null = null;
  private focusNow: number | null = null;
  private onEnd: (() => void) | null = null;
  private current: Clip | null = null;
  private token = 0;
  /** Where the layout wants the still (target) and where it is drawn now (rect). */
  private target: Rect = { x: 0, y: 0, w: 1, h: 1 };
  rect: Rect = { x: 0, y: 0, w: 1, h: 1 };
  private easing = false;
  private tween: { from: Rect; t: number; dur: number } | null = null;
  private overridden = false;
  private lastTick = 0;
  reduced = false;
  mobile = false;

  constructor(host: HTMLElement, before: Element) {
    const el = (this.el = document.createElement("div"));
    el.style.cssText = "position:absolute;inset:0;overflow:hidden;background:#efe9e0;pointer-events:none";
    // Where the still is smaller than the screen (beside the phone), the same room far out of focus fills the rest.
    const back = document.createElement("img");
    back.alt = "";
    back.decoding = "async";
    back.src = asset("tex/room-blur.jpg", "assistant-g-kling");
    back.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block";
    const box = (this.box = document.createElement("div"));
    box.style.cssText = `position:absolute;left:0;top:0;width:${NW}px;height:${NH}px;transform-origin:0 0;will-change:transform`;
    const still = document.createElement("img");
    still.alt = "";
    still.decoding = "async";
    // Kling's own copy: below Mariam's frame her legs are painted out (floor from empty.jpg), so no stub of them
    // stays at the bottom edge when she fades out of a zoom or stands beside a model (AIL-391 M-1).
    still.src = asset("room-wide-day.jpg", "assistant-g-kling");
    // Its top and side edges melt into the out-of-focus room behind; the bottom edge is the screen's (or the chat sheet's).
    const edge = "linear-gradient(to right, transparent, #000 3%, #000 97%, transparent), linear-gradient(to bottom, transparent, #000 7%)";
    still.style.cssText = `position:absolute;inset:0;width:100%;height:100%;display:block;mask-image:${edge};-webkit-mask-image:${edge};mask-composite:intersect;-webkit-mask-composite:source-in`;
    // Mariam's frame: its edges melt into the wide still, so the frame is never seen as a box.
    const fedge = "linear-gradient(to right, transparent, #000 2.5%, #000 97.5%, transparent), linear-gradient(to bottom, transparent, #000 3%, #000 97%, transparent)";
    const frame = (this.frame = document.createElement("div"));
    frame.style.cssText = `position:absolute;left:${F.x * 100}%;top:${F.y * 100}%;width:${F.w * 100}%;height:${F.h * 100}%;overflow:hidden;mask-image:${fedge};-webkit-mask-image:${fedge};mask-composite:intersect;-webkit-mask-composite:source-in`;
    const mk = () => {
      const c = document.createElement("video");
      c.muted = true;
      c.playsInline = true;
      c.preload = "auto";
      c.setAttribute("aria-hidden", "true");
      // A video at opacity 0 is not painted, so its first frame would come in late: it rests just above 0.
      c.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.004";
      c.addEventListener("ended", this.ended);
      return c;
    };
    this.clips = [mk(), mk()];
    // Under her: the same frame with nobody in it (her Kling frames stitched where she does not stand), so
    // she can fade out of a zoom without the wide still's own Mariam showing through.
    const empty = document.createElement("img");
    empty.alt = "";
    empty.src = asset("empty.jpg", "assistant-g-kling");
    empty.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover";
    empty.decode?.().catch(() => {});
    const fig = (this.fig = document.createElement("div"));
    fig.style.cssText = "position:absolute;inset:0";
    fig.append(...this.clips);
    frame.append(empty, fig);
    // Her legs below the frame (the original still's strip), shown only while she is at her place.
    const foot = (this.foot = document.createElement("img"));
    foot.alt = "";
    foot.src = asset("foot.jpg", "assistant-g-kling");
    foot.style.cssText = `position:absolute;left:${(FOOT.x / 3104) * 100}%;top:${(FOOT.y / 1312) * 100}%;width:${(FOOT.w / 3104) * 100}%;height:${(FOOT.h / 1312) * 100}%;display:block`;
    foot.decode?.().catch(() => {});
    // Elsewhere (beside a model, walking back) her frame's soft bottom edge would end her shins above the floor's
    // edge: a strip of her own Kling pixels (the dark trousers only, keyed out of the frame's bottom rows) goes on
    // under the frame down to the still's bottom edge.
    const fx = F.x * NW;
    const fy = F.y * NH;
    const fw = F.w * NW;
    const fh = F.h * NH;
    const top = fy + (LEGS.y0 / LEGS.srcH) * fh;
    const rows = Math.ceil(((NH - top) / fh) * LEGS.srcH);
    const legs = (this.legs = document.createElement("canvas"));
    legs.width = LEGS.x1 - LEGS.x0;
    legs.height = rows;
    legs.setAttribute("aria-hidden", "true");
    legs.style.cssText = `position:absolute;left:${((fx + (LEGS.x0 / LEGS.srcW) * fw) / NW) * 100}%;top:${(top / NH) * 100}%;width:${(((LEGS.x1 - LEGS.x0) / LEGS.srcW) * fw / NW) * 100}%;height:${((NH - top) / NH) * 100}%;display:block;opacity:0`;
    this.legsCtx = legs.getContext("2d", { willReadFrequently: true });
    box.append(still, foot, legs, frame);
    el.append(back, box);
    host.insertBefore(el, before);
    // Her stills are decoded up front, so showing one never shows the wide still under it for a frame.
    for (const s of [REST, DOOR, ...Object.values(WALKS).map((w) => `${w!.to}-end.jpg`)]) this.poseImg(s);
    this.setPose(null);
  }

  /* ---------------- layout ---------------- */

  resize(w: number, h: number) {
    this.size = { w, h };
    this.place(false);
  }

  setLayout(l: Layout, animate = true) {
    if (this.layoutNow === l) return;
    this.layoutNow = l;
    this.syncFoot();
    this.place(animate, true);
  }

  get layout() {
    return this.layoutNow;
  }

  /** Turns the room view: -1..1 from a drag or the mouse; a model's middle (share of the still) while it is pointed at. */
  setPan(p: number, focus: number | null) {
    if (Math.abs(p - this.pan) < 0.002 && focus === this.focus) return;
    this.pan = p;
    this.focus = focus;
    if (this.layoutNow === "room") this.place(true);
  }

  /** The part of the screen the phone leaves free (right on a computer, bottom on a phone). */
  private insets = { right: 0, bottom: 0 };

  setInsets(right: number, bottom: number) {
    if (right === this.insets.right && bottom === this.insets.bottom) return;
    this.insets = { right, bottom };
    if (this.layoutNow === "room") this.place(true, true);
  }

  /** Where the still goes for this layout (screen px). */
  layoutRect(l: Layout = this.layoutNow): Rect {
    const { w: vw, h: vh } = this.size;
    let W: number;
    let H: number;
    let x: number;
    let y: number;
    if (l === "frame") {
      // The 16:9 frame covers the screen; on a narrow screen its band follows Mariam and the middle model.
      const fw = Math.max(vw, vh * (16 / 9));
      W = fw / F.w;
      H = W / RATIO;
      const frameX = vw >= fw ? 0.5 : 0.42;
      x = vw / 2 - (F.x + frameX * F.w) * W;
      x = Math.min(-F.x * W, Math.max(vw - (F.x + F.w) * W, x));
      y = vh / 2 - (F.y + F.h / 2) * H;
    } else {
      // On a phone the chat sheet covers the bottom: the room only needs to fill the part above it.
      const avail = this.mobile ? Math.max(vh * 0.42, vh - this.insets.bottom) : vh;
      // The free part of the screen: left of the phone on a computer, above the sheet on a phone.
      const fw = Math.max(1, vw - (this.mobile ? 0 : this.insets.right));
      let Wc = avail * RATIO;
      if (Wc < vw) Wc = vw;
      // The still covers the screen, unless then the three models would not all fit in the free part:
      // then it gets smaller and the out-of-focus room fills above it.
      const pad = this.mobile ? 6 : 16;
      const fit = (fw - 2 * pad) / (SPAN.x1 - SPAN.x0);
      W = Math.min(Wc, fit);
      H = W / RATIO;
      const fitted = W < Wc - 0.5;
      const base = fitted ? (SPAN.x0 + SPAN.x1) / 2 : (this.focusNow ?? (this.mobile ? PHONE_X : REST_X));
      const free = Math.max(0, W - vw);
      const mid = fw / 2;
      x = mid - base * W - this.pan * free * 0.18;
      if (W >= vw) x = Math.min(0, Math.max(vw - W, x));
      // The three models stay clear of the phone and the screen edge.
      const lo = fw - pad - SPAN.x1 * W;
      const hi = pad - SPAN.x0 * W;
      if (lo <= hi) x = Math.min(hi, Math.max(lo, x));
      y = fitted ? avail - H : this.mobile ? Math.min(0, avail - H) : (vh - H) / 2;
    }
    return { x, y, w: W, h: H };
  }

  private place(animate: boolean, tween = false) {
    this.target = this.layoutRect();
    if (this.overridden) return;
    if (!animate || this.reduced) {
      this.easing = false;
      this.tween = null;
      this.draw(this.target);
      return;
    }
    // A change of layout or of the phone's room is one timed, eased move; small turns follow softly.
    if (tween) this.tween = { from: { ...this.rect }, t: 0, dur: 0.9 };
    this.easing = true;
  }

  /** One step of the eased move (the scene calls it every frame). A pointed model's focus eases too. */
  tick() {
    const now = performance.now();
    const dt = this.lastTick ? Math.min(0.1, (now - this.lastTick) / 1000) : 1 / 60;
    this.lastTick = now;
    if (this.layoutNow === "room" && this.focusNow !== this.focus) {
      const rest = this.mobile ? PHONE_X : REST_X;
      const to = this.focus ?? rest;
      const from = this.focusNow ?? rest;
      const next = from + (to - from) * (1 - Math.exp(-dt / 0.25));
      this.focusNow = Math.abs(next - to) < 0.0005 ? this.focus : next;
      this.target = this.layoutRect();
      if (!this.overridden) this.easing = true;
    }
    if (!this.easing || this.overridden) return;
    const tw = this.tween;
    if (tw) {
      tw.t = Math.min(1, tw.t + dt / tw.dur);
      const e = tw.t < 0.5 ? 4 * tw.t * tw.t * tw.t : 1 - Math.pow(-2 * tw.t + 2, 3) / 2;
      const f = tw.from;
      const t = this.target;
      this.draw({ x: f.x + (t.x - f.x) * e, y: f.y + (t.y - f.y) * e, w: f.w + (t.w - f.w) * e, h: f.h + (t.h - f.h) * e });
      if (tw.t >= 1) {
        this.tween = null;
        this.easing = false;
      }
      return;
    }
    const k = 1 - Math.exp(-dt / 0.2);
    const r = this.rect;
    const t = this.target;
    const n = { x: r.x + (t.x - r.x) * k, y: r.y + (t.y - r.y) * k, w: r.w + (t.w - r.w) * k, h: r.h + (t.h - r.h) * k };
    if (Math.abs(n.x - t.x) < 0.3 && Math.abs(n.y - t.y) < 0.3 && Math.abs(n.w - t.w) < 0.3) {
      this.easing = false;
      this.draw(t);
    } else this.draw(n);
  }

  /** The scene drives the still directly (the zoom into a model and back); null hands it back to the layout, from where it is. */
  override(r: Rect | null) {
    if (r) {
      this.overridden = true;
      this.easing = false;
      this.tween = null;
      this.draw(r);
      return;
    }
    this.overridden = false;
    this.target = this.layoutRect();
    this.easing = true;
  }

  private draw(r: Rect) {
    this.rect = { ...r };
    this.box.style.transform = `translate3d(${r.x}px, ${r.y}px, 0) scale(${r.w / NW})`;
  }

  /** A point on the still (shares) on the screen (px). */
  toScreen(fx: number, fy: number): [number, number] {
    return [this.rect.x + fx * this.rect.w, this.rect.y + fy * this.rect.h];
  }

  /** A point on the screen (px) on the still (shares). */
  toStill(x: number, y: number): [number, number] {
    return [(x - this.rect.x) / this.rect.w, (y - this.rect.y) / this.rect.h];
  }

  /** A model's glass case on the screen (px), in the still as drawn now or as `at` would draw it. */
  modelRect(id: ProjectId, at: Rect = this.rect): Rect {
    const m = MODEL_RECTS[id];
    return { x: at.x + m.x0 * at.w, y: at.y + m.y0 * at.h, w: (m.x1 - m.x0) * at.w, h: (m.y1 - m.y0) * at.h };
  }

  /* ---------------- pictures ---------------- */

  show(on: boolean) {
    this.el.style.visibility = on ? "" : "hidden";
  }

  private poseImg(src: string) {
    const url = poseUrl(src);
    let img = this.poses.get(url);
    if (!img) {
      img = document.createElement("img");
      img.alt = "";
      img.src = url;
      img.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0";
      img.decode?.().catch(() => {});
      this.fig.insertBefore(img, this.clips[0]);
      this.poses.set(url, img);
    }
    return img;
  }

  /** Mariam's still at CLIP_FRAME (null: at her place). `src` is a file under /assistant/ or a path from the site root. */
  setPose(src: string | null) {
    const img = this.poseImg(src ?? REST);
    if (img === this.poseOn) return;
    img.style.opacity = "1";
    if (this.poseOn) this.poseOn.style.opacity = "0";
    this.poseOn = img;
    this.syncFoot();
  }

  /** How much of Mariam shows (1 = all, 0 = the empty room): she fades out of a zoom into a model and back in. */
  setFigure(a: number) {
    const v = Math.round(Math.min(1, Math.max(0, a)) * 1000) / 1000;
    if (v === this.figAlpha) return;
    this.figAlpha = v;
    this.fig.style.opacity = v >= 1 ? "" : String(v);
    this.syncFoot();
  }

  /** Her legs below the frame follow her: foot.jpg while she is at her place, her own carried-down trousers elsewhere. */
  private syncFoot() {
    if (!this.foot) return;
    const atRest = this.poseOn === this.poseImg(REST) && (!this.current || REST_TAKES.test(this.current.src));
    this.foot.style.opacity = atRest ? String(this.figAlpha) : "0";
    const on = !atRest && this.layoutNow === "room" && this.poseOn !== this.poseImg(DOOR) && !!this.legsCtx;
    this.legs.style.opacity = on ? String(this.figAlpha) : "0";
    if (on === this.legsOn) return;
    this.legsOn = on;
    this.legsKey = "";
    if (on) this.legsRaf = window.requestAnimationFrame(this.drawLegs);
    else window.cancelAnimationFrame(this.legsRaf);
  }

  /** Draws the strip from what is on screen in her frame (the take playing, else her still), every new frame. */
  private drawLegs = () => {
    if (!this.legsOn) return;
    this.legsRaf = window.requestAnimationFrame(this.drawLegs);
    const v = this.clips[this.active];
    const video = !!this.current && v.style.opacity === "1" && v.readyState >= 2;
    const src: HTMLVideoElement | HTMLImageElement | null = video ? v : this.poseOn;
    if (!src || (!video && !(src as HTMLImageElement).complete)) return;
    const key = video ? `${v.src}@${v.currentTime}` : (src as HTMLImageElement).src;
    if (key === this.legsKey) return;
    this.legsKey = key;
    const ctx = this.legsCtx!;
    const { width: w, height: h } = this.legs;
    const sw = video ? v.videoWidth / LEGS.srcW : (src as HTMLImageElement).naturalWidth / LEGS.srcW;
    const sh = video ? v.videoHeight / LEGS.srcH : (src as HTMLImageElement).naturalHeight / LEGS.srcH;
    const own = LEGS.carry + LEGS.carryH - LEGS.y0; // her own rows, down to the rows that carry on
    try {
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(src, LEGS.x0 * sw, LEGS.y0 * sh, w * sw, own * sh, 0, 0, w, own);
      ctx.drawImage(src, LEGS.x0 * sw, LEGS.carry * sh, w * sw, LEGS.carryH * sh, 0, own, w, h - own);
      const img = ctx.getImageData(0, 0, w, h);
      const d = img.data;
      // Keep only her dark trousers: the light floor under them comes from the still.
      for (let i = 0; i < d.length; i += 4) {
        const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        d[i + 3] = Math.max(0, Math.min(255, ((88 - l) / 30) * 255));
      }
      ctx.putImageData(img, 0, 0);
    } catch {
      // A frame that cannot be read: leave her legs as the frame draws them.
      this.legsOn = false;
      this.legs.style.opacity = "0";
    }
  };

  /** The door: its picture fills the frame. `fade`: from the room, the door picture fades in over it first. */
  door(fade = false) {
    this.stop();
    this.setFigure(1);
    const cover = this.doorCover;
    if (cover) {
      cover.remove();
      this.doorCover = null;
    }
    if (fade && !this.reduced && this.layoutNow === "room" && this.el.style.visibility !== "hidden") {
      // The door as the "frame" layout will draw it, over the room; under it the room turns into the door.
      const r = this.layoutRect("frame");
      const c = (this.doorCover = document.createElement("div"));
      c.style.cssText = `position:absolute;left:${r.x + F.x * r.w}px;top:${r.y + F.y * r.h}px;width:${F.w * r.w}px;height:${F.h * r.h}px;opacity:0;transition:opacity 0.45s ease`;
      const img = this.poseImg(DOOR).cloneNode() as HTMLImageElement;
      img.style.opacity = "1";
      c.append(img);
      this.el.append(c);
      const swap = () => {
        if (this.doorCover !== c) return;
        this.setPose(DOOR);
        this.setLayout("frame", false);
        c.style.transition = "opacity 0.3s ease";
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => (c.style.opacity = "0")));
        window.setTimeout(() => {
          if (this.doorCover === c) this.doorCover = null;
          c.remove();
        }, 400);
      };
      const go = () => {
        c.style.opacity = "1";
        window.setTimeout(swap, 480);
      };
      if (img.decode) img.decode().then(go, go);
      else go();
      return;
    }
    this.setPose(DOOR);
    this.setLayout("frame", false);
  }

  get playing() {
    return !!this.current;
  }

  get playingSrc() {
    return this.current?.src ?? null;
  }

  /** The clip element on screen (for checks). */
  get clip() {
    return this.clips[this.active];
  }

  /** The still under the clips (for checks). */
  get pose() {
    return this.poseOn!;
  }

  /** Plays one take at CLIP_FRAME; `end` is the still it rests on afterwards (null: her place); `hold` keeps its last frame until stop(). */
  play(name: string, opts: { dir?: string; loop?: boolean; rate?: number; end?: string | null; hold?: boolean; onEnd?: () => void } = {}) {
    if (this.reduced) {
      this.setPose(opts.end ?? null);
      opts.onEnd?.();
      return;
    }
    const token = ++this.token;
    this.onEnd = opts.onEnd ?? null;
    this.current = { src: name, loop: opts.loop, end: opts.end ?? null, hold: opts.hold, token };
    this.syncFoot();
    // The next take loads in the element that is not on screen; the one on screen stays until the new one shows.
    const shownEl = this.clips[this.active];
    const showing = shownEl.style.opacity === "1";
    const idx = showing ? 1 - this.active : this.active;
    const c = this.clips[idx];
    c.dataset.token = String(token);
    c.loop = !!opts.loop;
    const webm = c.canPlayType("video/webm; codecs=vp9");
    const src = asset(`${name}.${webm ? "webm" : "mp4"}`, opts.dir);
    if (!c.src.endsWith(src)) c.src = src;
    else c.currentTime = 0;
    c.playbackRate = opts.rate ?? 1;
    let done = false;
    const reveal = () => {
      if (done || token !== this.token) return;
      done = true;
      c.style.opacity = "1";
      const other = this.clips[1 - idx];
      other.pause();
      other.style.opacity = "0.004";
      this.active = idx;
    };
    // Shown once its first frame is really on screen (not just "playing").
    const v = c as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(reveal);
    else c.addEventListener("playing", () => window.setTimeout(reveal, 34), { once: true });
    c.play().catch(() => {
      if (token === this.token) this.finish(c);
    });
  }

  /** Ends a looping take at the end of its cycle. */
  release() {
    if (!this.current?.loop) return;
    for (const c of this.clips) if (c.dataset.token === String(this.current.token)) c.loop = false;
  }

  stop() {
    this.token++;
    for (const c of this.clips) {
      c.pause();
      c.style.opacity = "0.004";
    }
    this.current = null;
    this.onEnd = null;
    this.syncFoot();
  }

  private ended = (e: Event) => this.finish(e.target as HTMLVideoElement);

  private finish(c: HTMLVideoElement) {
    const cur = this.current;
    if (!cur || c.dataset.token !== String(cur.token)) return;
    const cb = this.onEnd;
    this.current = null;
    this.onEnd = null;
    if (cur.hold) {
      cb?.();
      return;
    }
    // Her still under the last frame is the same picture, so the take goes without a blink.
    this.setPose(cur.end ?? null);
    this.syncFoot();
    const token = this.token;
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => {
        if (token === this.token && !this.current) c.style.opacity = "0.004";
      }),
    );
    cb?.();
  }

  /** Mariam's still beside a model (the last frame of her walk there). */
  static besideStill(project: ProjectId) {
    const w = WALKS[project];
    return w ? `${w.to}-end.jpg` : null;
  }

  dispose() {
    this.stop();
    this.legsOn = false;
    window.cancelAnimationFrame(this.legsRaf);
    for (const c of this.clips) c.removeEventListener("ended", this.ended);
    this.el.remove();
  }
}
