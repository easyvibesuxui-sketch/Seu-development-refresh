"use client";

/* The Blender trial link now lives at /assistant-g/: old shared links move there. */

import { useEffect } from "react";
import { withBase } from "@/data/projects";

export default function MovedTo({ to, label }: { to: string; label: string }) {
  useEffect(() => {
    window.location.replace(withBase(to) + window.location.search + window.location.hash);
  }, [to]);
  return (
    <main style={{ padding: 32, fontFamily: "inherit" }}>
      <a href={withBase(to)}>{label}</a>
    </main>
  );
}
