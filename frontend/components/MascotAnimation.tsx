"use client";

// Frame-by-frame mascot animation (Maulana, 2026-12-13): the character
// herself moves through drawn poses — reading/blink/page-turn, shelf
// reach/hug, stop-hand/palms-up demand — crossfading between frames. This
// replaces the old CSS bob/sway-only "wobbling picture" animations.
//
// Frame modules (base64 webp poses) are dynamically imported per
// variant, so a page only downloads the poses it actually shows.
// prefers-reduced-motion shows the first pose, static.

import { useEffect, useState } from "react";
import type { MascotFrame } from "@/lib/mascotFrames/types";

export type MascotVariant = "reading" | "bookshelf" | "locked";

const LOADERS: Record<MascotVariant, () => Promise<{ frames: MascotFrame[] }>> = {
  reading: () => import("@/lib/mascotFrames/reading"),
  bookshelf: () => import("@/lib/mascotFrames/bookshelf"),
  locked: () => import("@/lib/mascotFrames/locked"),
};

// Survives remounts so repeat loaders/paywalls animate instantly.
const cache = new Map<MascotVariant, MascotFrame[]>();

export function MascotAnimation({
  variant,
  className = "h-36 w-36",
}: {
  variant: MascotVariant;
  className?: string;
}) {
  const [frames, setFrames] = useState<MascotFrame[] | null>(
    () => cache.get(variant) ?? null,
  );
  const [index, setIndex] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!cache.has(variant)) {
      LOADERS[variant]()
        .then((mod) => {
          cache.set(variant, mod.frames);
          // Decode poses up front so crossfades never flash blank.
          for (const frame of mod.frames) {
            const img = new Image();
            img.src = frame.src;
          }
          if (!cancelled) setFrames(mod.frames);
        })
        .catch(() => {
          // Animation is decoration; surrounding label/dots still show.
        });
    }
    return () => {
      cancelled = true;
    };
  }, [variant]);

  useEffect(() => {
    if (!frames || frames.length < 2 || reducedMotion) return;
    const timer = window.setTimeout(
      () => setIndex((i) => (i + 1) % frames.length),
      frames[index % frames.length].holdMs,
    );
    return () => window.clearTimeout(timer);
  }, [frames, index, reducedMotion]);

  const active = reducedMotion ? 0 : index;

  return (
    <span
      aria-hidden="true"
      className={`relative inline-block shrink-0 select-none ${className}`}
    >
      {frames?.map((frame, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={i}
          src={frame.src}
          alt=""
          draggable={false}
          className={`aks-mascot-frame absolute inset-0 h-full w-full object-contain ${
            i === active ? "opacity-100" : "opacity-0"
          }`}
        />
      ))}
    </span>
  );
}
