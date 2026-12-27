import type { Metadata } from "next";
import BlenderG from "@/components/assistant-g-blender/BlenderG";
import { blenderMetadata } from "@/components/assistant-g-blender/share";

export const metadata: Metadata = blenderMetadata("en");

// Assistant G in English with the Blender-made 3D assets (trial).
export default function AssistantGBlenderPage() {
  return <BlenderG />;
}
