// frontend/lib/studioRoleApi.ts — role-studio extras: editor
// queue/notes/stats, translator stats/glossary, illustrator
// portfolio/stats, voice sessions/stats/pronunciation. Kept beside
// lib/api.ts (same authFetch discipline) like lib/platformApi.ts.
//
// Contract (backend, parallel batch — all under /api/v1):
//   GET /me/editor/queue, GET/POST /me/editor/notes,
//   GET /me/editor/stats
//   GET /me/translator/stats, GET/POST/DELETE /me/translator/glossary
//   GET/POST/DELETE /me/illustrator/portfolio,
//   GET /me/illustrator/stats
//   GET/POST /me/voice/sessions, GET /me/voice/stats,
//   GET/POST/DELETE /me/voice/pronunciation
//
// Row shapes for these are not pinned down yet, so reads parse
// tolerantly (several plausible field names) and writes send the
// primary field names plus harmless aliases.

import { authFetch } from "./api";
import {
  numericStats,
  pickNumber,
  pickRows,
  pickString,
  type ApiRecord,
} from "./apiShape";

export type StatPairs = [string, number][];

async function fetchStats(path: string): Promise<StatPairs> {
  return numericStats(await authFetch<unknown>(path));
}

// --- Editor ---------------------------------------------------------------

export interface EditorQueueItem {
  id: string;
  title: string;
  detail: string;
  status: string;
  dueAt: string;
}

export async function fetchEditorQueue(): Promise<EditorQueueItem[]> {
  const data = await authFetch<unknown>("/api/v1/me/editor/queue");
  return pickRows(data, "queue", "items", "chapters", "tasks").map(
    (row: ApiRecord) => ({
      id: pickString(row, "id", "chapter_id", "contract_id"),
      title:
        pickString(row, "novel_title", "title", "chapter_title") ||
        pickString(row, "id"),
      detail: pickString(row, "detail", "description", "chapter_title", "note"),
      status: pickString(row, "status"),
      dueAt: pickString(row, "due_at", "deadline_at", "deadline"),
    }),
  );
}

export interface EditorNote {
  id: string;
  title: string;
  body: string;
  createdAt: string;
}

export async function fetchEditorNotes(): Promise<EditorNote[]> {
  const data = await authFetch<unknown>("/api/v1/me/editor/notes");
  return pickRows(data, "notes", "items").map((row) => ({
    id: pickString(row, "id"),
    title: pickString(row, "title"),
    body: pickString(row, "body", "text", "content"),
    createdAt: pickString(row, "created_at"),
  }));
}

export async function createEditorNote(input: {
  title: string;
  body: string;
}): Promise<void> {
  await authFetch("/api/v1/me/editor/notes", {
    method: "POST",
    body: JSON.stringify({ body: input.title ? `${input.title}\n\n${input.body}` : input.body }),
  });
}

export function fetchEditorStats(): Promise<StatPairs> {
  return fetchStats("/api/v1/me/editor/stats");
}

// --- Translator -------------------------------------------------------------

export function fetchTranslatorStats(): Promise<StatPairs> {
  return fetchStats("/api/v1/me/translator/stats");
}

export interface GlossaryEntry {
  id: string;
  sourceTerm: string;
  targetTerm: string;
  note: string;
}

export async function fetchTranslatorGlossary(): Promise<GlossaryEntry[]> {
  const data = await authFetch<unknown>("/api/v1/me/translator/glossary");
  return pickRows(data, "entries", "glossary", "terms", "items").map((row) => ({
    id: pickString(row, "id"),
    sourceTerm: pickString(row, "source_term", "term", "source"),
    targetTerm: pickString(row, "target_term", "translation", "target"),
    note: pickString(row, "note"),
  }));
}

export async function createGlossaryEntry(input: {
  sourceTerm: string;
  targetTerm: string;
  note: string;
}): Promise<void> {
  await authFetch("/api/v1/me/translator/glossary", {
    method: "POST",
    body: JSON.stringify({
      source: input.sourceTerm,
      target: input.targetTerm,
      note: input.note,
    }),
  });
}

export async function deleteGlossaryEntry(id: string): Promise<void> {
  await authFetch(`/api/v1/me/translator/glossary/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

// --- Illustrator ------------------------------------------------------------

export interface PortfolioItem {
  id: string;
  title: string;
  imageUrl: string;
  description: string;
}

export async function fetchIllustratorPortfolio(): Promise<PortfolioItem[]> {
  const data = await authFetch<unknown>("/api/v1/me/illustrator/portfolio");
  return pickRows(data, "items", "portfolio", "works").map((row) => ({
    id: pickString(row, "id"),
    title: pickString(row, "title"),
    imageUrl: pickString(row, "image_url", "url", "cover_url"),
    description: pickString(row, "description", "caption"),
  }));
}

export async function createPortfolioItem(input: {
  title: string;
  imageUrl: string;
  description: string;
}): Promise<void> {
  await authFetch("/api/v1/me/illustrator/portfolio", {
    method: "POST",
    body: JSON.stringify({
      title: input.title,
      image_url: input.imageUrl,
      description: input.description,
    }),
  });
}

export async function deletePortfolioItem(id: string): Promise<void> {
  await authFetch(
    `/api/v1/me/illustrator/portfolio/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

export function fetchIllustratorStats(): Promise<StatPairs> {
  return fetchStats("/api/v1/me/illustrator/stats");
}

// --- Voice ------------------------------------------------------------------

export interface VoiceSession {
  id: string;
  title: string;
  minutes: number;
  note: string;
  createdAt: string;
}

export async function fetchVoiceSessions(): Promise<VoiceSession[]> {
  const data = await authFetch<unknown>("/api/v1/me/voice/sessions");
  return pickRows(data, "sessions", "items", "logs").map((row) => ({
    id: pickString(row, "id"),
    title: pickString(row, "title", "novel_title", "project_title"),
    minutes: pickNumber(row, "duration_minutes", "minutes"),
    note: pickString(row, "note"),
    createdAt: pickString(row, "created_at", "started_at", "date"),
  }));
}

export async function createVoiceSession(input: {
  minutes: number;
  note: string;
}): Promise<void> {
  await authFetch("/api/v1/me/voice/sessions", {
    method: "POST",
    body: JSON.stringify({ minutes: input.minutes, notes: input.note }),
  });
}

export function fetchVoiceStats(): Promise<StatPairs> {
  return fetchStats("/api/v1/me/voice/stats");
}

export interface PronunciationEntry {
  id: string;
  word: string;
  pronunciation: string;
  note: string;
}

export async function fetchPronunciation(): Promise<PronunciationEntry[]> {
  const data = await authFetch<unknown>("/api/v1/me/voice/pronunciation");
  return pickRows(data, "entries", "pronunciation", "items", "words").map(
    (row) => ({
      id: pickString(row, "id"),
      word: pickString(row, "word", "term"),
      pronunciation: pickString(row, "pronunciation", "phonetic", "reading"),
      note: pickString(row, "note"),
    }),
  );
}

export async function createPronunciationEntry(input: {
  word: string;
  pronunciation: string;
  note: string;
}): Promise<void> {
  await authFetch("/api/v1/me/voice/pronunciation", {
    method: "POST",
    body: JSON.stringify({
      word: input.word,
      reading: input.pronunciation,
      note: input.note,
    }),
  });
}

export async function deletePronunciationEntry(id: string): Promise<void> {
  await authFetch(
    `/api/v1/me/voice/pronunciation/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}
