"use client";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { Eraser, MousePointer2, Pencil, Square, StickyNote, Type, Video, Mic } from "lucide-react";
import { Reveal } from "./primitives";

gsap.registerPlugin(ScrollTrigger, useGSAP);

type Mode = "all" | "draw" | "talk" | "replay";

const CHAPTERS = [
  { n: "01", id: undefined, title: "Draw together", copy: "Shapes, sketches and sticky notes land on everyone's canvas the instant you make them. Named cursors show who's thinking where." },
  { n: "02", id: undefined, title: "Talk it through", copy: "Chat in the room or hop on a video call with screen share, without ever leaving the board." },
  { n: "03", id: "replay", title: "Replay anything", copy: "Every session is recorded. Scrub the timeline and watch the whole idea come together again, stroke by stroke." },
] as const;

function Cursor({ name, color, className, style }: { name: string; color: string; className: string; style: React.CSSProperties }) {
  return (
    <div className={`pointer-events-none absolute z-20 ${className}`} style={style} aria-hidden>
      <svg width="18" height="18" viewBox="0 0 24 24" fill={color} stroke="#070708" strokeWidth="1.5" strokeLinejoin="round">
        <path d="M4 3l16 7-7 2-2 7z" />
      </svg>
      <span className="-mt-0.5 ml-3 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold text-black" style={{ background: color }}>
        {name}
      </span>
    </div>
  );
}

function VideoTile({ initials, from, to, speaking }: { initials: string; from: string; to: string; speaking?: boolean }) {
  return (
    <div className="st-tile relative h-16 w-24 overflow-hidden rounded-xl border border-white/10 sm:h-20 sm:w-28" style={{ background: `linear-gradient(135deg, ${from}, ${to})` }}>
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-xs font-semibold text-white">
          {speaking && <span className="absolute inset-0 rounded-full ring-2 ring-green-400/80 motion-safe:animate-ping" />}
          {speaking && <span className="absolute inset-0 rounded-full ring-2 ring-green-400" />}
          {initials}
        </span>
      </span>
      <span className="absolute bottom-1 left-1.5 text-[9px] font-medium text-white/80">{initials === "MA" ? "Maya" : "Leo"}</span>
    </div>
  );
}

function AppMock({ mode, className = "" }: { mode: Mode; className?: string }) {
  const showTalk = mode === "all" || mode === "talk";
  const showReplay = mode === "all" || mode === "replay";
  const showCursors = mode === "all" || mode === "draw";
  const strokes = [
    "M60 70 H300 V190 H60 Z",
    "M90 270 C130 220 160 320 200 270 S270 230 310 280 S380 300 410 250",
    "M340 130 C400 90 450 120 470 190",
    "M452 172 L470 192 L488 168",
  ];
  return (
    <div className={`relative overflow-hidden rounded-3xl border border-white/10 bg-[var(--land-panel)] shadow-[0_40px_120px_-30px_rgba(0,0,0,.8)] ${className}`} role="img" aria-label={`Boardroom app preview: ${mode === "all" ? "drawing, chat and replay" : mode}`}>
      {/* faux toolbar */}
      <div className="relative z-30 flex h-12 items-center justify-between border-b border-white/10 bg-white/[0.02] px-4" aria-hidden>
        <div className="flex gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-red-400/70" />
          <span className="h-2.5 w-2.5 rounded-full bg-yellow-400/70" />
          <span className="h-2.5 w-2.5 rounded-full bg-green-400/70" />
        </div>
        <div className="flex items-center gap-1 rounded-full border border-white/10 bg-black/40 p-1 text-white/60">
          {[MousePointer2, Pencil, Square, Type, StickyNote, Eraser].map((Icon, i) => (
            <span key={i} className={`flex h-6 w-6 items-center justify-center rounded-full ${i === 1 ? "bg-yellow-400 text-black" : ""}`}>
              <Icon className="h-3.5 w-3.5" />
            </span>
          ))}
        </div>
        <span className="hidden whitespace-nowrap text-right text-[10px] text-white/40 sm:inline">design-sync</span>
      </div>

      {/* canvas */}
      <div
        className="absolute inset-x-0 bottom-0 top-12"
        style={{ backgroundImage: "radial-gradient(circle, var(--board-dot) 1px, transparent 1.2px)", backgroundSize: "24px 24px" }}
        aria-hidden
      >
        <svg viewBox="0 0 600 400" className="absolute inset-0 h-full w-full" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path className="st-stroke" d={strokes[0]} pathLength={1} strokeDasharray={1} strokeDashoffset={0} stroke="#60a5fa" strokeWidth="3" />
          <path className="st-stroke" d={strokes[1]} pathLength={1} strokeDasharray={1} strokeDashoffset={0} stroke="#f472b6" strokeWidth="3" />
          <path className="st-stroke" d={strokes[2]} pathLength={1} strokeDasharray={1} strokeDashoffset={0} stroke="#4ade80" strokeWidth="3" />
          <path className="st-stroke" d={strokes[3]} pathLength={1} strokeDasharray={1} strokeDashoffset={0} stroke="#4ade80" strokeWidth="3" />
        </svg>
        <div className="st-sticky absolute left-[56%] top-[52%] w-[26%] rotate-3 rounded-md bg-yellow-400 p-2.5 text-[11px] font-semibold leading-tight text-black shadow-lg sm:text-sm">
          Ship the
          <br />
          v1 board ✦
        </div>

        {showCursors && (
          <>
            <Cursor name="Maya" color="#f472b6" className="st-maya" style={{ left: "62%", top: "28%" }} />
            <Cursor name="Leo" color="#60a5fa" className="st-leo" style={{ left: "20%", top: "60%" }} />
          </>
        )}

        {/* video tiles */}
        {showTalk && (
          <div className="absolute bottom-3 left-3 z-20 flex gap-2">
            <VideoTile initials="MA" from="#be185d" to="#7c3aed" speaking />
            <VideoTile initials="LE" from="#1d4ed8" to="#0891b2" />
          </div>
        )}

        {/* chat panel */}
        {showTalk && (
          <div className="st-panel absolute bottom-3 right-3 top-3 z-20 flex w-[44%] max-w-[260px] flex-col rounded-2xl border border-white/10 bg-[var(--land-panel-2)]/95 p-3 backdrop-blur">
            <div className="mb-2 flex items-center justify-between text-[10px] uppercase tracking-[0.2em] text-white/50">
              <span>Room chat</span>
              <span className="flex items-center gap-1.5 text-white/60">
                <Mic className="h-3 w-3" />
                <Video className="h-3 w-3" />
              </span>
            </div>
            <div className="mt-auto flex flex-col gap-2 text-[11px] leading-snug sm:text-xs">
              <div className="st-bubble max-w-[85%] self-start rounded-2xl rounded-bl-sm bg-white/10 px-3 py-2 text-white/90">
                <b className="text-pink-400">Maya</b> Love the arrow, can we move it up?
              </div>
              <div className="st-bubble max-w-[85%] self-end rounded-2xl rounded-br-sm bg-yellow-400 px-3 py-2 font-medium text-black">Done, sharing my screen now.</div>
              <div className="st-bubble max-w-[85%] self-start rounded-2xl rounded-bl-sm bg-white/10 px-3 py-2 text-white/90">
                <b className="text-blue-400">Leo</b> Perfect. Let&apos;s record this.
              </div>
            </div>
          </div>
        )}

        {/* replay timeline */}
        {showReplay && (
          <div className="st-timeline absolute inset-x-3 bottom-3 z-30 rounded-2xl border border-white/10 bg-[var(--land-panel-2)]/95 px-4 pb-3 pt-2.5 backdrop-blur">
            <div className="mb-2 flex items-center justify-between">
              <span className="st-badge inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-red-400">
                <span className="h-1.5 w-1.5 rounded-full bg-red-400" /> REC · REPLAY
              </span>
              <span className="text-[10px] tabular-nums text-white/40">00:42 / 01:20</span>
            </div>
            <div className="relative h-6">
              <div className="absolute inset-x-0 top-1/2 h-px bg-white/15" />
              <div className="absolute inset-0 flex items-center justify-between">
                {Array.from({ length: 41 }).map((_, i) => (
                  <span key={i} className={`w-px bg-white/25 ${i % 5 === 0 ? "h-3" : "h-1.5"}`} />
                ))}
              </div>
              <div className="st-playhead absolute top-0 h-full w-0.5 -translate-x-1/2 bg-yellow-400" style={{ left: "55%" }}>
                <span className="absolute -top-1 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-yellow-400" />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ChapterText({ c, className = "" }: { c: (typeof CHAPTERS)[number]; className?: string }) {
  return (
    <div id={c.id} className={`st-chapter ${className}`}>
      <p className="text-xs uppercase tracking-[0.2em] text-white/50">{c.n} —</p>
      <h3 className="mt-3 text-[clamp(2rem,4.2vw,4rem)] font-semibold leading-[0.95] tracking-[-0.04em]">{c.title}</h3>
      <p className="mt-4 max-w-md text-base leading-relaxed text-white/65">{c.copy}</p>
    </div>
  );
}

function SectionTitle() {
  return <p className="text-xs uppercase tracking-[0.2em] text-white/50">01 — How it works</p>;
}

export default function Story() {
  const ref = useRef<HTMLElement>(null);
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px) and (prefers-reduced-motion: no-preference)");
    const update = () => setPinned(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useGSAP(
    () => {
      if (!pinned || !ref.current) return;
      const q = gsap.utils.selector(ref);
      const strokes = q(".st-stroke");
      const [c1, c2, c3] = q(".st-chapter") as unknown as [Element, Element, Element];
      const bubbles = q(".st-bubble");
      const tiles = q(".st-tile");

      gsap.set(strokes, { strokeDashoffset: 1 });
      gsap.set(".st-sticky", { opacity: 0, scale: 0.8, rotate: 3 });
      gsap.set([".st-maya", ".st-leo"], { opacity: 0 });
      gsap.set(".st-maya", { left: "8%", top: "12%" });
      gsap.set(".st-leo", { left: "70%", top: "70%" });
      gsap.set([c2, c3], { opacity: 0.25 });
      gsap.set(".st-panel", { xPercent: 115 });
      gsap.set(bubbles, { opacity: 0, y: 14 });
      gsap.set(tiles, { opacity: 0, scale: 0.8 });
      gsap.set(".st-timeline", { yPercent: 130 });
      gsap.set(".st-playhead", { left: "100%" });

      const tl = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: { trigger: ref.current, start: "top top", end: "+=300%", pin: true, scrub: 1, anticipatePin: 1 },
      });

      // 01 Draw
      tl.to(strokes, { strokeDashoffset: 0, duration: 0.18, stagger: 0.17 }, 0.02);
      tl.to(".st-sticky", { opacity: 1, scale: 1, duration: 0.15, ease: "back.out(1.7)" }, 0.7);
      tl.to([".st-maya", ".st-leo"], { opacity: 1, duration: 0.06 }, 0);
      tl.to(".st-maya", { keyframes: [{ left: "20%", top: "22%", duration: 0.3 }, { left: "52%", top: "40%", duration: 0.35 }, { left: "74%", top: "30%", duration: 0.3 }], ease: "power1.inOut" }, 0.02);
      tl.to(".st-leo", { keyframes: [{ left: "40%", top: "58%", duration: 0.3 }, { left: "24%", top: "74%", duration: 0.35 }, { left: "60%", top: "62%", duration: 0.3 }], ease: "power1.inOut" }, 0.02);
      tl.to([".st-maya", ".st-leo"], { opacity: 0, duration: 0.08 }, 0.95);

      // 02 Talk
      tl.to(c1, { opacity: 0.25, duration: 0.1 }, 0.95).to(c2, { opacity: 1, duration: 0.1 }, 0.95);
      tl.to(".st-panel", { xPercent: 0, duration: 0.2, ease: "power3.out" }, 1.05);
      tl.to(tiles, { opacity: 1, scale: 1, duration: 0.12, stagger: 0.06, ease: "back.out(1.6)" }, 1.15);
      tl.to(bubbles, { opacity: 1, y: 0, duration: 0.12, stagger: 0.18, ease: "power2.out" }, 1.3);

      // 03 Replay
      tl.to(c2, { opacity: 0.25, duration: 0.1 }, 1.95).to(c3, { opacity: 1, duration: 0.1 }, 1.95);
      tl.to(".st-panel", { xPercent: 115, duration: 0.15 }, 2.0);
      tl.to(tiles, { opacity: 0, scale: 0.8, duration: 0.1 }, 2.0);
      tl.to(".st-timeline", { yPercent: 0, duration: 0.2, ease: "power3.out" }, 2.0);
      tl.to(strokes, { strokeDashoffset: 1, duration: 0.15 }, 2.15);
      tl.to(".st-sticky", { opacity: 0, duration: 0.1 }, 2.15);
      tl.to(".st-playhead", { left: "0%", duration: 0.2 }, 2.15);
      tl.to(".st-playhead", { left: "85%", duration: 0.65 }, 2.35);
      tl.to(strokes, { strokeDashoffset: 0, duration: 0.15, stagger: 0.12 }, 2.4);
      tl.to(".st-sticky", { opacity: 1, duration: 0.1 }, 2.85);
      tl.to({}, { duration: 0.01 }, 2.99);
    },
    { scope: ref, dependencies: [pinned], revertOnUpdate: true },
  );

  return (
    <section id="story" ref={ref} className="relative border-t border-white/10 bg-[var(--land-bg)]" aria-labelledby="story-title">
      {pinned ? (
        <div className="mx-auto grid h-screen max-w-[1400px] grid-cols-12 items-center gap-10 px-10">
          <div className="col-span-5">
            <p className="text-xs uppercase tracking-[0.2em] text-white/50">01 — How it works</p>
            <h2 id="story-title" className="sr-only">Draw, talk, replay</h2>
            <div className="mt-10 flex flex-col gap-14">
              {CHAPTERS.map((c) => (
                <ChapterText key={c.n} c={c} />
              ))}
            </div>
          </div>
          <div className="col-span-7">
            <AppMock mode="all" className="h-[min(68vh,620px)] w-full" />
          </div>
        </div>
      ) : (
        <div className="mx-auto max-w-[1400px] px-5 py-28 md:px-10 md:py-40">
          <SectionTitle />
          <h2 id="story-title" className="sr-only">Draw, talk, replay</h2>
          <div className="mt-10 flex flex-col gap-24">
            {CHAPTERS.map((c, i) => (
              <Reveal key={c.n}>
                <ChapterText c={c} />
                <AppMock mode={(["draw", "talk", "replay"] as const)[i] ?? "draw"} className="mt-8 aspect-[4/3] w-full md:aspect-[3/2]" />
              </Reveal>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
