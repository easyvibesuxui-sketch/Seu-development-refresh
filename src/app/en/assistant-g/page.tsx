import type { Metadata } from "next";
import AssistantG from "@/components/assistant-g/AssistantG";

export const metadata: Metadata = { title: "Virtual assistant G", robots: { index: false } };

// Assistant G in English: the same showroom, its language read from the path.
export default function AssistantGPage() {
  return <AssistantG />;
}
