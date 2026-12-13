// Novelovia logo (Maulana chose concept 1, 2026-12-13): letter N formed
// by two open book pages — left page ice blue, right page graphite.
// Hand-authored SVG recreation approximating the AI-generated reference
// in workspace/novelovia-brand/; flat colors, no gradients.
// Dark mode: graphite parts turn white via currentColor + dark: classes,
// ice blue stays. Brand assets live in design/brand/ at the repo root.

const ICE = "#38BDF8";

// Left page (ice blue): vertical spine sweeping into the N diagonal.
export const LOGO_LEFT_PATH =
  "M5 15 C21 11 37 15 49 27 C59 37 67 50 75 65 C62 50 48 34 36 27 C30 24 26 23 23 23 L23 75 C31 72 39 70 47 70 L8 91 L8 20 C7 18 6 16 5 15 Z";

// Right page (graphite / white in dark mode): diagonal sweeping up into
// the right spine.
export const LOGO_RIGHT_PATH =
  "M51 38 C57 23 72 15 92 15 L92 91 C77 91 63 85 53 73 C45 63 38 55 33 46 C44 57 56 71 66 78 C70 81 73 82 77 82 L77 29 C68 29 59 32 51 38 Z";

export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      role="img"
      aria-label="Novelovia"
      className={`shrink-0 text-[#2F3B47] dark:text-white ${className}`}
    >
      <path fill={ICE} d={LOGO_LEFT_PATH} />
      <path fill="currentColor" d={LOGO_RIGHT_PATH} />
    </svg>
  );
}

export function LogoWordmark({ className = "text-[22px]" }: { className?: string }) {
  return (
    <span
      className={`font-display font-extrabold leading-[1.15] tracking-tight text-[#2F3B47] dark:text-white ${className}`}
    >
      Novelo<span className="text-ice">v</span>ia
    </span>
  );
}

export function Logo({
  markClassName = "h-8 w-8",
  wordmarkClassName = "text-[22px]",
  className = "",
}: {
  markClassName?: string;
  wordmarkClassName?: string;
  className?: string;
}) {
  return (
    <span className={`inline-flex min-w-0 shrink-0 items-center gap-2 overflow-visible py-0.5 ${className}`}>
      <LogoMark className={markClassName} />
      <LogoWordmark className={wordmarkClassName} />
    </span>
  );
}
