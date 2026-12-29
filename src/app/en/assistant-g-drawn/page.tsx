import type { Metadata } from "next";
import AssistantG from "@/components/assistant-g/AssistantG";

export const metadata: Metadata = { title: "Virtual assistant G (drawn)", robots: { index: false } };

// Assistant G in English, the showroom drawn in code.
export default function AssistantGDrawnPage() {
  return <AssistantG />;
}
