import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { apiClient } from "../api/client";
import type { Account, AccountRole } from "./types";

const SESSION_KEY = "quickconnect.session";

type LoginResponse = {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
};

type AuthContextValue = {
  account: Account | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string, expectedRole: AccountRole) => Promise<Account>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [account, setAccount] = useState<Account | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearSession = useCallback(() => {
    sessionStorage.removeItem(SESSION_KEY);
    setAccount(null);
    setToken(null);
  }, []);

  const logout = useCallback(async () => {
    const token = sessionStorage.getItem(SESSION_KEY);
    try {
      if (token) await apiClient.post<void>("/auth/logout", undefined, token);
    } catch {
      // Clear the local session even if it has already expired or the API is offline.
    } finally {
      clearSession();
      navigate("/sign-in", { replace: true });
    }
  }, [clearSession, navigate]);

  const login = useCallback(
    async (email: string, password: string, expectedRole: AccountRole) => {
      const response = await apiClient.post<LoginResponse>("/auth/login", { email, password });
      const profile = await apiClient.get<Account>("/auth/me", response.access_token);
      if (profile.role !== expectedRole) {
        try {
          await apiClient.post<void>("/auth/logout", undefined, response.access_token);
        } catch {
          // The mismatched session is not retained by the frontend.
        }
        throw new Error(`This account is registered as ${profile.role.replaceAll("_", " ")}.`);
      }
      sessionStorage.setItem(SESSION_KEY, response.access_token);
      setToken(response.access_token);
      setAccount(profile);
      return profile;
    },
    [],
  );

  useEffect(() => {
    let active = true;
    const token = sessionStorage.getItem(SESSION_KEY);
    if (!token) {
      setIsLoading(false);
      return;
    }
    setToken(token);
    apiClient
      .get<Account>("/auth/me", token)
      .then((profile) => {
        if (active) setAccount(profile);
      })
      .catch(() => {
        if (active) clearSession();
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [clearSession]);

  useEffect(() => {
    const onExpired = () => {
      clearSession();
      navigate("/sign-in?expired=1", { replace: true });
    };
    window.addEventListener("quickconnect:session-expired", onExpired);
    return () => window.removeEventListener("quickconnect:session-expired", onExpired);
  }, [clearSession, navigate]);

  const value = useMemo(
    () => ({ account, token, isLoading, login, logout }),
    [account, token, isLoading, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
