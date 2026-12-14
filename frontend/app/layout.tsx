import type { Metadata, Viewport } from "next";
import { Newsreader, Plus_Jakarta_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { QuickViewProvider } from "@/components/NovelQuickView";
import { AuthProvider } from "@/lib/auth";
import { I18nProvider } from "@/lib/i18n";
import { LibraryProvider } from "@/lib/library";
import "./globals.css";

// Novelovia type system (Maulana, 2026-12-13): Plus Jakarta Sans for UI and
// headings — modern, clean, restrained — and Newsreader, a contemporary
// serif, for the reading column. next/font self-hosts them at build time;
// CSS stacks in tailwind.config remain as graceful fallbacks.
const body = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-body",
  display: "swap",
});

const reader = Newsreader({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-reader",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Novelovia — Novel Berseri untuk Pembaca Global",
  description:
    "Novelovia adalah ekosistem penerbitan novel berseri internasional untuk pembaca dan penulis dalam berbagai bahasa.",
  // Icons come from file conventions: app/icon.svg (favicon),
  // app/apple-icon.tsx (Apple touch), app/opengraph-image.tsx (OG).
  openGraph: {
    title: "Novelovia — Novel Berseri untuk Pembaca Global",
    description:
      "Ekosistem penerbitan novel berseri internasional untuk pembaca dan penulis dalam berbagai bahasa.",
    siteName: "Novelovia",
    type: "website",
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#111113" },
  ],
};

// Runs before first paint: apply the saved theme (or the OS preference)
// so there is no flash of the wrong mode. Keep in sync with ThemeToggle.
const themeInitScript = `(function(){try{var t=localStorage.getItem("novelovia-theme")||localStorage.getItem("aksara-theme");if(t==="dark"||(!t&&window.matchMedia("(prefers-color-scheme: dark)").matches)){document.documentElement.classList.add("dark");}}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="id"
      suppressHydrationWarning
      className={`${body.variable} ${reader.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        {/* Scroll-reveal starts hidden; keep content visible without JS. */}
        <noscript>
          <style>{`.aks-reveal,.aks-reveal .aks-stagger>*{opacity:1!important;transform:none!important}`}</style>
        </noscript>
      </head>
      <body>
        <I18nProvider>
          <AuthProvider>
            <LibraryProvider>
              <QuickViewProvider>
                <AppShell>{children}</AppShell>
              </QuickViewProvider>
            </LibraryProvider>
          </AuthProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
