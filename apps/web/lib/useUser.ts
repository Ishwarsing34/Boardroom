"use client";
import { useEffect, useState } from "react";
import { api, ApiError, type User } from "./api";

/** Loads the signed-in user; redirects to /auth if the session is gone. */
export function useUser() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    api
      .me()
      .then(({ user }) => !cancelled && setUser(user))
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) {
          window.location.href = `/auth?next=${encodeURIComponent(window.location.pathname)}`;
        }
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);
  return { user, loading };
}

export async function logout() {
  try {
    await api.logout();
  } finally {
    window.location.href = "/";
  }
}
