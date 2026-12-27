import type { Metadata } from "next";
import AssistantG from "@/components/assistant-g/AssistantG";

export const metadata: Metadata = { title: "Virtual assistant G (Blender)", robots: { index: false } };

// Assistant G in English with the Blender-made 3D assets (trial).
export default function AssistantGBlenderPage() {
  return <AssistantG variant="blender" />;
}
