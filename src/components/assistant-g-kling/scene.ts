/*
 * Assistant G with Kling art (/assistant-g-kling/): the same visit, chat, picking, floors, sun and
 * answers as G, but the room, the walk-in and Mariam are Kling pictures and clips (KlingRoom, under
 * the canvas), and the models in the zoom wear Kling surfaces. The 3D canvas is shown only inside a
 * project (project, block, floor, apartment), where the live camera and the real sun are needed;
 * Mariam is not in that picture (she keeps talking by voice and in the phone) and is back beside the
 * model she walked to when the visitor steps back into the room.
 */

import * as THREE from "three";
import { STOREY, type ProjectId, type Unit, type unitPlan } from "@/components/assistant-g/data";
import type { Place } from "@/components/assistant-g/engine";
import { ShowroomScene as DrawnScene, type SceneEvents, type Target } from "@/components/assistant-g/scene";
import { WALKS } from "@/data/assistant";
import { withBase } from "@/data/projects";
import { KlingRoom, MODEL_RECTS } from "./room";
import { facadeMaterials, mapBox, setNight, streetTop, tex, tileTop, topMaterials, woodMaterial } from "./textures";

export { webglAvailable } from "@/components/assistant-g/scene";
export type { Target, TargetKind, SceneEvents } from "@/components/assistant-g/scene";

/** A target placed on the room still rather than in 3D: x, y are shares of the still. */
const STILL_Z = -9999;

/** The camera glide from the room into each model (Kling, option A); its last frame is the 3D project view. Missing ones dissolve. */
const GLIDES: Partial<Record<ProjectId, string>> = { varketili: "glide-varketili", "green-yard": "glide-green-yard", vasilisko: "glide-vasilisko" };
/** Glides play this much faster than filmed. Each take ends on the 3D project view framed on the whole
 * screen (no phone, no sheet), so the live view takes over at its last frame framed the same way and only
 * then eases into the part of the screen the phone leaves free. */
const GLIDE_RATE = 1.25;
const GLIDE_LEN = 5.1;
const NO_INSETS = { right: 0, bottom: 0, top: 0 };
/** The takes were framed like the 3D view on a 16:9 screen in landscape (lens 45°), in daylight (G's showroom sun). */
const TAKE_ASPECT = 16 / 9;
const TAKE_FOV = 45;
const DAY_SUN = { az: 205, alt: 48 };
type Insets = { right: number; bottom: number; top: number };

/** G's model colours (scene.ts buildModels) and the Kling surface each one becomes. */
const BUILDING = "f5f2ec";
const GROUND_STOREY = "e9e4dc";
const LAWN = "b9c9b5";
const ROAD = "c9c5bf";
const PATH = "efebe4";
const BASE = "e7e2da";
const TREE = "a9bca7";
const TRUNK = "a58a6d";

const FACADE_BY_BLOCK: Record<string, string> = { v2: "facade-grey", v3: "facade-red", v4: "facade-grey", v6: "facade-red", v7: "facade-white", v8: "facade-grey", v9: "facade-white" };

export class ShowroomScene extends DrawnScene {
  private room: KlingRoom;
  private roomMode = true;
  private seq = 0;
  private at: ProjectId | null = null;
  private talkingClip = false;
  private canvasFade: number | null = null;
  /** The insets the page asked for; while a glide plays the 3D view is framed without them (insetHold), then eases in. */
  private realInsets: Insets = { ...NO_INSETS };
  private insetHold = false;
  private insetEase: { from: Insets; t: number } | null = null;
  private lastSun = 0;
  /** Hand-over framing: 0 = the take's 16:9 frame (cover-cropped like the video), 1 = the page's own; null = not handing over. */
  private frameK: number | null = null;
  /** The take is daylight: the sun waits at the showroom's daylight until the view has settled, then moves to the real time. */
  private sunBlend: number | null = null;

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
      const night = strip.replace("facade-", "night-");
      const mats = facadeMaterials(strip, roof, night);
      parts.floors.forEach((m, f) => {
        if (!m) return;
        if (f === 1) {
          mapBox(m.geometry);
          m.material = facadeMaterials("ground-floor", roof);
          return;
        }
        mapBox(m.geometry, 1, f);
        m.material = mats;
      });
      mapBox(parts.roof.geometry, 0.3);
      parts.roof.material = facadeMaterials(strip, roof);
      // Windows are in the façade pictures; the lit ones at night come from the night pictures.
      parts.windows.visible = false;
      parts.lit.visible = false;
    }
    const wood = woodMaterial();
    for (const [pid, m] of this.models) {
      const tower = pid === "green-yard" ? "facade-gy" : pid === "vasilisko" ? "facade-vas" : "facade-white";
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
          o.material = facadeMaterials(tower, roof);
        } else if (hex === BUILDING && p.height > STOREY) {
          mapBox(o.geometry, Math.round(p.height / STOREY));
          o.material = facadeMaterials(tower, roof);
        } else if (hex === BUILDING && p.height < 1.2 && p.width > 10) {
          // A tower's roof slab.
          mapBox(o.geometry, 0.3);
          o.material = facadeMaterials(tower, roof);
        } else if (hex === GROUND_STOREY) {
          mapBox(o.geometry);
          o.material = facadeMaterials("ground-floor", roof);
        } else if (hex === LAWN) {
          o.material = topMaterials("courtyard", "#b9c9b5");
        } else if (hex === ROAD && p.height < 0.5) {
          streetTop(o.geometry);
          o.material = topMaterials("street", "#9a9893", 1);
        } else if (hex === PATH) {
          tileTop(o.geometry, 3);
          o.material = topMaterials("floor-tile", "#e4dfd6", 1);
        } else if (hex === BASE && p.height >= 1) {
          // The model's base: paving on top, the Kling oak on its sides.
          tileTop(o.geometry, 14);
          const top = new THREE.MeshStandardMaterial({ map: tex("floor-tile"), roughness: 0.95, metalness: 0 });
          o.material = [wood, wood, top, wood, wood, wood];
        } else if (hex === "6d7680" && p.width === 1.5) {
          o.visible = false; // drawn windows of the finished towers
        }
      });
      // The drawn trees: the Kling courtyard pictures have their own.
      m.group.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return;
        const hex = (o.material as THREE.MeshStandardMaterial).color?.getHexString();
        if (hex === TREE || hex === TRUNK) o.visible = false;
      });
    }
  }

  protected applySun(dt: number) {
    // The night comes with the clock, not with the frame count: on a slow device or a big screen
    // frames are few, and the drawn scene's per-frame step would hold the night back.
    const now = performance.now();
    const real = this.lastSun ? Math.min(0.25, (now - this.lastSun) / 1000) : dt;
    this.lastSun = now;
    const s = this.sunState;
    if (this.sunBlend !== null && s.active) {
      // The takes are daylight: while one hands over, the 3D view is in the showroom's daylight too
      // (no bright-to-dark switch at the fade). Once the view has settled, the sun moves to the real
      // time in 1.5 s, so an evening visit sees the evening arrive.
      if (!this.insetHold && !this.insetEase) this.sunBlend = Math.min(1, this.sunBlend + real / 1.5);
      const k = this.sunBlend * this.sunBlend * (3 - 2 * this.sunBlend);
      const da = ((((s.az - DAY_SUN.az) % 360) + 540) % 360) - 180;
      this.sunState = { az: DAY_SUN.az + da * k, alt: DAY_SUN.alt + (s.alt - DAY_SUN.alt) * k, active: true };
      super.applySun(real);
      this.sunState = s;
      if (this.sunBlend >= 1) this.sunBlend = null;
    } else super.applySun(real);
    setNight(this.nightK);
    // The blurred room behind the model darkens with the evening too.
    this.scene.backgroundIntensity = 1 - this.nightK * 0.62;
    this.stepInsets(real);
  }

  /* ---------------- insets: whole screen during a glide, then the free part ---------------- */

  /** Frames the 3D view for these insets without resizing the canvas (base setInsets minus the resize).
   * During a hand-over (frameK) the camera first sees the take's own frame: a 16:9 picture covering the
   * screen, of which the screen shows the centre (as the video is cover-cropped), with the take's lens;
   * as frameK goes to 1 this becomes the page's own framing. */
  private frameInsets(i: Insets) {
    this.insets = i;
    const { w, h } = this.size;
    const f = this.handFrame();
    this.camera.aspect = f.vw / f.vh;
    this.camera.setViewOffset(f.vw, f.vh, (f.vw - w) / 2 + i.right / 2, (f.vh - h) / 2 + (i.bottom - i.top) / 2, w, h);
    if (this.frameK !== null) this.fovNow = f.fov;
    this.camera.fov = this.fovNow;
    this.camera.updateProjectionMatrix();
    if (this.atDoor) return;
    if (!this.glide && !this.intro) this.view = this.viewFor();
    else if (this.glide) this.glide.to = this.viewFor();
  }

  /** The virtual full frame and lens for the current hand-over step (the page's own outside a hand-over). */
  private handFrame() {
    const { w, h } = this.size;
    const own = w / h < 1 ? 60 : 45; // G's baseFov
    if (this.frameK === null) return { vw: w, vh: h, fov: own };
    const fw = Math.max(w, h * TAKE_ASPECT);
    const fh = fw / TAKE_ASPECT;
    const k = this.frameK;
    return { vw: fw + (w - fw) * k, vh: fh + (h - fh) * k, fov: TAKE_FOV + (own - TAKE_FOV) * k };
  }

  protected baseFov() {
    // G types its lens as 45 | 60; during a hand-over it passes between the two.
    return this.frameK === null ? super.baseFov() : (this.handFrame().fov as 45 | 60);
  }

  protected viewFor() {
    if (this.frameK === null) return super.viewFor();
    // G fits the model into size minus insets; during a hand-over that size is the virtual frame.
    const f = this.handFrame();
    const real = this.size;
    this.size = { w: f.vw, h: f.vh };
    try {
      return super.viewFor();
    } finally {
      this.size = real;
    }
  }

  private stepInsets(dt: number) {
    const e = this.insetEase;
    if (!e) return;
    e.t = Math.min(1, e.t + dt / 1.1);
    const k = e.t * e.t * (3 - 2 * e.t);
    const to = this.realInsets;
    const lerp = (a: number, b: number) => a + (b - a) * k;
    if (this.frameK !== null) this.frameK = k;
    this.frameInsets({ right: lerp(e.from.right, to.right), bottom: lerp(e.from.bottom, to.bottom), top: lerp(e.from.top, to.top) });
    if (e.t >= 1) {
      this.insetEase = null;
      this.frameK = null;
      super.setInsets(to);
    }
  }

  /* ---------------- inside a floor: Kling floors and furniture ---------------- */

  private furnAspect: Record<string, number> = { bed: 0.883, sofa: 1.15, dining: 0.94, bathtub: 0.53, basin: 1.11, toilet: 0.52 };
  private furnMats = new Map<string, THREE.MeshStandardMaterial>();

  private furnMat(name: string) {
    let m = this.furnMats.get(name);
    if (!m) {
      const t = new THREE.TextureLoader().load(withBase(`/assistant-g-kling/tex/furn-${name}.webp`));
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      m = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, roughness: 0.85, metalness: 0 });
      this.furnMats.set(name, m);
    }
    return m;
  }

  /** A Kling piece of furniture seen from above, lying on the floor: `w` across, its depth from the picture; `turn` around the vertical. */
  private piece(g: THREE.Group, name: string, w: number, x: number, z: number, turn: number) {
    const d = w / (this.furnAspect[name] ?? 1);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), this.furnMat(name));
    m.rotation.set(-Math.PI / 2, 0, turn);
    m.position.set(x, 0.1, z);
    m.receiveShadow = true;
    g.add(m);
    return d;
  }

  protected furnish(g: THREE.Group, plans: { u: Unit; p: ReturnType<typeof unitPlan> }[]) {
    const wood = woodMaterial();
    const tileMat = new THREE.MeshStandardMaterial({ map: tex("floor-tile"), roughness: 0.9, metalness: 0 });
    for (const { u, p } of plans) {
      for (const room of p.rooms) {
        const r = room.rect;
        const cx = (r.x0 + r.x1) / 2;
        const cz = (r.z0 + r.z1) / 2;
        const w = r.x1 - r.x0;
        const d = r.z1 - r.z0;
        const inner = u.facing === "N" ? r.z1 : r.z0; // wall away from the façade
        const dir = u.facing === "N" ? -1 : 1; // towards the façade
        // The picture's top towards the inner wall.
        const turn = dir === 1 ? Math.PI : 0;
        if (room.kind === "bathroom" || room.kind === "wc" || room.kind === "kitchen") {
          // Stone tiles on wet floors and in the kitchen.
          const f = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.12, d - 0.12), tileMat);
          f.rotation.x = -Math.PI / 2;
          f.position.set(cx, 0.09, cz);
          f.receiveShadow = true;
          const uv = f.geometry.getAttribute("uv") as THREE.BufferAttribute;
          for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 2.4), uv.getY(i) * (d / 2.4));
          g.add(f);
        }
        if (room.kind === "bedroom") {
          const bw = Math.min(1.6, w - 0.8);
          const len = bw / this.furnAspect.bed;
          this.piece(g, "bed", bw, cx, inner + dir * (len / 2 + 0.1), turn);
        } else if (room.kind === "living") {
          const sw = Math.min(2.6, w - 0.6);
          const len = sw / this.furnAspect.sofa;
          this.piece(g, "sofa", sw, cx, inner + dir * (len / 2 + 0.15), turn);
        } else if (room.kind === "kitchen") {
          g.add(this.box(w - 0.3, 0.9, 0.6, wood, cx, 0.45, inner + dir * 0.4));
          const tw = Math.min(1.5, w - 0.7);
          this.piece(g, "dining", tw, cx, cz + dir * 0.6, turn);
        } else if (room.kind === "bathroom") {
          const bw = Math.min(0.8, w * 0.35);
          this.piece(g, "bathtub", bw, r.x0 + bw / 2 + 0.1, cz, 0);
          this.piece(g, "basin", Math.min(0.8, w * 0.35), r.x1 - 0.5, inner + dir * 0.35, turn);
        } else if (room.kind === "wc") {
          this.piece(g, "toilet", Math.min(0.45, w - 0.3), cx, inner + dir * 0.4, turn);
        } else if (room.kind === "storage") {
          g.add(this.box(w - 0.3, 1.8, 0.45, wood, cx, 0.95, cz));
        }
      }
    }
  }

  protected buildDetail(blockId: string, floor: number) {
    super.buildDetail(blockId, floor);
    // Oak floors in the flats, tinted by status (free, reserved, sold; the labels say it in words too).
    for (const t of this.unitTiles.values()) {
      const mat = t.material as THREE.MeshStandardMaterial;
      if (mat.map) continue;
      const p = (t.geometry as THREE.BoxGeometry).parameters;
      const oak = tex("floor-oak").clone();
      oak.repeat.set(p.width / 4, p.depth / 4);
      oak.needsUpdate = true;
      mat.map = oak;
      mat.color.lerp(new THREE.Color("#ffffff"), 0.45);
      mat.needsUpdate = true;
    }
  }

  private isModel(g: THREE.Object3D) {
    for (const m of this.models.values()) if (m.group === g) return true;
    return false;
  }

  /* ---------------- room or zoom ---------------- */

  private resizeRoom = () => {
    this.room.resize(this.size.w, this.size.h);
    // G's resize has just put the page's framing back; a hand-over keeps its own.
    if (this.insetHold || this.insetEase) this.frameInsets(this.insets);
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
    let shown = false;
    const reveal = () => {
      if (n !== this.seq || shown) return;
      shown = true;
      this.roomMode = false;
      this.fadeCanvas(true, false, 0.6);
      window.setTimeout(() => {
        if (n !== this.seq) return;
        this.room.stop();
        this.room.show(false);
        if (this.insetHold) {
          // Now the view eases from the whole screen into the part the phone leaves free.
          this.insetHold = false;
          this.insetEase = { from: { ...this.insets }, t: 0 };
        }
      }, 650);
    };
    if (!glide || this.reduced) {
      reveal();
      return;
    }
    // While the take plays, the 3D view is framed on the whole screen like the take's last frame.
    this.insetHold = true;
    this.insetEase = null;
    this.frameK = 0;
    this.sunBlend = 0;
    this.frameInsets(NO_INSETS);
    // The glide starts on Mariam at her place: from beside another model she is first there again.
    this.room.setPose(null);
    this.room.setLayout("glide");
    window.setTimeout(() => {
      if (n !== this.seq) return;
      // A little faster than filmed; its last frame is the 3D view, which fades in over it.
      this.room.play(glide, { dir: "assistant-g-kling", end: null, rate: GLIDE_RATE, hold: true, onEnd: reveal });
      window.setTimeout(reveal, (GLIDE_LEN / GLIDE_RATE + 1.5) * 1000);
    }, 650);
  }

  private fadeCanvas(on: boolean, instant: boolean, secs = 0.45) {
    const c = this.canvas;
    if (this.canvasFade) window.clearTimeout(this.canvasFade);
    c.style.transition = instant ? "none" : `opacity ${secs}s ease`;
    c.style.opacity = on ? "1" : "0";
  }

  /** Any held or easing insets give way to the page's at once (back in the room, a new visit). */
  private dropInsetHold() {
    this.sunBlend = null;
    if (!this.insetHold && !this.insetEase) return;
    this.insetHold = false;
    this.insetEase = null;
    this.frameK = null;
    super.setInsets(this.realInsets);
  }

  setInsets(i: { right: number; bottom: number; top: number }) {
    this.realInsets = { ...i };
    this.room?.setInsets(i.right, i.bottom);
    // During a glide (and while the view eases after it) the page's insets wait; the ease ends on them.
    if (this.insetHold || this.insetEase) return;
    super.setInsets(i);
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
      this.dropInsetHold();
      // Back before a glide has handed over: the take (or its held last frame) goes.
      if (!wasRoom) this.room.stop();
      this.enterRoom(instant);
    } else if (wasRoom && p.project) this.enterZoom(p.project);
  }

  /* ---------------- the door and the walk-in ---------------- */

  setDoor() {
    super.setDoor();
    this.seq++;
    this.dropInsetHold();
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
    // Inside a project (also while its glide still plays) the project's own targets: the page reads them
    // right after the place changes, so blocks are reachable by keyboard once the 3D view is in.
    if (!this.roomMode || this.place.level !== "room") return super.targets();
    return (Object.keys(MODEL_RECTS) as ProjectId[]).map((id) => {
      const r = MODEL_RECTS[id];
      return { key: `m-${id}`, kind: "model" as const, id, pos: new THREE.Vector3((r.x0 + r.x1) / 2, r.y0 + 0.02, STILL_Z) };
    });
  }

  protected pick(x: number, y: number): Target | null {
    if (!this.roomMode) return super.pick(x, y);
    if (this.place.level !== "room") return null; // a glide is playing
    const sx = ((x + 1) / 2) * this.size.w;
    const sy = ((1 - y) / 2) * this.size.h;
    const [fx, fy] = this.room.toStill(sx, sy);
    for (const t of this.targets()) {
      const r = MODEL_RECTS[t.id as ProjectId];
      if (!r) continue;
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
