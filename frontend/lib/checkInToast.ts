// Check-in toast copy. Regression guard for the "+true coins" bug:
// the backend returns `granted` as a boolean plus a separate amount;
// lib/api.ts normalizes it to a number, and this formatter is the
// last line of defense — a non-numeric granted value can never be
// interpolated into the toast.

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
