"use client";

// Light/dark toggle. Light = white + ice blue; dark = graphite gray + ice blue.
// The `dark` class on <html> is set pre-paint by the inline script in
// app/layout.tsx (localStorage "novelovia-theme", legacy "aksara-theme"
// read as fallback, else prefers-color-scheme),
// so this button only flips the class and persists the choice. Icons swap
// via CSS `dark:` variants — no state, no hydration mismatch.

import { useI18n } from "@/lib/i18n";

export function ThemeToggle() {
  const { t } = useI18n();
  function toggle() {
    const root = document.documentElement;
    const nextDark = !root.classList.contains("dark");
    root.classList.toggle("dark", nextDark);
    try {
      localStorage.setItem("novelovia-theme", nextDark ? "dark" : "light");
      localStorage.removeItem("aksara-theme");
    } catch {
      // Storage unavailable (private mode): theme still applies this session.
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={t.themeLabel}
      title={t.themeLabel}
      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ice-soft text-ice-deep ring-1 ring-ice-deep/20 transition hover:bg-ice/25 active:scale-[0.97] dark:bg-white/10 dark:text-ice-bright dark:ring-white/20 dark:hover:bg-white/20"
    >
      {/* Moon: shown in light mode (tap for dark) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-[18px] w-[18px] dark:hidden"
      >
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      </svg>
      {/* Sun: shown in dark mode (tap for light) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="hidden h-[18px] w-[18px] dark:block"
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </svg>
    </button>
  );
}
