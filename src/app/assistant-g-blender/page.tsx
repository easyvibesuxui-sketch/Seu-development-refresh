import type { Metadata } from "next";
import MovedTo from "@/components/assistant-g-blender/MovedTo";

export const metadata: Metadata = { title: "ვირტუალური ასისტენტი G", robots: { index: false } };

// The Blender trial became Assistant G: this old link moves to /assistant-g/.
export default function AssistantGBlenderPage() {
  return <MovedTo to="/assistant-g/" label="ვირტუალური ასისტენტი G" />;
}
