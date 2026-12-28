/*
 * Kling surfaces for assistant G-Kling: every building, roof, lawn and road on the three models is
 * painted with Kling pictures (public/assistant-g-kling/tex/). Code only maps them onto G's boxes,
 * so the shapes, floors and sizes stay G's (from the plan data) and the real sun still lights them.
 *
 * Façade strips are one storey high and repeat sideways: each storey box shows the strip once from
 * bottom to top, and along its length as many times as its width needs. Roofs and lawns show their
 * picture once across the top face.
 */

import * as THREE from "three";
import { STOREY } from "@/components/assistant-g/data";
import { withBase } from "@/data/projects";

const loader = new THREE.TextureLoader();
const cache = new Map<string, THREE.Texture>();

export function tex(name: string, repeat = true): THREE.Texture {
  const key = `${name}:${repeat}`;
  let t = cache.get(key);
  if (!t) {
    t = loader.load(withBase(`/assistant-g-kling/tex/${name}.jpg`));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    cache.set(key, t);
  }
  return t;
}

/** Width in metres that one façade strip covers (its picture is 2048 x 370, one storey high). */
export const STRIP_W = STOREY * (2048 / 370);

/** BoxGeometry face order: +x, -x, +y, -y, +z, -z; 4 vertices each. */
const FACES = 6;

/**
 * Rewrites a box's UVs for Kling surfaces: side faces get `storeys` repeats of the strip upwards and
 * one repeat per STRIP_W along; top and bottom faces get the picture once.
 */
export function mapBox(geo: THREE.BufferGeometry, storeys = 1) {
  const p = (geo as THREE.BoxGeometry).parameters;
  if (!p) return;
  const uv = geo.getAttribute("uv") as THREE.BufferAttribute;
  for (let f = 0; f < FACES; f++) {
    // Along-face length of each side face.
    const len = f < 2 ? p.depth : f < 4 ? 0 : p.width;
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      const u = uv.getX(k);
      const v = uv.getY(k);
      if (f === 2 || f === 3) continue; // top/bottom: the picture once
      uv.setXY(k, u * Math.max(1, Math.round((len / STRIP_W) * 2) / 2), v * storeys);
    }
  }
  uv.needsUpdate = true;
}

/** A façade box: the strip on the four sides, a roof picture on top. */
export function facadeMaterials(strip: string, roof: string, rough = 0.85): THREE.Material[] {
  const side = new THREE.MeshStandardMaterial({ map: tex(strip), roughness: rough, metalness: 0 });
  const top = new THREE.MeshStandardMaterial({ map: tex(roof, false), roughness: 0.9, metalness: 0 });
  return [side, side, top, side, side, side];
}

/** A flat surface seen from above (lawn, courtyard, road): the picture once on top, its edge colour on the sides. */
export function topMaterials(top: string, edge: string): THREE.Material[] {
  const t = new THREE.MeshStandardMaterial({ map: tex(top, false), roughness: 0.95, metalness: 0 });
  const e = new THREE.MeshStandardMaterial({ color: edge, roughness: 0.95, metalness: 0 });
  return [e, e, t, e, e, e];
}
