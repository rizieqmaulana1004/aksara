import type { Metadata } from "next";
import { Fraunces, Overpass, Source_Serif_4 } from "next/font/google";
import type { ReactNode } from "react";
import { Footer, Header } from "@/components/Header";
import { AuthProvider } from "@/lib/auth";
import { I18nProvider } from "@/lib/i18n";
import "./globals.css";

// Aksara identity type: Fraunces (literary display serif) for headings and
// novel titles, Overpass for UI, Source Serif for the reading column.
// next/font self-hosts them at build time; CSS stacks in tailwind.config
// remain as graceful fallbacks.
const display = Fraunces({
  subsets: ["latin"],
  weight: ["500", "600", "700", "900"],
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});

const body = Overpass({
  subsets: ["latin"],
  weight: ["400", "600", "700", "800"],
  variable: "--font-body",
  display: "swap",
});

const reader = Source_Serif_4({
  subsets: ["latin"],
  weight: ["400", "600"],
  style: ["normal", "italic"],
  variable: "--font-reader",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Aksara — Serial Novels, Worldwide",
  description:
    "Aksara is an international serial-novel publishing ecosystem for readers and writers in multiple languages.",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#030f26" },
  ],
};

// Runs before first paint: apply the saved theme (or the OS preference)
// so there is no flash of the wrong mode. Keep in sync with ThemeToggle.
const themeInitScript = `(function(){try{var t=localStorage.getItem("aksara-theme");if(t==="dark"||(!t&&window.matchMedia("(prefers-color-scheme: dark)").matches)){document.documentElement.classList.add("dark");}}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="id"
      suppressHydrationWarning
      className={`${display.variable} ${body.variable} ${reader.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="flex min-h-screen flex-col">
        <I18nProvider>
          <AuthProvider>
            <Header />
            <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 lg:px-8">
              {children}
            </main>
            <Footer />
          </AuthProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
