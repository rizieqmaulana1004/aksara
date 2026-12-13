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
  /** Replace the current user and persist it. */
  updateUser: (user: User) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [balance, setBalanceState] = useState<number | null>(null);
  const balanceInFlight = useRef(false);

  const refreshBalance = useCallback(async () => {
    if (!getAccessToken() || balanceInFlight.current) return;
    balanceInFlight.current = true;
    try {
      const coins = await getCoins();
      setBalanceState(coins.balance);
    } catch {
      // Balance is best-effort UI state; a failed fetch (e.g. API down)
      // leaves the previous value instead of breaking the header.
    } finally {
      balanceInFlight.current = false;
    }
  }, []);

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
          setUser(fresh);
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
    return result;
  }, []);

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
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
