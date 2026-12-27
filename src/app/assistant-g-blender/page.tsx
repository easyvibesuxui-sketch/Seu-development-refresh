import type { Metadata } from "next";
import AssistantG from "@/components/assistant-g/AssistantG";
import { blenderMetadata } from "@/components/assistant-g-blender/share";

export const metadata: Metadata = blenderMetadata("ka");

// Assistant G in Georgian with the Blender-made 3D assets (trial; English: /en/assistant-g-blender/).
// Same visit, texts and answers as /assistant-g/; only the room, the models, the furniture and Mariam differ,
// and going back lives in the chat instead of the top bar.
export default function AssistantGBlenderPage() {
  return <AssistantG variant="blender" />;
}
