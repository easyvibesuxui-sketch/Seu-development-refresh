/*
 * Assistant G with Kling art (/assistant-g-kling/): the same visit, chat, picking, floors, sun and
 * answers as G, but the room, the walk-in and Mariam are Kling pictures and clips (KlingRoom, under
 * the canvas), and the models in the zoom wear Kling surfaces. The 3D canvas is shown only inside a
 * project (project, block, floor, apartment), where the live camera and the real sun are needed;
 * Mariam is not in that picture (she keeps talking by voice and in the phone) and is back beside the
 * model she walked to when the visitor steps back into the room.
 */

import * as THREE from "three";
import { STOREY, type ProjectId } from "@/components/assistant-g/data";
import type { Place } from "@/components/assistant-g/engine";
import { ShowroomScene as DrawnScene, type SceneEvents, type Target } from "@/components/assistant-g/scene";
import { WALKS } from "@/data/assistant";
import { withBase } from "@/data/projects";
import { KlingRoom, MODEL_RECTS } from "./room";
import { facadeMaterials, mapBox, tex, topMaterials } from "./textures";

export { webglAvailable } from "@/components/assistant-g/scene";
export type { Target, TargetKind, SceneEvents } from "@/components/assistant-g/scene";

/** A target placed on the room still rather than in 3D: x, y are shares of the still. */
const STILL_Z = -9999;

/** The camera glide from the room into each model (Kling); its last frame is the 3D project view. Missing ones dissolve. */
const GLIDES: Partial<Record<ProjectId, string>> = {};

/** G's model colours (scene.ts buildModels) and the Kling surface each one becomes. */
const BUILDING = "f5f2ec";
const GROUND_STOREY = "e9e4dc";
const LAWN = "b9c9b5";

const FACADE_BY_BLOCK: Record<string, string> = { v2: "facade-grey", v3: "facade-red", v4: "facade-grey", v6: "facade-red", v7: "facade-white", v8: "facade-grey", v9: "facade-white" };

export class ShowroomScene extends DrawnScene {
  private room: KlingRoom;
  private roomMode = true;
  private seq = 0;
  private at: ProjectId | null = null;
  private talkingClip = false;
  private canvasFade: number | null = null;

  constructor(canvas: HTMLCanvasElement, ev: SceneEvents, opts: { reduced: boolean; mobile: boolean }) {
    super(canvas, ev, opts);
    const host = canvas.parentElement!;
    this.room = new KlingRoom(host, canvas);
    this.room.reduced = opts.reduced;
    this.room.mobile = opts.mobile;
    canvas.style.position = "relative";
    canvas.style.transition = "opacity 0.45s ease";
    this.mariam.root.visible = false;
    this.dress();
    // Inside a project the room around the model is the Kling room, softly out of focus.
    const bg = tex("room-blur", false);
    this.scene.background = bg;
    this.resizeRoom();
    window.addEventListener("resize", this.resizeRoom);
    this.enterRoom(true);
  }

  /* ---------------- Kling surfaces on G's models ---------------- */

  private dress() {
    // The drawn room is never seen: the room is the Kling still.
    for (const o of this.scene.children) if (o instanceof THREE.Group && !this.isModel(o) && o !== this.mariam.root) o.visible = false;
    const roof = "roof";
    for (const [id, parts] of this.blocks) {
      const strip = FACADE_BY_BLOCK[id] ?? "facade-grey";
      const mats = facadeMaterials(strip, roof);
      parts.floors.forEach((m, f) => {
        if (!m) return;
        if (f === 1) {
          mapBox(m.geometry);
          m.material = facadeMaterials("ground-floor", roof);
          return;
        }
        mapBox(m.geometry);
        m.material = mats;
      });
      mapBox(parts.roof.geometry, 0.3);
      parts.roof.material = facadeMaterials(strip, roof);
      // Windows are in the façade pictures; the lit ones at night come from the night strips.
      parts.windows.visible = false;
    }
    for (const [, m] of this.models) {
      m.group.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return;
        const mat = o.material as THREE.MeshStandardMaterial;
        if (!mat.color || o.userData.kind === "floor") return;
        const hex = mat.color.getHexString();
        const p = (o.geometry as THREE.BoxGeometry).parameters;
        if (!p) return;
        if (hex === BUILDING && p.height >= STOREY - 0.4 && p.height <= STOREY) {
          // A storey of Green Yard or Vasilisko.
          mapBox(o.geometry);
          o.material = facadeMaterials("facade-white", roof);
        } else if (hex === BUILDING && p.height > STOREY) {
          mapBox(o.geometry, Math.round(p.height / STOREY));
          o.material = facadeMaterials("facade-white", roof);
        } else if (hex === GROUND_STOREY) {
          mapBox(o.geometry);
          o.material = facadeMaterials("ground-floor", roof);
        } else if (hex === LAWN) {
          o.material = topMaterials("courtyard", "#b9c9b5");
        } else if (hex === "6d7680" && p.width === 1.5) {
          o.visible = false; // drawn windows of the finished towers
        }
      });
    }
  }

  private isModel(g: THREE.Object3D) {
    for (const m of this.models.values()) if (m.group === g) return true;
    return false;
  }

  /* ---------------- room or zoom ---------------- */

  private resizeRoom = () => {
    this.room.resize(this.size.w, this.size.h);
  };

  /** The room in Kling pictures; the canvas fades out. */
  private enterRoom(instant = false) {
    this.roomMode = true;
    this.room.show(true);
    this.room.setLayout("room", !instant);
    this.fadeCanvas(false, instant);
  }

  /** Inside a project: the 3D canvas over the room, after the glide (or a dissolve). */
  private enterZoom(project: ProjectId) {
    const n = ++this.seq;
    const glide = GLIDES[project];
    const reveal = () => {
      if (n !== this.seq) return;
      this.roomMode = false;
      this.fadeCanvas(true, false);
      window.setTimeout(() => n === this.seq && this.room.show(false), 500);
    };
    if (!glide || this.reduced) {
      reveal();
      return;
    }
    // The glide starts on Mariam at her place: from beside another model she is first there again.
    this.room.setPose(null);
    this.room.setLayout("frame");
    window.setTimeout(() => {
      if (n !== this.seq) return;
      this.room.play(glide, { dir: "assistant-g-kling", end: null, onEnd: reveal });
    }, 650);
  }

  private fadeCanvas(on: boolean, instant: boolean) {
    const c = this.canvas;
    if (this.canvasFade) window.clearTimeout(this.canvasFade);
    c.style.transition = instant ? "none" : "opacity 0.45s ease";
    c.style.opacity = on ? "1" : "0";
  }

  setInsets(i: { right: number; bottom: number; top: number }) {
    super.setInsets(i);
    this.room?.setInsets(i.right, i.bottom);
  }

  protected applyPlace(instant: boolean) {
    super.applyPlace(instant);
    // The pale fog of the drawn room would wash out the Kling surfaces; the blurred room behind is enough depth.
    this.scene.fog = null;
  }

  setPlace(p: Place, instant = false) {
    const wasRoom = this.place.level === "room";
    super.setPlace(p, instant || (wasRoom && p.level !== "room"));
    if (p.level === "room") {
      this.seq++;
      this.enterRoom(instant);
    } else if (wasRoom && p.project) this.enterZoom(p.project);
  }

  /* ---------------- the door and the walk-in ---------------- */

  setDoor() {
    super.setDoor();
    this.seq++;
    this.at = null;
    this.roomMode = true;
    this.room.show(true);
    this.fadeCanvas(false, true);
    this.room.door();
  }

  playIntro(done: () => void) {
    if (this.reduced) {
      super.playIntro(done);
      return;
    }
    this.atDoor = false;
    const n = ++this.seq;
    this.room.setPose(null);
    this.room.play("walkin", {
      dir: "assistant-g-kling",
      end: null,
      onEnd: () => {
        if (n !== this.seq) return;
        super.skipIntro();
        this.room.setLayout("room");
        done();
      },
    });
  }

  skipIntro() {
    this.seq++;
    this.room.stop();
    this.room.setPose(null);
    this.room.setLayout("room", false);
    super.skipIntro();
  }

  /* ---------------- Mariam ---------------- */

  mariamTo(project: ProjectId | null) {
    const from = this.at;
    this.at = project;
    if (project) {
      // She walks over while the camera is in the model; back in the room she stands beside it.
      return;
    }
    if (from && WALKS[from]) {
      const w = WALKS[from]!;
      this.room.setPose(KlingRoom.besideStill(from));
      window.setTimeout(() => {
        if (this.at === null && this.roomMode && !this.room.playing) this.room.play(w.back, { end: null });
      }, 700);
    } else this.room.setPose(null);
  }

  gesture(g: "point" | "present" | "nod" | "wave", at?: Target | THREE.Vector3 | string) {
    super.gesture(g, at);
    if (!this.roomMode || this.atDoor || this.intro || this.room.layout !== "room") return;
    if (this.room.playing && !this.talkingClip) return;
    const besideVarketili = this.at === "varketili";
    const resting = this.at === null;
    if (g === "wave" && resting) this.play("wave", "assistant-g-kling");
    else if (g === "nod" && resting) this.play("visit");
    else if (g === "present" && resting) this.play("present");
    else if (g === "point" && besideVarketili) this.play("point-varketili", "assistant", KlingRoom.besideStill("varketili"));
  }

  private play(name: string, dir = "assistant", end: string | null = null) {
    this.talkingClip = false;
    this.room.play(name, { dir, end });
  }

  glance() {
    // Her glances are part of her Kling takes.
  }

  /** While her voice plays she talks (a looped take) where she has one. */
  private updateTalk() {
    if (!this.roomMode || this.room.layout !== "room" || this.intro || this.atDoor) return;
    const talk = this.mariam.talking;
    const clip = this.at === null ? "talk-rest" : this.at === "varketili" ? "talk-varketili" : null;
    if (talk && clip && !this.room.playing) {
      this.talkingClip = true;
      this.room.play(clip, { loop: true, end: this.at ? KlingRoom.besideStill(this.at) : null, onEnd: () => (this.talkingClip = false) });
    } else if (!talk && this.talkingClip) this.room.release();
  }

  /* ---------------- pointing in the room ---------------- */

  targets(): Target[] {
    if (!this.roomMode) return super.targets();
    return (Object.keys(MODEL_RECTS) as ProjectId[]).map((id) => {
      const r = MODEL_RECTS[id];
      return { key: `m-${id}`, kind: "model" as const, id, pos: new THREE.Vector3((r.x0 + r.x1) / 2, r.y0 + 0.02, STILL_Z) };
    });
  }

  protected pick(x: number, y: number): Target | null {
    if (!this.roomMode) return super.pick(x, y);
    const sx = ((x + 1) / 2) * this.size.w;
    const sy = ((1 - y) / 2) * this.size.h;
    const [fx, fy] = this.room.toStill(sx, sy);
    for (const t of this.targets()) {
      const r = MODEL_RECTS[t.id as ProjectId];
      if (fx >= r.x0 && fx <= r.x1 && fy >= r.y0 && fy <= r.y1) return t;
    }
    return null;
  }

  hoverTarget(t: Target | null) {
    super.hoverTarget(t);
    if (!this.room || !this.roomMode) return;
    const r = t?.kind === "model" ? MODEL_RECTS[t.id as ProjectId] : null;
    this.room.setPan(this.panNow(), r ? (r.x0 + r.x1) / 2 : null);
  }

  private panNow() {
    // A drag (user.az) or the mouse (parallax) turns the view along the still.
    return THREE.MathUtils.clamp(-(this.user.az / 0.3) - this.parallax.x / 0.05, -1, 1);
  }

  protected updateAnchors() {
    // The base constructor draws its first frame before this class has set up its room.
    if (!this.room) {
      super.updateAnchors();
      return;
    }
    this.updateTalk();
    if (!this.roomMode) {
      super.updateAnchors();
      return;
    }
    this.room.setPan(this.panNow(), this.hovered?.kind === "model" ? (MODEL_RECTS[this.hovered.id as ProjectId].x0 + MODEL_RECTS[this.hovered.id as ProjectId].x1) / 2 : null);
    const w = this.size.w;
    for (const { el, pos, clamp } of this.anchors.values()) {
      if (pos.z !== STILL_Z || this.atDoor || this.intro || this.room.layout !== "room") {
        el.style.visibility = "hidden";
        continue;
      }
      let [x, y] = this.room.toScreen(pos.x, pos.y);
      const off = x < -40 || x > w + 40;
      el.style.visibility = off ? "hidden" : "";
      if (off) continue;
      const half = clamp ? ((el.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0) / 2 : 0;
      if (half) x = THREE.MathUtils.clamp(x, half + 8, Math.max(half + 8, w - half - 8));
      y = Math.max(72, y);
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
  }

  dispose() {
    window.removeEventListener("resize", this.resizeRoom);
    this.room.dispose();
    super.dispose();
  }
}

/** For the walk-in poster and checks. */
export const doorStill = () => withBase("/assistant-g-kling/door.jpg");
