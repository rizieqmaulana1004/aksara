"use client";

// Velo the Novelovia mascot (Maulana, 2026-12-13). Reading, bookshelf
// and waving are smooth Google Flow animations shipped as transparent
// animated WebP, embedded base64 (binary cannot travel through the
// GitHub snapshot push) and dynamically imported per variant, so a page
// only downloads the animation it actually shows. The locked/grumpy
// paywall pose has no Flow video yet (his Flow limit ran out), so it
// keeps the drawn frame-by-frame poses. prefers-reduced-motion shows a
// still poster pose.

import { useEffect, useState } from "react";
import type { MascotFrame } from "@/lib/mascotFrames/types";

export type MascotVariant = "reading" | "bookshelf" | "locked" | "waving";

type AnimModule = { anim: string; poster: string };

const ANIM_LOADERS: Partial<Record<MascotVariant, () => Promise<AnimModule>>> = {
  reading: () => import("@/lib/mascotAnim/reading"),
  bookshelf: () => import("@/lib/mascotAnim/bookshelf"),
  waving: () => import("@/lib/mascotAnim/waving"),
};

const animCache = new Map<MascotVariant, AnimModule>();
const frameCache = new Map<MascotVariant, MascotFrame[]>();

function useReducedMotion() {
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reducedMotion;
}

export function MascotAnimation({
  variant,
  className = "h-36 w-36",
}: {
  variant: MascotVariant;
  className?: string;
}) {
  const reducedMotion = useReducedMotion();
  const [anim, setAnim] = useState<AnimModule | null>(
    () => animCache.get(variant) ?? null,
  );
  const [frames, setFrames] = useState<MascotFrame[] | null>(
    () => frameCache.get(variant) ?? null,
  );
  const [index, setIndex] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const loader = ANIM_LOADERS[variant];
    if (loader && !animCache.has(variant)) {
      loader()
        .then((mod) => {
          animCache.set(variant, mod);
          if (!cancelled) setAnim(mod);
        })
        .catch(() => {
          // Animation is decoration; surrounding label/dots still show.
        });
    } else if (variant === "locked" && !frameCache.has(variant)) {
      import("@/lib/mascotFrames/locked")
        .then((mod) => {
          frameCache.set(variant, mod.frames);
          for (const frame of mod.frames) {
            const img = new Image();
            img.src = frame.src;
          }
          if (!cancelled) setFrames(mod.frames);
        })
        .catch(() => {});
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

  if (variant !== "locked") {
    return (
      <span
        aria-hidden="true"
        className={`relative inline-block shrink-0 select-none ${className}`}
      >
        {anim && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={reducedMotion ? anim.poster : anim.anim}
            alt=""
            draggable={false}
            className="absolute inset-0 h-full w-full object-contain"
          />
        )}
      </span>
    );
  }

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
