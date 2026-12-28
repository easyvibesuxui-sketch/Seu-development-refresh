/*
 * Assistant G with Blender-made 3D assets (/assistant-g-blender/): the same showroom, camera,
 * picking, floors, sun and Mariam behaviour as G, but the room (light baked in Blender), the three
 * project models (ambient occlusion baked), the flat furniture and Mariam (a rigged clay figurine
 * with hand-keyed clips and lip-sync) come from glTF files made by scripts/blender/*.py.
 * Floors, flats and sizes stay generated from the plan data, so every size is still exact.
 * Until a file arrives (or if it fails) the code-drawn piece stays in place.
 */

import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { PROJECTS, TABLE_H, type ProjectId, type Unit, type unitPlan } from "@/components/assistant-g/data";
import { ShowroomScene as DrawnScene, type SceneEvents } from "@/components/assistant-g/scene";
import type { Mariam } from "@/components/assistant-g/mariam";
import { ClayMariam } from "./mariam";
import { loadAsset } from "./assets";
import { withBase } from "@/data/projects";

export { webglAvailable } from "@/components/assistant-g/scene";
export type { Target, TargetKind, SceneEvents } from "@/components/assistant-g/scene";

type Plan = { u: Unit; p: ReturnType<typeof unitPlan> };

/** Layer of the pieces that glow (ceiling lights, the sky outside). */
const GLOW = 3;
/** Plaster detail on the walls: one tile per this many metres, and how strongly it marks the bake. */
const PLASTER_TILE_M = 1.2;
const PLASTER_STRENGTH = 2.5;
/** The shell was baked a little dark (ROOM_SHELL_EXPO); this brings the walls to the Cycles still's tone. */
const PLASTER_GAIN = 1.15;

/**
 * The 2048 shell bake is too coarse for the plaster's marks, so the walls read flat white on the page.
 * A tiled plaster detail (Poly Haven painted_plaster_wall, CC0; grey, mean 0.82) is laid over the bake
 * by world position, projected along each wall's main axis, so it does not depend on the bake's UVs.
 */
function plasterDetail(m: THREE.MeshBasicMaterial) {
  const detail = new THREE.TextureLoader().load(withBase("/assistant-g-blender/plaster_detail.webp"));
  detail.wrapS = detail.wrapT = THREE.RepeatWrapping;
  detail.anisotropy = 4;
  m.onBeforeCompile = (s) => {
    s.uniforms.plaster = { value: detail };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPlPos;\nvarying vec3 vPlNrm;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvPlPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvPlNrm = mat3(modelMatrix) * normal;",
      );
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D plaster;\nvarying vec3 vPlPos;\nvarying vec3 vPlNrm;")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        {
          vec3 an = abs(normalize(vPlNrm));
          vec2 pp = an.x > an.y && an.x > an.z ? vPlPos.zy : (an.y > an.z ? vPlPos.xz : vPlPos.xy);
          float d = texture2D(plaster, pp / ${PLASTER_TILE_M.toFixed(2)}).r / 0.82;
          diffuseColor.rgb *= mix(1.0, d, ${PLASTER_STRENGTH.toFixed(2)}) * ${PLASTER_GAIN.toFixed(2)};
        }`,
      );
  };
}

/**
 * The wall pieces of the room are separate boxes that meet edge to edge: the piece over the door, and the
 * lintel and sill pieces at each window, sit between two larger wall pieces. Along those joints the rasteriser
 * leaves a sub-pixel crack, and through it one sees the dark hidden end face of the next box: a 1 px dashed
 * dark line (AIL-376 L1/L2). Here the smaller piece's wall face is widened by 4 mm over the joint and brought
 * 1 mm forward, so it covers the joint instead of meeting it. Positions follow scripts/blender/room.py.
 */
function coverWallJoints(shell: THREE.Mesh) {
  const g = shell.geometry as THREE.BufferGeometry;
  const pos = g.attributes.position as THREE.BufferAttribute;
  shell.updateWorldMatrix(true, false);
  const M = shell.matrixWorld;
  const inv = M.clone().invert();
  const idx = g.index;
  const vi = (t: number, k: number) => (idx ? idx.getX(t * 3 + k) : t * 3 + k);
  const n = (idx ? idx.count : pos.count) / 3;
  // Vertical joints: x, y range, wall-face z values, and the side (sign of x) where the smaller piece is.
  const joints: { x: number; y0: number; y1: number; zs: number[]; inner: number }[] = [];
  for (const x of [-1.2, 1.2]) joints.push({ x, y0: 2.55, y1: 4.25, zs: [7.15, 6.85], inner: -Math.sign(x) });
  for (const w of [-5.4, -2.0, 2.0, 5.4])
    for (const [x, inner] of [[w - 1.15, 1], [w + 1.15, -1]]) {
      joints.push({ x, y0: 3.65, y1: 4.25, zs: [-5.05], inner });
      joints.push({ x, y0: -0.05, y1: 0.5, zs: [-5.05], inner });
    }
  const P = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const moves = new Map<number, THREE.Vector3>();
  for (let t = 0; t < n; t++) {
    for (let k = 0; k < 3; k++) P[k].fromBufferAttribute(pos, vi(t, k)).applyMatrix4(M);
    if (Math.abs(P[0].z - P[1].z) > 0.002 || Math.abs(P[0].z - P[2].z) > 0.002) continue;
    const cx = (P[0].x + P[1].x + P[2].x) / 3;
    const cy = (P[0].y + P[1].y + P[2].y) / 3;
    // Facing: +1 toward +z (facade, back wall), -1 toward -z (inside of the front wall).
    const e1 = new THREE.Vector3().subVectors(P[1], P[0]);
    const e2 = new THREE.Vector3().subVectors(P[2], P[0]);
    const nz = Math.sign(e1.cross(e2).z);
    for (const j of joints) {
      if (!j.zs.some((z) => Math.abs(P[0].z - z) < 0.01)) continue;
      // The triangle must belong to the smaller piece: on its side of the joint and inside its height.
      if (Math.sign(cx - j.x) !== j.inner || cy < j.y0 || cy > j.y1) continue;
      for (let k = 0; k < 3; k++) {
        const p = P[k];
        if (Math.abs(p.x - j.x) > 0.006 || p.y < j.y0 || p.y > j.y1) continue;
        const i = vi(t, k);
        if (!moves.has(i)) moves.set(i, new THREE.Vector3(p.x - j.inner * 0.004, p.y, p.z + nz * 0.001));
      }
    }
  }
  for (const [i, w] of moves) {
    const l = w.applyMatrix4(inv);
    pos.setXYZ(i, l.x, l.y, l.z);
  }
  pos.needsUpdate = true;
  g.computeBoundingSphere();
  if (typeof window !== "undefined" && window.location.search.includes("debug"))
    (window as unknown as { __joints?: number }).__joints = moves.size;
}

export class ShowroomScene extends DrawnScene {
  private furniture = new Map<string, THREE.Mesh>();
  // Set by buildRoom(), which the base constructor calls before this class's field initialisers run;
  // a "= null" initialiser here would wipe it and leave the flat drawn walls over the baked room.
  private declare drawnRoom: THREE.Object3D | null;
  private bloom: {
    rt: THREE.WebGLRenderTarget;
    pass: UnrealBloomPass;
    quad: FullScreenQuad;
    add: THREE.MeshBasicMaterial;
    black: THREE.MeshBasicMaterial;
  } | null = null;

  constructor(canvas: HTMLCanvasElement, ev: SceneEvents, opts: { reduced: boolean; mobile: boolean }) {
    super(canvas, ev, opts);
    // Soft studio reflections on everything that is lit live (Mariam's skin and eyes, the models,
    // the furniture); the baked room is unlit and does not take it.
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;
    pm.dispose();
    // AgX for everything lit live (the baked room is shown as baked); mild bloom on the ceiling lights
    // and the bright sky in the windows, desktop only (step 1b).
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    if (!opts.mobile) {
      const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType });
      const pass = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.32, 0.55, 0.62);
      const add = new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
      this.bloom = { rt, pass, quad: new FullScreenQuad(add), add, black: new THREE.MeshBasicMaterial({ color: 0x000000 }) };
    }
    this.loadRoom();
    this.loadModels();
    loadAsset("furniture")
      .then((g) => {
        g.scene.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.castShadow = true;
            o.receiveShadow = true;
            this.furniture.set(o.name, o);
          }
        });
      })
      .catch(() => {});
  }

  /** The frame, then the glow: lights and sky drawn alone at half size over a black copy of the
   * scene (so walls and Mariam still hide them), blurred, and added on top. */
  protected draw() {
    super.draw();
    const b = this.bloom;
    if (!b) return;
    const r = this.renderer;
    const px = r.getDrawingBufferSize(new THREE.Vector2()).multiplyScalar(0.5).floor();
    if (b.rt.width !== px.x || b.rt.height !== px.y) {
      b.rt.setSize(px.x, px.y);
      b.pass.setSize(px.x, px.y);
    }
    const bg = this.scene.background;
    const fog = this.scene.fog;
    const mask = this.camera.layers.mask;
    const shadows = r.shadowMap.autoUpdate;
    this.scene.background = null;
    this.scene.fog = null;
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(b.rt);
    r.setClearColor(0x000000, 1);
    r.clear();
    this.scene.overrideMaterial = b.black;
    r.render(this.scene, this.camera);
    this.scene.overrideMaterial = null;
    this.camera.layers.set(GLOW);
    r.autoClear = false;
    r.render(this.scene, this.camera);
    r.autoClear = true;
    this.camera.layers.mask = mask;
    b.pass.render(r, b.rt, b.rt, 0, false);
    b.add.map = b.pass.renderTargetsHorizontal[0].texture;
    r.setRenderTarget(null);
    r.autoClear = false;
    b.quad.render(r);
    r.autoClear = true;
    r.shadowMap.autoUpdate = shadows;
    this.scene.background = bg;
    this.scene.fog = fog;
  }

  protected makeMariam(): Mariam {
    return new ClayMariam();
  }

  dispose() {
    if (this.bloom) {
      this.bloom.rt.dispose();
      this.bloom.pass.dispose();
      this.bloom.quad.dispose();
      this.bloom = null;
    }
    super.dispose();
  }

  protected buildRoom() {
    super.buildRoom();
    // The drawn room is the last thing buildRoom adds; it stays until the baked room arrives.
    this.drawnRoom = this.scene.children[this.scene.children.length - 1];
  }

  private loadRoom() {
    loadAsset("room")
      .then((g) => {
        const room = g.scene;
        const doors: THREE.Mesh[] = [];
        const glass = new THREE.MeshStandardMaterial({ color: "#cfe0e8", roughness: 0.05, transparent: true, opacity: 0.35 });
        const rails: THREE.Object3D[] = [];
        room.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          if (/^door_[lr]$/.test(o.name)) {
            o.material = glass;
            doors.push(o);
          } else if (/^door_[lr]_rail/.test(o.name)) rails.push(o);
          else if (/^plant_/.test(o.name)) {
            // Scanned trees (Poly Haven pachira, CC0): lit live, leaves cut out by their alpha.
            const m = o.material as THREE.MeshStandardMaterial;
            m.transparent = false;
            m.depthWrite = true;
            m.alphaTest = 0.5;
            m.side = THREE.DoubleSide;
            o.castShadow = true;
            o.receiveShadow = true;
          } else if (/^glow_/.test(o.name)) {
            // Ceiling lights: brighter than white so only they (and the sky) bloom.
            o.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.05, 1.85), toneMapped: false });
            o.layers.enable(GLOW);
          } else {
            if (o.name === "room_outside") o.layers.enable(GLOW);
            // Light is baked into the texture: shown as it is, no lights or tone mapping on top.
            const map = (o.material as THREE.MeshStandardMaterial).map;
            o.material = new THREE.MeshBasicMaterial({ map, toneMapped: false });
            if (o.name === "room_shell") plasterDetail(o.material as THREE.MeshBasicMaterial);
          }
        });
        const shell = room.getObjectByName("room_shell");
        if (shell instanceof THREE.Mesh) coverWallJoints(shell);
        doors.sort((a) => (a.name === "door_l" ? -1 : 1));
        for (const r of rails) doors.find((d) => r.name.startsWith(d.name))?.attach(r);
        // The doors keep whatever the intro has done with the drawn ones.
        doors.forEach((d, i) => (d.position.x = this.doors[i]?.position.x ?? d.position.x));
        // Shadows of Mariam and the models still fall on the baked floor and tables.
        const catcher = (w: number, d: number, x: number, y: number, z: number) => {
          const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.ShadowMaterial({ opacity: 0.2 }));
          m.rotation.x = -Math.PI / 2;
          m.position.set(x, y, z);
          m.receiveShadow = true;
          room.add(m);
        };
        catcher(18, 12.2, 0, 0.003, 0.9);
        for (const p of PROJECTS) catcher(p.table.w, p.table.d, p.table.x, TABLE_H + 0.002, p.table.z);
        if (this.drawnRoom) this.scene.remove(this.drawnRoom);
        this.scene.add(room);
        this.doors = doors;
      })
      .catch(() => {});
  }

  private loadModels() {
    for (const id of ["green-yard", "vasilisko", "varketili"] as ProjectId[]) {
      loadAsset(id)
        .then((g) => {
          const m = this.models.get(id);
          if (!m) return;
          const group = m.group;
          const lamps: THREE.Mesh[] = [];
          g.scene.traverse((o) => {
            if (!(o instanceof THREE.Mesh)) return;
            o.castShadow = true;
            o.receiveShadow = true;
            if (o.name.endsWith("_lamps")) {
              o.material = this.lampMat;
              lamps.push(o);
            }
          });
          if (id === "varketili") {
            // Keep the generated blocks and the search highlights, swap the site around them.
            const site = group.children[0] as THREE.Group;
            const keep = new Set<THREE.Object3D>([this.markers, ...[...this.blocks.values()].map((b) => b.group)]);
            for (const c of [...site.children]) if (!keep.has(c)) site.remove(c);
          } else group.clear();
          this.lamps = this.lamps.filter((l) => l.parent && !isInside(l, group));
          this.lamps.push(...lamps);
          group.add(g.scene);
        })
        .catch(() => {});
    }
  }

  /** Blender furniture, fitted into each room of the open floor. */
  protected furnish(g: THREE.Group, plans: Plan[]) {
    if (!this.furniture.size) return super.furnish(g, plans);
    for (const { u, p } of plans) {
      for (const room of p.rooms) {
        const r = room.rect;
        const w = r.x1 - r.x0;
        const d = r.z1 - r.z0;
        const cx = (r.x0 + r.x1) / 2;
        const cz = (r.z0 + r.z1) / 2;
        const north = u.facing === "N";
        const inner = north ? r.z1 : r.z0; // wall away from the facade
        const dir = north ? -1 : 1; // towards the facade
        const rot = north ? Math.PI : 0; // pieces' backs go to the inner wall
        /** Places a piece: its back against the inner wall when z is null, else centred at z. */
        const put = (name: string, x: number, z: number | null, ry: number, maxW: number, maxD: number, stretchX = false) => {
          const src = this.furniture.get(name);
          if (!src) return;
          if (!src.geometry.boundingBox) src.geometry.computeBoundingBox();
          const bb = src.geometry.boundingBox!;
          const size = bb.getSize(new THREE.Vector3());
          const turned = Math.abs(Math.sin(ry)) > 0.5;
          const k = Math.max(0.3, Math.min(1, maxW / (turned ? size.z : size.x), maxD / (turned ? size.x : size.z)));
          const o = src.clone();
          o.rotation.set(0, ry, 0);
          o.scale.setScalar(k);
          if (stretchX) o.scale.x = THREE.MathUtils.clamp(maxW / size.x, 0.4, 1.6);
          o.position.set(x, 0, z ?? inner + dir * (k * -bb.min.z + 0.06));
          g.add(o);
        };
        if (room.kind === "bedroom") put("bed", cx, null, rot, w - 0.2, d - 0.6);
        else if (room.kind === "living") {
          put("sofa", cx, null, rot, Math.min(2.2, w - 0.6), 1);
          put("coffee", cx, inner + dir * 1.75, rot, w - 0.6, 1.8);
          if (w > 3.4) put("armchair", r.x0 + 0.6, inner + dir * 2.4, rot + (north ? -1 : 1) * Math.PI * 0.35, 0.9, 0.9);
          put("plant", r.x1 - 0.35, inner + dir * 0.35, 0, 0.5, 0.5);
        } else if (room.kind === "kitchen") {
          put("kitchen", cx, null, rot, w - 0.2, 0.7, true);
          if (d > 2.6) put("dining", cx, cz + dir * 0.6, rot, w - 0.4, d - 1.8);
        } else if (room.kind === "bathroom") {
          put("bath", r.x0 + 0.42, cz, Math.PI / 2, d - 0.3, w * 0.55);
          if (w > 1.3) put("basin", r.x1 - 0.3, cz, -Math.PI / 2, 0.8, 0.5);
        } else if (room.kind === "wc") put("wc", cx, null, rot, w - 0.2, 0.8);
        else if (room.kind === "storage") put("wardrobe", cx, null, rot, w - 0.2, 0.7, true);
      }
    }
  }
}

function isInside(o: THREE.Object3D, root: THREE.Object3D) {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === root) return true;
  return false;
}
