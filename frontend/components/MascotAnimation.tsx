"use client";

// Velo the Novelovia mascot — STATIC stills only (Maulana: no GIF /
// animated mascots). Each pose is an embedded base64 webp in
// lib/mascotFrames/ (binary cannot travel through the GitHub snapshot
// push), dynamically imported per variant so a page only downloads the
// still it actually shows. No frame-swap, no sparkles, no dots.

import { useEffect, useState } from "react";

export type MascotVariant = "reading" | "bookshelf" | "locked" | "waving";

const STILL_LOADERS: Record<MascotVariant, () => Promise<{ still: string }>> = {
  reading: () => import("@/lib/mascotFrames/reading"),
  bookshelf: () => import("@/lib/mascotFrames/bookshelf"),
  locked: () => import("@/lib/mascotFrames/locked"),
  waving: () => import("@/lib/mascotFrames/waving"),
};

const stillCache = new Map<MascotVariant, string>();

export function MascotStill({
  variant,
  className = "h-36 w-36",
}: {
  variant: MascotVariant;
  className?: string;
}) {
  const [src, setSrc] = useState<string | null>(
    () => stillCache.get(variant) ?? null,
  );

  useEffect(() => {
    if (stillCache.has(variant)) {
      setSrc(stillCache.get(variant) ?? null);
      return;
    }
    let cancelled = false;
    STILL_LOADERS[variant]()
      .then((mod) => {
        stillCache.set(variant, mod.still);
        if (!cancelled) setSrc(mod.still);
      })
      .catch(() => {
        // Mascot is decoration; surrounding label still shows.
      });
    return () => {
      cancelled = true;
    };
  }, [variant]);

  return (
    <span
      aria-hidden="true"
      className={`relative inline-block shrink-0 select-none ${className}`}
    >
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          draggable={false}
          loading="lazy"
          className="absolute inset-0 h-full w-full object-contain"
        />
      )}
    </span>
  );
}
