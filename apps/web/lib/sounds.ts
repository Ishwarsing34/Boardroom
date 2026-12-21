"use client";
/**
 * UI sound effects, synthesised with Web Audio: no audio files, nothing to load, CSP-safe.
 * Browsers only allow sound after the user has interacted with the page, so the context is
 * created lazily and resumed on the first pointer or key press.
 */

const KEY = "cc-sound";
let ctx: AudioContext | null = null;

export function soundsEnabled() {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}
export function setSoundsEnabled(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* private mode */
  }
  if (!on) stopRing();
}

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  return ctx;
}

if (typeof window !== "undefined") {
  const unlock = () => {
    audio();
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
}

/** One enveloped note. `at` is seconds from now. */
function tone(freq: number, at: number, dur: number, { type = "sine" as OscillatorType, gain = 0.12, to = 0 } = {}) {
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime + at;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function play(fn: () => void) {
  if (soundsEnabled()) fn();
}

export const sounds = {
  /** You joined a call: rising two-note chime. */
  callJoin: () => play(() => { tone(523, 0, 0.18); tone(784, 0.12, 0.3); }),
  /** You hung up: falling "call ended" tones. */
  callEnd: () => play(() => { tone(587, 0, 0.16, { gain: 0.1 }); tone(440, 0.14, 0.16, { gain: 0.1 }); tone(330, 0.28, 0.3, { gain: 0.1 }); }),
  /** Someone joined the call you are in. */
  peerJoin: () => play(() => { tone(660, 0, 0.1, { gain: 0.07 }); tone(880, 0.08, 0.16, { gain: 0.07 }); }),
  /** Someone left the call you are in. */
  peerLeave: () => play(() => { tone(660, 0, 0.1, { gain: 0.07 }); tone(494, 0.08, 0.18, { gain: 0.07 }); }),
  /** Incoming chat message: soft pop. */
  message: () => play(() => tone(880, 0, 0.12, { gain: 0.08, to: 1320 })),
  /** You sent a chat message: short tick. */
  sent: () => play(() => tone(1200, 0, 0.06, { gain: 0.04, type: "triangle", to: 900 })),
};

/* Incoming call: a phone-style double ring, repeated until answered, stopped, or `times` runs out. */
let ringTimer: ReturnType<typeof setInterval> | null = null;
function ringOnce() {
  for (const at of [0, 0.4]) {
    tone(440, at, 0.3, { gain: 0.08 });
    tone(480, at, 0.3, { gain: 0.08 });
  }
}
export function startRing(times = 3) {
  if (ringTimer || !soundsEnabled()) return;
  let left = times;
  ringOnce();
  ringTimer = setInterval(() => {
    if (--left <= 0) return stopRing();
    ringOnce();
  }, 2500);
}
export function stopRing() {
  if (ringTimer) clearInterval(ringTimer);
  ringTimer = null;
}
