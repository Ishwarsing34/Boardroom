"use client";
import { useEffect } from "react";

type SheryApi = {
  mouseFollower: (opts?: Record<string, unknown>) => void;
  makeMagnet: (selector: string, opts?: Record<string, unknown>) => void;
};

let loading: Promise<SheryApi | null> | null = null;

/**
 * Shery.js ships as a UMD bundle that expects THREE, gsap and ControlKit as globals.
 * We provide them, then load the vendored script from /vendor/sheryjs.
 */
function loadShery(): Promise<SheryApi | null> {
  if (loading) return loading;
  loading = (async () => {
    const w = window as unknown as Record<string, unknown>;
    if (w.Shery) return w.Shery as SheryApi;
    const [{ gsap }, THREE] = await Promise.all([import("gsap"), import("three")]);
    w.gsap = gsap;
    w.THREE = THREE;
    w.ControlKit = w.ControlKit ?? function ControlKit() {}; // only used by Shery's debug panel
    if (!document.querySelector('link[data-shery]')) {
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = "/vendor/sheryjs/Shery.css";
      css.dataset.shery = "";
      document.head.appendChild(css);
    }
    await new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "/vendor/sheryjs/Shery.js";
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("Shery.js failed to load"));
      document.head.appendChild(s);
    });
    return (w.Shery as SheryApi) ?? null;
  })().catch((e) => {
    console.warn(e);
    return null;
  });
  return loading;
}

/**
 * Mouse follower plus magnetic pull on every element with the `magnet` class.
 * Skipped on touch devices and for reduced motion; native focus styles are untouched.
 */
export function useShery() {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(pointer: fine)").matches;
    if (reduce || !fine) return;
    let cancelled = false;
    loadShery().then((Shery) => {
      if (!Shery || cancelled) return;
      if (!document.querySelector(".mousefollower")) Shery.mouseFollower({ skew: true, ease: "cubic-bezier(0.23, 1, 0.320, 1)", duration: 0.6 });
      if (document.querySelector(".magnet")) Shery.makeMagnet(".magnet", { ease: "cubic-bezier(0.23, 1, 0.320, 1)", duration: 0.8 });
    });
    return () => {
      cancelled = true;
      document.querySelectorAll(".mousefollower").forEach((n) => n.remove());
    };
  }, []);
}
