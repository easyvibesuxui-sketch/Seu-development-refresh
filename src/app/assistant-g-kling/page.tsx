import type { Metadata } from "next";
import AssistantG from "@/components/assistant-g/AssistantG";

export const metadata: Metadata = { title: "ვირტუალური ასისტენტი G (Kling)", robots: { index: false } };

// Assistant G in Georgian with Kling art (English: /en/assistant-g-kling/): the same visit, texts and answers as
// /assistant-g/; the room, the walk-in and Mariam are Kling pictures and clips, the models wear Kling surfaces.
export default function AssistantGKlingPage() {
  return <AssistantG variant="kling" />;
}
