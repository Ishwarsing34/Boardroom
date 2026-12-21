"use client";
import { useCallback, useSyncExternalStore } from "react";

export type Theme = "dark" | "light";
const KEY = "cc-theme";
const EVENT = "cc-theme-change";

function read(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  // Keep tabs in step.
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) apply(e.newValue === "dark" ? "dark" : "light", false);
  };
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

function apply(theme: Theme, persist = true) {
  const el = document.documentElement;
  el.classList.toggle("light", theme === "light");
  el.classList.toggle("dark", theme === "dark");
  if (persist) {
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      /* private mode */
    }
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, read, () => "light" as Theme);
  const toggle = useCallback(() => apply(read() === "light" ? "dark" : "light"), []);
  return { theme, setTheme: apply, toggle };
}

/** Current board background, for PNG export. */
export function boardBackground(): string {
  return getComputedStyle(document.documentElement).getPropertyValue("--board-bg").trim() || "#09090b";
}
