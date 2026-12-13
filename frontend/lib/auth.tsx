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
  login as apiLogin,
  logout as apiLogout,
  updateStoredUser,
  register as apiRegister,
  type Role,
  type User,
} from "./api";
import type { Language } from "./mock";

interface AuthContextValue {
  user: User | null;
  /** True until stored session has been read on mount. */
  loading: boolean;
  balance: number | null;
  setBalance: (balance: number) => void;
  refreshBalance: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  register: (input: {
    displayName: string;
    email: string;
    password: string;
    preferredLanguage: Language;
    role: Role;
  }) => Promise<User>;
  logout: () => Promise<void>;
  checkIn: () => Promise<{ balance: number; granted: number }>;
  /** True once today's check-in is done (persisted per user/day). */
  checkedInToday: boolean;
  /** Replace the current user and persist it. */
  updateUser: (user: User) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [balance, setBalanceState] = useState<number | null>(null);
  const [checkedInToday, setCheckedInToday] = useState(false);
  const balanceInFlight = useRef<Promise<void> | null>(null);
  const balanceQueued = useRef(false);

  // Single source of truth for the header balance. A refresh asked for
  // while one is in flight is QUEUED, not dropped — dropping it left
  // the header stuck on the pre-action value after check-in / unlock /
  // rewards landed during the earlier fetch.
  const refreshBalance = useCallback(async () => {
    if (!getAccessToken()) return;
    if (balanceInFlight.current) {
      balanceQueued.current = true;
      return balanceInFlight.current;
    }
    const run = (async () => {
      try {
        const coins = await getCoins();
        setBalanceState(coins.balance);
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
      setUser(stored);
      void refreshBalance();
      // Refresh activity-derived roles (writer/translator/...).
      fetchMe()
        .then((fresh) => {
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
          // keep the stored user.
          if (err instanceof ApiError && err.status === 401) {
            setUser(null);
            setBalanceState(null);
          }
        });
    }
    setLoading(false);
  }, [refreshBalance]);

  // Keep React state in lockstep with stored tokens: login/refresh/
  // logout/session-expired in this tab (AUTH_CHANGED_EVENT) and in
  // other tabs (storage event) all re-sync user + balance here.
  useEffect(() => {
    const sync = () => {
      const stored = getStoredUser();
      if (stored && (getAccessToken() || getRefreshToken())) {
        setUser((prev) =>
          prev && JSON.stringify(prev) === JSON.stringify(stored)
            ? prev
            : stored,
        );
      } else {
        setUser(null);
        setBalanceState(null);
      }
    };
    window.addEventListener(AUTH_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(AUTH_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const auth = await apiLogin(email, password);
      setUser(auth.user);
      void refreshBalance();
      return auth.user;
    },
    [refreshBalance],
  );

  const register = useCallback(
    async (input: {
      displayName: string;
      email: string;
      password: string;
      preferredLanguage: Language;
      role: Role;
    }) => {
      const auth = await apiRegister(input);
      setUser(auth.user);
      void refreshBalance();
      return auth.user;
    },
    [refreshBalance],
  );

  const logout = useCallback(async () => {
    await apiLogout().catch(() => undefined);
    setUser(null);
    setBalanceState(null);
  }, []);

  const checkIn = useCallback(async () => {
    const result = await apiCheckIn();
    setBalanceState(result.balance);
    // granted 0 = already checked in today; either way it is done.
    setCheckedInToday(true);
    const stored = getStoredUser();
    if (stored) {
      try {
        window.localStorage.setItem(checkInKey(stored.id), todayKey());
      } catch {
        // Private mode etc.: in-memory state still disables the button.
      }
    }
    // Reconcile with the server ledger (single source).
    void refreshBalance();
    return result;
  }, [refreshBalance]);

  const setBalance = useCallback((next: number) => setBalanceState(next), []);

  const updateUser = useCallback((next: User) => {
    updateStoredUser(next);
    setUser(next);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        balance,
        setBalance,
        refreshBalance,
        login,
        register,
        logout,
        checkIn,
        checkedInToday,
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
