import type { Metadata } from "next";
import AssistantG from "@/components/assistant-g/AssistantG";

export const metadata: Metadata = { title: "ვირტუალური ასისტენტი G", robots: { index: false } };

// Assistant G in Georgian: the showroom drawn in code (English: /en/assistant-g/). /assistant/ stays as it is.
export default function AssistantGPage() {
  return <AssistantG />;
}
