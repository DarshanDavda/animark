"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ApiError, userGet, userSend } from "@/lib/api";

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

// Holds the logged-in user for the whole app. The JWT lives in an httpOnly
// cookie, so the browser never sees it; we just ask /api/auth/me who we are.
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    userGet("/api/auth/me")
      .then((d) => !cancelled && setUser(d.user)) // { user: null } when logged out
      .catch(() => {}) // offline: treat as logged out
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email, password) => {
    setUser(await userSend("POST", "/api/auth/login", { email, password }));
  }, []);

  const signup = useCallback(async (name, email, password) => {
    setUser(await userSend("POST", "/api/auth/signup", { name, email, password }));
  }, []);

  const logout = useCallback(async () => {
    try {
      await userSend("POST", "/api/auth/logout");
    } catch {
      // Even if the request fails, drop the local session; the cookie expires on its own.
    }
    setUser(null);
  }, []);

  // Replaces the user with the server's latest copy (e.g. after changing the avatar).
  const updateUser = useCallback((u) => setUser(u), []);

  // Called when a request comes back 401 (e.g. the session expired).
  const expire = useCallback((err) => {
    if (err instanceof ApiError && err.status === 401) setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, signup, logout, expire, updateUser }),
    [user, loading, login, signup, logout, expire, updateUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
