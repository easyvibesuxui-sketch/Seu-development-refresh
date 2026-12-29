import type { Metadata } from "next";
import AssistantG from "@/components/assistant-g/AssistantG";

export const metadata: Metadata = { title: "ვირტუალური ასისტენტი G (დახატული)", robots: { index: false } };

// Assistant G in Georgian, the showroom drawn in code (English: /en/assistant-g-drawn/).
export default function AssistantGDrawnPage() {
  return <AssistantG />;
}
