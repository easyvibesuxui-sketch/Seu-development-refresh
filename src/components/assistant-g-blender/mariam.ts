/*
 * Mariam for assistant G, Blender version: a photo-scanned woman (Renderpeople "Claudia Rigged 002", CC BY 4.0)
 * posed and keyed in Blender by scripts/blender/mariam_scan.py (AIL-382; the MakeHuman figure before it was
 * scripts/blender/mariam_real.py, the clay figurine scripts/blender/mariam.py) with hand-keyed clips (idle,
 * walk, talk, point, present, nod, wave) and face shapes for the mouth and blinks made from the scan's own
 * jaw, mouth-corner and eyelid bones. The browser still decides
 * where she walks and what she points at: the point clip lifts her arm and the arm is then aimed at
 * the model; her head turns towards what she looks at; her mouth follows the recorded voice with
 * the timing Rhubarb Lip Sync took from each file (lipsync.json). Until the figure has loaded she
 * is the code-drawn figure.
 */

import * as THREE from "three";
import { withBase } from "@/data/projects";
import { Mariam, type Gesture } from "@/components/assistant-g/mariam";
import { loadAsset } from "./assets";

type Cue = [number, string];
let cuesP: Promise<Record<string, Cue[]>> | null = null;
const cues = () => (cuesP ??= fetch(withBase("/assistant-g-blender/lipsync.json")).then((r) => (r.ok ? r.json() : {})).catch(() => ({})));

/** Rhubarb mouth shapes as a mix of the three morph targets (open, wide, round). */
const SHAPES: Record<string, [number, number, number]> = {
  A: [0, 0, 0],
  B: [0.22, 0.25, 0],
  C: [0.55, 0.3, 0],
  D: [1, 0.15, 0],
  E: [0.45, 0, 0.55],
  F: [0.12, 0, 1],
  G: [0.1, 0.45, 0],
  H: [0.42, 0.1, 0],
  X: [0, 0, 0],
};

/** Looping base clips, and the bones that stay with them while a gesture plays. */
const LOOPS = ["idle", "walk", "talk"];
const LEGS = /^(root|hip|upperleg_|lowerleg_|foot_|ball_)/;

const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

export class ClayMariam extends Mariam {
  private rig: THREE.Object3D | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private acts = new Map<string, THREE.AnimationAction>();
  private shot: THREE.AnimationAction | null = null;
  private shotEnding = false;
  private bones = new Map<string, THREE.Bone>();
  private mouthMeshes: THREE.Mesh[] = [];
  private blinkW = 0;
  private nextBlink = 2.5;
  private mouthNow: [number, number, number] = [0, 0, 0];
  private lip: Record<string, Cue[]> = {};
  private talkW = 0;
  private aim = 0;
  private headYaw = 0;
  private headPitch = 0;

  constructor() {
    super();
    Promise.all([loadAsset("mariam"), cues()])
      .then(([g, lip]) => {
        this.lip = lip;
        const fig = g.scene;
        fig.traverse((o) => {
          if (o instanceof THREE.Bone) this.bones.set(o.name, o);
          if (o instanceof THREE.Mesh) {
            o.castShadow = true;
            o.receiveShadow = true;
            o.frustumCulled = false;
            if (o.morphTargetDictionary && "open" in o.morphTargetDictionary) this.mouthMeshes.push(o);
            o.material = realMaterial(o.material as THREE.MeshStandardMaterial);
          }
        });
        this.mixer = new THREE.AnimationMixer(fig);
        // Legs and hips belong to idle/walk/talk only: gestures drive the upper body, so she keeps
        // walking while she waves, points or presents (AIL-387 M1: she slid with still legs).
        const clips: THREE.AnimationClip[] = [];
        for (const clip of g.animations) {
          const upper = clip.tracks.filter((t) => !LEGS.test(t.name.split(".")[0]));
          clips.push(new THREE.AnimationClip(clip.name, clip.duration, upper));
          if (LOOPS.includes(clip.name)) clips.push(new THREE.AnimationClip(clip.name + "_legs", clip.duration, clip.tracks.filter((t) => LEGS.test(t.name.split(".")[0]))));
        }
        for (const clip of clips) {
          const a = this.mixer.clipAction(clip);
          const once = !LOOPS.includes(clip.name.replace(/_legs$/, ""));
          if (once) {
            a.setLoop(THREE.LoopOnce, 1);
            a.clampWhenFinished = true;
          }
          a.enabled = true;
          a.setEffectiveWeight(0);
          a.play();
          if (once) a.paused = true;
          this.acts.set(clip.name, a);
        }
        this.acts.get("idle")?.setEffectiveWeight(1);
        this.acts.get("idle_legs")?.setEffectiveWeight(1);
        // Swap the drawn figure for the figurine (her transparency set-up is rebuilt on next fade).
        this.root.clear();
        this.root.add(fig);
        this.rig = fig;
        this.mats = null;
        if (this.alpha < 0.999) {
          const a = this.alpha;
          this.alpha = 1;
          this.setAlpha(a);
        }
      })
      .catch(() => {});
  }

  play(g: Exclude<Gesture, null>, at?: THREE.Vector3) {
    super.play(g, at);
    const a = this.acts.get(g);
    if (!a) return;
    if (this.shot && this.shot !== a) this.shot.fadeOut(0.25);
    this.shotEnding = false;
    a.reset();
    a.paused = false;
    a.setEffectiveWeight(1);
    a.fadeIn(0.25);
    this.shot = a;
    this.gestureLen = a.getClip().duration;
  }

  update(dt: number) {
    if (!this.rig || !this.mixer) return super.update(dt);
    this.t += dt;
    const r = this.root;
    // Walking along the path the scene gave her (same pace and turning as the drawn figure).
    if (this.walkPath) {
      const to = this.walkPath.to;
      const d = new THREE.Vector3(to.x - r.position.x, 0, to.z - r.position.z);
      const dist = d.length();
      const want = Math.atan2(d.x, d.z);
      this.heading = turn(this.heading, want, 7 * dt);
      const facing = Math.abs(angDiff(this.heading, want)) < 0.6;
      if (dist < 0.04) {
        r.position.set(to.x, r.position.y, to.z);
        const p = this.walkPath;
        this.walkPath = null;
        if (p.face) this.faceTarget = p.face;
        p.done?.();
      } else if (facing) {
        const step = Math.min(dist, 1.05 * dt);
        r.position.x += (d.x / dist) * step;
        r.position.z += (d.z / dist) * step;
      }
      this.walkAmt = damp(this.walkAmt, facing ? 1 : 0.3, 8, dt);
    } else {
      this.walkAmt = damp(this.walkAmt, 0, 6, dt);
      if (this.faceTarget) this.heading = turn(this.heading, Math.atan2(this.faceTarget.x - r.position.x, this.faceTarget.z - r.position.z), 4 * dt);
    }
    r.rotation.y = this.heading;

    // Clip weights: walk over idle, talk while she speaks, a gesture over everything.
    this.talkW = damp(this.talkW, this.talking && !this.walkPath ? 1 : 0, 5, dt);
    let shotW = 0;
    if (this.shot) {
      shotW = this.shot.getEffectiveWeight();
      if (!this.shot.isRunning() && this.shot.time >= this.shot.getClip().duration - 1e-3) {
        if (!this.shotEnding) {
          this.shotEnding = true;
          this.shot.fadeOut(0.3);
        }
        if (shotW < 0.02) {
          this.shot.setEffectiveWeight(0);
          this.shot.paused = true;
          this.shot = null;
          this.gesture = null;
        }
      }
    }
    const base = Math.max(0.0001, 1 - shotW);
    const walk = this.walkAmt;
    this.acts.get("walk")?.setEffectiveWeight(base * walk);
    this.acts.get("talk")?.setEffectiveWeight(base * (1 - walk) * this.talkW);
    this.acts.get("idle")?.setEffectiveWeight(base * (1 - walk) * (1 - this.talkW) + 0.0001);
    // Legs never give way to a gesture.
    this.acts.get("walk_legs")?.setEffectiveWeight(walk);
    this.acts.get("talk_legs")?.setEffectiveWeight((1 - walk) * this.talkW);
    this.acts.get("idle_legs")?.setEffectiveWeight((1 - walk) * (1 - this.talkW) + 0.0001);
    for (const n of ["walk", "walk_legs"]) {
      const walkA = this.acts.get(n);
      if (walkA) walkA.timeScale = 0.6 + walk * 0.4;
    }
    this.mixer.update(dt);
    this.rig.updateMatrixWorld(true);

    // Point: the clip lifts the arm, then it is turned to the target.
    const pointing = this.shot === this.acts.get("point") && this.gesture === "point";
    this.aim = damp(this.aim, pointing ? Math.min(1, shotW * 1.2) : 0, 10, dt);
    if (this.aim > 0.01) {
      this.aimBone("upperarm_R", "forearm_R", this.pointAt, this.aim);
      this.aimBone("forearm_R", "hand_R", this.pointAt, this.aim);
    }
    // Head towards what she looks at, within her neck's reach.
    let yaw = 0;
    let pitch = 0;
    const head = this.bones.get("head");
    if (head && this.lookTarget) {
      const hp = head.getWorldPosition(new THREE.Vector3());
      const d = this.lookTarget.clone().sub(hp);
      yaw = THREE.MathUtils.clamp(angDiff(Math.atan2(d.x, d.z), this.heading), -1, 1);
      pitch = THREE.MathUtils.clamp(-Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.5, 0.5);
    }
    this.headYaw = damp(this.headYaw, yaw, 6, dt);
    this.headPitch = damp(this.headPitch, pitch, 8, dt);
    if (head && (Math.abs(this.headYaw) > 1e-3 || Math.abs(this.headPitch) > 1e-3)) {
      const right = new THREE.Vector3(Math.cos(this.heading), 0, -Math.sin(this.heading));
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.headYaw).multiply(new THREE.Quaternion().setFromAxisAngle(right, this.headPitch));
      applyWorld(head, q);
    }
    this.lipSync(dt);
  }

  /** Turns bone so the direction from it to its child bone points at target (blend k). */
  private aimBone(name: string, child: string, target: THREE.Vector3, k: number) {
    const b = this.bones.get(name);
    const c = this.bones.get(child);
    if (!b || !c) return;
    b.updateWorldMatrix(true, true);
    const bp = b.getWorldPosition(new THREE.Vector3());
    const now = c.getWorldPosition(new THREE.Vector3()).sub(bp).normalize();
    const want = target.clone().sub(bp).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(now, want);
    applyWorld(b, new THREE.Quaternion().slerp(q, k));
  }

  /** Mouth: Rhubarb cues for the playing file, or an easy loop if a line has none. */
  private lipSync(dt: number) {
    if (!this.mouthMeshes.length) return;
    let want: [number, number, number] = SHAPES.X;
    const a = this.voice;
    if (this.talking && a && !a.paused) {
      const key = voiceKeyOf(a.currentSrc || a.src);
      const list = key ? this.lip[key] : undefined;
      if (list?.length) {
        const t = a.currentTime;
        let lo = 0;
        let hi = list.length - 1;
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (list[mid][0] <= t) lo = mid;
          else hi = mid - 1;
        }
        want = SHAPES[list[lo][1]] ?? SHAPES.X;
      } else {
        const o = Math.abs(Math.sin(this.t * 13) * Math.sin(this.t * 4.7));
        want = [o * 0.8, 0.15, 0];
      }
    } else if (this.talking) {
      const o = Math.abs(Math.sin(this.t * 13) * Math.sin(this.t * 4.7));
      want = [o * 0.8, 0.15, 0];
    }
    (["open", "wide", "round"] as const).forEach((_, i) => {
      this.mouthNow[i] = damp(this.mouthNow[i], want[i], 28, dt);
    });
    // Blinks every few seconds (the realistic figure has a "blink" shape; the clay one has none).
    this.nextBlink -= dt;
    if (this.nextBlink < 0) {
      this.blinkW = 1;
      this.nextBlink = 2.2 + Math.random() * 3.5;
    }
    this.blinkW = Math.max(0, this.blinkW - dt * 7);
    const blink = Math.sin(this.blinkW * Math.PI);
    for (const m of this.mouthMeshes) {
      const d = m.morphTargetDictionary;
      const inf = m.morphTargetInfluences;
      if (!d || !inf) continue;
      (["open", "wide", "round"] as const).forEach((n, i) => {
        if (d[n] !== undefined) inf[d[n]] = this.mouthNow[i];
      });
      if (d.blink !== undefined) inf[d.blink] = blink;
    }
  }
}

/**
 * Scanned figure (scripts/blender/mariam_scan.py, one material "scan"): colour taken down a touch.
 * The MakeHuman figure (scripts/blender/mariam_real.py) had separate pieces: skin gets a soft red sheen
 * where light grazes it (a cheap stand-in for light scattering under the skin), eyes a wet clear coat,
 * hair cut-out alpha so its cards sort correctly. Other materials stay as exported.
 */
function realMaterial(m: THREE.MeshStandardMaterial): THREE.Material {
  if (!m || !("name" in m)) return m;
  if (m.name === "scan") {
    // The photo-scan colour already holds soft studio light; under the room's sun, sky and studio
    // reflections it reads a little washed out, so it is taken down a touch.
    m.color.setScalar(0.86);
    return m;
  }
  if (m.name === "skin" || m.name === "eyes") {
    const p = new THREE.MeshPhysicalMaterial();
    THREE.MeshStandardMaterial.prototype.copy.call(p, m);
    p.name = m.name;
    if (m.name === "skin") {
      p.roughness = 0.52;
      p.sheen = 0.35;
      p.sheenRoughness = 0.6;
      p.sheenColor = new THREE.Color(1, 0.55, 0.45);
      p.specularIntensity = 0.5;
      p.normalScale = new THREE.Vector2(0.55, 0.55);
    } else {
      p.roughness = 0.25;
      p.clearcoat = 1;
      p.clearcoatRoughness = 0.04;
    }
    return p;
  }
  if (m.name === "hair") {
    m.alphaTest = 0.45;
    m.transparent = false;
    m.depthWrite = true;
    m.side = THREE.DoubleSide;
  }
  if (m.name === "brows" || m.name === "lashes") {
    // Her fade switches transparency on and off, so cut-out alpha keeps them right when it is off.
    m.alphaTest = 0.3;
    m.side = THREE.DoubleSide;
  }
  return m;
}

/** "…/assistant/voice/t-abc.mp3" -> "assistant/t-abc". */
function voiceKeyOf(src: string): string | null {
  const m = /\/(assistant(?:-g(?:-blender)?)?)\/voice\/([^/?#]+)\.mp3/.exec(src);
  return m ? `${m[1]}/${m[2]}` : null;
}

/** Applies a world-space rotation q on top of bone's current pose. */
function applyWorld(b: THREE.Object3D, q: THREE.Quaternion) {
  const parentQ = new THREE.Quaternion();
  b.parent?.getWorldQuaternion(parentQ);
  const worldQ = b.getWorldQuaternion(new THREE.Quaternion());
  b.quaternion.copy(parentQ.clone().invert().multiply(q).multiply(worldQ));
  b.updateWorldMatrix(false, true);
}

function angDiff(a: number, b: number) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
function turn(cur: number, want: number, max: number) {
  return cur + THREE.MathUtils.clamp(angDiff(want, cur), -max, max);
}
