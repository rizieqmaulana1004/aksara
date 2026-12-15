// Specific payout failure messages (audit HP Melfisa, head
// 69572c8): below_minimum / insufficient_earned used to surface
// as a generic "Terjadi kesalahan" — the reader could not tell
// whether to raise the amount or wait for coins to mature. The
// backend sends the numbers (min_coins / available_coins) with
// the error; this maps code + numbers to a dictionary key and
// its placeholders so the panel can say exactly what is short.
// Pure module (no React) so it is unit-testable with node --test.

export interface PayoutErrorInfo {
  /** Dictionary key in lib/dictionaries.ts. */
  key: string;
  /** Placeholder values for {min} / {available} in the string. */
  params: Record<string, number>;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Map a payout API failure to a specific message. `fallback`
 * carries the numbers the panel already knows from the summary
 * (settings minimum / available balance) for errors whose body
 * omits them (the plain insufficient_earned race path).
 */
export function payoutErrorInfo(
  code: string,
  data: Record<string, unknown> | null | undefined,
  fallback: { minCoins?: number; availableCoins?: number } = {},
): PayoutErrorInfo {
  switch (code) {
    case "below_minimum": {
      const min = num(data?.min_coins) ?? fallback.minCoins ?? 0;
      return { key: "payout.errBelowMinimum", params: { min } };
    }
    case "insufficient_earned": {
      const available =
        num(data?.available_coins) ?? fallback.availableCoins ?? 0;
      return { key: "payout.errInsufficient", params: { available } };
    }
    case "invalid_destination":
    case "destination_required":
      return { key: "payout.errDestination", params: {} };
    case "email_verification_required":
      return { key: "payout.errEmail", params: {} };
    case "payout_disabled":
      return { key: "payout.disabled", params: {} };
    default:
      return { key: "payout.errGeneric", params: {} };
  }
}

/** Fill {min}/{available} placeholders with locale-formatted numbers. */
export function fillPayoutError(
  template: string,
  params: Record<string, number>,
  format: (n: number) => string,
): string {
  return template.replace(/\{(min|available)\}/g, (_, name: string) =>
    format(params[name] ?? 0),
  );
}
