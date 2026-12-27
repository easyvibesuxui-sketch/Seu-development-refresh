/*
 * Mariam for assistant G: a smooth, stylised clay figure in the architectural-model look, animated
 * in code. She breathes, walks, turns her head, points, presents, nods, waves and talks (her mouth
 * moves only while her recorded voice plays).
 */

import * as THREE from "three";

export type Gesture = "point" | "present" | "nod" | "wave" | null;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

export class Mariam {
  root = new THREE.Group();
  protected hips = new THREE.Group();
  protected torso = new THREE.Group();
  protected chest = new THREE.Group();
  protected head = new THREE.Group();
  protected mouth: THREE.Mesh;
  protected shoulder: Record<"l" | "r", THREE.Group> = { l: new THREE.Group(), r: new THREE.Group() };
  protected elbow: Record<"l" | "r", THREE.Group> = { l: new THREE.Group(), r: new THREE.Group() };
  protected thigh: Record<"l" | "r", THREE.Group> = { l: new THREE.Group(), r: new THREE.Group() };
  protected knee: Record<"l" | "r", THREE.Group> = { l: new THREE.Group(), r: new THREE.Group() };

  protected t = 0;
  protected heading = 0;
  protected walkPath: { to: THREE.Vector3; face: THREE.Vector3 | null; done?: () => void } | null = null;
  protected phase = 0;
  protected walkAmt = 0;
  protected gesture: Gesture = null;
  protected gestureT = 0;
  protected gestureLen = 0;
  protected pointAt = new THREE.Vector3();
  protected lookTarget: THREE.Vector3 | null = null;
  protected faceTarget: THREE.Vector3 | null = null;
  talking = false;
  /** The audio element her voice plays in (used by figures that lip-sync). */
  voice: HTMLAudioElement | null = null;
  still = false;

  constructor() {
    const clay = (c: string, r = 0.75) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0 });
    const skin = clay("#eadfd2", 0.7);
    const dress = clay("#7f9c8a", 0.8);
    const hair = clay("#5e5048", 0.85);
    const shoe = clay("#3f3a36", 0.6);
    const cast = (m: THREE.Mesh) => {
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };
    const cap = (r: number, len: number, mat: THREE.Material) => cast(new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 14), mat));

    this.root.add(this.hips);
    this.hips.position.y = 0.92;
    // Legs: thigh and shin under the dress.
    (["l", "r"] as const).forEach((s) => {
      const x = s === "l" ? 0.085 : -0.085;
      const th = this.thigh[s];
      th.position.set(x, 0, 0);
      this.hips.add(th);
      const thighM = cap(0.058, 0.36, skin);
      thighM.position.y = -0.22;
      th.add(thighM);
      const kn = this.knee[s];
      kn.position.y = -0.44;
      th.add(kn);
      const shin = cap(0.048, 0.36, skin);
      shin.position.y = -0.22;
      kn.add(shin);
      const foot = cast(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.2), shoe));
      foot.geometry.translate(0, 0, 0.04);
      foot.position.y = -0.45;
      kn.add(foot);
    });
    // Dress: one lathe from the hem up to the shoulders.
    this.hips.add(this.torso);
    const prof = [
      [0.001, -0.42],
      [0.215, -0.42],
      [0.2, -0.2],
      [0.165, 0.02],
      [0.13, 0.12],
      [0.15, 0.3],
      [0.165, 0.42],
      [0.13, 0.5],
      [0.05, 0.54],
      [0.001, 0.54],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const body = cast(new THREE.Mesh(new THREE.LatheGeometry(prof, 32), dress));
    body.scale.z = 0.72;
    this.torso.add(body);
    this.chest.position.y = 0.42;
    this.torso.add(this.chest);
    const neck = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.12, 16), skin));
    neck.position.y = 0.15;
    this.chest.add(neck);
    this.head.position.y = 0.21;
    this.chest.add(this.head);
    const skull = cast(new THREE.Mesh(new THREE.SphereGeometry(0.1, 32, 24), skin));
    skull.scale.set(0.92, 1.12, 1);
    skull.position.y = 0.09;
    this.head.add(skull);
    const hairM = cast(new THREE.Mesh(new THREE.SphereGeometry(0.106, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.62), hair));
    hairM.scale.set(0.98, 1.14, 1.04);
    hairM.position.set(0, 0.1, -0.008);
    hairM.rotation.x = -0.32;
    this.head.add(hairM);
    const bun = cast(new THREE.Mesh(new THREE.SphereGeometry(0.055, 20, 16), hair));
    bun.position.set(0, 0.15, -0.1);
    this.head.add(bun);
    this.mouth = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 8), clay("#8a5a52", 0.6));
    this.mouth.scale.set(1.3, 0.25, 0.5);
    this.mouth.position.set(0, 0.035, 0.093);
    this.head.add(this.mouth);
    // Arms.
    (["l", "r"] as const).forEach((s) => {
      const x = s === "l" ? 0.17 : -0.17;
      const sh = this.shoulder[s];
      sh.position.set(x, 0.07, 0);
      this.chest.add(sh);
      const upper = cap(0.04, 0.22, skin);
      upper.position.y = -0.14;
      sh.add(upper);
      const el = this.elbow[s];
      el.position.y = -0.29;
      sh.add(el);
      const fore = cap(0.035, 0.2, skin);
      fore.position.y = -0.13;
      el.add(fore);
      const hand = cast(new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 12), skin));
      hand.scale.set(0.8, 1.2, 0.55);
      hand.position.y = -0.28;
      el.add(hand);
    });
  }

  place(p: THREE.Vector3, face: THREE.Vector3) {
    this.root.position.copy(p);
    this.heading = Math.atan2(face.x - p.x, face.z - p.z);
    this.root.rotation.y = this.heading;
    this.walkPath = null;
  }

  walkTo(to: THREE.Vector3, face: THREE.Vector3 | null, done?: () => void) {
    if (this.still || this.root.position.distanceTo(to) < 0.05) {
      this.place(to, face ?? this.root.position.clone().add(new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading))));
      if (face) this.faceTarget = face.clone();
      done?.();
      return;
    }
    this.walkPath = { to: to.clone(), face: face?.clone() ?? null, done };
  }

  get walking() {
    return !!this.walkPath;
  }

  face(p: THREE.Vector3 | null) {
    this.faceTarget = p?.clone() ?? null;
  }

  look(p: THREE.Vector3 | null) {
    this.lookTarget = p?.clone() ?? null;
  }

  play(g: Exclude<Gesture, null>, at?: THREE.Vector3) {
    this.gesture = g;
    this.gestureT = 0;
    this.gestureLen = g === "point" ? 2.6 : g === "present" ? 2.4 : g === "nod" ? 1.2 : 2.2;
    if (at) this.pointAt.copy(at);
  }

  protected mats: THREE.Material[] | null = null;
  alpha = 1;

  /** Fades her in or out (0..1), e.g. when she would stand between the camera and a model. */
  setAlpha(a: number) {
    if (Math.abs(a - this.alpha) < 0.002) return;
    this.alpha = a;
    if (!this.mats) {
      const set = new Set<THREE.Material>();
      this.root.traverse((o) => {
        if (o instanceof THREE.Mesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => set.add(m));
      });
      this.mats = [...set];
    }
    const see = a < 0.999;
    for (const m of this.mats) {
      if (m.transparent !== see) {
        m.transparent = see;
        m.needsUpdate = true;
      }
      m.opacity = a;
      m.depthWrite = a > 0.5;
    }
    this.root.visible = a > 0.02;
  }

  update(dt: number) {
    this.t += dt;
    const r = this.root;
    // Walking.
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
    this.phase += dt * 7.2 * this.walkAmt;
    const sw = Math.sin(this.phase) * this.walkAmt;
    const bob = Math.abs(Math.cos(this.phase)) * 0.025 * this.walkAmt;
    this.hips.position.y = 0.92 + bob;
    // Legs.
    this.thigh.l.rotation.x = sw * 0.5;
    this.thigh.r.rotation.x = -sw * 0.5;
    this.knee.l.rotation.x = Math.max(0, -Math.sin(this.phase + 0.6)) * 0.7 * this.walkAmt;
    this.knee.r.rotation.x = Math.max(0, Math.sin(this.phase + 0.6)) * 0.7 * this.walkAmt;
    // Breathing and a little sway.
    const breath = Math.sin(this.t * 1.6);
    this.chest.scale.set(1 + breath * 0.008, 1 + breath * 0.012, 1 + breath * 0.012);
    this.torso.rotation.z = Math.sin(this.t * 0.5) * 0.012 * (1 - this.walkAmt);
    this.torso.rotation.y = -sw * 0.08;

    // Arms: rest, swing, then the gesture on top.
    const rest = { l: { x: sw * -0.35, z: 0.1 }, r: { x: sw * 0.35, z: -0.1 } };
    const arm = { l: new THREE.Euler(rest.l.x, 0, rest.l.z), r: new THREE.Euler(rest.r.x, 0, rest.r.z) };
    const elbowBend = { l: -0.18, r: -0.18 };
    let headPitch = 0;
    let headYaw = 0;
    if (this.gesture) {
      this.gestureT += dt;
      const k = this.gestureT / this.gestureLen;
      const env = k < 0.2 ? ease(k / 0.2) : k > 0.8 ? ease((1 - k) / 0.2) : 1;
      if (k >= 1) this.gesture = null;
      else if (this.gesture === "point") {
        // Right arm straight towards the target, in the chest's frame.
        const local = this.shoulder.r.parent!.worldToLocal(this.pointAt.clone());
        const dir = local.sub(this.shoulder.r.position).normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
        const e = new THREE.Euler().setFromQuaternion(q);
        arm.r.set(lerp(arm.r.x, e.x, env), lerp(arm.r.y, e.y, env), lerp(arm.r.z, e.z, env));
        elbowBend.r = lerp(-0.18, -0.04, env);
      } else if (this.gesture === "present") {
        arm.l.set(lerp(arm.l.x, -0.9, env), 0, lerp(arm.l.z, 0.55, env));
        arm.r.set(lerp(arm.r.x, -0.9, env), 0, lerp(arm.r.z, -0.55, env));
        elbowBend.l = elbowBend.r = lerp(-0.18, -0.35, env);
      } else if (this.gesture === "nod") {
        headPitch = Math.sin(k * Math.PI * 4) * 0.22 * env;
      } else if (this.gesture === "wave") {
        arm.r.set(lerp(arm.r.x, -0.3, env), 0, lerp(arm.r.z, -2.5, env));
        elbowBend.r = lerp(-0.18, -0.5 + Math.sin(this.gestureT * 11) * 0.45, env);
      }
    }
    // Talking: small head motions and an easy hand.
    if (this.talking && !this.walkPath) {
      headPitch += Math.sin(this.t * 5.3) * 0.03;
      headYaw += Math.sin(this.t * 2.1) * 0.05;
      if (!this.gesture) {
        arm.l.x += -0.35 - Math.sin(this.t * 2.4) * 0.12;
        elbowBend.l = -0.9 + Math.sin(this.t * 3.1) * 0.15;
      }
    }
    (["l", "r"] as const).forEach((s) => {
      const sh = this.shoulder[s];
      sh.rotation.x = damp(sh.rotation.x, arm[s].x, 12, dt);
      sh.rotation.y = damp(sh.rotation.y, arm[s].y, 12, dt);
      sh.rotation.z = damp(sh.rotation.z, arm[s].z, 12, dt);
      this.elbow[s].rotation.x = damp(this.elbow[s].rotation.x, elbowBend[s], 12, dt);
    });
    // Head turns towards what she looks at, within her neck's reach.
    if (this.lookTarget) {
      const hp = new THREE.Vector3();
      this.head.getWorldPosition(hp);
      const d = this.lookTarget.clone().sub(hp);
      const yaw = angDiff(Math.atan2(d.x, d.z), this.heading);
      headYaw += THREE.MathUtils.clamp(yaw, -1, 1);
      headPitch += THREE.MathUtils.clamp(-Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.5, 0.5);
    }
    this.head.rotation.y = damp(this.head.rotation.y, headYaw, 6, dt);
    this.head.rotation.x = damp(this.head.rotation.x, headPitch, 8, dt);
    // Mouth.
    const open = this.talking ? 0.25 + Math.abs(Math.sin(this.t * 13) * Math.sin(this.t * 4.7)) * 0.9 : 0.25;
    this.mouth.scale.y = damp(this.mouth.scale.y, open, 20, dt);
  }
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
function angDiff(a: number, b: number) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
function turn(cur: number, want: number, max: number) {
  const d = angDiff(want, cur);
  return cur + THREE.MathUtils.clamp(d, -max, max);
}
