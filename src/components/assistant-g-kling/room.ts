/*
 * The showroom of assistant G-Kling as Kling pictures and clips (the same room, Mariam and models as
 * /assistant/), laid in the page under G's 3D canvas. Code only places, pans and swaps Kling pixels.
 *
 * - The wide daylight still (room-wide-day, 3104 x 1312) covers the screen ("room" layout); the mouse,
 *   a drag or a picked model turn the view a little along it.
 * - Mariam's clips and her stills beside a model are 16:9 frames that sit at CLIP_FRAME inside the
 *   wide still, so they come and go unseen over it.
 * - "frame" layout: the still grows until CLIP_FRAME covers the screen. The walk-in and the camera
 *   glides into the models are full 16:9 takes shown there; their last frame hands over to the 3D view.
 */

import { CLIP_FRAME, ROOM_WIDE, WALKS } from "@/data/assistant";
import { withBase } from "@/data/projects";
import type { ProjectId } from "@/components/assistant-g/data";

const RATIO = ROOM_WIDE.ratio;
const F = { x: CLIP_FRAME.left / 100, y: CLIP_FRAME.top / 100, w: CLIP_FRAME.width / 100, h: CLIP_FRAME.height / 100 };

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

/** "frame": the 16:9 takes cover the screen (the door, the walk-in); "glide": the same, centred like the 3D view that takes over. */
export type Layout = "room" | "frame" | "glide";
type Clip = { src: string; loop?: boolean; rate?: number; end?: string | null; full?: boolean; hold?: boolean };

const asset = (name: string, dir = "assistant") => withBase(`/${dir}/${name}`);
const video = (name: string, dir = "assistant") => {
  const webm = asset(`${name}.webm`, dir);
  const mp4 = asset(`${name}.mp4`, dir);
  return { webm, mp4 };
};

export class KlingRoom {
  el: HTMLDivElement;
  private box: HTMLDivElement;
  private back: HTMLImageElement;
  private still: HTMLImageElement;
  private frame: HTMLDivElement;
  private pose: HTMLImageElement;
  private clip: HTMLVideoElement;
  private size = { w: 1, h: 1 };
  private layoutNow: Layout = "room";
  private pan = 0; // -1..1 along the free part of the still
  private focus: number | null = null;
  private onEnd: (() => void) | null = null;
  private current: Clip | null = null;
  rect = { x: 0, y: 0, w: 1, h: 1 };
  reduced = false;
  mobile = false;

  constructor(host: HTMLElement, before: Element) {
    const el = (this.el = document.createElement("div"));
    el.style.cssText = "position:absolute;inset:0;overflow:hidden;background:#efe9e0;pointer-events:none";
    // Where the still is smaller than the screen (beside the phone), the same room far out of focus fills the rest.
    const back = (this.back = document.createElement("img"));
    back.alt = "";
    back.decoding = "async";
    back.src = asset("tex/room-blur.jpg", "assistant-g-kling");
    back.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block";
    const box = (this.box = document.createElement("div"));
    box.style.cssText = "position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform";
    const still = (this.still = document.createElement("img"));
    still.alt = "";
    still.decoding = "async";
    still.src = asset("room-wide-day.jpg");
    // Its top and side edges melt into the out-of-focus room behind; the bottom edge is the screen's (or the chat sheet's).
    const edge = "linear-gradient(to right, transparent, #000 3%, #000 97%, transparent), linear-gradient(to bottom, transparent, #000 7%)";
    still.style.cssText = `position:absolute;inset:0;width:100%;height:100%;display:block;mask-image:${edge};-webkit-mask-image:${edge};mask-composite:intersect;-webkit-mask-composite:source-in`;
    const frame = (this.frame = document.createElement("div"));
    frame.style.cssText = `position:absolute;left:${F.x * 100}%;top:${F.y * 100}%;width:${F.w * 100}%;height:${F.h * 100}%;overflow:hidden`;
    const pose = (this.pose = document.createElement("img"));
    pose.alt = "";
    pose.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0";
    const clip = (this.clip = document.createElement("video"));
    clip.muted = true;
    clip.playsInline = true;
    clip.preload = "auto";
    clip.setAttribute("aria-hidden", "true");
    // A video at opacity 0 is not painted, so its first frame would flash in late: it rests just above 0.
    clip.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.004";
    clip.addEventListener("ended", this.ended);
    frame.append(pose, clip);
    box.append(still, frame);
    el.append(back, box);
    host.insertBefore(el, before);
  }

  /* ---------------- layout ---------------- */

  resize(w: number, h: number) {
    this.size = { w, h };
    this.place(false);
  }

  setLayout(l: Layout, animate = true) {
    if (this.layoutNow === l) return;
    this.layoutNow = l;
    this.place(animate);
  }

  get layout() {
    return this.layoutNow;
  }

  /** Turns the room view: -1..1 from a drag or the mouse; a model's middle (share of the still) while it is pointed at. */
  setPan(p: number, focus: number | null) {
    if (Math.abs(p - this.pan) < 0.002 && focus === this.focus) return;
    this.pan = p;
    this.focus = focus;
    if (this.layoutNow === "room") this.place(false);
  }

  /** The part of the screen the phone leaves free (right on a computer, bottom on a phone). */
  private insets = { right: 0, bottom: 0 };

  setInsets(right: number, bottom: number) {
    if (right === this.insets.right && bottom === this.insets.bottom) return;
    this.insets = { right, bottom };
    if (this.layoutNow === "room") this.place(true);
  }

  private place(animate: boolean) {
    const { w: vw, h: vh } = this.size;
    let W: number;
    let H: number;
    let x: number;
    let y: number;
    if (this.layoutNow !== "room") {
      // The 16:9 frame covers the screen; on a narrow screen its band follows Mariam and the middle model
      // (a glide stays centred, as the live 3D view that takes over at its last frame).
      const fw = Math.max(vw, vh * (16 / 9));
      W = fw / F.w;
      H = W / RATIO;
      const frameX = vw >= fw || this.layoutNow === "glide" ? 0.5 : 0.42;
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
      const base = fitted ? (SPAN.x0 + SPAN.x1) / 2 : (this.focus ?? (this.mobile ? PHONE_X : REST_X));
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
    this.rect = { x, y, w: W, h: H };
    const b = this.box.style;
    b.transition = animate && !this.reduced ? "transform 0.9s cubic-bezier(.45,0,.25,1), width 0.9s cubic-bezier(.45,0,.25,1), height 0.9s cubic-bezier(.45,0,.25,1)" : "none";
    b.width = `${W}px`;
    b.height = `${H}px`;
    b.transform = `translate3d(${x}px, ${y}px, 0)`;
  }

  /** A point on the still (shares) on the screen (px). */
  toScreen(fx: number, fy: number): [number, number] {
    return [this.rect.x + fx * this.rect.w, this.rect.y + fy * this.rect.h];
  }

  /** A point on the screen (px) on the still (shares). */
  toStill(x: number, y: number): [number, number] {
    return [(x - this.rect.x) / this.rect.w, (y - this.rect.y) / this.rect.h];
  }

  /* ---------------- pictures ---------------- */

  show(on: boolean) {
    this.el.style.visibility = on ? "" : "hidden";
  }

  /** Mariam's still at CLIP_FRAME (null: her place in the wide still). `src` is a path under /assistant/ or a full URL. */
  setPose(src: string | null) {
    if (!src) {
      this.pose.style.opacity = "0";
      return;
    }
    const url = src.startsWith("/") ? withBase(src) : asset(src);
    if (!this.pose.src.endsWith(url)) this.pose.src = url;
    this.pose.style.opacity = "1";
  }

  /** The door: its picture fills the frame. */
  door() {
    this.stop();
    this.setPose("/assistant-g-kling/door.jpg");
    this.setLayout("frame", false);
  }

  get playing() {
    return !!this.current;
  }

  get playingSrc() {
    return this.current?.src ?? null;
  }

  /** Plays one take at CLIP_FRAME; `end` is the still it rests on afterwards (null: the wide still); `hold` keeps its last frame until stop(). */
  play(name: string, opts: { dir?: string; loop?: boolean; rate?: number; end?: string | null; hold?: boolean; onEnd?: () => void } = {}) {
    if (this.reduced) {
      this.setPose(opts.end ?? null);
      opts.onEnd?.();
      return;
    }
    const v = video(name, opts.dir);
    const c = this.clip;
    this.onEnd = opts.onEnd ?? null;
    this.current = { src: name, loop: opts.loop, end: opts.end ?? null, hold: opts.hold };
    c.loop = !!opts.loop;
    const src = c.canPlayType("video/webm; codecs=vp9") ? v.webm : v.mp4;
    if (!c.src.endsWith(src)) c.src = src;
    else c.currentTime = 0;
    c.playbackRate = opts.rate ?? 1;
    const reveal = () => {
      c.style.opacity = "1";
      c.removeEventListener("playing", reveal);
    };
    c.addEventListener("playing", reveal);
    c.play().catch(() => this.ended());
  }

  /** Ends a looping take at the end of its cycle. */
  release() {
    if (this.current?.loop) this.clip.loop = false;
  }

  stop() {
    this.clip.pause();
    this.clip.style.opacity = "0.004";
    this.current = null;
    this.onEnd = null;
  }

  private ended = () => {
    const cur = this.current;
    const cb = this.onEnd;
    this.current = null;
    this.onEnd = null;
    if (cur?.hold) {
      // A glide's last frame stays on screen while the 3D view fades in over it.
      cb?.();
      return;
    }
    if (cur) this.setPose(cur.end ?? null);
    // The last frame stays a moment so the still under it has decoded.
    window.setTimeout(() => {
      if (!this.current) this.clip.style.opacity = "0.004";
    }, 60);
    cb?.();
  };

  /** Mariam's still beside a model (the last frame of her walk there). */
  static besideStill(project: ProjectId) {
    const w = WALKS[project];
    return w ? `${w.to}-end.jpg` : null;
  }

  dispose() {
    this.stop();
    this.clip.removeEventListener("ended", this.ended);
    this.el.remove();
  }
}
