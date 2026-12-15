// Maps a failed login/register attempt to a specific dictionary
// key, so the form says what actually went wrong (email taken,
// weak password, API unreachable, server error) instead of one
// generic "check your details" for every cause.
//
// Why this matters: a network/CORS failure (fetch never reaches
// the API, e.g. the origin is missing from CORS_ALLOWED_ORIGINS
// or NEXT_PUBLIC_API_URL points at the wrong host) throws a raw
// TypeError, not an ApiError. That used to render the same generic
// message as a validation failure, sending users to re-check a
// form that was fine while the real problem was connectivity.

export type AuthErrorKey =
  | "authEmailTaken"
  | "authInvalidCredentials"
  | "authRateLimited"
  | "authInvalidReferral"
  | "authAccountSuspended"
  | "authInvalidBody"
  | "authInvalidRole"
  | "authInvalidLanguage"
  | "authNetworkError"
  | "authTimeout"
  | "authServerError"
  | "authError"
  | "invalidEmail"
  | "passwordTooShort"
  | "passwordTooLong"
  | "nameTooShort"
  | "nameTooLong";

const BY_CODE: Record<string, AuthErrorKey> = {
  email_taken: "authEmailTaken",
  invalid_credentials: "authInvalidCredentials",
  invalid_referral_code: "authInvalidReferral",
  referral_not_found: "authInvalidReferral",
  rate_limited: "authRateLimited",
  account_suspended: "authAccountSuspended",
  invalid_body: "authInvalidBody",
  invalid_role: "authInvalidRole",
  invalid_language: "authInvalidLanguage",
  invalid_email: "invalidEmail",
  invalid_display_name: "nameTooShort",
  display_name_too_long: "nameTooLong",
  password_too_short: "passwordTooShort",
  password_too_long: "passwordTooLong",
  timeout: "authTimeout",
  internal: "authServerError",
  database_unavailable: "authServerError",
};

/**
 * err is whatever the auth call threw: an ApiError-shaped object
 * ({status, code}) for a definitive API answer, or a raw fetch
 * TypeError when the request never reached the API at all
 * (offline, DNS, CORS preflight blocked, wrong API URL).
 */
export function authErrorKey(err: unknown): AuthErrorKey {
  if (err instanceof TypeError) return "authNetworkError";
  if (err && typeof err === "object") {
    const { status, code } = err as { status?: unknown; code?: unknown };
    if (typeof code === "string" && BY_CODE[code]) return BY_CODE[code];
    if (typeof status === "number") {
      if (status === 429) return "authRateLimited";
      if (status === 409) return "authEmailTaken";
      if (status >= 500) return "authServerError";
    }
  }
  return "authError";
}
