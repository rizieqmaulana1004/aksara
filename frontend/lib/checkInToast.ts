// Check-in toast copy. Regression guard for the "+true coins" bug:
// the backend returns `granted` as a boolean plus a separate amount;
// lib/api.ts normalizes it to a number, and this formatter is the
// last line of defense — a non-numeric granted value can never be
// interpolated into the toast.

/**
 * Normalize the check-in API payload to a coin amount.
 *
 * Backend contract (internal/coins checkIn): `granted` is a boolean
 * and `amount` is the coin count (10 on a fresh grant, 0 on a
 * same-day replay / flagged account). The "+true coins" toast came
 * from interpolating the boolean `granted` as if it were the amount,
 * so `amount` is authoritative whenever the server sends it. The
 * boolean-only fallback (daily amount 10) only covers a pre-amount
 * backend; a numeric `granted` is accepted for the same reason.
 */
export function normalizeCheckInGranted(data: unknown): number {
  if (!data || typeof data !== "object") return 0;
  const { amount, granted } = data as { amount?: unknown; granted?: unknown };
  if (typeof amount === "number" && Number.isFinite(amount)) {
    return Math.max(0, Math.floor(amount));
  }
  if (typeof granted === "number" && Number.isFinite(granted)) {
    return Math.max(0, Math.floor(granted));
  }
  return granted === true ? 10 : 0;
}

export interface CheckInToastLabels {
  done: string;
  already: string;
  coins: string;
}

/**
 * Toast text for a check-in result. `granted` is the coin amount
 * (> 0 when newly granted, 0 when already checked in today).
 */
export function checkInToast(
  granted: unknown,
  labels: CheckInToastLabels,
  formatAmount: (n: number) => string = (n) => String(n),
): string {
  const amount =
    typeof granted === "number" && Number.isFinite(granted) && granted > 0
      ? Math.floor(granted)
      : 0;
  if (amount === 0) return labels.already;
  return `${labels.done}: +${formatAmount(amount)} ${labels.coins}`;
}
