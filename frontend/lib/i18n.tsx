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
  // Marketplace & contracts (Fase 2)
  navMarketplace: "Marketplace",
  navContracts: "Kontrak",
  mpTitle: "Marketplace Penerjemah & Editor",
  mpSubtitle:
    "Penulis mencari penerjemah dan editor; penerjemah dan editor mengajukan tawaran. Pembayaran diamankan lewat escrow koin.",
  mpPostJob: "Pasang Lowongan",
  mpLoginPrompt: "Masuk untuk mengajukan tawaran atau memasang lowongan.",
  mpLoginRequired: "Masuk dulu untuk mengakses halaman ini.",
  mpFilterType: "Jenis",
  mpFilterScheme: "Skema",
  mpSourceLang: "Bahasa asal",
  mpTargetLang: "Bahasa tujuan",
  mpAllTypes: "Semua Jenis",
  mpAllSchemes: "Semua Skema",
  mpTypeTranslation: "Terjemahan",
  mpTypeEditor: "Editor",
  mpSchemeDirect: "Bayar Langsung",
  mpSchemeRevenueShare: "Bagi Hasil",
  mpSchemeBidding: "Lelang",
  mpTranslator: "Penerjemah",
  mpLoading: "Memuat…",
  mpLoadError: "Data tidak bisa dimuat. Periksa koneksi ke API lalu coba lagi.",
  mpEmpty: "Belum ada lowongan terbuka yang cocok dengan filter ini.",
  mpBids: "tawaran",
  mpPer1000: "koin / 1.000 kata",
  mpRevenueShare: "bagi hasil",
  mpRetainerPerMonth: "koin/bulan retainer",
  mpStatusOpen: "Terbuka",
  mpStatusFilled: "Terisi",
  mpStatusCancelled: "Dibatalkan",
  mpViewJob: "Lihat Lowongan",
  mpBackToMarketplace: "Kembali ke Marketplace",
  mpJobNotFound: "Lowongan tidak ditemukan.",
  mpDescription: "Deskripsi",
  mpNoDescription: "Tidak ada deskripsi tambahan.",
  mpWriter: "Penulis",
  mpWorker: "Pekerja",
  mpRating: "Rating",
  mpNoRating: "Belum ada rating",
  mpReviews: "ulasan",
  mpBidTitle: "Ajukan Tawaran",
  mpBidPrice: "Harga tawaran (koin / 1.000 kata)",
  mpBidPercent: "Bagi hasil yang kamu minta (%)",
  mpBidRetainer: "Retainer yang kamu minta (koin/bulan)",
  mpBidMessage: "Pesan untuk penulis",
  mpBidMessagePlaceholder: "Perkenalkan dirimu, pengalaman, dan perkiraan waktu pengerjaan…",
  mpSubmitBid: "Kirim Tawaran",
  mpBidSubmitted: "Tawaran terkirim. Penulis akan meninjau tawaranmu.",
  mpYourBid: "Tawaran kamu",
  mpBidsReceived: "Tawaran Masuk",
  mpNoBids: "Belum ada tawaran masuk.",
  mpAcceptBid: "Terima & Buat Kontrak",
  mpCancelJob: "Batalkan Lowongan",
  mpJobCancelledMsg: "Lowongan ini sudah dibatalkan.",
  mpJobFilledMsg: "Lowongan ini sudah terisi.",
  mpOwnJobNote: "Ini lowongan kamu. Tawaran yang masuk akan muncul di bawah.",
  mpCapabilityNeeded: "Kamu perlu mendaftar sebagai",
  mpCapabilityNeededSuffix: "dulu sebelum bisa mengajukan tawaran.",
  mpCapabilityBio: "Bio singkat (opsional)",
  mpCapabilityBioPlaceholder: "Pengalaman, bahasa yang dikuasai, genre favorit…",
  mpRegisterCapability: "Daftar Sekarang",
  mpCapabilityRegistered: "Terdaftar! Kamu sekarang bisa mengajukan tawaran.",
  mpBidStatusPending: "Menunggu",
  mpBidStatusAccepted: "Diterima",
  mpBidStatusRejected: "Ditolak",
  mpBidStatusWithdrawn: "Ditarik",
  mpConfirmAcceptBid:
    "Terima tawaran ini? Kontrak dibuat dan koin escrow akan ditahan dari saldomu.",
  mpConfirmCancelJob: "Batalkan lowongan ini?",
  // Post a job
  mpNewTitle: "Pasang Lowongan",
  mpNewSubtitle:
    "Cari penerjemah atau editor untuk novelmu. Kamu yang menentukan skema pembayarannya.",
  mpNovelSlug: "Slug novel kamu",
  mpNovelSlugHint: "Bagian akhir URL novelmu, contoh: senja-di-peron-tua. Novel harus milikmu.",
  mpJobType: "Jenis pekerjaan",
  mpScheme: "Skema pembayaran",
  mpTargetLanguage: "Bahasa tujuan terjemahan",
  mpPricePer1000: "Harga (koin / 1.000 kata)",
  mpPercent: "Bagi hasil untuk pekerja (%)",
  mpRetainer: "Retainer (koin/bulan)",
  mpChaptersCount: "Jumlah bab",
  mpDescriptionPlaceholder: "Jelaskan kebutuhanmu: genre, gaya bahasa, tenggat, dsb.",
  mpCreateJob: "Pasang Lowongan",
  mpOptional: "opsional",
  mpEditorSchemeNote:
    "Editor bekerja dengan skema bagi hasil (boleh ditambah retainer bulanan) karena editor bertanggung jawab selama novel berjalan.",
  mpBiddingPriceHint: "Kosongkan kalau kamu ingin melihat tawaran harga dari penerjemah dulu.",
  mpErrSlug: "Slug novel wajib diisi.",
  mpErrTargetLang: "Pilih bahasa tujuan terjemahan.",
  mpErrPrice: "Harga harus bilangan bulat minimal 1 koin.",
  mpErrPercent: "Bagi hasil harus antara 1 sampai 100 persen.",
  mpErrRetainer: "Retainer tidak boleh negatif.",
  mpErrChapters: "Jumlah bab minimal 1.",
  // Contracts
  ctTitle: "Kontrak Saya",
  ctSubtitle: "Kontrak terjemahan dan editor kamu, beserta ringkasan penghasilan.",
  ctEmpty: "Belum ada kontrak. Terima atau ajukan tawaran di marketplace untuk memulai.",
  ctYouWriter: "Kamu penulisnya",
  ctYouWorker: "Kamu pekerjanya",
  ctEscrowTotal: "Total escrow",
  ctEscrowHeld: "Ditahan",
  ctEscrowReleased: "Dicairkan",
  ctEscrowRefunded: "Dikembalikan",
  ctStatusActive: "Aktif",
  ctStatusCompleted: "Selesai",
  ctStatusCancelled: "Dibatalkan",
  ctStatusDisputed: "Sengketa",
  ctStatusPaymentFailed: "Pembayaran Gagal",
  ctEarnings: "Ringkasan Koin",
  ctTotalEarned: "Total diperoleh",
  ctTotalSpent: "Total dikeluarkan",
  ctRecentEntries: "Aktivitas Terakhir",
  ctNoEntries: "Belum ada aktivitas koin dari marketplace.",
  ctViewContract: "Lihat Kontrak",
  ctBackToContracts: "Kembali ke Kontrak",
  ctNotFound: "Kontrak tidak ditemukan atau kamu bukan pihak di kontrak ini.",
  ctTerms: "Ketentuan Kontrak",
  ctPlatformFee: "Biaya platform",
  ctTranslatedNovel: "Novel terjemahan",
  ctMilestones: "Bab Terkirim",
  ctNoMilestones: "Belum ada bab yang dikirim.",
  ctProgress: "Progres",
  ctDeliverTitle: "Kirim Bab Terjemahan",
  ctChapterNumber: "Nomor bab",
  ctChapterTitle: "Judul bab",
  ctChapterBody: "Isi bab terjemahan",
  ctDeliver: "Kirim Bab",
  ctDeliveredMsg: "Bab terkirim. Menunggu peninjauan penulis.",
  ctErrDeliver: "Nomor bab, judul, dan isi bab wajib diisi.",
  ctMilestoneDelivered: "Terkirim",
  ctMilestoneAccepted: "Diterima",
  ctMilestoneRejected: "Ditolak",
  ctAcceptMilestone: "Terima & Cairkan",
  ctRejectMilestone: "Tolak",
  ctComplete: "Selesaikan Kontrak",
  ctCancelContract: "Batalkan Kontrak",
  ctDispute: "Ajukan Sengketa",
  ctChargeRetainer: "Bayar Retainer Bulan Ini",
  ctRetainerCharged: "Retainer bulan ini sudah dibayar.",
  ctRetainerAlreadyPaid: "Retainer bulan ini sudah dibayar sebelumnya.",
  ctConfirmComplete:
    "Selesaikan kontrak ini? Escrow yang tersisa akan diselesaikan sesuai ketentuan.",
  ctConfirmCancel: "Batalkan kontrak ini? Escrow yang belum cair akan dikembalikan.",
  ctConfirmDispute: "Ajukan sengketa? Tim Aksara akan meninjau kontrak ini.",
  ctRateTitle: "Beri Rating",
  ctRateComment: "Komentar (opsional)",
  ctRateSubmit: "Kirim Rating",
  ctYourRating: "Rating kamu",
  ctRateThanks: "Terima kasih, rating terkirim.",
  // Marketplace errors
  errCapabilityRequired: "Kamu belum terdaftar untuk peran ini.",
  errInsufficientBalance:
    "Saldo koin tidak cukup untuk escrow kontrak ini. Isi saldo atau check-in dulu.",
  errAlreadyRated: "Kamu sudah memberi rating untuk kontrak ini.",
  errNotFound: "Data tidak ditemukan.",
  errForbidden: "Kamu tidak punya akses untuk tindakan ini.",
  errValidation: "Isian tidak valid. Periksa kembali formulirnya.",
  errJobNotOpen: "Lowongan ini sudah tidak terbuka.",
  errNovelNotFound: "Novel dengan slug itu tidak ditemukan atau bukan milikmu.",
  errAlreadyBid: "Kamu sudah mengajukan tawaran untuk lowongan ini.",
  errContractNotActive: "Kontrak ini sudah tidak aktif.",
  errUnauthorized: "Sesi berakhir. Masuk lagi untuk melanjutkan.",
  errApiDown: "Tidak bisa terhubung ke API. Coba lagi sebentar lagi.",
  errGeneric: "Terjadi kesalahan. Coba lagi.",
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
  // Marketplace & contracts (Fase 2)
  navMarketplace: "Marketplace",
  navContracts: "Contracts",
  mpTitle: "Translator & Editor Marketplace",
  mpSubtitle:
    "Writers hire translators and editors; translators and editors place bids. Payment is secured through coin escrow.",
  mpPostJob: "Post a Job",
  mpLoginPrompt: "Log in to place a bid or post a job.",
  mpLoginRequired: "Log in first to access this page.",
  mpFilterType: "Type",
  mpFilterScheme: "Scheme",
  mpSourceLang: "Source language",
  mpTargetLang: "Target language",
  mpAllTypes: "All Types",
  mpAllSchemes: "All Schemes",
  mpTypeTranslation: "Translation",
  mpTypeEditor: "Editor",
  mpSchemeDirect: "Direct Payment",
  mpSchemeRevenueShare: "Revenue Share",
  mpSchemeBidding: "Bidding",
  mpTranslator: "Translator",
  mpLoading: "Loading…",
  mpLoadError: "Data could not be loaded. Check the API connection and try again.",
  mpEmpty: "No open jobs match these filters yet.",
  mpBids: "bids",
  mpPer1000: "coins / 1,000 words",
  mpRevenueShare: "revenue share",
  mpRetainerPerMonth: "coins/month retainer",
  mpStatusOpen: "Open",
  mpStatusFilled: "Filled",
  mpStatusCancelled: "Cancelled",
  mpViewJob: "View Job",
  mpBackToMarketplace: "Back to Marketplace",
  mpJobNotFound: "Job not found.",
  mpDescription: "Description",
  mpNoDescription: "No additional description.",
  mpWriter: "Writer",
  mpWorker: "Worker",
  mpRating: "Rating",
  mpNoRating: "No ratings yet",
  mpReviews: "reviews",
  mpBidTitle: "Place a Bid",
  mpBidPrice: "Your price (coins / 1,000 words)",
  mpBidPercent: "Revenue share you ask for (%)",
  mpBidRetainer: "Retainer you ask for (coins/month)",
  mpBidMessage: "Message to the writer",
  mpBidMessagePlaceholder: "Introduce yourself, your experience, and your estimated turnaround…",
  mpSubmitBid: "Submit Bid",
  mpBidSubmitted: "Bid submitted. The writer will review your offer.",
  mpYourBid: "Your bid",
  mpBidsReceived: "Bids Received",
  mpNoBids: "No bids yet.",
  mpAcceptBid: "Accept & Create Contract",
  mpCancelJob: "Cancel Job",
  mpJobCancelledMsg: "This job has been cancelled.",
  mpJobFilledMsg: "This job has already been filled.",
  mpOwnJobNote: "This is your job. Incoming bids will appear below.",
  mpCapabilityNeeded: "You need to register as a",
  mpCapabilityNeededSuffix: "before you can place a bid.",
  mpCapabilityBio: "Short bio (optional)",
  mpCapabilityBioPlaceholder: "Experience, languages you work in, favorite genres…",
  mpRegisterCapability: "Register Now",
  mpCapabilityRegistered: "Registered! You can now place a bid.",
  mpBidStatusPending: "Pending",
  mpBidStatusAccepted: "Accepted",
  mpBidStatusRejected: "Rejected",
  mpBidStatusWithdrawn: "Withdrawn",
  mpConfirmAcceptBid:
    "Accept this bid? A contract is created and escrow coins are held from your balance.",
  mpConfirmCancelJob: "Cancel this job?",
  // Post a job
  mpNewTitle: "Post a Job",
  mpNewSubtitle: "Find a translator or editor for your novel. You set the payment scheme.",
  mpNovelSlug: "Your novel's slug",
  mpNovelSlugHint: "The last part of your novel's URL, e.g. senja-di-peron-tua. The novel must be yours.",
  mpJobType: "Job type",
  mpScheme: "Payment scheme",
  mpTargetLanguage: "Translation target language",
  mpPricePer1000: "Price (coins / 1,000 words)",
  mpPercent: "Revenue share for the worker (%)",
  mpRetainer: "Retainer (coins/month)",
  mpChaptersCount: "Number of chapters",
  mpDescriptionPlaceholder: "Describe what you need: genre, tone, deadlines, etc.",
  mpCreateJob: "Post Job",
  mpOptional: "optional",
  mpEditorSchemeNote:
    "Editors work on revenue share (optionally plus a monthly retainer) because the editor stays responsible while the novel is ongoing.",
  mpBiddingPriceHint: "Leave empty if you want to see translators' price offers first.",
  mpErrSlug: "Novel slug is required.",
  mpErrTargetLang: "Choose a translation target language.",
  mpErrPrice: "Price must be a whole number of at least 1 coin.",
  mpErrPercent: "Revenue share must be between 1 and 100 percent.",
  mpErrRetainer: "Retainer cannot be negative.",
  mpErrChapters: "Number of chapters must be at least 1.",
  // Contracts
  ctTitle: "My Contracts",
  ctSubtitle: "Your translation and editor contracts, plus an earnings summary.",
  ctEmpty: "No contracts yet. Accept or place a bid in the marketplace to get started.",
  ctYouWriter: "You're the writer",
  ctYouWorker: "You're the worker",
  ctEscrowTotal: "Total escrow",
  ctEscrowHeld: "Held",
  ctEscrowReleased: "Released",
  ctEscrowRefunded: "Refunded",
  ctStatusActive: "Active",
  ctStatusCompleted: "Completed",
  ctStatusCancelled: "Cancelled",
  ctStatusDisputed: "Disputed",
  ctStatusPaymentFailed: "Payment Failed",
  ctEarnings: "Coin Summary",
  ctTotalEarned: "Total earned",
  ctTotalSpent: "Total spent",
  ctRecentEntries: "Recent Activity",
  ctNoEntries: "No marketplace coin activity yet.",
  ctViewContract: "View Contract",
  ctBackToContracts: "Back to Contracts",
  ctNotFound: "Contract not found, or you are not a party to this contract.",
  ctTerms: "Contract Terms",
  ctPlatformFee: "Platform fee",
  ctTranslatedNovel: "Translated novel",
  ctMilestones: "Delivered Chapters",
  ctNoMilestones: "No chapters delivered yet.",
  ctProgress: "Progress",
  ctDeliverTitle: "Deliver a Translated Chapter",
  ctChapterNumber: "Chapter number",
  ctChapterTitle: "Chapter title",
  ctChapterBody: "Translated chapter body",
  ctDeliver: "Deliver Chapter",
  ctDeliveredMsg: "Chapter delivered. Waiting for the writer's review.",
  ctErrDeliver: "Chapter number, title, and body are all required.",
  ctMilestoneDelivered: "Delivered",
  ctMilestoneAccepted: "Accepted",
  ctMilestoneRejected: "Rejected",
  ctAcceptMilestone: "Accept & Release",
  ctRejectMilestone: "Reject",
  ctComplete: "Complete Contract",
  ctCancelContract: "Cancel Contract",
  ctDispute: "Open Dispute",
  ctChargeRetainer: "Pay This Month's Retainer",
  ctRetainerCharged: "This month's retainer has been paid.",
  ctRetainerAlreadyPaid: "This month's retainer was already paid.",
  ctConfirmComplete:
    "Complete this contract? Remaining escrow will be settled per the terms.",
  ctConfirmCancel: "Cancel this contract? Unreleased escrow will be refunded.",
  ctConfirmDispute: "Open a dispute? The Aksara team will review this contract.",
  ctRateTitle: "Leave a Rating",
  ctRateComment: "Comment (optional)",
  ctRateSubmit: "Submit Rating",
  ctYourRating: "Your rating",
  ctRateThanks: "Thanks, your rating was submitted.",
  // Marketplace errors
  errCapabilityRequired: "You are not registered for this role yet.",
  errInsufficientBalance:
    "Not enough coins for this contract's escrow. Top up or check in first.",
  errAlreadyRated: "You have already rated this contract.",
  errNotFound: "Data not found.",
  errForbidden: "You do not have access to this action.",
  errValidation: "Invalid input. Please check the form again.",
  errJobNotOpen: "This job is no longer open.",
  errNovelNotFound: "No novel with that slug was found, or it is not yours.",
  errAlreadyBid: "You have already placed a bid on this job.",
  errContractNotActive: "This contract is no longer active.",
  errUnauthorized: "Your session expired. Log in again to continue.",
  errApiDown: "Could not reach the API. Please try again shortly.",
  errGeneric: "Something went wrong. Please try again.",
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
