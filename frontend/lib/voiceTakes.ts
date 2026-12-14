// Voice-studio recording takes: pure helpers (unit-tested) plus an
// IndexedDB draft store so a recorded-but-unsent take survives a
// refresh. Takes are local drafts only — the server delivery is the
// source of truth once sent; nothing here touches escrow/ledger.

export type ChapterWorkStatus =
  | "none" // belum dikerjakan
  | "draft" // take lokal belum terkirim
  | "submitted" // terkirim, menunggu review
  | "accepted" // diterima penulis
  | "revision"; // penulis minta revisi

export interface DeliveryLike {
  chapterNumber: number;
  status: "submitted" | "accepted" | "revision";
}

export function chapterWorkStatus(
  chapterNumber: number,
  deliveries: DeliveryLike[],
  draftChapters: ReadonlySet<number>,
): ChapterWorkStatus {
  const delivery = deliveries.find((d) => d.chapterNumber === chapterNumber);
  if (delivery) {
    // A fresh local take on a revision chapter is still "revision"
    // until resent — the writer's note stays visible.
    return delivery.status;
  }
  return draftChapters.has(chapterNumber) ? "draft" : "none";
}

/** First chapter still needing work (revision first-class). */
export function nextChapterToRecord(
  chaptersCount: number,
  deliveries: DeliveryLike[],
  draftChapters: ReadonlySet<number>,
): number | null {
  for (let n = 1; n <= chaptersCount; n += 1) {
    const status = chapterWorkStatus(n, deliveries, draftChapters);
    if (status === "revision" || status === "none" || status === "draft") {
      return n;
    }
  }
  return null;
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** MediaRecorder mime preference: webm/opus, then mp4 (Safari), ogg. */
export const RECORDER_MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "audio/ogg",
] as const;

export function pickRecorderMime(
  isSupported: (mime: string) => boolean,
): string | null {
  for (const mime of RECORDER_MIME_CANDIDATES) {
    if (isSupported(mime)) return mime;
  }
  return null;
}

export function extensionForMime(mime: string): string {
  if (mime.includes("webm")) return "webm";
  if (mime.includes("mp4")) return "m4a";
  if (mime.includes("ogg")) return "ogg";
  if (mime.includes("mpeg")) return "mp3";
  if (mime.includes("wav")) return "wav";
  return "webm";
}

export function takeFileName(
  chapterNumber: number,
  takeNumber: number,
  mime: string,
): string {
  return `bab-${chapterNumber}-take-${takeNumber}.${extensionForMime(mime)}`;
}

/** RMS level 0..1 from AnalyserNode time-domain bytes. */
export function levelFromTimeDomain(data: Uint8Array): number {
  if (data.length === 0) return 0;
  let sum = 0;
  for (const v of data) {
    const centered = (v - 128) / 128;
    sum += centered * centered;
  }
  return Math.min(1, Math.sqrt(sum / data.length) * 2.5);
}

export function splitParagraphs(body: string): string[] {
  return body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

/** Paragraph indexes containing the search term (case-insensitive). */
export function searchParagraphs(paragraphs: string[], term: string): number[] {
  const needle = term.trim().toLowerCase();
  if (!needle) return [];
  const hits: number[] = [];
  paragraphs.forEach((p, i) => {
    if (p.toLowerCase().includes(needle)) hits.push(i);
  });
  return hits;
}

export interface VoiceTake {
  id: string;
  projectId: string;
  chapterNumber: number;
  name: string;
  mimeType: string;
  durationSeconds: number;
  createdAt: number;
  best: boolean;
  sentAt: number | null;
  blob: Blob;
}

export function sortTakes<T extends { createdAt: number }>(takes: T[]): T[] {
  return [...takes].sort((a, b) => a.createdAt - b.createdAt);
}

/** The take to send: explicitly chosen, else best, else latest unsent. */
export function chosenTake<T extends { id: string; best: boolean; createdAt: number }>(
  takes: T[],
  chosenId: string | null,
): T | null {
  if (takes.length === 0) return null;
  return (
    takes.find((t) => t.id === chosenId) ??
    takes.find((t) => t.best) ??
    sortTakes(takes)[takes.length - 1]
  );
}

// ---------------------------------------------------------------------------
// IndexedDB draft store (browser only; every call no-ops safely
// when IndexedDB is unavailable, e.g. private mode quirks).
// ---------------------------------------------------------------------------

const DB_NAME = "novelovia-voice-takes";
const STORE = "takes";

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("projectChapter", ["projectId", "chapterNumber"]);
        store.createIndex("project", "projectId");
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

function txDone(tx: IDBTransaction): Promise<boolean> {
  return new Promise((resolve) => {
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
    tx.onabort = () => resolve(false);
  });
}

export async function saveTake(take: VoiceTake): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  const tx = db.transaction(STORE, "readwrite");
  tx.objectStore(STORE).put(take);
  const ok = await txDone(tx);
  db.close();
  return ok;
}

export async function listTakes(
  projectId: string,
  chapterNumber: number,
): Promise<VoiceTake[]> {
  const db = await openDb();
  if (!db) return [];
  const rows = await new Promise<VoiceTake[]>((resolve) => {
    const req = db
      .transaction(STORE, "readonly")
      .objectStore(STORE)
      .index("projectChapter")
      .getAll([projectId, chapterNumber]);
    req.onsuccess = () => resolve((req.result as VoiceTake[]) ?? []);
    req.onerror = () => resolve([]);
  });
  db.close();
  return sortTakes(rows);
}

/** Chapters of a project that hold an unsent local draft take. */
export async function draftChapters(projectId: string): Promise<Set<number>> {
  const db = await openDb();
  if (!db) return new Set();
  const rows = await new Promise<VoiceTake[]>((resolve) => {
    const req = db
      .transaction(STORE, "readonly")
      .objectStore(STORE)
      .index("project")
      .getAll(projectId);
    req.onsuccess = () => resolve((req.result as VoiceTake[]) ?? []);
    req.onerror = () => resolve([]);
  });
  db.close();
  return new Set(rows.filter((t) => !t.sentAt).map((t) => t.chapterNumber));
}

export async function countUnsentTakes(): Promise<number> {
  const db = await openDb();
  if (!db) return 0;
  const rows = await new Promise<VoiceTake[]>((resolve) => {
    const req = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
    req.onsuccess = () => resolve((req.result as VoiceTake[]) ?? []);
    req.onerror = () => resolve([]);
  });
  db.close();
  return rows.filter((t) => !t.sentAt).length;
}

export async function deleteTake(id: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  const tx = db.transaction(STORE, "readwrite");
  tx.objectStore(STORE).delete(id);
  await txDone(tx);
  db.close();
}

/** Mark one take best (exclusive within its chapter), persist all. */
export async function markBestTake(takes: VoiceTake[], bestId: string): Promise<VoiceTake[]> {
  const next = takes.map((t) => ({ ...t, best: t.id === bestId }));
  for (const take of next) await saveTake(take);
  return next;
}

export async function markTakeSent(take: VoiceTake): Promise<VoiceTake> {
  const next = { ...take, sentAt: Date.now() };
  await saveTake(next);
  return next;
}
