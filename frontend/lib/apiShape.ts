// Tolerant readers for API payloads whose exact shape is still
// settling on the backend (coins/admin/studio-role batch). Every
// helper degrades to an honest empty/zero instead of throwing, so a
// missing or renamed field renders as "no data" rather than a crash.
// Pure module (no imports) so node --test can cover it directly.

export type ApiRecord = Record<string, unknown>;

export function asRecord(value: unknown): ApiRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as ApiRecord)
    : {};
}

/** First present string among `keys` (numbers stringify, e.g. ids). */
export function pickString(row: ApiRecord, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value) return value;
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return "";
}

/** First finite number among `keys`; numeric strings count too. */
export function pickNumber(row: ApiRecord, ...keys: string[]): number {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return 0;
}

export function pickBool(row: ApiRecord, ...keys: string[]): boolean {
  for (const key of keys) {
    if (typeof row[key] === "boolean") return row[key] as boolean;
  }
  return false;
}

/**
 * Rows from a list payload: accepts a bare array, or an object whose
 * first matching key holds the array ({orders: [...]}, {items: [...]}).
 */
export function pickRows(data: unknown, ...keys: string[]): ApiRecord[] {
  if (Array.isArray(data)) return data.map(asRecord);
  const record = asRecord(data);
  for (const key of keys) {
    const value = record[key];
    if (Array.isArray(value)) return value.map(asRecord);
  }
  return [];
}

/** Nested object under the first matching key, else the payload itself. */
export function pickObject(data: unknown, ...keys: string[]): ApiRecord {
  const record = asRecord(data);
  for (const key of keys) {
    const value = record[key];
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as ApiRecord;
    }
  }
  return record;
}

/**
 * Numeric stats as [key, value] pairs for generic stat grids. Nested
 * one level ({stats: {...}} or a flat bag); non-numeric values are
 * skipped so the grid never renders "[object Object]".
 */
export function numericStats(data: unknown): [string, number][] {
  const bag = pickObject(data, "stats", "totals", "summary");
  const pairs: [string, number][] = [];
  for (const [key, value] of Object.entries(bag)) {
    if (typeof value === "number" && Number.isFinite(value)) {
      pairs.push([key, value]);
    }
  }
  return pairs;
}

/** "coins_earned" -> "Coins earned" for stat labels without a dict key. */
export function humanizeKey(key: string): string {
  const words = key.replace(/[_-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : key;
}

/** Rupiah price, e.g. 49000 -> "Rp49.000" (id) / "IDR 49,000" (en). */
export function formatIdr(amount: number, lang: "id" | "en"): string {
  const formatted = new Intl.NumberFormat(lang === "id" ? "id-ID" : "en-US", {
    maximumFractionDigits: 0,
  }).format(amount);
  return lang === "id" ? `Rp${formatted}` : `IDR ${formatted}`;
}
