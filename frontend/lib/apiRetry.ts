// Retry policy for API calls (re-audit Melfisa: API lambat sesaat
// langsung jatuh ke mock banner / error state / sesi putus).
//
// Rules:
// - Only idempotent reads (GET/HEAD) auto-retry here. Mutations
//   (unlock, check-in, create chapter, refresh rotation, ...) are
//   NEVER blindly replayed by this layer: a lost response does not
//   prove the server did not apply them. Callers that know their
//   mutation is safely replayable (editor PATCH save, token refresh
//   inside the backend's grace window) opt in explicitly.
// - Only transient failures retry: network error, our own timeout
//   (ApiError 503 code "timeout"), and gateway 502/503/504. A 4xx
//   is a definitive answer; 429 means back off, not retry sooner.
// - Bounded: at most MAX_RETRIES extra attempts with backoff, so a
//   genuinely down API still surfaces (mock/error) in bounded time
//   instead of hanging a skeleton forever.

/** Extra attempts after the first failure for retryable reads. */
export const MAX_READ_RETRIES = 2;

/** Backoff before retry #1, #2 (ms). Small: local API blips. */
const RETRY_DELAYS_MS = [400, 1_200] as const;

export function retryDelayMs(retryIndex: number): number {
  return RETRY_DELAYS_MS[Math.min(retryIndex, RETRY_DELAYS_MS.length - 1)];
}

interface ErrorLike {
  status?: unknown;
  code?: unknown;
  name?: unknown;
}

/**
 * True when the failure looks transient (worth one more attempt /
 * keeping the session) rather than a definitive server answer.
 * Structural so it works for ApiError without a circular import.
 */
export function isTransientApiError(err: unknown): boolean {
  if (err instanceof TypeError) return true; // fetch network failure
  if (!err || typeof err !== "object") return false;
  const e = err as ErrorLike;
  if (e.code === "timeout") return true;
  return e.status === 502 || e.status === 503 || e.status === 504;
}

/** Whether this attempt may be replayed by the generic read layer. */
export function shouldRetryRead(
  method: string | undefined,
  err: unknown,
  attempt: number,
): boolean {
  const verb = (method ?? "GET").toUpperCase();
  if (verb !== "GET" && verb !== "HEAD") return false;
  if (attempt >= MAX_READ_RETRIES) return false;
  return isTransientApiError(err);
}

/** Extra attempts for an editor PATCH save after a transient failure. */
export const MAX_SAVE_RETRIES = 2;

const SAVE_RETRY_DELAYS_MS = [800, 2_000] as const;

export function saveRetryDelayMs(retryIndex: number): number {
  return SAVE_RETRY_DELAYS_MS[
    Math.min(retryIndex, SAVE_RETRY_DELAYS_MS.length - 1)
  ];
}

/**
 * Editor autosave retry decision. Only PATCH saves of an EXISTING
 * chapter/document retry: replaying the same body is safe (the
 * chapter path carries base_updated_at, so if the first attempt
 * actually landed, the replay surfaces as the false-conflict path
 * and adopts the server copy instead of clobbering). Creating a
 * chapter (POST) never auto-retries — a lost response could mean
 * the row exists, and a blind replay risks a duplicate/409.
 */
export function shouldRetrySave(
  err: unknown,
  attempt: number,
  kind: "patch" | "create",
): boolean {
  if (kind !== "patch") return false;
  if (attempt >= MAX_SAVE_RETRIES) return false;
  return isTransientApiError(err);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
