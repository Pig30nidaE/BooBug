// Small inline icons (no icon font, nothing loaded from the network). 16px viewBox, currentColor.
import type { ReactNode } from 'react';

function Svg({ children, size = 16 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const icons = {
  play: (
    <Svg>
      <path d="M5 3.5v9l7-4.5z" fill="currentColor" stroke="none" />
    </Svg>
  ),
  stop: (
    <Svg>
      <rect x="4" y="4" width="8" height="8" rx="1" fill="currentColor" stroke="none" />
    </Svg>
  ),
  step: (
    <Svg>
      <path d="M3.5 4v8l5-4z" fill="currentColor" stroke="none" />
      <path d="M11.5 4v8" />
    </Svg>
  ),
  stepIn: (
    <Svg>
      <path d="M8 3v7.5M5 8l3 3 3-3" />
      <circle cx="8" cy="13.5" r="1" fill="currentColor" stroke="none" />
    </Svg>
  ),
  stepOut: (
    <Svg>
      <path d="M8 12.5V5M5 7.5l3-3 3 3" />
      <circle cx="8" cy="13.5" r="1" fill="currentColor" stroke="none" />
    </Svg>
  ),
  console: (
    <Svg>
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <path d="M5 6.5l2 1.5-2 1.5M8.5 9.5H11" />
    </Svg>
  ),
  help: (
    <Svg>
      <circle cx="8" cy="8" r="6" />
      <path d="M6.3 6.3a1.8 1.8 0 0 1 3.4.7c0 1.2-1.7 1.4-1.7 2.5" />
      <circle cx="8" cy="12" r="0.6" fill="currentColor" stroke="none" />
    </Svg>
  ),
  back: (
    <Svg>
      <path d="M12.5 4v8l-5-4z" fill="currentColor" stroke="none" />
      <path d="M4.5 4v8" />
    </Svg>
  ),
  replay: (
    <Svg>
      <path d="M3.5 8a4.5 4.5 0 1 0 1.4-3.3" />
      <path d="M3.5 2.8v2.6h2.6" />
    </Svg>
  ),
  edit: (
    <Svg>
      <path d="M10.5 3l2.5 2.5L6 12.5H3.5V10z" />
    </Svg>
  ),
  map: (
    <Svg>
      <path d="M8 2l5.5 3v6L8 14l-5.5-3V5z" />
      <path d="M2.5 5L8 8l5.5-3M8 8v6" />
    </Svg>
  ),
  code: (
    <Svg>
      <path d="M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5" />
    </Svg>
  ),
  inspect: (
    <Svg>
      <circle cx="7" cy="7" r="4" />
      <path d="M10 10l3.5 3.5M5.5 7h3" />
    </Svg>
  ),
  history: (
    <Svg>
      <path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9" />
      <path d="M2.5 2.5v2.6h2.6M8 5v3.2l2 1.3" />
    </Svg>
  ),
  folder: (
    <Svg>
      <path d="M2 4.5h4l1.5 1.5H14v6.5H2z" />
    </Svg>
  ),
  close: (
    <Svg size={14}>
      <path d="M4 4l8 8M12 4l-8 8" />
    </Svg>
  ),
};

// The BooBug ghost mark.
export function GhostMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 12C5 8.134 8.134 5 12 5C15.866 5 19 8.134 19 12V18L16.5 16.5L14 18L12 16.5L10 18L7.5 16.5L5 18V12Z"
        fill="currentColor"
        opacity="0.9"
      />
      <circle cx="9.5" cy="11.5" r="1.3" fill="var(--lowest)" />
      <circle cx="14.5" cy="11.5" r="1.3" fill="var(--lowest)" />
    </svg>
  );
}
