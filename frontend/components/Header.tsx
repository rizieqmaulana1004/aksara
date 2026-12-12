"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import type { Language } from "@/lib/mock";

export function Header() {
  const { t, lang, setLang } = useI18n();
  const { user, loading, balance, checkIn, logout } = useAuth();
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

  return (
    <header className="sticky top-0 z-40 bg-navy text-white shadow-card">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6">
        <Link href="/" className="font-display text-2xl font-bold tracking-tight" aria-label="Aksara">
          Aksara<span className="text-ember-bright">.</span>
        </Link>
        <nav aria-label="Primary" className="flex items-center gap-4 text-sm">
          <Link href="/" className="hover:text-ember-bright">
            {t.navHome}
          </Link>
          <Link href="/#popular" className="hidden hover:text-ember-bright sm:inline">
            {t.navPopular}
          </Link>
          <Link href="/#updated" className="hidden hover:text-ember-bright sm:inline">
            {t.navUpdated}
          </Link>
          <Link href="/marketplace" className="hover:text-ember-bright">
            {t.navMarketplace}
          </Link>
          <Link href="/contracts" className="hover:text-ember-bright">
            {t.navContracts}
          </Link>
        </nav>

        <div className="ml-auto flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="UI language / Bahasa antarmuka"
            className="flex overflow-hidden rounded-full border border-white/30 text-xs font-semibold"
          >
            {(["id", "en"] as Language[]).map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={lang === code}
                onClick={() => setLang(code)}
                className={`px-2.5 py-1 uppercase ${
                  lang === code ? "bg-ember text-white" : "text-white/80 hover:bg-white/10"
                }`}
              >
                {code}
              </button>
            ))}
          </div>

          {!loading && !user && (
            <>
              <Link href="/login" className="text-sm font-semibold hover:text-ember-bright">
                {t.login}
              </Link>
              <Link
                href="/register"
                className="rounded-full bg-ember px-4 py-1.5 text-sm font-semibold text-white hover:bg-ember-deep"
              >
                {t.register}
              </Link>
            </>
          )}

          {!loading && user && (
            <>
              <span className="hidden text-sm text-white/85 md:inline">{user.displayName}</span>
              <span
                className="rounded-full bg-white/10 px-3 py-1 text-sm font-semibold"
                aria-label={`${t.yourBalance}: ${balance ?? "–"} ${t.coins}`}
              >
                ◉ {balance ?? "–"} {t.coins}
              </span>
              <button
                type="button"
                onClick={onCheckIn}
                disabled={checkingIn}
                className="rounded-full bg-ember px-3 py-1.5 text-sm font-semibold text-white hover:bg-ember-deep disabled:opacity-60"
              >
                {checkingIn ? t.submitting : t.checkIn}
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="text-sm font-semibold text-white/85 hover:text-ember-bright"
              >
                {t.logout}
              </button>
            </>
          )}
        </div>
      </div>
      {checkInMsg && (
        <p role="status" className="bg-navy-deep px-4 py-1.5 text-center text-sm text-ember-bright">
          {checkInMsg}
        </p>
      )}
    </header>
  );
}

export function Footer() {
  const { t } = useI18n();
  return (
    <footer className="mt-16 bg-navy py-8 text-white">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <p className="font-display text-xl font-bold">
          Aksara<span className="text-ember-bright">.</span>
        </p>
        <p className="mt-1 max-w-xl text-sm text-white/75">{t.footerTagline}</p>
      </div>
    </footer>
  );
}
