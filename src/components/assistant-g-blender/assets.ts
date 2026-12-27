/* Loading the Blender-made files of assistant G (public/assistant-g-blender/). */

import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { withBase } from "@/data/projects";

const DIR = "/assistant-g-blender/";
let loader: GLTFLoader | null = null;
const cache = new Map<string, Promise<GLTF>>();

/** Loads one of the Blender files (cached, Draco-compressed geometry). */
export function loadAsset(name: string): Promise<GLTF> {
  if (!loader) {
    const draco = new DRACOLoader();
    draco.setDecoderPath(withBase(`${DIR}draco/`));
    loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
  }
  let p = cache.get(name);
  if (!p) {
    p = loader.loadAsync(withBase(`${DIR}${name}.glb`));
    cache.set(name, p);
  }
  return p;
}
