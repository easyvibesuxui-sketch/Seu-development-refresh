import type { Metadata } from "next";
import AssistantG from "@/components/assistant-g/AssistantG";
import { blenderMetadata } from "@/components/assistant-g-blender/share";

export const metadata: Metadata = blenderMetadata("en");

// Assistant G in English with the Blender-made 3D assets (trial).
export default function AssistantGBlenderPage() {
  return <AssistantG variant="blender" />;
}
