"use client";

// UI language (EN/ID) — separate from the novel-language filter.
// Default: ID. Persisted in localStorage + a cookie (cookie lets a future
// server render pick it up; Fase 1 reads localStorage on mount).

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Genre, Language } from "./mock";

export type UiLanguage = Language;

const STORAGE_KEY = "aksara_ui_language";

const id = {
  navHome: "Beranda",
  navPopular: "Populer",
  navUpdated: "Baru Diperbarui",
  login: "Masuk",
  register: "Daftar",
  logout: "Keluar",
  checkIn: "Check-in",
  coins: "koin",
  heroKicker: "Pilihan Editor",
  readNow: "Baca Sekarang",
  viewDetail: "Lihat Detail",
  popular: "Sedang Populer",
  recentlyUpdated: "Baru Diperbarui",
  continueReading: "Lanjut Baca",
  chapter: "Bab",
  reads: "dibaca",
  chapters: "bab",
  by: "oleh",
  allGenres: "Semua Genre",
  allLanguages: "Semua Bahasa",
  genreRomance: "Romansa",
  genreMystery: "Misteri",
  genreHistorical: "Fiksi Sejarah",
  genreContemporary: "Kontemporer",
  languageId: "Indonesia",
  languageEn: "Inggris",
  novelLanguage: "Bahasa novel",
  ongoing: "Berlanjut",
  completed: "Tamat",
  synopsis: "Sinopsis",
  chapterList: "Daftar Bab",
  locked: "Terkunci",
  free: "Gratis",
  unlockFor: "Buka dengan",
  words: "kata",
  emptyFeed: "Belum ada novel yang cocok dengan filter ini.",
  mockNotice: "Mode contoh: API belum terhubung, menampilkan data dummy.",
  notFoundTitle: "Novel tidak ditemukan",
  notFoundBody: "Novel yang kamu cari tidak ada atau sudah dipindahkan.",
  backHome: "Kembali ke Beranda",
  // Auth
  loginTitle: "Masuk ke Aksara",
  registerTitle: "Buat Akun Aksara",
  displayName: "Nama tampilan",
  email: "Email",
  password: "Kata sandi",
  preferredLanguage: "Bahasa pilihan",
  role: "Saya bergabung sebagai",
  roleReader: "Pembaca",
  roleAuthor: "Penulis",
  noAccount: "Belum punya akun?",
  haveAccount: "Sudah punya akun?",
  authError: "Gagal. Periksa kembali isianmu lalu coba lagi.",
  invalidEmail: "Format email tidak valid.",
  passwordTooShort: "Kata sandi minimal 8 karakter.",
  nameTooShort: "Nama tampilan minimal 2 karakter.",
  submitting: "Memproses…",
  // Reader
  loginRequired: "Masuk dulu untuk membaca bab ini.",
  loginToRead: "Masuk untuk Membaca",
  loadingChapter: "Memuat bab…",
  chapterLockedTitle: "Bab ini terkunci",
  chapterLockedBody: "Buka bab ini dengan koin untuk melanjutkan membaca.",
  yourBalance: "Saldo kamu",
  unlock: "Buka Bab",
  unlocking: "Membuka…",
  insufficient: "Saldo koin tidak cukup untuk membuka bab ini.",
  checkInHint: "Check-in harian untuk menambah koin gratis.",
  checkInDone: "Check-in berhasil",
  checkInAlready: "Sudah check-in hari ini",
  prevChapter: "Bab Sebelumnya",
  nextChapter: "Bab Berikutnya",
  backToNovel: "Kembali ke Novel",
  finishReading: "Selesai Membaca",
  finishHint: "Gulir sampai minimal 80% dan baca minimal 60 detik untuk dapat hadiah koin.",
  rewardEarned: "Hadiah membaca",
  rewardNone: "Belum ada hadiah untuk sesi ini",
  readerError: "Bab tidak bisa dimuat. Coba lagi sebentar lagi.",
  retry: "Coba Lagi",
  footerTagline: "Ekosistem penerbitan novel berseri untuk pembaca dan penulis di seluruh dunia.",
};

export type Dict = typeof id;

const en: Dict = {
  navHome: "Home",
  navPopular: "Popular",
  navUpdated: "Recently Updated",
  login: "Log in",
  register: "Sign up",
  logout: "Log out",
  checkIn: "Check in",
  coins: "coins",
  heroKicker: "Editor's Pick",
  readNow: "Read Now",
  viewDetail: "View Details",
  popular: "Popular Now",
  recentlyUpdated: "Recently Updated",
  continueReading: "Continue Reading",
  chapter: "Chapter",
  reads: "reads",
  chapters: "chapters",
  by: "by",
  allGenres: "All Genres",
  allLanguages: "All Languages",
  genreRomance: "Romance",
  genreMystery: "Mystery",
  genreHistorical: "Historical Fiction",
  genreContemporary: "Contemporary",
  languageId: "Indonesian",
  languageEn: "English",
  novelLanguage: "Novel language",
  ongoing: "Ongoing",
  completed: "Completed",
  synopsis: "Synopsis",
  chapterList: "Chapters",
  locked: "Locked",
  free: "Free",
  unlockFor: "Unlock for",
  words: "words",
  emptyFeed: "No novels match this filter yet.",
  mockNotice: "Demo mode: API not connected, showing sample data.",
  notFoundTitle: "Novel not found",
  notFoundBody: "The novel you are looking for does not exist or has moved.",
  backHome: "Back to Home",
  loginTitle: "Log in to Aksara",
  registerTitle: "Create your Aksara account",
  displayName: "Display name",
  email: "Email",
  password: "Password",
  preferredLanguage: "Preferred language",
  role: "I am joining as",
  roleReader: "Reader",
  roleAuthor: "Author",
  noAccount: "Don't have an account?",
  haveAccount: "Already have an account?",
  authError: "Something went wrong. Check your details and try again.",
  invalidEmail: "That email format is not valid.",
  passwordTooShort: "Password must be at least 8 characters.",
  nameTooShort: "Display name must be at least 2 characters.",
  submitting: "Working…",
  loginRequired: "Log in first to read this chapter.",
  loginToRead: "Log in to Read",
  loadingChapter: "Loading chapter…",
  chapterLockedTitle: "This chapter is locked",
  chapterLockedBody: "Unlock this chapter with coins to keep reading.",
  yourBalance: "Your balance",
  unlock: "Unlock Chapter",
  unlocking: "Unlocking…",
  insufficient: "Not enough coins to unlock this chapter.",
  checkInHint: "Check in daily to earn free coins.",
  checkInDone: "Check-in successful",
  checkInAlready: "Already checked in today",
  prevChapter: "Previous Chapter",
  nextChapter: "Next Chapter",
  backToNovel: "Back to Novel",
  finishReading: "Finish Reading",
  finishHint: "Scroll to at least 80% and read for at least 60 seconds to earn coin rewards.",
  rewardEarned: "Reading reward",
  rewardNone: "No reward for this session yet",
  readerError: "This chapter could not be loaded. Please try again shortly.",
  retry: "Try Again",
  footerTagline: "A serial-novel publishing ecosystem for readers and writers worldwide.",
};

export const dictionaries: Record<UiLanguage, Dict> = { id, en };

export function genreLabel(t: Dict, genre: Genre): string {
  switch (genre) {
    case "romance":
      return t.genreRomance;
    case "mystery":
      return t.genreMystery;
    case "historical":
      return t.genreHistorical;
    case "contemporary":
      return t.genreContemporary;
  }
}

interface I18nContextValue {
  lang: UiLanguage;
  t: Dict;
  setLang: (lang: UiLanguage) => void;
}

const I18nContext = createContext<I18nContextValue>({
  lang: "id",
  t: id,
  setLang: () => undefined,
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<UiLanguage>("id");

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored === "en" || stored === "id") setLangState(stored);
    } catch {
      // storage unavailable — keep default ID
    }
  }, []);

  const setLang = useCallback((next: UiLanguage) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
      document.cookie = `${STORAGE_KEY}=${next}; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax`;
      document.documentElement.lang = next;
    } catch {
      // ignore persistence failures
    }
  }, []);

  return (
    <I18nContext.Provider value={{ lang, t: dictionaries[lang], setLang }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

/** "12 mnt lalu" / "12 min ago" style relative time. */
export function relativeTime(iso: string | null, lang: UiLanguage): string {
  if (!iso) return "";
  const diffMs = Date.now() - +new Date(iso);
  if (!Number.isFinite(diffMs)) return "";
  const minutes = Math.max(0, Math.round(diffMs / 60000));
  if (minutes < 1) return lang === "id" ? "baru saja" : "just now";
  if (minutes < 60) return lang === "id" ? `${minutes} mnt lalu` : `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return lang === "id" ? `${hours} jam lalu` : `${hours} h ago`;
  const days = Math.round(hours / 24);
  return lang === "id" ? `${days} hari lalu` : `${days} d ago`;
}

export function formatCount(n: number, lang: UiLanguage): string {
  return new Intl.NumberFormat(lang === "id" ? "id-ID" : "en-US", {
    notation: n >= 10000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(n);
}
