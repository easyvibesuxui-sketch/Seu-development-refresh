"use client";

import { useSunLight } from "@/lib/sunClock";

/** North arrow for apartment layouts; with `sun`, the sun's direction at the site's time of day. */
export default function Compass({ label = "North arrow", className = "absolute right-5 top-4 z-10", sun = false }: { label?: string; className?: string; sun?: boolean }) {
  return (
    <div className={`compass text-seu-ink ${className}`} role="img" aria-label={label}>
      <svg width="56" height="56" viewBox="0 0 56 56" fill="none">
        <circle cx="28" cy="28" r="15" stroke="currentColor" strokeOpacity=".4" />
        <path d="M28 16l4 12-4 12-4-12z" fill="#8b5a3c" />
        <path d="M28 28l4 0-4 12z" fill="#131a22" fillOpacity=".5" />
        {[
          ["N", 28, 7],
          ["S", 28, 54],
          ["W", 4, 31],
          ["E", 52, 31],
        ].map(([l, x, y]) => (
          <text key={l as string} x={x as number} y={y as number} fontSize="8" textAnchor="middle" fill="currentColor" fontFamily="sans-serif">
            {l}
          </text>
        ))}
        {sun && <SunMark />}
      </svg>
    </div>
  );
}

/** A small sun on the ring at the sun's azimuth, its light pointing across the plan; gone at night. */
function SunMark() {
  const { azimuth, altitude } = useSunLight();
  if (altitude <= -1) return null;
  const a = (azimuth * Math.PI) / 180;
  const at = (r: number) => [28 + r * Math.sin(a), 28 - r * Math.cos(a)] as const;
  const [sx, sy] = at(15);
  const [ex, ey] = at(-9);
  return (
    <g style={{ opacity: Math.min(1, (altitude + 1) / 4) }}>
      <line x1={sx} y1={sy} x2={ex} y2={ey} stroke="#e59a2f" strokeWidth="1.4" strokeDasharray="2 2" strokeLinecap="round" />
      <circle cx={sx} cy={sy} r="3.6" fill="#f6b73c" stroke="#fff" strokeWidth="1.2" />
    </g>
  );
}
