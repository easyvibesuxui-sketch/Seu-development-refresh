import type { Metadata } from "next";
import MovedTo from "@/components/assistant-g-blender/MovedTo";

export const metadata: Metadata = { title: "Virtual assistant G", robots: { index: false } };

// The Blender trial became Assistant G: this old link moves to /en/assistant-g/.
export default function AssistantGBlenderPage() {
  return <MovedTo to="/en/assistant-g/" label="Virtual assistant G" />;
}
