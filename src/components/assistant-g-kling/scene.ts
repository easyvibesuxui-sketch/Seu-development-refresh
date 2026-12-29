/*
 * Assistant G with Kling art (/assistant-g-kling/): the same visit, chat, picking, floors, sun and
 * answers as G, but the room, the walk-in and Mariam are Kling pictures and clips (KlingRoom, under
 * the canvas), and the models in the zoom wear Kling surfaces. The 3D canvas is shown only inside a
 * project (project, block, floor, apartment), where the live camera and the real sun are needed;
 * Mariam is not in that picture (she keeps talking by voice and in the phone) and is back beside the
 * model she walked to when the visitor steps back into the room.
 *
 * Into a project and back is one move: the room picture zooms into the tapped model's glass case while
 * the live 3D model grows out of exactly that case (both share one zoom, so they stay on top of each
 * other), and the 3D view melts in from the model outwards. Back in the room the same move runs in
 * reverse, with the 3D camera held where it was.
 */

import * as THREE from "three";
import { STOREY, type ProjectId, type Unit, type unitPlan } from "@/components/assistant-g/data";
import type { Place } from "@/components/assistant-g/engine";
import { ShowroomScene as DrawnScene, type SceneEvents, type Target } from "@/components/assistant-g/scene";
import { WALKS } from "@/data/assistant";
import { withBase } from "@/data/projects";
import { KlingRoom, MAX_STILL_W, MODEL_RECTS, type Rect } from "./room";
import { facadeMaterials, mapBox, setNight, streetTop, tex, tileTop, topMaterials, woodMaterial } from "./textures";

export { webglAvailable } from "@/components/assistant-g/scene";
export type { Target, TargetKind, SceneEvents } from "@/components/assistant-g/scene";

/** A target placed on the room still rather than in 3D: x, y are shares of the still. */
const STILL_Z = -9999;

/** The zoom into a model and back out (seconds). */
const ZOOM_IN = 1.35;
const ZOOM_OUT = 1.15;
/** The room still is daylight: G's showroom sun, which the 3D view keeps while it meets the still. */
const DAY_SUN = { az: 205, alt: 48 };

type View = { target: THREE.Vector3; dist: number; az: number; el: number };
type Zoom = {
  /** 1 into the model, -1 back to the room; t runs 0 (room) .. 1 (3D view). */
  dir: 1 | -1;
  t: number;
  project: ProjectId;
  /** The still as laid out in the room, and the model's glass case in it (screen px). */
  from: Rect;
  r2: Rect;
  /** Going back, the 3D camera stays where it was while the room comes back. */
  frozen: { view: View; fov: number } | null;
};

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const smooth = (a: number, b: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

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
  protected roomLabelsAvoidTag = true;
  private room: KlingRoom;
  private roomMode = true;
  private seq = 0;
  private at: ProjectId | null = null;
  private talkingClip = false;
  private lastSun = 0;
  private zoom: Zoom | null = null;
  private doorShown = false;
  /** 1 = the showroom's daylight (as the room still), 0 = the real sun; it lets go slowly after the zoom. */
  private dayHold = 0;
  /** Her walk back from a model waits until the room is back. */
  private pendingBack: string | null = null;
  /** Frames drawn while the canvas is hidden, to have the shaders and pictures ready before the first zoom. */
  private warm = 0;

  constructor(canvas: HTMLCanvasElement, ev: SceneEvents, opts: { reduced: boolean; mobile: boolean }) {
    super(canvas, ev, opts);
    const host = canvas.parentElement!;
    this.room = new KlingRoom(host, canvas);
    this.room.reduced = opts.reduced;
    this.room.mobile = opts.mobile;
    canvas.style.position = "relative";
    this.mariam.root.visible = false;
    this.dress();
    // Inside a project the room around the model is the Kling room, softly out of focus.
    const bg = tex("room-blur", false);
    this.scene.background = bg;
    this.renderer.compile(this.scene, this.camera);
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
    const z = this.zoom;
    // While the 3D view meets the daylight still it is in daylight too (no bright-to-dark switch); after
    // the zoom the sun moves to the real time in 1.5 s, and going back it returns to daylight with the zoom.
    if (z) this.dayHold = z.dir === 1 ? 1 : Math.max(this.dayHold, 1 - ease(z.t));
    else if (this.dayHold > 0) this.dayHold = Math.max(0, this.dayHold - real / 1.5);
    const s = this.sunState;
    if (this.dayHold > 0 && s.active) {
      const k = 1 - smooth(0, 1, 1 - this.dayHold);
      const da = ((((s.az - DAY_SUN.az) % 360) + 540) % 360) - 180;
      this.sunState = { az: s.az - da * k, alt: s.alt + (DAY_SUN.alt - s.alt) * k, active: true };
      super.applySun(real);
      this.sunState = s;
    } else super.applySun(real);
    setNight(this.nightK);
    // The blurred room behind the model darkens with the evening too.
    this.scene.backgroundIntensity = 1 - this.nightK * 0.62;
    this.stepZoom(real);
  }

  /** Draws only while the canvas can be seen (and for a few frames at the start, to have everything ready). */
  protected draw() {
    if (this.room && this.roomMode && !this.zoom && this.canvas.style.opacity === "0" && (this.warm ?? 0) > 30) return;
    this.warm = (this.warm ?? 0) + 1;
    super.draw();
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
  };

  /** The room in Kling pictures; the canvas hidden. */
  private enterRoom(instant = false) {
    this.roomMode = true;
    this.room.show(true);
    this.room.setFigure(1);
    this.room.setLayout("room", !instant);
    this.fadeCanvas(false, instant);
  }

  private fadeCanvas(on: boolean, instant: boolean, secs = 0.45) {
    const c = this.canvas;
    c.style.transition = instant ? "none" : `opacity ${secs}s ease`;
    c.style.opacity = on ? "1" : "0";
  }

  /** The model's box on the screen (px) as the 3D camera sees it now. */
  private modelOnScreen(id: ProjectId): Rect {
    const box = this.models.get(id)!.box;
    const { w, h } = this.size;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const v = new THREE.Vector3();
    const cam = new THREE.Vector3();
    this.camera.updateMatrixWorld();
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      // A corner behind the camera (a close floor view stands inside the model's box) projects mirrored and
      // throws the zoom centre thousands of px off-screen (AIL-391 M-2): then the model fills the screen.
      if (cam.copy(v).applyMatrix4(this.camera.matrixWorldInverse).z > -this.camera.near) return { x: 0, y: 0, w, h };
      v.project(this.camera);
      const x = ((v.x + 1) / 2) * w;
      const y = ((1 - v.y) / 2) * h;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    // Never trust a box more than a screen past any edge.
    x0 = Math.max(x0, -w);
    y0 = Math.max(y0, -h);
    x1 = Math.min(x1, 2 * w);
    y1 = Math.min(y1, 2 * h);
    return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
  }

  /** Into a project: the room zooms into the tapped model while the 3D model grows out of it. */
  private enterZoom(project: ProjectId) {
    this.seq++;
    this.roomMode = false;
    if (this.reduced) {
      this.cancelZoom();
      this.fadeCanvas(true, true);
      this.room.stop();
      this.room.show(false);
      return;
    }
    // G eases its lens from the room's to the project's; here the 3D view is in place from the first frame.
    this.fovNow = this.baseFov();
    const from = { ...this.room.rect };
    this.zoom = { dir: 1, t: 0, project, from, r2: this.room.modelRect(project, from), frozen: null };
    this.room.show(true);
    this.fadeCanvas(false, true);
  }

  /** Back in the room: the same move in reverse, from the 3D view as it was. */
  private leaveZoom(project: ProjectId, frozen: { view: View; fov: number }) {
    this.seq++;
    this.roomMode = true;
    this.room.setLayout("room", false);
    const from = this.room.layoutRect("room");
    const z = this.zoom;
    // Turning back during the zoom in: from where that zoom is now.
    const t = z && z.project === project ? z.t : 1;
    this.zoom = { dir: -1, t, project, from, r2: this.room.modelRect(project, from), frozen };
    this.room.show(true);
    this.canvas.style.transition = "none";
  }

  /** The camera's own framing: the whole canvas, centred in the part of the screen the phone leaves free (as G's resize). */
  private baseOffset() {
    const { w, h } = this.size;
    this.camera.setViewOffset(w, h, this.insets.right / 2, (this.insets.bottom - this.insets.top) / 2, w, h);
    this.camera.updateProjectionMatrix();
  }

  private stepZoom(dt: number) {
    const z = this.zoom;
    if (!z) return;
    z.t = THREE.MathUtils.clamp(z.t + (z.dir * dt) / (z.dir === 1 ? ZOOM_IN : ZOOM_OUT), 0, 1);
    const e = ease(z.t);
    const c = this.canvas;
    const { w, h } = this.size;
    // One zoom for both pictures: at e = 0 the 3D model sits on the glass case in the still, at e = 1 the
    // 3D view is the page's own and the still has grown with it. The 3D zoom is a 2D one (the camera's
    // view window), so the canvas always fills the screen and its blurred room has no edges.
    this.baseOffset();
    const r3 = this.modelOnScreen(z.project);
    const c2 = { x: z.r2.x + z.r2.w / 2, y: z.r2.y + z.r2.h / 2 };
    const c3 = { x: r3.x + r3.w / 2, y: r3.y + r3.h / 2 };
    const s0 = z.r2.w / r3.w;
    const s = Math.exp(Math.log(s0) * (1 - e));
    const cx = c2.x + (c3.x - c2.x) * e;
    const cy = c2.y + (c3.y - c2.y) * e;
    if (e < 1) {
      // A point p of the page's own view is drawn at (cx, cy) + s (p - c3).
      const o = { x: this.insets.right / 2, y: (this.insets.bottom - this.insets.top) / 2 };
      this.camera.setViewOffset(w, h, o.x + c3.x - cx / s, o.y + c3.y - cy / s, w / s, h / s);
      this.camera.updateProjectionMatrix();
    }
    // Past MAX_STILL_W the still stops growing (around the model): by then the 3D view covers it.
    const k = Math.min(s / s0, MAX_STILL_W / z.from.w);
    const f = z.from;
    this.room.override({ x: cx + k * (f.x - c2.x), y: cy + k * (f.y - c2.y), w: f.w * k, h: f.h * k });
    // Mariam fades out over the first part of the way in (and back in over the last part of the way out), so
    // the zoom never blows her up over the model; the room stays, empty, under her.
    // She is gone by the time the room has grown 15% (a typed floor zoom grows it sooner than a model tap: L-1).
    this.room.setFigure(Math.min(1 - smooth(0, 0.35, z.t), 1 - smooth(1, 1.15, k)));
    // The 3D view melts in from the model outwards.
    c.style.opacity = String(smooth(0.12, 0.6, e));
    const R = Math.max(r3.w, r3.h) * s * (0.75 + 2.5 * smooth(0.3, 1, e)) + Math.hypot(w, h) * smooth(0.55, 1, e);
    const mask = e >= 0.999 ? "" : `radial-gradient(circle ${Math.round(R)}px at ${Math.round(cx)}px ${Math.round(cy)}px, #000 50%, transparent 100%)`;
    c.style.maskImage = mask;
    c.style.setProperty("-webkit-mask-image", mask);
    if (z.dir === 1 && z.t >= 1) {
      this.zoom = null;
      this.baseOffset();
      this.room.stop();
      this.room.show(false);
    } else if (z.dir === -1 && z.t <= 0) {
      this.zoom = null;
      this.baseOffset();
      c.style.opacity = "0";
      c.style.maskImage = "";
      c.style.setProperty("-webkit-mask-image", "");
      this.room.override(null);
      const back = this.pendingBack;
      this.pendingBack = null;
      if (back) {
        const n = this.seq;
        window.setTimeout(() => {
          if (n === this.seq && this.at === null && this.roomMode && !this.zoom && !this.room.playing) this.room.play(back, { end: null });
        }, 350);
      }
    }
  }

  /** Any zoom stops where it is: the canvas and the still are put straight. */
  private cancelZoom() {
    this.pendingBack = null;
    if (!this.zoom) return;
    this.zoom = null;
    this.baseOffset();
    const c = this.canvas;
    c.style.maskImage = "";
    c.style.setProperty("-webkit-mask-image", "");
    this.room.override(null);
    this.room.setFigure(1);
  }

  protected poseCamera() {
    const f = this.zoom?.frozen;
    if (!f) {
      super.poseCamera();
      return;
    }
    // Going back to the room the 3D camera stays where it was (G has already set the room's view).
    const save = { view: this.view, user: this.user, px: this.parallax.x, py: this.parallax.y, fov: this.fovNow };
    this.view = f.view;
    this.user = { az: 0, el: 0, zoom: 1 };
    this.parallax.x = this.parallax.y = 0;
    this.fovNow = f.fov;
    super.poseCamera();
    this.view = save.view;
    this.user = save.user;
    this.parallax.x = save.px;
    this.parallax.y = save.py;
    this.fovNow = save.fov;
  }

  /** The camera as it is now (view with the visitor's turn and zoom folded in). */
  private cameraNow(): { view: View; fov: number } {
    const v = this.view;
    return {
      view: { target: v.target.clone(), dist: v.dist * this.user.zoom, az: v.az + this.user.az + this.parallax.x, el: THREE.MathUtils.clamp(v.el + this.user.el + this.parallax.y, 0.05, 1.45) },
      fov: this.fovNow,
    };
  }

  setInsets(i: { right: number; bottom: number; top: number }) {
    this.room?.setInsets(i.right, i.bottom);
    super.setInsets(i);
  }

  protected applyPlace(instant: boolean) {
    super.applyPlace(instant);
    // The pale fog of the drawn room would wash out the Kling surfaces; the blurred room behind is enough depth.
    this.scene.fog = null;
  }

  setPlace(p: Place, instant = false) {
    const wasRoom = this.place.level === "room";
    const prevProject = this.place.project ?? null;
    const toRoom = p.level === "room";
    // Going back to the room from a project that can be seen: the camera is held for the zoom out.
    const seen = !this.roomMode || this.zoom?.dir === 1;
    const frozen = toRoom && !wasRoom && !instant && !this.reduced && seen && prevProject ? this.cameraNow() : null;
    if (!toRoom && wasRoom) this.cancelZoom();
    super.setPlace(p, instant || (wasRoom && !toRoom) || !!frozen);
    if (toRoom) {
      if (frozen && prevProject) this.leaveZoom(prevProject, frozen);
      else {
        this.seq++;
        this.cancelZoom();
        if (!wasRoom) this.room.stop();
        this.enterRoom(instant);
      }
    } else if (wasRoom && p.project) this.enterZoom(p.project);
  }

  /* ---------------- the door and the walk-in ---------------- */

  setDoor() {
    super.setDoor();
    this.seq++;
    this.cancelZoom();
    this.dayHold = 0;
    this.at = null;
    this.roomMode = true;
    this.room.show(true);
    this.fadeCanvas(false, true);
    // The end of a visit fades from the room to the door; the first door (page load) is there at once.
    this.room.door(this.doorShown);
    this.doorShown = true;
  }

  playIntro(done: () => void) {
    if (this.reduced) {
      super.playIntro(done);
      return;
    }
    this.atDoor = false;
    const n = ++this.seq;
    // Kept so "Skip intro" can open the chat: the walk-in's onEnd is cancelled by seq++ (AIL-391 S-1).
    this.introDone = done;
    this.room.play("walkin", {
      dir: "assistant-g-kling",
      end: null,
      onEnd: () => {
        if (n !== this.seq) return;
        const fin = this.introDone;
        this.introDone = null;
        super.skipIntro();
        this.room.setLayout("room");
        fin?.();
      },
    });
  }

  private introDone: (() => void) | null = null;

  skipIntro() {
    const fin = this.introDone;
    this.introDone = null;
    this.seq++;
    this.room.stop();
    this.room.setPose(null);
    this.room.setLayout("room", false);
    super.skipIntro();
    fin?.();
  }

  /* ---------------- Mariam ---------------- */

  mariamTo(project: ProjectId | null) {
    const from = this.at;
    this.at = project;
    this.pendingBack = null;
    if (project) {
      // She walks over while the camera is in the model; back in the room she stands beside it.
      return;
    }
    if (from && WALKS[from]) {
      const w = WALKS[from]!;
      this.room.setPose(KlingRoom.besideStill(from));
      if (this.zoom) {
        // She walks back once the room is there again.
        this.pendingBack = w.back;
        return;
      }
      const n = this.seq;
      window.setTimeout(() => {
        if (n === this.seq && this.at === null && this.roomMode && !this.zoom && !this.room.playing) this.room.play(w.back, { end: null });
      }, 700);
    } else this.room.setPose(null);
  }

  gesture(g: "point" | "present" | "nod" | "wave", at?: Target | THREE.Vector3 | string) {
    super.gesture(g, at);
    // A goodbye from inside a project: she stays beside the model she walked to. Her walk back would be cut
    // half-way by the door picture a few seconds later.
    if (g === "wave" && this.pendingBack) this.pendingBack = null;
    if (!this.roomMode || this.zoom || this.pendingBack || this.atDoor || this.intro || this.room.layout !== "room") return;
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
    if (!this.roomMode || this.zoom || this.pendingBack || this.room.layout !== "room" || this.intro || this.atDoor) return;
    const talk = this.mariam.talking;
    const clip = this.at === null ? "talk-rest" : this.at === "varketili" ? "talk-varketili" : null;
    if (talk && clip && !this.room.playing) {
      this.talkingClip = true;
      this.room.play(clip, { loop: true, end: this.at ? KlingRoom.besideStill(this.at) : null, onEnd: () => (this.talkingClip = false) });
    } else if (!talk && this.talkingClip) this.room.release();
  }

  /* ---------------- pointing in the room ---------------- */

  targets(): Target[] {
    // Inside a project (also while it zooms in) the project's own targets: the page reads them right
    // after the place changes, so blocks are reachable by keyboard once the 3D view is in.
    if (!this.roomMode || this.place.level !== "room") return super.targets();
    return (Object.keys(MODEL_RECTS) as ProjectId[]).map((id) => {
      const r = MODEL_RECTS[id];
      return { key: `m-${id}`, kind: "model" as const, id, pos: new THREE.Vector3((r.x0 + r.x1) / 2, r.y0 + 0.02, STILL_Z) };
    });
  }

  protected pick(x: number, y: number): Target | null {
    if (this.zoom) return null; // nothing to pick while the view zooms
    if (!this.roomMode) return super.pick(x, y);
    if (this.place.level !== "room") return null;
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
    if (this.zoom) {
      // Labels come back once the view stands still.
      for (const { el } of this.anchors.values()) el.style.visibility = "hidden";
      return;
    }
    if (!this.roomMode) {
      super.updateAnchors();
      return;
    }
    this.room.setPan(this.panNow(), this.hovered?.kind === "model" ? (MODEL_RECTS[this.hovered.id as ProjectId].x0 + MODEL_RECTS[this.hovered.id as ProjectId].x1) / 2 : null);
    this.room.tick();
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
