"use client";

/* Assistant G, Blender version: G's visit with the Blender assets and Mariam's fuller knowledge. */

import AssistantG from "@/components/assistant-g/AssistantG";
import { enableBlenderKnowledge } from "./knowledge";

// Set once on load: only this page asks the extra knowledge; /assistant-g/ never imports it.
enableBlenderKnowledge(true);

export default function BlenderG() {
  return <AssistantG variant="blender" />;
}
