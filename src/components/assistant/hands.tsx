import { useId } from "react";

/*
 * The visitor's own hands on the tablet (first person): the right hand points and presses, the
 * left one holds the tablet. Layered SVG until generated hand renders replace it; same skin and
 * the same navy sleeve with a white shirt cuff on both.
 */

/** Right hand, index finger out. The fingertip is at 12% / 2.5% of the box (see HAND_TIP). */
export function PointingHand({ className = "" }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 200 260" className={className} aria-hidden>
      <defs>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f3c7a6" />
          <stop offset="0.55" stopColor="#e2a982" />
          <stop offset="1" stopColor="#c98a64" />
        </linearGradient>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#d99d78" />
          <stop offset="0.35" stopColor="#f5ceb0" />
          <stop offset="1" stopColor="#d59873" />
        </linearGradient>
        <linearGradient id={`${id}c`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2b3a4f" />
          <stop offset="1" stopColor="#121a25" />
        </linearGradient>
        <radialGradient id={`${id}n`} cx="0.4" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#fbe3d6" />
          <stop offset="1" stopColor="#e7b9a1" />
        </radialGradient>
      </defs>
      <path d="M100 188 C112 204 136 208 158 186 L184 196 L178 238 L134 236 Z" fill={`url(#${id}s)`} />
      <path d="M120 222 L196 190 L200 260 L138 260 Z" fill={`url(#${id}c)`} />
      <path d="M115 216 L192 184 L197 197 L120 230 Z" fill="#eef0f2" />
      <path
        d="M64 104 C70 96 84 92 96 96 C110 90 126 92 136 100 C150 98 162 106 164 118 C172 124 174 138 168 150 C170 166 162 182 150 192 C136 204 116 208 104 202 C88 196 74 184 66 168 C58 152 56 120 64 104 Z"
        fill={`url(#${id}s)`}
      />
      <g fill="none" stroke="#b97a55" strokeWidth="1.6" strokeLinecap="round">
        <path d="M96 96 C108 100 112 116 106 128 C100 136 88 134 84 124" opacity="0.7" />
        <path d="M136 100 C146 106 146 122 138 132 C130 140 118 136 114 126" opacity="0.6" />
        <path d="M164 118 C170 128 168 142 160 148 C152 154 142 150 140 142" opacity="0.55" />
      </g>
      <path d="M66 150 C72 138 88 128 104 128 C116 128 122 136 118 144 C114 152 100 154 90 160 C80 166 70 166 66 160 Z" fill={`url(#${id}f)`} stroke="#b97a55" strokeOpacity="0.5" />
      <path d="M104 130 C112 130 117 135 115 141 C113 146 106 147 101 144 C98 140 99 133 104 130 Z" fill={`url(#${id}n)`} opacity="0.9" />
      <path
        d="M36.7 8.6 L89.2 100.4 C93 108 86 118 76 121 C68 123 61 120 58.8 115.6 L15.3 19.4 C12 12 18 4 26 3.5 C31 3.3 35 5 36.7 8.6 Z"
        fill={`url(#${id}f)`}
        stroke="#b97a55"
        strokeOpacity="0.45"
      />
      <g fill="none" stroke="#b97a55" strokeWidth="1.2" strokeLinecap="round">
        <path d="M30 44 C36 42 42 40 46 36" opacity="0.55" />
        <path d="M46 76 C52 74 60 70 64 66" opacity="0.5" />
      </g>
      <path d="M18 16 C19 8 31 6 34 12 L38 22 C33 27 25 28 22 25 Z" fill={`url(#${id}n)`} stroke="#d9a58a" strokeWidth="0.6" />
      <path d="M26 18 L62 96" stroke="#fff" strokeOpacity="0.22" strokeWidth="4" strokeLinecap="round" />
      <path d="M100 102 C112 100 124 102 132 108" stroke="#fff" strokeOpacity="0.18" strokeWidth="5" strokeLinecap="round" fill="none" />
    </svg>
  );
}

/** Where the fingertip sits in the pointing hand's box, as a share of its width and height. */
export const HAND_TIP = { x: 0.12, y: 0.025 };

/** Left hand holding the tablet's lower left corner: the thumb over the bezel, fingers behind. */
export function HoldingHand({ className = "" }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 220 220" className={className} aria-hidden>
      <defs>
        <linearGradient id={`${id}s`} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f0c3a1" />
          <stop offset="0.6" stopColor="#dca17b" />
          <stop offset="1" stopColor="#bf805b" />
        </linearGradient>
        <linearGradient id={`${id}t`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#d49671" />
          <stop offset="0.5" stopColor="#f4cbab" />
          <stop offset="1" stopColor="#e2a985" />
        </linearGradient>
        <linearGradient id={`${id}c`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2b3a4f" />
          <stop offset="1" stopColor="#121a25" />
        </linearGradient>
      </defs>
      {/* Palm under the corner, then the thumb lying over the bezel. */}
      <path d="M0 118 C26 92 72 86 104 104 C128 118 136 150 126 180 L112 220 L0 220 Z" fill={`url(#${id}s)`} />
      <path d="M86 116 C104 96 136 74 162 60 C174 54 186 60 184 72 C182 82 172 88 160 96 C140 110 120 128 104 140 C92 148 78 132 86 116 Z" fill={`url(#${id}t)`} stroke="#b97a55" strokeOpacity="0.45" />
      <path d="M164 62 C172 58 181 62 180 70 C179 76 172 80 166 80 C160 78 158 66 164 62 Z" fill="#f6d8c6" stroke="#d9a58a" strokeWidth="0.6" />
      <path d="M122 104 C128 100 132 96 134 92" fill="none" stroke="#b97a55" strokeWidth="1.2" strokeLinecap="round" opacity="0.55" />
      <path d="M96 118 C116 102 140 84 160 72" stroke="#fff" strokeOpacity="0.2" strokeWidth="4" strokeLinecap="round" fill="none" />
      <path d="M0 168 L84 220 L0 220 Z" fill={`url(#${id}c)`} />
      <path d="M0 158 L92 214 L84 220 L0 170 Z" fill="#eef0f2" />
    </svg>
  );
}
