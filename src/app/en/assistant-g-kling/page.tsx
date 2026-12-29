import type { Metadata } from "next";
import AssistantG from "@/components/assistant-g/AssistantG";

export const metadata: Metadata = { title: "Virtual assistant G (Kling)", robots: { index: false } };

// Assistant G in English with Kling art: the same showroom, its language read from the path.
export default function AssistantGKlingPage() {
  return <AssistantG variant="kling" />;
}
