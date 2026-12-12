# Novelovia brand assets

Logo chosen by Maulana (2026-12-13), concept 1 of the generated sheet:
letter **N** formed by two open book pages — left page ice blue
`#38BDF8`, right page graphite `#2F3B47`, wordmark "Novelovia" in
Plus Jakarta Sans ExtraBold with an ice-blue "v". Flat colors, no
gradients (standing design rule).

- `logo.svg` — mark + wordmark for light backgrounds
- `logo-dark.svg` — mark + wordmark for dark backgrounds (graphite → white)
- `icon.svg` — app/favicon tile: mark on rounded graphite `#1C1C1F`
  (same file as `frontend/app/icon.svg`)

The mark is a hand-authored SVG recreation approximating the
AI-generated reference (`workspace/novelovia-brand/` in Anya's
workspace), not a vector trace. The in-app component is
`frontend/components/Logo.tsx` (dark-mode aware).

Notes:
- Wordmark in these SVGs is live `<text>`; install Plus Jakarta Sans
  or convert to outlines before print/external use.
- Assets are SVG-only on purpose: the GitHub snapshot push is
  UTF-8-only, so binary PNGs would not reach the repo. The Apple touch
  icon and OG image are generated at runtime by
  `frontend/app/apple-icon.tsx` / `opengraph-image.tsx` instead.
