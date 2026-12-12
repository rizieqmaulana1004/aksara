"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import type { Language } from "@/lib/mock";

export function Header() {
  const { t, lang, setLang } = useI18n();
  const { user, loading, balance, checkIn, logout } = useAuth();
  const pathname = usePathname();
  const [checkInMsg, setCheckInMsg] = useState<string | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);

  async function onCheckIn() {
    setCheckingIn(true);
    setCheckInMsg(null);
    try {
      const result = await checkIn();
      setCheckInMsg(
        result.granted > 0
          ? `${t.checkInDone}: +${result.granted} ${t.coins}`
          : t.checkInAlready,
      );
    } catch {
      setCheckInMsg(t.authError);
    } finally {
      setCheckingIn(false);
    }
  }

  const navItems: { href: string; label: string; active: boolean }[] = [
    { href: "/", label: t.navHome, active: pathname === "/" },
    { href: "/#popular", label: t.navPopular, active: false },
    { href: "/#updated", label: t.navUpdated, active: false },
    {
      href: "/marketplace",
      label: t.navMarketplace,
      active: pathname.startsWith("/marketplace"),
    },
    { href: "/contracts", label: t.navContracts, active: pathname.startsWith("/contracts") },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-ice-deep/15 dark:border-white/10 bg-white/95 dark:bg-graphite/95 text-ink dark:text-white shadow-lift backdrop-blur">
      {/* ice hairline under the bar */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-ice/40"
      />
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 sm:gap-x-6 sm:px-6 sm:py-3 lg:px-8">
        <Link
          href="/"
          className="inline-flex min-h-[40px] items-center font-display text-2xl font-extrabold leading-none tracking-tight sm:text-[28px]"
          aria-label="Aksara"
        >
          Aksara<span className="text-ice-deep dark:text-ice-bright">.</span>
        </Link>
        <nav aria-label="Primary" className="aks-rail order-3 -mx-4 flex w-[calc(100%+2rem)] items-center gap-1 overflow-x-auto whitespace-nowrap px-4 pb-1 text-sm font-semibold sm:order-none sm:mx-0 sm:w-auto sm:overflow-visible sm:px-0 sm:pb-0">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className={`inline-flex min-h-[40px] shrink-0 items-center rounded-full px-3.5 transition ${
                item.active
                  ? "bg-ice-soft dark:bg-white/10 text-ink dark:text-white shadow-inset ring-1 ring-ice-deep/20 dark:ring-white/20"
                  : "text-ink/75 dark:text-white/75 hover:bg-ice-soft dark:hover:bg-white/10 hover:text-ice-deep dark:hover:text-ice-bright"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2 sm:gap-2.5">
          <ThemeToggle />
          <div
            role="group"
            aria-label="UI language / Bahasa antarmuka"
            className="flex rounded-full bg-ice-soft dark:bg-white/10 p-0.5 text-xs font-extrabold ring-1 ring-ice-deep/20 dark:ring-white/20"
          >
            {(["id", "en"] as Language[]).map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={lang === code}
                onClick={() => setLang(code)}
                className={`inline-flex min-h-[36px] items-center rounded-full px-3 uppercase transition ${
                  lang === code
                    ? "bg-ice text-navy-deeper shadow-accent"
                    : "text-ink/70 dark:text-white/70 hover:text-ice-deep dark:hover:text-white"
                }`}
              >
                {code}
              </button>
            ))}
          </div>

          {!loading && !user && (
            <>
              <Link
                href="/login"
                className="inline-flex min-h-[40px] items-center rounded-full px-3 text-sm font-bold text-ink/85 dark:text-white/85 transition hover:bg-ice-soft dark:hover:bg-white/10 hover:text-ice-deep dark:hover:text-ice-bright"
              >
                {t.login}
              </Link>
              <Link
                href="/register"
                className="inline-flex min-h-[40px] items-center rounded-full bg-ice px-4 text-sm font-bold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98]"
              >
                {t.register}
              </Link>
            </>
          )}

          {!loading && user && (
            <>
              <span className="hidden max-w-[10rem] truncate text-sm font-semibold text-ink/85 dark:text-white/85 md:inline">
                {user.displayName}
              </span>
              <span
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-ice/15 px-3 text-sm font-extrabold text-ice-deep dark:text-ice-bright ring-1 ring-ice/40"
                aria-label={`${t.yourBalance}: ${balance ?? "–"} ${t.coins}`}
              >
                <span aria-hidden="true">◉</span> {balance ?? "–"} {t.coins}
              </span>
              <button
                type="button"
                onClick={onCheckIn}
                disabled={checkingIn}
                className="inline-flex min-h-[40px] items-center rounded-full bg-ice px-3.5 text-sm font-bold text-navy-deeper shadow-accent transition hover:bg-ice-bright active:scale-[0.98] disabled:opacity-60"
              >
                {checkingIn ? t.submitting : t.checkIn}
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex min-h-[40px] items-center rounded-full px-2.5 text-sm font-bold text-ink/75 dark:text-white/75 transition hover:bg-ice-soft dark:hover:bg-white/10 hover:text-ice-deep dark:hover:text-ice-bright"
              >
                {t.logout}
              </button>
            </>
          )}
        </div>
      </div>
      {checkInMsg && (
        <p
          role="status"
          className="bg-ice-soft dark:bg-graphite-surface px-4 py-1.5 text-center text-sm font-semibold text-ice-deep dark:text-ice-bright"
        >
          {checkInMsg}
        </p>
      )}
    </header>
  );
}

export function Footer() {
  const { t } = useI18n();
  return (
    <footer className="relative mt-20 overflow-hidden border-t border-ice-deep/15 bg-white dark:border-white/10 dark:bg-graphite text-ink dark:text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-ice/40"
      />
      <div
        aria-hidden="true"
      />
      <div className="relative mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr] lg:px-8">
        <div>
          <p className="font-display text-3xl font-extrabold tracking-tight">
            Aksara<span className="text-ice-deep dark:text-ice-bright">.</span>
          </p>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-ink/70 dark:text-white/70">{t.footerTagline}</p>
        </div>
        <nav aria-label="Footer" className="text-sm">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-ice-deep dark:text-ice-bright">
            Aksara
          </p>
          <ul className="mt-2 space-y-0.5 font-semibold text-ink/80 dark:text-white/80">
            <li>
              <Link href="/" className="inline-block py-1.5 transition hover:text-ice-deep dark:hover:text-ice-bright">
                {t.navHome}
              </Link>
            </li>
            <li>
              <Link href="/#popular" className="inline-block py-1.5 transition hover:text-ice-deep dark:hover:text-ice-bright">
                {t.navPopular}
              </Link>
            </li>
            <li>
              <Link href="/#updated" className="inline-block py-1.5 transition hover:text-ice-deep dark:hover:text-ice-bright">
                {t.navUpdated}
              </Link>
            </li>
          </ul>
        </nav>
        <nav aria-label="Footer marketplace" className="text-sm">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-ice-deep dark:text-ice-bright">
            {t.navMarketplace}
          </p>
          <ul className="mt-2 space-y-0.5 font-semibold text-ink/80 dark:text-white/80">
            <li>
              <Link href="/marketplace" className="inline-block py-1.5 transition hover:text-ice-deep dark:hover:text-ice-bright">
                {t.navMarketplace}
              </Link>
            </li>
            <li>
              <Link href="/contracts" className="inline-block py-1.5 transition hover:text-ice-deep dark:hover:text-ice-bright">
                {t.navContracts}
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
