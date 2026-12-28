/*
 * Kling surfaces for assistant G-Kling: every building, roof, lawn and road on the three models is
 * painted with Kling pictures (public/assistant-g-kling/tex/). Code only maps them onto G's boxes,
 * so the shapes, floors and sizes stay G's (from the plan data) and the real sun still lights them.
 *
 * Façade strips are one storey high and repeat sideways: each storey box shows the strip once from
 * bottom to top, and along its length as many times as its width needs. Their night pictures (Kling,
 * same façade at dusk with lit windows) are two storeys high, so neighbouring storeys get different
 * lit windows; they come in as the light goes (setNight). Roofs and lawns show their picture once.
 */

import * as THREE from "three";
import { STOREY } from "@/components/assistant-g/data";
import { withBase } from "@/data/projects";

const loader = new THREE.TextureLoader();
const cache = new Map<string, THREE.Texture>();

export function tex(name: string, repeat = true, channel = 0): THREE.Texture {
  const key = `${name}:${repeat}:${channel}`;
  let t = cache.get(key);
  if (!t) {
    t = loader.load(withBase(`/assistant-g-kling/tex/${name}.jpg`));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.channel = channel;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    cache.set(key, t);
  }
  return t;
}

/** Width in metres that one façade strip covers (its picture is about 2048 x 370, one storey high). */
export const STRIP_W = STOREY * (2048 / 370);

/** BoxGeometry face order: +x, -x, +y, -y, +z, -z; 4 vertices each. */
const FACES = 6;

/**
 * Rewrites a box's UVs for Kling surfaces: side faces get `storeys` repeats of the strip upwards and
 * one repeat per STRIP_W along; top and bottom faces get the picture once. The second UV set (night
 * pictures, two storeys high) shows the lower or upper storey of the night strip by `floor` parity.
 */
export function mapBox(geo: THREE.BufferGeometry, storeys = 1, floor = 0) {
  const p = (geo as THREE.BoxGeometry).parameters;
  if (!p) return;
  const uv = geo.getAttribute("uv") as THREE.BufferAttribute;
  const uv1 = uv.clone();
  for (let f = 0; f < FACES; f++) {
    if (f === 2 || f === 3) continue; // top/bottom: the picture once
    const len = f < 2 ? p.depth : p.width;
    const along = Math.max(1, Math.round((len / STRIP_W) * 2) / 2);
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      const u = uv.getX(k);
      const v = uv.getY(k);
      uv.setXY(k, u * along, v * storeys);
      uv1.setXY(k, u * along, (v * storeys + (floor % 2)) / 2);
    }
  }
  uv.needsUpdate = true;
  geo.setAttribute("uv1", uv1);
}

/** Every façade side material, so the night can dim the day picture and light the night one. */
const facades: THREE.MeshStandardMaterial[] = [];
const DUSK = new THREE.Color("#141b2a");
const WHITE = new THREE.Color("#ffffff");

/** A façade box: the strip on the four sides (with its night picture if there is one), a roof picture on top. */
export function facadeMaterials(strip: string, roof: string, night?: string): THREE.Material[] {
  const side = new THREE.MeshStandardMaterial({ map: tex(strip), roughness: 0.85, metalness: 0 });
  if (night) {
    side.emissiveMap = tex(night, true, 1);
    side.emissive = new THREE.Color("#ffffff");
    side.emissiveIntensity = 0;
  }
  facades.push(side);
  const top = new THREE.MeshStandardMaterial({ map: tex(roof, false), roughness: 0.9, metalness: 0 });
  return [side, side, top, side, side, side];
}

/** 0 day .. 1 night (G's nightK): the day pictures go dark, the night pictures (lit windows) come in. */
export function setNight(k: number) {
  for (const m of facades) {
    m.color.lerpColors(WHITE, DUSK, k * (m.emissiveMap ? 0.92 : 0.7));
    if (m.emissiveMap) m.emissiveIntensity = k * 0.95;
  }
}

/** A flat surface seen from above (lawn, courtyard, road): the picture once on top, its edge colour on the sides. */
export function topMaterials(top: string, edge: string | THREE.Material, repeat = 0): THREE.Material[] {
  const t = tex(top, repeat > 0);
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, metalness: 0 });
  const e = typeof edge === "string" ? new THREE.MeshStandardMaterial({ color: edge, roughness: 0.95, metalness: 0 }) : edge;
  return [e, e, m, e, e, e];
}

/** Repeats a top face's picture every `tile` metres (paving, street). */
export function tileTop(geo: THREE.BufferGeometry, tile: number) {
  const p = (geo as THREE.BoxGeometry).parameters;
  if (!p) return;
  const uv = geo.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 8; i < 12; i++) uv.setXY(i, uv.getX(i) * (p.width / tile), uv.getY(i) * (p.depth / tile));
  uv.needsUpdate = true;
}

/** A street seen from above: the Kling street runs along the road's long side, repeated along it. */
export function streetTop(geo: THREE.BufferGeometry) {
  const p = (geo as THREE.BoxGeometry).parameters;
  if (!p) return;
  const uv = geo.getAttribute("uv") as THREE.BufferAttribute;
  const alongX = p.width >= p.depth;
  const len = alongX ? p.width : p.depth;
  const wide = alongX ? p.depth : p.width;
  // The street picture is 16:9 and the road fills it across; one picture covers 1.78 road widths along.
  const n = Math.max(1, Math.round(len / (wide * 1.78)));
  for (let i = 8; i < 12; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    if (alongX) uv.setXY(i, u * n, v);
    else uv.setXY(i, v * n, u);
  }
  uv.needsUpdate = true;
}

/** A wooden model base: the Kling oak on its sides, repeated along. */
export function woodMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ map: tex("wood"), roughness: 0.7, metalness: 0 });
}
