/*
 * The showroom of assistant G as one real-time scene: the room by day, the three project models on
 * their tables in an architectural-model look, and Mariam. It frames the camera on the room, a
 * project, a block, a floor or an apartment, lifts the floors above an opened floor away, lights
 * the models with the real sun for any hour (the room itself stays in daylight) and reports what
 * the pointer is over. Everything here is drawn in code (no Kling in G).
 */

import * as THREE from "three";
import {
  BLOCKS,
  BLOCK_D,
  BLOCK_L,
  BALCONY_D,
  CEILING,
  MODEL_SCALE,
  PROJECTS,
  STOREY,
  TABLE_H,
  UNITS,
  blockById,
  unitPlan,
  unitsOn,
  type Opening,
  type ProjectId,
  type Unit,
} from "./data";
import type { Place } from "./engine";
import { Mariam } from "./mariam";
import { sunVector } from "./sun";

export type TargetKind = "model" | "block" | "floor" | "unit";
export type Target = { key: string; kind: TargetKind; id: string; pos: THREE.Vector3 };

export type SceneEvents = {
  hover: (t: Target | null) => void;
  pick: (t: Target) => void;
  zoomOut: () => void;
};

const ACCENT = new THREE.Color("#2ecc71");
const STATUS_COLOR = { available: "#bfe6cb", reserved: "#f1dcae", sold: "#d6d2cc" } as const;

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** The Varketili site's centre, so the model sits in the middle of its table. */
const SITE_C = { x: 15, z: -4 };

type View = { target: THREE.Vector3; dist: number; az: number; el: number };

type BlockParts = {
  group: THREE.Group;
  floors: THREE.Mesh[]; // index = floor number (0 and 1 unused for picking)
  windows: THREE.InstancedMesh;
  lit: THREE.InstancedMesh;
  balconies: THREE.InstancedMesh;
  winFloor: number[];
  litFloor: number[];
  balFloor: number[];
  winMat: THREE.Matrix4[];
  litMat: THREE.Matrix4[];
  balMat: THREE.Matrix4[];
  roof: THREE.Mesh;
  crane?: THREE.Group;
};

export class ShowroomScene {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(45, 1, 0.01, 200);
  mariam: Mariam = this.makeMariam();
  /** Room labels on a flat plan also keep clear of the open flat's tag (the Kling and Blender versions). */
  protected roomLabelsAvoidTag = false;
  anchors = new Map<string, { el: HTMLElement; pos: THREE.Vector3; always?: boolean; clamp?: boolean; edge?: boolean }>();

  protected canvas: HTMLCanvasElement;
  protected ev: SceneEvents;
  protected raf = 0;
  protected clock = new THREE.Timer();
  protected hemi: THREE.HemisphereLight;
  protected sun: THREE.DirectionalLight;
  protected fill: THREE.DirectionalLight;
  protected models = new Map<ProjectId, { group: THREE.Group; hit: THREE.Mesh; box: THREE.Box3; outline: THREE.LineSegments; top: THREE.Vector3 }>();
  protected blocks = new Map<string, BlockParts>();
  protected varketili!: THREE.Group;
  protected detail: THREE.Group | null = null;
  protected detailKey = "";
  protected unitTiles = new Map<string, THREE.Mesh>();
  protected markers = new THREE.Group();
  protected lamps: THREE.Mesh[] = [];
  protected lampMat = new THREE.MeshStandardMaterial({ color: "#f4efe6", emissive: new THREE.Color("#ffd27a"), emissiveIntensity: 0 });
  protected litMat = new THREE.MeshStandardMaterial({ color: "#6d7680", roughness: 0.3, emissive: new THREE.Color("#ffcf7a"), emissiveIntensity: 0 });
  protected hiMat = new THREE.MeshStandardMaterial({ color: "#d9f3e2", roughness: 0.6, emissive: ACCENT, emissiveIntensity: 0.28 });
  /** A single floor stands out more than a whole block: a clear green band, not a pale tint of the façade. */
  protected floorHiMat = new THREE.MeshStandardMaterial({ color: "#6fd697", roughness: 0.55, emissive: ACCENT, emissiveIntensity: 0.5 });
  protected markerMat = new THREE.MeshStandardMaterial({ color: "#2ecc71", emissive: ACCENT, emissiveIntensity: 0.8, transparent: true, opacity: 0.85 });
  protected doors: THREE.Mesh[] = [];

  protected place: Place = { level: "room" };
  protected view: View = { target: new THREE.Vector3(), dist: 5, az: 0, el: 0.3 };
  /** Lens: the room view widens it on narrow screens so all three models fit without leaving the room. */
  protected fovNow = 45;
  protected roomFov = 45;
  protected glide: { from: View; to: View; t: number; len: number } | null = null;
  protected user = { az: 0, el: 0, zoom: 1 };
  protected parallax = { x: 0, y: 0, tx: 0, ty: 0 };
  protected insets = { right: 0, bottom: 0, top: 0 };
  protected size = { w: 1, h: 1 };
  protected hovered: Target | null = null;
  protected hoverMeshes: { mesh: THREE.Mesh; mat: THREE.Material | THREE.Material[] }[] = [];
  protected highlight: string[] = [];
  protected lift = { block: "", floor: 0, k: 0, target: 0 };
  protected sunState = { az: 200, alt: 45, active: false };
  protected nightK = 0;
  protected intro: { t: number; len: number; done: () => void } | null = null;
  protected atDoor = false;
  protected reduced = false;
  protected raycaster = new THREE.Raycaster();
  protected pointer = { x: 0, y: 0, down: false, sx: 0, sy: 0, moved: false, id: -1 };
  protected pinch: { d: number; zoom: number } | null = null;
  protected touches = new Map<number, { x: number; y: number }>();
  protected needsHover = false;
  protected disposed = false;

  constructor(canvas: HTMLCanvasElement, ev: SceneEvents, opts: { reduced: boolean; mobile: boolean }) {
    this.canvas = canvas;
    this.ev = ev;
    this.reduced = opts.reduced;
    this.mariam.still = opts.reduced;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.mobile ? 1.6 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene.background = new THREE.Color("#eef1f2");
    this.hemi = new THREE.HemisphereLight("#ffffff", "#cfc6ba", 1.25);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight("#fff6ea", 2.3);
    this.sun.castShadow = true;
    const sm = opts.mobile ? 1536 : 2048;
    this.sun.shadow.mapSize.set(sm, sm);
    this.scene.add(this.sun, this.sun.target);
    // Soft window light on the room so it stays bright whatever the model's sun does.
    this.fill = new THREE.DirectionalLight("#eaf2ff", 0.55);
    this.fill.position.set(-3, 5, -8);
    this.scene.add(this.fill);

    this.buildRoom();
    this.buildModels();
    this.scene.add(this.mariam.root);
    this.mariam.place(new THREE.Vector3(-1.05, 0, 1.55), new THREE.Vector3(0, 0, 6));
    this.markers.visible = true;

    this.bind();
    this.resize();
    this.applyPlace(true);
    this.loop();
  }

  /* ---------------- building ---------------- */

  /** The figure; a variant of the scene can bring its own. */
  protected makeMariam(): Mariam {
    return new Mariam();
  }

  protected mat(color: string, rough = 0.85) {
    return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 });
  }

  protected box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0, shadow = true) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    return m;
  }

  protected buildRoom() {
    const room = new THREE.Group();
    const floorMat = this.mat("#dcd4c8", 0.9);
    const wallMat = this.mat("#f4f1eb", 0.95);
    const frameMat = this.mat("#8b8f93", 0.5);
    const wood = this.mat("#b88c5e", 0.7);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 18), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, 0);
    floor.receiveShadow = true;
    room.add(floor);
    // Back wall with four tall windows onto the city.
    const H = 4.2;
    const wz = -5.2;
    const wins = [-5.4, -2, 2, 5.4];
    const ww = 2.3;
    let x = -9;
    for (const c of wins) {
      const w = c - ww / 2 - x;
      room.add(this.box(w, H, 0.3, wallMat, x + w / 2, H / 2, wz, false));
      room.add(this.box(ww, 0.45, 0.3, wallMat, c, 0.225, wz, false));
      room.add(this.box(ww, 0.5, 0.3, wallMat, c, H - 0.25, wz, false));
      room.add(this.box(0.06, H - 0.95, 0.08, frameMat, c, (H - 0.95) / 2 + 0.45, wz + 0.12, false));
      x = c + ww / 2;
    }
    room.add(this.box(9 - x, H, 0.3, wallMat, x + (9 - x) / 2, H / 2, wz, false));
    // Sky and a quiet city beyond the glass.
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(80, 30), new THREE.MeshBasicMaterial({ color: "#e4eef6", fog: false }));
    sky.position.set(0, 8, -40);
    room.add(sky);
    const city = this.mat("#d9dfe4", 1);
    for (let i = 0; i < 30; i++) {
      const h = 4 + ((i * 37) % 13);
      room.add(this.box(3 + (i % 3) * 1.4, h, 3, city, -45 + i * 3.1, h / 2 - 4, -34 - (i % 5) * 3, false));
    }
    // Side walls, ceiling and the front wall with the glass door.
    room.add(this.box(0.3, H, 18, wallMat, -9, H / 2, 1.8, false));
    room.add(this.box(0.3, H, 18, wallMat, 9, H / 2, 1.8, false));
    const ceil = this.box(18.3, 0.2, 18, new THREE.MeshBasicMaterial({ color: "#ecebe7" }), 0, H + 0.1, 1.8, false);
    ceil.receiveShadow = false;
    room.add(ceil);
    for (const lx of [-4.5, 0, 4.5])
      for (const lz of [-2.5, 2])
        room.add(new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), new THREE.MeshBasicMaterial({ color: "#ffffff" })).translateX(lx).translateY(H - 0.01).translateZ(lz).rotateX(Math.PI / 2));
    const fz = 7;
    room.add(this.box(7.8, H, 0.3, wallMat, -5.1, H / 2, fz, false));
    room.add(this.box(7.8, H, 0.3, wallMat, 5.1, H / 2, fz, false));
    room.add(this.box(2.4, H - 2.6, 0.3, wallMat, 0, 2.6 + (H - 2.6) / 2, fz, false));
    const glass = new THREE.MeshStandardMaterial({ color: "#cfe0e8", roughness: 0.05, transparent: true, opacity: 0.35 });
    for (const s of [-1, 1]) {
      const d = this.box(1.18, 2.55, 0.05, glass, s * 0.6, 1.3, fz, false);
      this.doors.push(d);
      room.add(d);
      room.add(this.box(0.05, 2.55, 0.07, frameMat, s * 1.2, 1.3, fz, false));
    }
    // Outside the door: pavement.
    const pave = new THREE.Mesh(new THREE.PlaneGeometry(30, 12), this.mat("#cfcac2", 1));
    pave.rotation.x = -Math.PI / 2;
    pave.position.set(0, -0.01, 13);
    room.add(pave);
    // Reception desk, a plant and a bench.
    room.add(this.box(2.2, 1.05, 0.7, this.mat("#efe9e0", 0.8), -6.3, 0.525, -3.6));
    room.add(this.box(2.3, 0.05, 0.8, wood, -6.3, 1.08, -3.6));
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.2, 0.5, 20), this.mat("#d9d2c7", 0.9));
    pot.position.set(7.6, 0.25, -4.3);
    pot.castShadow = true;
    room.add(pot);
    for (const [px, py, pz, r] of [
      [7.6, 1.0, -4.3, 0.45],
      [7.45, 1.45, -4.2, 0.32],
      [7.8, 1.3, -4.4, 0.3],
    ]) {
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), this.mat("#9db39f", 0.9));
      leaf.position.set(px, py, pz);
      leaf.castShadow = true;
      room.add(leaf);
    }
    room.add(this.box(2.4, 0.42, 0.5, wood, 6.4, 0.21, 3.6));
    // Tables for the models.
    for (const p of PROJECTS) {
      const t = p.table;
      room.add(this.box(t.w, 0.06, t.d, wood, t.x, TABLE_H - 0.03, t.z));
      room.add(this.box(t.w - 0.2, TABLE_H - 0.06, t.d - 0.2, this.mat("#efe9e0", 0.85), t.x, (TABLE_H - 0.06) / 2, t.z));
    }
    this.scene.add(room);
  }

  protected buildModels() {
    const white = this.mat("#f5f2ec", 0.88);
    const base = this.mat("#e7e2da", 0.95);
    const green = this.mat("#b9c9b5", 0.95);
    const path = this.mat("#efebe4", 0.95);
    const road = this.mat("#c9c5bf", 0.95);
    const glass = this.mat("#6d7680", 0.35);
    const tree = this.mat("#a9bca7", 0.9);
    const trunk = this.mat("#a58a6d", 0.9);
    const mkGroup = (p: (typeof PROJECTS)[number]) => {
      const g = new THREE.Group();
      g.scale.setScalar(MODEL_SCALE);
      g.position.set(p.table.x, TABLE_H, p.table.z);
      this.scene.add(g);
      return g;
    };
    const trees = (g: THREE.Group, pts: [number, number][], r = 3) => {
      for (const [x, z] of pts) {
        const s = r * (0.8 + ((x * 13 + z * 7) % 5) / 10);
        const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, s, 6), trunk);
        tr.position.set(x, s / 2, z);
        const c = new THREE.Mesh(new THREE.IcosahedronGeometry(s * 0.75, 1), tree);
        c.position.set(x, s * 1.15, z);
        c.castShadow = tr.castShadow = true;
        c.receiveShadow = true;
        g.add(tr, c);
      }
    };
    const lamp = (g: THREE.Group, x: number, z: number) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 5, 6), road);
      post.position.set(x, 2.5, z);
      post.castShadow = true;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), this.lampMat);
      head.position.set(x, 5.2, z);
      this.lamps.push(head);
      g.add(post, head);
    };
    /** A simple tower with storey joints and windows, for the finished projects. */
    const tower = (g: THREE.Group, x: number, z: number, w: number, d: number, floors: number, y0 = 0) => {
      for (let f = 0; f < floors; f++) {
        const m = this.box(w, STOREY - 0.35, d, white, x, y0 + f * STOREY + (STOREY - 0.35) / 2, z);
        g.add(m);
        const n = Math.max(2, Math.floor(w / 3.2));
        for (let i = 0; i < n; i++) {
          const wx = x - w / 2 + (i + 0.5) * (w / n);
          for (const s of [-1, 1]) g.add(this.box(1.5, 1.8, 0.3, glass, wx, y0 + f * STOREY + 1.6, z + s * (d / 2 + 0.05), false));
        }
      }
      g.add(this.box(w + 0.4, 0.9, d + 0.4, white, x, y0 + floors * STOREY + 0.2, z));
    };

    // Green Yard: two 19-storey towers on a podium with the painted courtyard.
    {
      const p = PROJECTS[0];
      const g = mkGroup(p);
      g.add(this.box(108, 1.2, 86, base, 0, 0.6, 0, false));
      g.add(this.box(70, 0.3, 26, green, 0, 1.3, 12, false));
      g.add(this.box(84, 0.3, 10, road, 0, 1.3, 36, false));
      tower(g, -20, -12, 24, 22, 19, 1.2);
      tower(g, 18, -10, 24, 22, 19, 1.2);
      g.add(this.box(66, 3.2 * 2, 14, white, 0, 1.2 + 3.2, 12 - 26, true));
      trees(g, [[-30, 14], [-18, 20], [-6, 10], [8, 18], [22, 12], [32, 20], [-40, 30], [40, 30]]);
      for (const lx of [-36, -12, 12, 36]) lamp(g, lx, 31);
      this.registerModel("green-yard", g);
    }
    // Vasilisko: two 12-storey slabs in an L.
    {
      const p = PROJECTS[2];
      const g = mkGroup(p);
      g.add(this.box(104, 1.2, 84, base, 0, 0.6, 0, false));
      g.add(this.box(40, 0.3, 30, green, 10, 1.3, -2, false));
      g.add(this.box(96, 0.3, 9, road, 0, 1.3, 35, false));
      tower(g, -16, -20, 52, 16, 12, 1.2);
      tower(g, 30, 4, 16, 40, 12, 1.2);
      trees(g, [[-30, 6], [-14, 12], [2, 2], [8, 16], [-36, 22], [16, 24]]);
      for (const lx of [-34, -10, 14, 38]) lamp(g, lx, 31);
      this.registerModel("vasilisko", g);
    }
    // SEU Varketili: seven blocks around the courtyard, each floor its own piece.
    {
      const p = PROJECTS[1];
      const g = mkGroup(p);
      this.varketili = g;
      const site = new THREE.Group();
      site.position.set(-SITE_C.x, 0, -SITE_C.z);
      g.add(site);
      site.add(this.box(196, 1.2, 116, base, SITE_C.x, 0.6, SITE_C.z, false));
      site.add(this.box(190, 0.3, 10, road, SITE_C.x, 1.3, 51, false));
      site.add(this.box(10, 0.3, 100, road, -80, 1.3, SITE_C.z, false));
      site.add(this.box(70, 0.3, 30, green, -8, 1.3, -4, false));
      site.add(this.box(36, 0.3, 26, green, 44, 1.3, -4, false));
      site.add(this.box(120, 0.32, 3, path, 6, 1.33, -4, false));
      site.add(this.box(3, 0.32, 40, path, 20, 1.33, -4, false));
      trees(site, [[-36, -8], [-24, 2], [-12, -12], [0, 4], [10, -10], [30, 2], [52, -12], [58, 4], [-66, 50], [-40, 50], [-14, 46], [12, 46], [38, 46], [64, 46], [92, 30], [100, -30]]);
      for (const lx of [-70, -44, -18, 8, 34, 60, 86]) lamp(site, lx, 46);
      for (const lz of [-40, -14, 12]) lamp(site, -74, lz);
      for (const b of BLOCKS) this.buildBlock(site, b, white, glass);
      site.add(this.markers);
      this.registerModel("varketili", g);
    }
  }

  protected buildBlock(site: THREE.Group, b: (typeof BLOCKS)[number], white: THREE.Material, glass: THREE.Material) {
    const g = new THREE.Group();
    g.position.set(b.x, 1.2, b.z);
    site.add(g);
    const floors: THREE.Mesh[] = [];
    const ground = this.box(BLOCK_L - 1, STOREY - 0.3, BLOCK_D - 1, this.mat("#e9e4dc", 0.9), 0, (STOREY - 0.3) / 2, 0);
    g.add(ground);
    floors[1] = ground;
    for (let f = 2; f <= b.floors; f++) {
      const m = this.box(BLOCK_L, STOREY - 0.3, BLOCK_D, white, 0, (f - 1) * STOREY + (STOREY - 0.3) / 2, 0);
      m.userData = { kind: "floor", block: b.id, floor: f };
      g.add(m);
      floors[f] = m;
    }
    const roof = this.box(BLOCK_L + 0.4, 1, BLOCK_D + 0.4, white, 0, b.floors * STOREY + 0.2, 0);
    g.add(roof);
    // Windows (some lit at night) and balcony slabs, as instances so floors can lift away.
    const winGeo = new THREE.BoxGeometry(1.5, 1.8, 0.3);
    const wm: THREE.Matrix4[] = [];
    const lm: THREE.Matrix4[] = [];
    const wf: number[] = [];
    const lf: number[] = [];
    const bm: THREE.Matrix4[] = [];
    const bf: number[] = [];
    let seed = b.seed * 31 + 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let f = 2; f <= b.floors; f++) {
      const y = (f - 1) * STOREY + 1.55;
      for (let i = 0; i < 11; i++) {
        const x = -BLOCK_L / 2 + 1.6 + i * ((BLOCK_L - 3.2) / 10);
        for (const s of [-1, 1]) {
          const mtx = new THREE.Matrix4().makeTranslation(x, y, s * (BLOCK_D / 2 + 0.02));
          if (rnd() < 0.42) {
            lm.push(mtx);
            lf.push(f);
          } else {
            wm.push(mtx);
            wf.push(f);
          }
        }
      }
      for (const s of [-1, 1]) {
        const mtx = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(s * (BLOCK_L / 2 + 0.02), y, 0);
        wm.push(mtx);
        wf.push(f);
      }
      // Balconies in front of each flat's living room and kitchen.
      for (let slot = 0; slot < 7; slot++) {
        const u = unitsOn(b.id, f)[slot];
        if (!u) continue;
        const pl = unitPlan(u, b.floors).balcony;
        const mtx = new THREE.Matrix4().makeScale(pl.x1 - pl.x0, 1, BALCONY_D).setPosition((pl.x0 + pl.x1) / 2, (f - 1) * STOREY - 0.1, (pl.z0 + pl.z1) / 2);
        bm.push(mtx);
        bf.push(f);
      }
    }
    const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], shadow: boolean) => {
      const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
      list.forEach((m, i) => im.setMatrixAt(i, m));
      im.count = list.length;
      im.castShadow = shadow;
      im.receiveShadow = true;
      g.add(im);
      return im;
    };
    const windows = inst(winGeo, glass, wm, false);
    const lit = inst(winGeo, this.litMat, lm, false);
    const balGeo = new THREE.BoxGeometry(1, 0.25, 1);
    const balconies = inst(balGeo, white, bm, true);
    let crane: THREE.Group | undefined;
    if (b.status === "under_construction" && (b.id === "v6" || b.id === "v8" || b.id === "v9")) {
      crane = new THREE.Group();
      const steel = this.mat("#d8b45a", 0.6);
      const h = b.floors * STOREY + 18;
      crane.add(this.box(1.6, h, 1.6, steel, 0, h / 2, 0));
      crane.add(this.box(34, 1.2, 1.2, steel, 8, h, 0));
      crane.add(this.box(2.5, 2.5, 2.5, this.mat("#9a9a9a", 0.7), -8, h - 1.5, 0));
      crane.position.set(BLOCK_L / 2 + 4, 0, -BLOCK_D / 2 - 3);
      g.add(crane);
    }
    this.blocks.set(b.id, { group: g, floors, windows, lit, balconies, winFloor: wf, litFloor: lf, balFloor: bf, winMat: wm, litMat: lm, balMat: bm, roof, crane });
  }

  protected registerModel(id: ProjectId, g: THREE.Group) {
    g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g);
    const size = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    const hit = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.copy(c);
    hit.userData = { kind: "model", id };
    this.scene.add(hit);
    const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(size.x * 1.02, size.y * 1.02, size.z * 1.02)), new THREE.LineBasicMaterial({ color: ACCENT, transparent: true, opacity: 0 }));
    outline.position.copy(c);
    this.scene.add(outline);
    this.models.set(id, { group: g, hit, box, outline, top: new THREE.Vector3(c.x, box.max.y + 0.06, c.z) });
  }

  /* ---------------- the open floor in detail ---------------- */

  protected buildDetail(blockId: string, floor: number) {
    const key = `${blockId}-${floor}`;
    if (this.detailKey === key) return;
    this.clearDetail();
    const b = blockById(blockId)!;
    const parts = this.blocks.get(blockId)!;
    const g = new THREE.Group();
    g.position.y = (floor - 1) * STOREY;
    const white = this.mat("#f7f4ef", 0.9);
    const part = this.mat("#ebe6de", 0.9);
    const glassM = new THREE.MeshStandardMaterial({ color: "#d7e6ec", transparent: true, opacity: 0.3, roughness: 0.1 });
    const caster = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    g.add(this.box(BLOCK_L, 0.25, BLOCK_D, white, 0, -0.125, 0));
    const units = unitsOn(blockId, floor);
    const plans = units.map((u) => ({ u, p: unitPlan(u, b.floors) }));
    this.unitTiles.clear();
    // Floor of each flat, coloured by status (the labels carry the status in words).
    for (const { u, p } of plans) {
      const r = p.rect;
      const tile = this.box(r.x1 - r.x0 - 0.1, 0.08, r.z1 - r.z0 - 0.1, this.mat(STATUS_COLOR[u.status], 0.95), (r.x0 + r.x1) / 2, 0.04, (r.z0 + r.z1) / 2, false);
      tile.userData = { kind: "unit", id: u.id };
      g.add(tile);
      this.unitTiles.set(u.id, tile);
      // Balcony slab and glass railing.
      const bl = p.balcony;
      g.add(this.box(bl.x1 - bl.x0, 0.22, bl.z1 - bl.z0, white, (bl.x0 + bl.x1) / 2, -0.11, (bl.z0 + bl.z1) / 2));
      const edgeZ = u.facing === "N" ? bl.z0 : bl.z1;
      g.add(this.box(bl.x1 - bl.x0, 1.1, 0.05, glassM, (bl.x0 + bl.x1) / 2, 0.55, edgeZ, false));
      // Interior partitions.
      for (const room of p.rooms) {
        const rr = room.rect;
        if (rr.x1 < r.x1 - 0.05) g.add(this.box(0.1, CEILING - 0.1, rr.z1 - rr.z0, part, rr.x1, (CEILING - 0.1) / 2, (rr.z0 + rr.z1) / 2));
      }
      const split = u.facing === "N" ? r.z0 + 4.4 : r.z1 - 4.4;
      g.add(this.box(r.x1 - r.x0, CEILING - 0.1, 0.1, part, (r.x0 + r.x1) / 2, (CEILING - 0.1) / 2, split));
      // Party wall at the flat's east edge.
      if (r.x1 < BLOCK_L / 2 - 0.1) g.add(this.box(0.2, CEILING, r.z1 - r.z0, white, r.x1, CEILING / 2, (r.z0 + r.z1) / 2));
    }
    // Facades with the real openings.
    const ops: Record<"N" | "S" | "E" | "W", Opening[]> = { N: [], S: [], E: [], W: [] };
    for (const { p } of plans) for (const room of p.rooms) for (const w of room.windows) ops[w.side].push(w);
    const wallT = 0.25;
    const facade = (side: "N" | "S" | "E" | "W") => {
      const along = side === "N" || side === "S";
      const len = along ? BLOCK_L : BLOCK_D;
      const fixed = side === "N" ? -BLOCK_D / 2 : side === "S" ? BLOCK_D / 2 : side === "E" ? BLOCK_L / 2 : -BLOCK_L / 2;
      const list = [...ops[side]].sort((a, c) => a.c - c.c);
      let s = -len / 2;
      const seg = (a: number, c: number, y0: number, y1: number) => {
        if (c - a < 0.01 || y1 - y0 < 0.01) return;
        const m = along
          ? this.box(c - a, y1 - y0, wallT, white, (a + c) / 2, (y0 + y1) / 2, fixed)
          : this.box(wallT, y1 - y0, c - a, white, fixed, (y0 + y1) / 2, (a + c) / 2);
        g.add(m);
      };
      for (const o of list) {
        seg(s, o.c - o.w / 2, 0, CEILING);
        seg(o.c - o.w / 2, o.c + o.w / 2, 0, o.sill);
        seg(o.c - o.w / 2, o.c + o.w / 2, o.head, CEILING);
        s = o.c + o.w / 2;
      }
      seg(s, len / 2, 0, CEILING);
    };
    (["N", "S", "E", "W"] as const).forEach(facade);
    // Corridor walls with a door to each flat.
    for (const z of [-1.5, 1.5]) g.add(this.box(BLOCK_L, CEILING, 0.15, part, 0, CEILING / 2, z));
    // Invisible ceiling and the balconies above: they cast the shadows, so the sun gets in only
    // through the openings and the high summer sun is cut off.
    const ceil = this.box(BLOCK_L + 0.5, 0.3, BLOCK_D + 0.5, caster, 0, CEILING + 0.15, 0);
    ceil.receiveShadow = false;
    g.add(ceil);
    if (floor < b.floors)
      for (const { p } of plans) {
        const bl = p.balcony;
        const m = this.box(bl.x1 - bl.x0, 0.25, bl.z1 - bl.z0, caster, (bl.x0 + bl.x1) / 2, STOREY - 0.1, (bl.z0 + bl.z1) / 2);
        m.receiveShadow = false;
        g.add(m);
      }
    this.furnish(g, plans);
    parts.group.add(g);
    this.detail = g;
    this.detailKey = key;
    parts.floors[floor].visible = false;
  }

  /** Furniture blocks for every flat of the open floor (g is the floor's group). */
  protected furnish(g: THREE.Group, plans: { u: Unit; p: ReturnType<typeof unitPlan> }[]) {
    const furn = this.mat("#e2d6c4", 0.85);
    const furnDark = this.mat("#c9b79f", 0.85);
    for (const { u, p } of plans) {
      for (const room of p.rooms) {
        const r = room.rect;
        const cx = (r.x0 + r.x1) / 2;
        const cz = (r.z0 + r.z1) / 2;
        const w = r.x1 - r.x0;
        const d = r.z1 - r.z0;
        const inner = u.facing === "N" ? r.z1 : r.z0; // wall away from the facade
        const dir = u.facing === "N" ? -1 : 1; // towards the facade
        if (room.kind === "bedroom") {
          const bw = Math.min(1.6, w - 0.8);
          g.add(this.box(bw, 0.45, 2, furn, cx, 0.3, inner + dir * 1.1));
          g.add(this.box(bw, 0.8, 0.1, furnDark, cx, 0.5, inner + dir * 0.1));
        } else if (room.kind === "living") {
          g.add(this.box(Math.min(2.2, w - 0.8), 0.75, 0.9, furnDark, cx, 0.4, inner + dir * 0.55));
          g.add(this.box(0.9, 0.4, 0.6, furn, cx, 0.25, inner + dir * 1.8));
        } else if (room.kind === "kitchen") {
          g.add(this.box(w - 0.3, 0.9, 0.6, furn, cx, 0.5, inner + dir * 0.4));
          g.add(this.box(Math.min(1.2, w - 0.6), 0.75, 0.8, furnDark, cx, 0.42, cz + dir * 0.6));
        } else if (room.kind === "bathroom") {
          g.add(this.box(Math.min(1.6, w - 0.4), 0.55, 0.75, furn, cx, 0.33, r.z0 + d / 2));
        } else if (room.kind === "wc") {
          g.add(this.box(0.4, 0.45, 0.6, furn, cx, 0.28, cz));
        } else if (room.kind === "storage") {
          g.add(this.box(w - 0.3, 1.8, 0.45, furn, cx, 0.95, cz));
        }
      }
    }
  }

  protected clearDetail() {
    if (!this.detail) return;
    const [bid, f] = this.detailKey.split("-");
    const parts = this.blocks.get(bid);
    if (parts) parts.floors[+f].visible = true;
    this.detail.parent?.remove(this.detail);
    this.detail.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.detail = null;
    this.detailKey = "";
    this.unitTiles.clear();
  }

  /** Floors above the open one lift away (k 0..1), windows and balconies with them. */
  protected applyLift() {
    const { block, floor, k } = this.lift;
    for (const [id, parts] of this.blocks) {
      const on = id === block && k > 0.001;
      const dy = on ? easeInOut(k) * 45 : 0;
      const hide = on && k > 0.98;
      for (let f = 2; f < parts.floors.length; f++) {
        const m = parts.floors[f];
        const above = on && f > floor;
        m.position.y = (f - 1) * STOREY + (STOREY - 0.3) / 2 + (above ? dy : 0);
        // The open floor stays hidden while its detailed copy is shown, from the first frame of the lift.
        m.visible = id === block && f === floor && this.detail ? false : !(above && hide);
      }
      const top = parts.floors.length - 1;
      // The roof lifts away with the floors above; for the top floor it is the only thing above.
      parts.roof.position.y = top * STOREY + 0.2 + (on ? dy : 0);
      parts.roof.visible = !(on && hide);
      if (parts.crane) parts.crane.visible = !on;
      const move = (im: THREE.InstancedMesh, list: THREE.Matrix4[], fl: number[]) => {
        const m = new THREE.Matrix4();
        list.forEach((base, i) => {
          const f = fl[i];
          if (on && f >= floor && (f > floor || this.detail)) {
            if (hide || f === floor) m.makeScale(0, 0, 0);
            else m.copy(base).premultiply(new THREE.Matrix4().makeTranslation(0, dy, 0));
          } else m.copy(base);
          im.setMatrixAt(i, m);
        });
        im.instanceMatrix.needsUpdate = true;
      };
      move(parts.windows, parts.winMat, parts.winFloor);
      move(parts.lit, parts.litMat, parts.litFloor);
      move(parts.balconies, parts.balMat, parts.balFloor);
    }
  }

  /* ---------------- places and the camera ---------------- */

  setPlace(p: Place, instant = false) {
    this.place = { ...p };
    this.user = { az: 0, el: 0, zoom: 1 };
    this.applyPlace(instant || this.reduced);
  }

  protected focusBox(): THREE.Box3 {
    const p = this.place;
    const box = new THREE.Box3();
    if (p.level === "room") {
      box.set(new THREE.Vector3(-3.3, 0, -2.1), new THREE.Vector3(3.3, 1.5, -0.6));
      return box;
    }
    if (p.level === "project" && p.project) {
      box.copy(this.models.get(p.project)!.box);
      return box;
    }
    const parts = p.block ? this.blocks.get(p.block) : undefined;
    if (!parts) return box.set(new THREE.Vector3(-1, 0, -2), new THREE.Vector3(1, 1, -1));
    const b = blockById(p.block!)!;
    const local = new THREE.Box3();
    if (p.level === "block") local.set(new THREE.Vector3(-BLOCK_L / 2, 0, -BLOCK_D / 2), new THREE.Vector3(BLOCK_L / 2, b.floors * STOREY, BLOCK_D / 2));
    else if (p.level === "floor") {
      const y = (p.floor! - 1) * STOREY;
      local.set(new THREE.Vector3(-BLOCK_L / 2 - 1, y, -BLOCK_D / 2 - 2), new THREE.Vector3(BLOCK_L / 2 + 1, y + CEILING, BLOCK_D / 2 + 2));
    } else if (p.level === "unit" && p.unit) {
      const u = UNITS.find((x) => x.id === p.unit)!;
      const pl = unitPlan(u, b.floors);
      const y = (u.floor - 1) * STOREY;
      local.set(new THREE.Vector3(pl.rect.x0, y, Math.min(pl.rect.z0, pl.balcony.z0)), new THREE.Vector3(pl.rect.x1, y + CEILING, Math.max(pl.rect.z1, pl.balcony.z1)));
    }
    parts.group.updateMatrixWorld(true);
    return local.applyMatrix4(parts.group.matrixWorld);
  }

  protected viewFor(): View {
    const p = this.place;
    const box = this.focusBox();
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const fw = Math.max(1, this.size.w - this.insets.right);
    const fh = Math.max(1, this.size.h - this.insets.bottom - this.insets.top);
    const vfov = (this.baseFov() * Math.PI) / 180;
    const vf = 2 * Math.atan(Math.tan(vfov / 2) * (fh / this.size.h));
    const hf = 2 * Math.atan(Math.tan(vfov / 2) * (fw / this.size.h));
    if (p.level === "room") {
      // The camera stays inside the showroom (the glass door is at z 7); if the models do not fit
      // from there, the lens widens instead.
      const MAX = 7.4;
      let dist = Math.max(5.2, 3.5 / Math.tan(hf / 2), 2.2 / Math.tan(vf / 2));
      this.roomFov = this.baseFov();
      if (dist > MAX) {
        const t = Math.max((3.5 / MAX) * (this.size.h / fw), (2.2 / MAX) * (this.size.h / fh));
        this.roomFov = Math.min(78, (2 * Math.atan(t) * 180) / Math.PI);
        dist = MAX;
      }
      return { target: new THREE.Vector3(0, 0.85, -1.2), dist, az: 0, el: 0.22 };
    }
    const el = p.level === "project" ? 0.62 : p.level === "block" ? 0.42 : p.level === "floor" ? 1.0 : 0.95;
    const az = p.level === "project" ? 0.12 : p.level === "block" ? 0.25 : 0.0;
    // Fit the box's width and height into the free part of the screen.
    const halfW = Math.hypot(size.x, size.z) / 2;
    const halfH = (size.y * Math.cos(el) + Math.max(size.x, size.z) * Math.sin(el) * 0.5) / 2 + size.y * 0.1;
    const pad = p.level === "unit" ? 1.25 : p.level === "floor" ? 1.12 : 1.2;
    const dist = Math.max(halfW / Math.tan(hf / 2), halfH / Math.tan(vf / 2)) * pad + Math.max(size.x, size.z) * 0.15;
    return { target: c, dist, az, el };
  }

  protected baseFov() {
    return this.size.w / this.size.h < 1 ? 60 : 45;
  }

  protected fovTarget() {
    return this.place.level === "room" && !this.atDoor ? this.roomFov : this.baseFov();
  }

  protected applyPlace(instant: boolean) {
    const p = this.place;
    // The open floor and the lifting floors.
    if (p.level === "floor" || p.level === "unit") {
      this.buildDetail(p.block!, p.floor!);
      if (this.lift.block !== p.block || this.lift.floor !== p.floor) this.lift = { block: p.block!, floor: p.floor!, k: instant ? 1 : 0, target: 1 };
      else this.lift.target = 1;
    } else {
      this.lift.target = 0;
      if (instant) this.lift.k = 0;
      if (this.lift.k <= 0.001 || instant) this.clearDetail();
    }
    this.applyLift();
    // Search highlights show on the project and the block; inside a floor they would only clutter it.
    this.markers.visible = p.level !== "floor" && p.level !== "unit";
    const to = this.viewFor();
    if (instant) {
      this.view = to;
      this.glide = null;
    } else this.glide = { from: { ...this.view, target: this.view.target.clone() }, to, t: 0, len: 1.5 };
    this.scene.fog = p.level === "room" ? null : new THREE.Fog("#eef1f2", to.dist * 1.6, to.dist * 4.5);
    this.updateHoverMeshes(null);
  }

  setInsets(i: { right: number; bottom: number; top: number }) {
    this.insets = i;
    this.resize();
    if (this.atDoor) return;
    if (!this.glide && !this.intro) this.view = this.viewFor();
    else if (this.glide) this.glide.to = this.viewFor();
  }

  protected poseCamera() {
    const v = this.view;
    const az = v.az + this.user.az + this.parallax.x;
    const el = THREE.MathUtils.clamp(v.el + this.user.el + this.parallax.y, 0.05, 1.45);
    const d = v.dist * this.user.zoom;
    const cam = this.camera;
    cam.position.set(v.target.x + Math.sin(az) * Math.cos(el) * d, v.target.y + Math.sin(el) * d, v.target.z + Math.cos(az) * Math.cos(el) * d);
    cam.lookAt(v.target);
    cam.fov = this.fovNow;
    cam.near = Math.max(0.005, d / 200);
    cam.far = Math.max(60, d * 60);
    cam.updateProjectionMatrix();
  }

  /* ---------------- the intro ---------------- */

  setDoor() {
    this.atDoor = true;
    this.intro = null;
    this.doors.forEach((d, i) => (d.position.x = (i ? 1 : -1) * 0.6));
    this.view = { target: new THREE.Vector3(0, 1.5, 0), dist: 10.5, az: 0, el: 0.02 };
    this.fovNow = this.baseFov();
    this.glide = null;
    this.mariam.place(new THREE.Vector3(-5.6, 0, -2.8), new THREE.Vector3(-6.3, 0, -3.6));
  }

  playIntro(done: () => void) {
    this.atDoor = false;
    if (this.reduced) {
      this.skipIntro();
      done();
      return;
    }
    this.intro = { t: 0, len: 7.5, done };
    this.glide = null;
  }

  skipIntro() {
    const done = this.intro?.done;
    this.intro = null;
    this.atDoor = false;
    this.doors.forEach((d, i) => (d.position.x = (i ? 1 : -1) * 1.7));
    this.place = { level: "room" };
    this.view = this.viewFor();
    this.mariam.place(new THREE.Vector3(-1.05, 0, 1.55), this.camera.position.clone().setY(0));
    this.mariam.face(new THREE.Vector3(0, 0, 8));
    done?.();
  }

  protected stepIntro(dt: number) {
    const it = this.intro!;
    it.t += dt;
    const k = it.t / it.len;
    // Doors open in the first 1.4 s, the camera walks in over 5 s, Mariam comes up to greet.
    const dk = Math.min(1, it.t / 1.4);
    this.doors.forEach((d, i) => (d.position.x = (i ? 1 : -1) * (0.6 + easeInOut(dk) * 1.1)));
    const end = this.viewFor();
    const start = { target: new THREE.Vector3(0, 1.5, 0), dist: 10.5, az: 0, el: 0.02 };
    const ck = easeInOut(THREE.MathUtils.clamp((it.t - 0.6) / 5, 0, 1));
    this.view = { target: start.target.clone().lerp(end.target, ck), dist: THREE.MathUtils.lerp(start.dist, end.dist, ck), az: 0, el: THREE.MathUtils.lerp(start.el, end.el, ck) };
    if (it.t > 1.6 && !this.mariam.walking && this.mariam.root.position.x < -2) this.mariam.walkTo(new THREE.Vector3(-1.05, 0, 1.55), new THREE.Vector3(0, 0, 8));
    this.mariam.look(this.camera.position);
    if (k >= 1) {
      this.intro = null;
      it.done();
    }
  }

  /* ---------------- Mariam ---------------- */

  mariamSpot(project: ProjectId | null): THREE.Vector3 {
    if (!project) return new THREE.Vector3(-1.05, 0, 1.55);
    const t = PROJECTS.find((p) => p.id === project)!.table;
    // Beside the table, level with its middle: next to the model, not between it and the visitor.
    return new THREE.Vector3(t.x - t.w / 2 - 0.42, 0, t.z + 0.05);
  }

  mariamTo(project: ProjectId | null) {
    const to = this.mariamSpot(project);
    const cam = this.camera.position.clone();
    const face = new THREE.Vector3(cam.x, 0, cam.z + 2);
    // Around the tables, never through them: step out in front, cross, then step in.
    const from = this.mariam.root.position.clone();
    const hitsTable = (a: THREE.Vector3, b: THREE.Vector3) => {
      for (let i = 1; i < 20; i++) {
        const p = a.clone().lerp(b, i / 20);
        for (const pr of PROJECTS) {
          const t = pr.table;
          if (Math.abs(p.x - t.x) < t.w / 2 + 0.25 && Math.abs(p.z - t.z) < t.d / 2 + 0.25) return true;
        }
      }
      return false;
    };
    if (!hitsTable(from, to)) return this.mariam.walkTo(to, face);
    const front = Math.max(...PROJECTS.map((p) => p.table.z + p.table.d / 2)) + 0.45;
    const a = new THREE.Vector3(from.x, 0, Math.max(from.z, front));
    const b = new THREE.Vector3(to.x, 0, Math.max(to.z, front));
    this.mariam.walkTo(a, null, () => this.mariam.walkTo(b, null, () => this.mariam.walkTo(to, face)));
  }

  gesture(g: "point" | "present" | "nod" | "wave", at?: Target | THREE.Vector3 | string) {
    let pos: THREE.Vector3 | undefined;
    if (typeof at === "string") pos = this.models.get(at as ProjectId)?.top ?? this.blockTop(at);
    else if (at instanceof THREE.Vector3) pos = at;
    else if (at) pos = at.pos;
    if (g === "point" && !pos) pos = this.models.get("varketili")!.top;
    this.mariam.play(g, pos);
    if (pos) this.mariam.look(pos);
    window.setTimeout(() => this.mariam.look(null), 2600);
  }

  glance(t: Target | null) {
    this.mariam.look(t ? t.pos : null);
  }

  protected blockTop(id: string) {
    const parts = this.blocks.get(id);
    if (!parts) return undefined;
    const b = blockById(id)!;
    return parts.group.localToWorld(new THREE.Vector3(0, b.floors * STOREY + 2, 0));
  }

  /* ---------------- targets ---------------- */

  targets(): Target[] {
    const p = this.place;
    const out: Target[] = [];
    const modelT = (id: ProjectId) => ({ key: `m-${id}`, kind: "model" as const, id, pos: this.models.get(id)!.top.clone() });
    if (p.level === "room") return (["green-yard", "varketili", "vasilisko"] as ProjectId[]).map(modelT);
    if (p.level === "project") {
      if (p.project === "varketili")
        for (const id of ["v2", "v3", "v6", "v7", "v4", "v8", "v9"]) out.push({ key: `b-${id}`, kind: "block", id, pos: this.blockTop(id)! });
      for (const id of ["green-yard", "varketili", "vasilisko"] as ProjectId[]) if (id !== p.project) out.push(modelT(id));
      return out;
    }
    if (p.level === "block" && p.block) {
      const parts = this.blocks.get(p.block)!;
      const b = blockById(p.block)!;
      for (let f = b.floors; f >= 2; f--) out.push({ key: `f-${p.block}-${f}`, kind: "floor", id: `${p.block}:${f}`, pos: parts.group.localToWorld(new THREE.Vector3(BLOCK_L / 2 + 2, (f - 0.5) * STOREY, BLOCK_D / 2)) });
      return out;
    }
    if (p.level === "floor" && p.block) {
      const parts = this.blocks.get(p.block)!;
      for (const u of unitsOn(p.block, p.floor!)) {
        const r = unitPlan(u, 99).rect;
        out.push({ key: `u-${u.id}`, kind: "unit", id: u.id, pos: parts.group.localToWorld(new THREE.Vector3((r.x0 + r.x1) / 2, (u.floor - 1) * STOREY + 0.6, (r.z0 + r.z1) / 2)) });
      }
    }
    return out;
  }

  /** Room labels for the open apartment (name and size at each room's middle). */
  roomAnchors(u: Unit): { key: string; kind: string; area: number; pos: THREE.Vector3 }[] {
    const parts = this.blocks.get(u.block)!;
    const b = blockById(u.block)!;
    const pl = unitPlan(u, b.floors);
    const list = pl.rooms.map((r, i) => ({ key: `r-${i}`, kind: r.kind as string, area: r.area, pos: parts.group.localToWorld(new THREE.Vector3((r.rect.x0 + r.rect.x1) / 2, (u.floor - 1) * STOREY + 1.2, (r.rect.z0 + r.rect.z1) / 2)) }));
    const bl = pl.balcony;
    const area = u.rooms.find((r) => r.kind === "balcony")?.area ?? u.openArea;
    list.push({ key: "r-balcony", kind: "balcony", area, pos: parts.group.localToWorld(new THREE.Vector3((bl.x0 + bl.x1) / 2, (u.floor - 1) * STOREY + 0.4, (bl.z0 + bl.z1) / 2)) });
    return list;
  }

  /* ---------------- hover, highlights ---------------- */

  hoverTarget(t: Target | null) {
    if (this.hovered?.key === t?.key) return;
    this.hovered = t;
    // The pointer says "this can be clicked" over a model, a block, a floor or a flat.
    this.renderer.domElement.style.cursor = t ? "pointer" : "";
    this.updateHoverMeshes(t);
    this.ev.hover(t);
  }

  protected updateHoverMeshes(t: Target | null) {
    for (const h of this.hoverMeshes) h.mesh.material = h.mat;
    this.hoverMeshes = [];
    for (const m of this.models.values()) (m.outline.material as THREE.LineBasicMaterial).opacity = 0;
    if (!t) return;
    const swap = (mesh: THREE.Mesh, mat: THREE.Material = this.hiMat) => {
      this.hoverMeshes.push({ mesh, mat: mesh.material });
      mesh.material = mat;
    };
    if (t.kind === "model") (this.models.get(t.id as ProjectId)!.outline.material as THREE.LineBasicMaterial).opacity = 1;
    if (t.kind === "block") this.blocks.get(t.id)?.floors.forEach((m, f) => f >= 2 && swap(m));
    if (t.kind === "floor") {
      const [bid, f] = t.id.split(":");
      const m = this.blocks.get(bid)?.floors[+f];
      if (m) swap(m, this.floorHiMat);
    }
    if (t.kind === "unit") {
      const m = this.unitTiles.get(t.id);
      if (m) swap(m);
    }
  }

  setHighlights(ids: string[]) {
    this.highlight = ids;
    this.markers.clear();
    for (const id of ids) {
      const u = UNITS.find((x) => x.id === id);
      if (!u) continue;
      const b = blockById(u.block)!;
      const r = unitPlan(u, b.floors).rect;
      const z = u.facing === "N" ? -BLOCK_D / 2 - BALCONY_D - 0.4 : BLOCK_D / 2 + BALCONY_D + 0.4;
      const m = new THREE.Mesh(new THREE.BoxGeometry(r.x1 - r.x0 - 0.6, STOREY - 0.6, 0.35), this.markerMat);
      m.position.set(b.x + (r.x0 + r.x1) / 2, 1.2 + (u.floor - 1) * STOREY + STOREY / 2, b.z + z);
      m.userData = { kind: "unit", id: u.id };
      this.markers.add(m);
    }
  }

  /* ---------------- sun ---------------- */

  /** The models' sun: real azimuth and altitude when zoomed in, the showroom's daylight otherwise. */
  setSun(az: number, alt: number, active: boolean) {
    this.sunState = { az, alt, active };
  }

  protected applySun(dt: number) {
    const { active } = this.sunState;
    const az = active ? this.sunState.az : 205;
    const alt = active ? this.sunState.alt : 48;
    const night = active ? THREE.MathUtils.clamp((2 - alt) / 8, 0, 1) : 0;
    this.nightK += (night - this.nightK) * Math.min(1, dt * 6);
    const n = this.nightK;
    const dir = sunVector(az, Math.max(alt, 4));
    // Fit the shadow camera to what is framed, so shadows stay sharp at every zoom.
    const box = this.focusBox();
    const c = box.getCenter(new THREE.Vector3());
    const r = Math.max(0.3, box.getSize(new THREE.Vector3()).length() * (this.place.level === "room" ? 0.75 : 0.85));
    this.sun.position.set(c.x + dir[0] * r * 3, c.y + dir[1] * r * 3, c.z + dir[2] * r * 3);
    this.sun.target.position.copy(c);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -r;
    cam.right = cam.top = r;
    cam.near = r * 0.5;
    cam.far = r * 6;
    cam.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = r * 0.004;
    const low = THREE.MathUtils.clamp(alt / 25, 0, 1);
    this.sun.intensity = (1 - n) * (active ? 1.4 + low * 1.4 : 2.3);
    this.sun.color.setRGB(1, 0.82 + 0.16 * low, 0.66 + 0.3 * low);
    this.hemi.intensity = 1.25 - n * 0.95;
    this.hemi.color.lerpColors(new THREE.Color("#ffffff"), new THREE.Color("#3d5684"), n);
    this.fill.intensity = 0.55 * (1 - n * 0.7);
    this.litMat.emissiveIntensity = n * 1.8;
    this.lampMat.emissiveIntensity = n * 3;
    this.markerMat.emissiveIntensity = 0.6 + Math.sin(performance.now() / 300) * 0.3;
  }

  /* ---------------- input ---------------- */

  protected bind() {
    const c = this.canvas;
    c.addEventListener("pointermove", this.onMove);
    c.addEventListener("pointerdown", this.onDown);
    window.addEventListener("pointerup", this.onUp);
    c.addEventListener("pointerleave", this.onLeave);
    c.addEventListener("wheel", this.onWheel, { passive: false });
    window.addEventListener("resize", this.resize);
    window.addEventListener("deviceorientation", this.onTilt);
    document.addEventListener("visibilitychange", this.onVis);
  }

  protected onVis = () => {
    if (document.hidden) cancelAnimationFrame(this.raf);
    else {
      this.clock.update();
      this.loop();
    }
  };

  protected onTilt = (e: DeviceOrientationEvent) => {
    if (e.gamma == null || e.beta == null || this.place.level !== "room") return;
    this.parallax.tx = THREE.MathUtils.clamp(-e.gamma / 400, -0.08, 0.08);
    this.parallax.ty = THREE.MathUtils.clamp((e.beta - 45) / 900, -0.04, 0.04);
  };

  protected ndc(e: { clientX: number; clientY: number }) {
    const r = this.canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 };
  }

  protected onMove = (e: PointerEvent) => {
    if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.touches.size === 2 && this.pinch) {
      const [a, b] = [...this.touches.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      this.zoomBy(this.pinch.zoom * (this.pinch.d / d), true);
      return;
    }
    const n = this.ndc(e);
    if (this.pointer.down && this.pointer.id === e.pointerId) {
      const dx = e.clientX - this.pointer.sx;
      const dy = e.clientY - this.pointer.sy;
      if (Math.hypot(dx, dy) > 6) this.pointer.moved = true;
      if (this.pointer.moved && !this.intro && !this.atDoor) {
        const lim = this.place.level === "room" ? 0.3 : 0.9;
        this.user.az = THREE.MathUtils.clamp(this.user.az - (e.movementX || 0) * 0.005, -lim, lim);
        this.user.el = THREE.MathUtils.clamp(this.user.el + (e.movementY || 0) * 0.004, -0.25, 0.45);
      }
    } else if (e.pointerType === "mouse" && this.place.level === "room") {
      this.parallax.tx = -n.x * 0.05;
      this.parallax.ty = n.y * 0.025;
    }
    this.pointer.x = n.x;
    this.pointer.y = n.y;
    if (e.pointerType === "mouse") this.needsHover = true;
  };

  protected onDown = (e: PointerEvent) => {
    if (e.pointerType === "touch") {
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.touches.size === 2) {
        const [a, b] = [...this.touches.values()];
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.user.zoom };
        this.pointer.down = false;
        return;
      }
    }
    const n = this.ndc(e);
    this.pointer = { x: n.x, y: n.y, down: true, sx: e.clientX, sy: e.clientY, moved: false, id: e.pointerId };
  };

  protected onUp = (e: PointerEvent) => {
    const wasPinch = this.touches.size === 2;
    this.touches.delete(e.pointerId);
    if (this.touches.size < 2) this.pinch = null;
    if (wasPinch) {
      if (this.user.zoom > 1.3) this.ev.zoomOut();
      this.pointer.down = false;
      return;
    }
    if (!this.pointer.down || this.pointer.id !== e.pointerId) return;
    this.pointer.down = false;
    if (this.pointer.moved || this.intro || this.atDoor) return;
    if (e.target !== this.canvas) return;
    const t = this.pick(this.pointer.x, this.pointer.y);
    if (t) this.ev.pick(t);
  };

  protected onLeave = () => {
    this.parallax.tx = this.parallax.ty = 0;
    this.hoverTarget(null);
  };

  protected onWheel = (e: WheelEvent) => {
    if (this.intro || this.atDoor) return;
    e.preventDefault();
    this.zoomBy(this.user.zoom * Math.exp(e.deltaY * 0.0012), false);
  };

  protected zoomOutArmed = 0;
  protected zoomBy(z: number, pinch: boolean) {
    const max = this.place.level === "room" ? 1.08 : 1.35;
    if (z > max - 0.001 && this.place.level !== "room" && !pinch) {
      // Pushing further out goes one step back.
      if (performance.now() - this.zoomOutArmed > 350 && this.user.zoom >= max - 0.01) {
        this.zoomOutArmed = performance.now();
        this.ev.zoomOut();
        return;
      }
    }
    this.user.zoom = THREE.MathUtils.clamp(z, this.place.level === "room" ? 0.85 : 0.45, pinch ? 1.5 : max);
  }

  /** What is under the pointer at this level. */
  protected pick(x: number, y: number): Target | null {
    this.raycaster.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const p = this.place;
    const list: THREE.Object3D[] = [];
    if (p.level === "room") for (const m of this.models.values()) list.push(m.hit);
    if (p.level === "project") {
      for (const [id, m] of this.models) if (id !== p.project) list.push(m.hit);
      if (p.project === "varketili") for (const b of this.blocks.values()) b.floors.forEach((f, i) => i >= 2 && list.push(f));
    }
    if (p.level === "block" && p.block) {
      this.blocks.get(p.block)!.floors.forEach((f, i) => i >= 2 && list.push(f));
      for (const b of this.blocks.values()) if (b !== this.blocks.get(p.block)) b.floors.forEach((f, i) => i >= 2 && list.push(f));
    }
    if (p.level === "floor") for (const t of this.unitTiles.values()) list.push(t);
    if (p.level === "project" || p.level === "block") for (const m of this.markers.children) list.push(m);
    const hit = this.raycaster.intersectObjects(list, false)[0];
    if (!hit) return null;
    const d = hit.object.userData as { kind: string; id?: string; block?: string; floor?: number };
    if (d.kind === "model") return this.targets().find((t) => t.id === d.id) ?? { key: `m-${d.id}`, kind: "model", id: d.id!, pos: this.models.get(d.id as ProjectId)!.top.clone() };
    if (d.kind === "floor") {
      if (p.level === "block" && d.block === p.block) return { key: `f-${d.block}-${d.floor}`, kind: "floor", id: `${d.block}:${d.floor}`, pos: hit.point.clone() };
      return { key: `b-${d.block}`, kind: "block", id: d.block!, pos: this.blockTop(d.block!)! };
    }
    if (d.kind === "unit") return { key: `u-${d.id}`, kind: "unit", id: d.id!, pos: hit.point.clone() };
    return null;
  }

  resize = () => {
    const r = this.canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(1, Math.round(r?.width ?? window.innerWidth));
    const h = Math.max(1, Math.round(r?.height ?? window.innerHeight));
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = this.fovNow;
    // Centre the picture in the part of the screen the phone leaves free.
    this.camera.setViewOffset(w, h, this.insets.right / 2, (this.insets.bottom - this.insets.top) / 2, w, h);
    this.camera.updateProjectionMatrix();
  };

  /* ---------------- the loop ---------------- */

  protected loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    this.clock.update();
    const raw = Math.min(0.25, this.clock.getDelta());
    const dt = Math.min(0.05, raw);
    // Timed moves follow the clock even when a slow device draws few frames.
    if (this.intro) this.stepIntro(raw);
    if (this.glide) {
      const g = this.glide;
      g.t += raw / g.len;
      const k = easeInOut(Math.min(1, g.t));
      // A gentle arc: pull back a little in the middle of long moves.
      const arc = Math.sin(Math.PI * k) * 0.18 * Math.abs(Math.log(g.to.dist / g.from.dist) || 0.5);
      this.view = {
        target: g.from.target.clone().lerp(g.to.target, k),
        dist: Math.exp(THREE.MathUtils.lerp(Math.log(g.from.dist), Math.log(g.to.dist), k)) * (1 + arc),
        az: THREE.MathUtils.lerp(g.from.az, g.to.az, k),
        el: THREE.MathUtils.lerp(g.from.el, g.to.el, k),
      };
      if (g.t >= 1) this.glide = null;
    }
    // Floors lift away or settle back. Going up a level, they wait until the camera has pulled out,
    // so the upper floors never come down through the camera.
    const waitForCamera = this.lift.target === 0 && !!this.glide && this.glide.t < 0.6;
    if (Math.abs(this.lift.k - this.lift.target) > 0.0005 && !waitForCamera) {
      this.lift.k += Math.sign(this.lift.target - this.lift.k) * Math.min(Math.abs(this.lift.target - this.lift.k), raw / (this.reduced ? 0.01 : 0.9));
      this.applyLift();
      if (this.lift.k <= 0.001 && this.lift.target === 0) {
        this.clearDetail();
        this.applyLift();
      }
    }
    this.parallax.x += (this.parallax.tx - this.parallax.x) * Math.min(1, dt * 4);
    this.parallax.y += (this.parallax.ty - this.parallax.y) * Math.min(1, dt * 4);
    if (this.place.level !== "room") this.parallax.tx = this.parallax.ty = 0;
    const ft = this.fovTarget();
    this.fovNow = Math.abs(ft - this.fovNow) < 0.01 || this.reduced ? ft : this.fovNow + (ft - this.fovNow) * Math.min(1, raw * 3);
    this.poseCamera();
    this.mariam.update(dt);
    this.keepMariamClear();
    this.applySun(dt);
    if (this.needsHover && !this.pointer.down) {
      this.needsHover = false;
      this.hoverTarget(this.intro || this.atDoor ? null : this.pick(this.pointer.x, this.pointer.y));
    }
    this.draw();
    this.updateAnchors();
  };

  /** Draws one frame (variants may add passes on top). */
  protected draw() {
    this.renderer.render(this.scene, this.camera);
  }

  /** Boxes that sit over the model (top bar, messenger, sun control), in the anchors' coordinates. */
  private avoidRects(): { l: number; t: number; r: number; b: number }[] {
    const host = this.renderer.domElement.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>("[data-g-avoid]")]
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0)
      .map((r) => ({ l: r.left - host.left, t: r.top - host.top, r: r.right - host.left, b: r.bottom - host.top }));
  }

  /** An edge target under the messenger or the sun control moves to the nearest free spot beside it, so it can still be pointed at and tapped. */
  private clearOfBoxes(x: number, y: number, boxes: { l: number; t: number; r: number; b: number }[]): [number, number] {
    const R = 26; // the 44 px hit circle plus a small gap
    const w = this.size.w;
    const h = this.size.h;
    const inside = (px: number, py: number) => boxes.some((b) => px > b.l - R && px < b.r + R && py > b.t - R && py < b.b + R);
    if (!inside(x, y)) return [x, y];
    const free: [number, number][] = [];
    for (const b of boxes) {
      if (!(x > b.l - R && x < b.r + R && y > b.t - R && y < b.b + R)) continue;
      free.push([b.l - R, y], [b.r + R, y], [x, b.t - R], [x, b.b + R]);
    }
    const ok = free
      .map(([px, py]): [number, number] => [THREE.MathUtils.clamp(px, R, w - R), THREE.MathUtils.clamp(py, R, h - R)])
      .filter(([px, py]) => !inside(px, py));
    if (!ok.length) return [x, y];
    ok.sort((a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y));
    return ok[0];
  }

  protected updateAnchors() {
    const v = new THREE.Vector3();
    const w = this.size.w;
    const h = this.size.h;
    let boxes: { l: number; t: number; r: number; b: number }[] | undefined;
    const rooms: { el: HTMLElement; x: number; y: number; w: number; h: number }[] = [];
    let tag: { l: number; t: number; r: number; b: number } | null = null;
    for (const [key, { el, pos, clamp, edge }] of this.anchors) {
      v.copy(pos).project(this.camera);
      let off = v.z > 1 || v.x < -1.2 || v.x > 1.2 || v.y < -1.2 || v.y > 1.2;
      // Another project's model out of view (e.g. SEU Varketili from the Vasilisko zoom): its hit area waits at the
      // nearest screen edge, so pointing there, or Tab + Enter, still switches to it.
      const atEdge = !!edge && (off || Math.abs(v.x) > 0.92 || Math.abs(v.y) > 0.8);
      if (atEdge) {
        if (v.z > 1) v.set(-v.x, -v.y, 0);
        const k = Math.max(Math.abs(v.x) / 0.92, Math.abs(v.y) / 0.8, 1);
        v.set(v.x / k, v.y / k, 0);
        off = false;
      }
      if (atEdge) el.dataset.edge = "";
      else delete el.dataset.edge;
      el.style.visibility = off ? "hidden" : "";
      if (off) continue;
      let x = ((v.x + 1) / 2) * w;
      let y = ((1 - v.y) / 2) * h;
      if (atEdge) [x, y] = this.clearOfBoxes(x, y, (boxes ??= this.avoidRects()));
      // A label centred on its point stays inside the screen.
      const half = clamp ? ((el.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0) / 2 : 0;
      if (half) x = THREE.MathUtils.clamp(x, half + 8, Math.max(half + 8, w - half - 8));
      if ("room" in el.dataset) {
        const inner = el.firstElementChild as HTMLElement | null;
        rooms.push({ el, x, y, w: inner?.offsetWidth ?? 0, h: inner?.offsetHeight ?? 0 });
        continue;
      }
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      // The open flat's black tag sits above its point (g.module.css .hoverLabel > span).
      if (key === "hover" && this.roomLabelsAvoidTag && !el.hidden) {
        const inner = el.firstElementChild as HTMLElement | null;
        const tw = inner?.offsetWidth ?? 0;
        const th = inner?.offsetHeight ?? 0;
        if (tw && th) tag = { l: x - tw / 2, r: x + tw / 2, t: y - 14 - th, b: y - 14 };
      }
    }
    if (rooms.length) this.placeRoomLabels(rooms, tag ? [tag] : []);
  }

  /**
   * Room labels on a flat plan (centred on each room) can run into each other when the flat is framed small,
   * e.g. a short "Kitchen" label over a long "Living room" one (AIL-382 L2). The biggest labels keep their place;
   * one that would overlap a placed label moves up or down by its own height, and if every spot is taken it is hidden.
   * Variants with `roomLabelsAvoidTag` also keep them off the open flat's black tag (phones, AIL-389 L3).
   */
  private placeRoomLabels(rooms: { el: HTMLElement; x: number; y: number; w: number; h: number }[], taken: { l: number; t: number; r: number; b: number }[] = []) {
    const placed: { l: number; t: number; r: number; b: number }[] = [...taken];
    const hits = (b: { l: number; t: number; r: number; b: number }) =>
      placed.some((p) => b.l < p.r + 2 && b.r > p.l - 2 && b.t < p.b + 2 && b.b > p.t - 2);
    for (const r of rooms.sort((a, b) => b.w - a.w)) {
      const step = r.h + 2;
      let spot: { l: number; t: number; r: number; b: number } | null = null;
      let y = r.y;
      for (const dy of [0, -step, step, -2 * step, 2 * step]) {
        const b = { l: r.x - r.w / 2, r: r.x + r.w / 2, t: r.y + dy - r.h / 2, b: r.y + dy + r.h / 2 };
        if (!hits(b)) {
          spot = b;
          y = r.y + dy;
          break;
        }
      }
      r.el.style.visibility = spot ? "" : "hidden";
      if (!spot) continue;
      placed.push(spot);
      r.el.style.transform = `translate3d(${r.x}px, ${y}px, 0)`;
    }
  }

  /** Mariam steps out of the picture while she would stand between the camera and what is open. */
  private keepMariamClear() {
    const root = this.mariam.root;
    if (this.place.level === "room" || this.atDoor || this.intro) {
      root.visible = true;
      return;
    }
    const cam = this.camera;
    const box = this.focusBox();
    const fr = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    const v = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(cam);
      fr.x0 = Math.min(fr.x0, v.x);
      fr.x1 = Math.max(fr.x1, v.x);
      fr.y0 = Math.min(fr.y0, v.y);
      fr.y1 = Math.max(fr.y1, v.y);
    }
    // Her outline on screen: feet to head, shoulder to shoulder.
    const p = root.position;
    const mr = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    let near = false;
    const focusDist = cam.position.distanceTo(box.getCenter(new THREE.Vector3()));
    for (const [dx, dy, dz] of [[-0.3, 0, -0.3], [0.3, 0, 0.3], [-0.3, 1.75, 0.3], [0.3, 1.75, -0.3], [0, 0.9, 0]]) {
      v.set(p.x + dx, p.y + dy, p.z + dz);
      if (cam.position.distanceTo(v) < focusDist) near = true;
      v.project(cam);
      if (v.z > 1) continue;
      mr.x0 = Math.min(mr.x0, v.x);
      mr.x1 = Math.max(mr.x1, v.x);
      mr.y0 = Math.min(mr.y0, v.y);
      mr.y1 = Math.max(mr.y1, v.y);
    }
    const ox = Math.max(0, Math.min(mr.x1, fr.x1) - Math.max(mr.x0, fr.x0));
    const oy = Math.max(0, Math.min(mr.y1, fr.y1) - Math.max(mr.y0, fr.y0));
    // Hidden only if she would cover a real part of it, not just brush a corner of its box.
    const covers = (ox * oy) / Math.max(1e-6, (fr.x1 - fr.x0) * (fr.y1 - fr.y0)) > 0.06;
    root.visible = !(near && covers);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    const c = this.canvas;
    c.removeEventListener("pointermove", this.onMove);
    c.removeEventListener("pointerdown", this.onDown);
    window.removeEventListener("pointerup", this.onUp);
    c.removeEventListener("pointerleave", this.onLeave);
    c.removeEventListener("wheel", this.onWheel);
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("deviceorientation", this.onTilt);
    document.removeEventListener("visibilitychange", this.onVis);
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        const m = o.material;
        (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
      }
    });
    this.renderer.dispose();
  }
}

/** Can this browser draw the scene? */
export function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}
