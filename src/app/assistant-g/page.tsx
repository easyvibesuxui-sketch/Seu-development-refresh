import type { Metadata } from "next";
import BlenderG from "@/components/assistant-g-blender/BlenderG";
import { blenderMetadata } from "@/components/assistant-g-blender/share";

export const metadata: Metadata = blenderMetadata("ka");

// Assistant G in Georgian (English: /en/assistant-g/): the visit with the Blender-made room, models,
// furniture and Mariam. The version drawn in code moved to /assistant-g-drawn/; /assistant/ stays as it is.
export default function AssistantGPage() {
  return <BlenderG />;
}
