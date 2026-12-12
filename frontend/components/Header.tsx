"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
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

  const navItems: { href: string; label: string; active: boolean; hideOnMobile?: boolean }[] = [
    { href: "/", label: t.navHome, active: pathname === "/" },
    { href: "/#popular", label: t.navPopular, active: false, hideOnMobile: true },
    { href: "/#updated", label: t.navUpdated, active: false, hideOnMobile: true },
    {
      href: "/marketplace",
      label: t.navMarketplace,
      active: pathname.startsWith("/marketplace"),
    },
    { href: "/contracts", label: t.navContracts, active: pathname.startsWith("/contracts") },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-navy-deeper/95 text-white shadow-lift backdrop-blur">
      {/* ember hairline under the bar */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-ember-bright/70 to-transparent"
      />
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="font-display text-[28px] font-black leading-none tracking-tight"
          aria-label="Aksara"
        >
          Aksara<span className="text-ember-bright">.</span>
        </Link>
        <nav aria-label="Primary" className="flex items-center gap-1 text-sm font-semibold">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className={`${item.hideOnMobile ? "hidden sm:inline-flex" : "inline-flex"} items-center rounded-full px-3 py-1.5 transition ${
                item.active
                  ? "bg-white/10 text-white shadow-inset ring-1 ring-white/20"
                  : "text-white/75 hover:bg-white/10 hover:text-ember-bright"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="UI language / Bahasa antarmuka"
            className="flex rounded-full bg-white/10 p-0.5 text-xs font-extrabold ring-1 ring-white/20"
          >
            {(["id", "en"] as Language[]).map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={lang === code}
                onClick={() => setLang(code)}
                className={`rounded-full px-2.5 py-1 uppercase transition ${
                  lang === code
                    ? "bg-gradient-to-b from-ember-bright to-ember text-white shadow-glow"
                    : "text-white/70 hover:text-white"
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
                className="rounded-full px-3 py-1.5 text-sm font-bold text-white/85 transition hover:bg-white/10 hover:text-ember-bright"
              >
                {t.login}
              </Link>
              <Link
                href="/register"
                className="rounded-full bg-gradient-to-b from-ember-bright to-ember px-4 py-1.5 text-sm font-bold text-white shadow-glow transition hover:brightness-110 active:scale-[0.98]"
              >
                {t.register}
              </Link>
            </>
          )}

          {!loading && user && (
            <>
              <span className="hidden max-w-[10rem] truncate text-sm font-semibold text-white/85 md:inline">
                {user.displayName}
              </span>
              <span
                className="inline-flex items-center gap-1.5 rounded-full bg-gold/15 px-3 py-1 text-sm font-extrabold text-gold-bright ring-1 ring-gold/40"
                aria-label={`${t.yourBalance}: ${balance ?? "–"} ${t.coins}`}
              >
                <span aria-hidden="true">◉</span> {balance ?? "–"} {t.coins}
              </span>
              <button
                type="button"
                onClick={onCheckIn}
                disabled={checkingIn}
                className="rounded-full bg-gradient-to-b from-ember-bright to-ember px-3.5 py-1.5 text-sm font-bold text-white shadow-glow transition hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
              >
                {checkingIn ? t.submitting : t.checkIn}
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="rounded-full px-2 py-1.5 text-sm font-bold text-white/75 transition hover:bg-white/10 hover:text-ember-bright"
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
          className="bg-navy-deep px-4 py-1.5 text-center text-sm font-semibold text-ember-bright"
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
    <footer className="relative mt-20 overflow-hidden bg-navy-deeper text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-ember-bright/70 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-32 h-72 w-72 rounded-full bg-ember/20 blur-3xl"
      />
      <div className="relative mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr] lg:px-8">
        <div>
          <p className="font-display text-3xl font-black tracking-tight">
            Aksara<span className="text-ember-bright">.</span>
          </p>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-white/70">{t.footerTagline}</p>
        </div>
        <nav aria-label="Footer" className="text-sm">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-ember-bright">
            Aksara
          </p>
          <ul className="mt-3 space-y-2 font-semibold text-white/80">
            <li>
              <Link href="/" className="transition hover:text-ember-bright">
                {t.navHome}
              </Link>
            </li>
            <li>
              <Link href="/#popular" className="transition hover:text-ember-bright">
                {t.navPopular}
              </Link>
            </li>
            <li>
              <Link href="/#updated" className="transition hover:text-ember-bright">
                {t.navUpdated}
              </Link>
            </li>
          </ul>
        </nav>
        <nav aria-label="Footer marketplace" className="text-sm">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-ember-bright">
            {t.navMarketplace}
          </p>
          <ul className="mt-3 space-y-2 font-semibold text-white/80">
            <li>
              <Link href="/marketplace" className="transition hover:text-ember-bright">
                {t.navMarketplace}
              </Link>
            </li>
            <li>
              <Link href="/contracts" className="transition hover:text-ember-bright">
                {t.navContracts}
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
