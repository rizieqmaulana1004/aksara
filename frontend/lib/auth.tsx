"use client";

// Auth state: React context + localStorage tokens (see security TODO in
// lib/api.ts — httpOnly-cookie BFF is the production hardening step).
// Tokens are never logged.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ApiError,
  AUTH_CHANGED_EVENT,
  checkIn as apiCheckIn,
  fetchMe,
  getAccessToken,
  getCoins,
  getRefreshToken,
  getStoredUser,
  isAdminRole,
  completeGoogleRegistration as apiCompleteGoogle,
  exchangeGoogleCode as apiExchangeGoogle,
  login as apiLogin,
  logout as apiLogout,
  updateStoredUser,
  register as apiRegister,
  type RegisterInput,
  type RegisterPayment,
  type User,
} from "./api";
import type { Language } from "./mock";
import { readCachedBalance, writeCachedBalance } from "./balanceCache";
import type { CoinBalanceSplit } from "./coinBalance";

interface AuthContextValue {
  user: User | null;
  /** True until stored session has been read on mount. */
  loading: boolean;
  balance: number | null;
  /** Purchased vs free split when the API reports it, else null. */
  balanceSplit: CoinBalanceSplit | null;
  setBalance: (balance: number) => void;
  refreshBalance: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  register: (input: RegisterInput) => Promise<User>;
  /** Finish a pending Google registration (saves the session). */
  completeGoogle: (input: {
    token: string;
    username: string;
    preferredLanguage: Language;
    referralCode?: string;
    payment?: RegisterPayment;
  }) => Promise<User>;
  /** Trade the Google callback code for a session. */
  exchangeGoogle: (code: string) => Promise<User>;
  logout: () => Promise<void>;
  checkIn: () => Promise<{ balance: number; granted: number }>;
  /** True once today's check-in is done (persisted per user/day). */
  checkedInToday: boolean;
  /**
   * Record today's check-in as done without claiming again — the
   * streak endpoint and the legacy check-in share one backend core,
   * so a streak check-in must also disable the daily button.
   */
  markCheckedInToday: () => void;
  /** Replace the current user and persist it. */
  updateUser: (user: User) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [balance, setBalanceState] = useState<number | null>(null);
  const [balanceSplit, setBalanceSplit] = useState<CoinBalanceSplit | null>(null);
  const [checkedInToday, setCheckedInToday] = useState(false);
  const balanceInFlight = useRef<Promise<void> | null>(null);
  const balanceQueued = useRef(false);
  // Identity of the account React state currently belongs to. Every
  // async completion (fetchMe, balance, check-in) captures the user
  // id it started for and applies its result only if that account
  // is still current — an account switch mid-flight must never show
  // or persist the previous user's data.
  const currentUserIdRef = useRef<string | null>(null);
  const setCurrentUser = useCallback((next: User | null) => {
    const prevId = currentUserIdRef.current;
    currentUserIdRef.current = next?.id ?? null;
    if (prevId !== (next?.id ?? null)) {
      // Balance/check-in belong to the old account until re-fetched.
      // Show THIS account's last-known balance meanwhile (never the
      // old account's, never a "–" dash); null = skeleton, only
      // when this browser has never seen the account's balance.
      setBalanceState(next ? readCachedBalance(next.id) : null);
      setBalanceSplit(null);
      setCheckedInToday(false);
      balanceQueued.current = false;
    }
    setUser(next);
    // Non-sensitive session-presence cookie for middleware: tokens
    // live in localStorage, so without this the real-404 slug check
    // cannot tell a signed-in author/staff member (allowed to read
    // a private chapter in the reader) from an anonymous visitor.
    // Carries no identity; cleared on logout.
    try {
      document.cookie = next
        ? "novelovia_has_session=1; path=/; max-age=2592000; SameSite=Lax"
        : "novelovia_has_session=; path=/; max-age=0; SameSite=Lax";
    } catch {
      // Cookie blocked: middleware falls back to checking everyone.
    }
  }, []);

  // Single source of truth for the header balance. A refresh asked for
  // while one is in flight is QUEUED, not dropped — dropping it left
  // the header stuck on the pre-action value after check-in / unlock /
  // rewards landed during the earlier fetch.
  const refreshBalance = useCallback(async () => {
    if (!getAccessToken()) return;
    // Staff are console-only: /me/coins 403s for them by design.
    if (isAdminRole(getStoredUser()?.role)) return;
    if (balanceInFlight.current) {
      balanceQueued.current = true;
      return balanceInFlight.current;
    }
    const forUserId = getStoredUser()?.id ?? currentUserIdRef.current;
    const run = (async () => {
      try {
        const coins = await getCoins();
        if (forUserId && currentUserIdRef.current === forUserId) {
          setBalanceState(coins.balance);
          setBalanceSplit(coins.split);
          writeCachedBalance(forUserId, coins.balance);
        }
      } catch {
        // Best-effort: keep previous value on failure.
      } finally {
        balanceInFlight.current = null;
        if (balanceQueued.current) {
          balanceQueued.current = false;
          void refreshBalance();
        }
      }
    })();
    balanceInFlight.current = run;
    return run;
  }, []);

  // Restore today's check-in state for the signed-in user so the
  // button stays disabled across pages/reloads.
  useEffect(() => {
    if (!user) {
      setCheckedInToday(false);
      return;
    }
    try {
      setCheckedInToday(
        window.localStorage.getItem(checkInKey(user.id)) === todayKey(),
      );
    } catch {
      setCheckedInToday(false);
    }
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const stored = getStoredUser();
    // A refresh token alone is still a session (authFetch rotates
    // it on first use) — don't flash a login prompt for it.
    if (stored && (getAccessToken() || getRefreshToken())) {
      setCurrentUser(stored);
      void refreshBalance();
      // Refresh activity-derived roles (writer/translator/...).
      const forUserId = stored.id;
      fetchMe()
        .then((fresh) => {
          // Logout/account switch while /me was in flight: applying
          // this would resurrect the previous account over the new
          // session (state AND stored user).
          if (currentUserIdRef.current !== forUserId) return;
          if (getStoredUser()?.id !== forUserId) return;
          if (fresh.id !== forUserId) return;
          // Keep object identity when nothing changed: a fresh object
          // re-ran every user-keyed effect (session flicker/reloads).
          setUser((prev) =>
            prev && JSON.stringify(prev) === JSON.stringify(fresh) ? prev : fresh,
          );
          updateStoredUser(fresh);
        })
        .catch((err) => {
          // Session truly gone: authFetch already cleared storage
          // and fired AUTH_CHANGED; mirror it here too so header
          // and page can never disagree (P0-7). Transient errors
          // keep the stored user. A 401 for the PREVIOUS account
          // must not log out the account that replaced it.
          if (
            err instanceof ApiError &&
            err.status === 401 &&
            err.code !== "session_changed" &&
            currentUserIdRef.current === forUserId
          ) {
            setCurrentUser(null);
          }
        });
    }
    setLoading(false);
  }, [refreshBalance, setCurrentUser]);

  // Keep React state in lockstep with stored tokens: login/refresh/
  // logout/session-expired in this tab (AUTH_CHANGED_EVENT) and in
  // other tabs (storage event) all re-sync user + balance here.
  useEffect(() => {
    const sync = () => {
      const stored = getStoredUser();
      if (stored && (getAccessToken() || getRefreshToken())) {
        if (currentUserIdRef.current !== stored.id) {
          setCurrentUser(stored);
          void refreshBalance();
        } else {
          setUser((prev) =>
            prev && JSON.stringify(prev) === JSON.stringify(stored)
              ? prev
              : stored,
          );
        }
      } else {
        setCurrentUser(null);
      }
    };
    window.addEventListener(AUTH_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(AUTH_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [refreshBalance, setCurrentUser]);

  const login = useCallback(
    async (email: string, password: string) => {
      const auth = await apiLogin(email, password);
      // A newer login/logout may have superseded this one in flight.
      if (getStoredUser()?.id !== auth.user.id) return auth.user;
      setCurrentUser(auth.user);
      void refreshBalance();
      return auth.user;
    },
    [refreshBalance, setCurrentUser],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const auth = await apiRegister(input);
      if (getStoredUser()?.id !== auth.user.id) return auth.user;
      setCurrentUser(auth.user);
      void refreshBalance();
      return auth.user;
    },
    [refreshBalance, setCurrentUser],
  );

  const completeGoogle = useCallback(
    async (input: {
      token: string;
      username: string;
      preferredLanguage: Language;
      referralCode?: string;
      payment?: RegisterPayment;
    }) => {
      const auth = await apiCompleteGoogle(input);
      if (getStoredUser()?.id !== auth.user.id) return auth.user;
      setCurrentUser(auth.user);
      void refreshBalance();
      return auth.user;
    },
    [refreshBalance, setCurrentUser],
  );

  const exchangeGoogle = useCallback(
    async (code: string) => {
      const auth = await apiExchangeGoogle(code);
      if (getStoredUser()?.id !== auth.user.id) return auth.user;
      setCurrentUser(auth.user);
      void refreshBalance();
      return auth.user;
    },
    [refreshBalance, setCurrentUser],
  );

  const logout = useCallback(async () => {
    const forUserId = currentUserIdRef.current;
    await apiLogout().catch(() => undefined);
    // Only clear React state if nobody logged in as someone else
    // while the logout request was in flight.
    if (currentUserIdRef.current === forUserId && !getStoredUser()) {
      setCurrentUser(null);
    }
  }, [setCurrentUser]);

  const checkIn = useCallback(async () => {
    const forUserId = currentUserIdRef.current ?? getStoredUser()?.id ?? null;
    const result = await apiCheckIn();
    if (forUserId) {
      // Persist against the account that actually checked in, even
      // if the UI has since switched to another account.
      try {
        window.localStorage.setItem(checkInKey(forUserId), todayKey());
      } catch {
        // Private mode etc.: in-memory state still disables the button.
      }
    }
    if (currentUserIdRef.current === forUserId) {
      setBalanceState(result.balance);
      if (forUserId) writeCachedBalance(forUserId, result.balance);
      // granted 0 = already checked in today; either way it is done.
      setCheckedInToday(true);
      // Reconcile with the server ledger (single source).
      void refreshBalance();
    }
    return result;
  }, [refreshBalance]);

  const markCheckedInToday = useCallback(() => {
    const forUserId = currentUserIdRef.current;
    if (!forUserId) return;
    try {
      window.localStorage.setItem(checkInKey(forUserId), todayKey());
    } catch {
      // Private mode etc.: in-memory state still disables the button.
    }
    setCheckedInToday(true);
  }, []);

  const setBalance = useCallback((next: number) => {
    setBalanceState(next);
    // The split no longer matches the new total; hide it until the
    // next refreshBalance() re-reads it from the API.
    setBalanceSplit(null);
    const userId = currentUserIdRef.current;
    if (userId) writeCachedBalance(userId, next);
  }, []);

  const updateUser = useCallback(
    (next: User) => {
      // Never let a stale caller overwrite a different account.
      if (
        currentUserIdRef.current !== null &&
        currentUserIdRef.current !== next.id
      ) {
        return;
      }
      updateStoredUser(next);
      setCurrentUser(next);
    },
    [setCurrentUser],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        balance,
        balanceSplit,
        setBalance,
        refreshBalance,
        login,
        register,
        completeGoogle,
        exchangeGoogle,
        logout,
        checkIn,
        checkedInToday,
        markCheckedInToday,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

function checkInKey(userId: string): string {
  return `novelovia:checkin:${userId}`;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
