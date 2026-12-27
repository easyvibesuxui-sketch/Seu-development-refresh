import type { Metadata } from "next";
import AssistantG from "@/components/assistant-g/AssistantG";

export const metadata: Metadata = { title: "ვირტუალური ასისტენტი G (Blender)", robots: { index: false } };

// Assistant G in Georgian with the Blender-made 3D assets (trial; English: /en/assistant-g-blender/).
// Same visit, texts and answers as /assistant-g/; only the room, the models, the furniture and Mariam differ.
export default function AssistantGBlenderPage() {
  return <AssistantG variant="blender" />;
}
