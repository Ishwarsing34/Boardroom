"use client";
import { useEffect, useRef, useState, type ReactNode, type MouseEvent } from "react";
import { animate, motion, useInView, useReducedMotion } from "framer-motion";
import { Reveal, MaskLines } from "./primitives";

const EASE = [0.22, 1, 0.36, 1] as const;

function Card({ className = "", title, desc, children, big }: { className?: string; title: string; desc: string; children: ReactNode; big?: boolean }) {
  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  };
  return (
    <Reveal className={className}>
      <article onMouseMove={onMove} className="group relative flex h-full min-h-[260px] flex-col overflow-hidden rounded-3xl border border-white/10 bg-white/[0.03] p-6 md:p-7">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
          style={{ background: "radial-gradient(420px circle at var(--mx,50%) var(--my,50%), rgba(250,204,21,.10), transparent 60%)" }}
        />
        <div className="relative flex min-h-[140px] flex-1 flex-col" aria-hidden>
          {children}
        </div>
        <div className="relative mt-5">
          <h3 className={`font-semibold tracking-[-0.03em] ${big ? "text-3xl md:text-4xl" : "text-xl"}`}>{title}</h3>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-white/60">{desc}</p>
        </div>
      </article>
    </Reveal>
  );
}

const PEOPLE = [
  { name: "Maya", color: "#f472b6" },
  { name: "Leo", color: "#60a5fa" },
  { name: "Aria", color: "#4ade80" },
];

function CursorsArt() {
  const reduce = useReducedMotion();
  const paths = [
    { left: ["12%", "58%", "34%", "12%"], top: ["20%", "34%", "70%", "20%"], d: 14 },
    { left: ["70%", "40%", "62%", "70%"], top: ["62%", "24%", "40%", "62%"], d: 17 },
    { left: ["30%", "78%", "52%", "30%"], top: ["76%", "56%", "14%", "76%"], d: 20 },
  ];
  return (
    <div className="relative flex-1 overflow-hidden rounded-2xl border border-white/10 bg-black/20" style={{ backgroundImage: "radial-gradient(circle, rgba(255,255,255,.09) 1px, transparent 1.2px)", backgroundSize: "24px 24px" }}>
      <svg viewBox="0 0 400 240" className="absolute inset-0 h-full w-full" fill="none" strokeLinecap="round" preserveAspectRatio="xMidYMid slice">
        <path d="M40 160 C80 80 140 200 190 120 S280 60 340 130" stroke="#f472b6" strokeOpacity=".7" strokeWidth="3" />
        <rect x="210" y="150" width="130" height="60" rx="6" stroke="#60a5fa" strokeOpacity=".7" strokeWidth="3" />
        <path d="M60 50 H150 M150 50 L136 40 M150 50 L136 60" stroke="#4ade80" strokeOpacity=".7" strokeWidth="3" />
      </svg>
      {PEOPLE.map((p, i) => {
        const pa = paths[i]!;
        return (
        <motion.div
          key={p.name}
          className="absolute"
          style={{ left: pa.left[0], top: pa.top[0] }}
          animate={reduce ? undefined : { left: pa.left, top: pa.top }}
          transition={{ duration: pa.d, ease: "easeInOut", repeat: Infinity }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill={p.color} stroke="#070708" strokeWidth="1.5" strokeLinejoin="round">
            <path d="M4 3l16 7-7 2-2 7z" />
          </svg>
          <span className="ml-3 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold text-black" style={{ background: p.color }}>
            {p.name}
          </span>
        </motion.div>
        );
      })}
    </div>
  );
}

function PermissionsArt() {
  const reduce = useReducedMotion();
  const [on, setOn] = useState(true);
  useEffect(() => {
    if (reduce) return;
    const t = setInterval(() => setOn((v) => !v), 2400);
    return () => clearInterval(t);
  }, [reduce]);
  const rows = PEOPLE.map((p, i) => ({ ...p, draw: i === 0 ? true : i === 1 ? on : false }));
  return (
    <div className="flex flex-1 flex-col justify-center gap-2.5">
      {rows.map((r) => (
        <div key={r.name} className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/20 px-3 py-2">
          <span className="flex items-center gap-2 text-sm">
            <span className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-black" style={{ background: r.color }}>
              {r.name.charAt(0)}
            </span>
            {r.name}
          </span>
          <span className="flex items-center gap-2 text-[11px] text-white/60">
            <span className="w-16 text-right">{r.draw ? "Can draw" : "View only"}</span>
            <span className={`flex h-5 w-9 items-center rounded-full p-0.5 transition-colors duration-500 ${r.draw ? "bg-yellow-400" : "bg-white/15"}`}>
              <motion.span className="h-4 w-4 rounded-full bg-black" animate={{ x: r.draw ? 16 : 0 }} transition={{ duration: 0.5, ease: EASE }} />
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}

function ChatArt() {
  const msgs = [
    { t: "Can we try blue?", me: false },
    { t: "Yes, drawing it now", me: true },
    { t: "Looks great ✦", me: false },
  ];
  return (
    <div className="flex flex-1 flex-col justify-end gap-2">
      {msgs.map((m, i) => (
        <div key={i} className={`max-w-[80%] rounded-2xl px-3 py-2 text-xs ${m.me ? "self-end rounded-br-sm bg-yellow-400 font-medium text-black" : "self-start rounded-bl-sm bg-white/10 text-white/85"}`}>
          {m.t}
        </div>
      ))}
    </div>
  );
}

function VideoArt() {
  const tiles = [
    { i: "MA", a: "#be185d", b: "#7c3aed" },
    { i: "LE", a: "#1d4ed8", b: "#0891b2" },
    { i: "AR", a: "#15803d", b: "#0d9488" },
    { i: "JO", a: "#b45309", b: "#be123c" },
  ];
  return (
    <div className="grid flex-1 grid-cols-2 gap-2 sm:max-w-sm">
      {tiles.map((t, k) => (
        <div key={t.i} className="relative flex min-h-[64px] items-center justify-center overflow-hidden rounded-xl border border-white/10" style={{ background: `linear-gradient(135deg, ${t.a}, ${t.b})` }}>
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/40 text-[11px] font-semibold">{t.i}</span>
          {k === 1 && <span className="absolute left-1.5 top-1.5 rounded-full bg-yellow-400 px-2 py-0.5 text-[9px] font-semibold text-black">Sharing screen</span>}
        </div>
      ))}
    </div>
  );
}

function ReplayArt() {
  const reduce = useReducedMotion();
  const bars = [30, 55, 20, 70, 45, 85, 35, 60, 25, 50, 75, 40, 65, 30, 55, 80, 45, 35, 60, 25];
  return (
    <div className="flex flex-1 flex-col justify-center">
      <div className="relative h-24 rounded-2xl border border-white/10 bg-black/20 px-3">
        <div className="flex h-full items-end justify-between gap-1 pb-3">
          {bars.map((h, i) => (
            <span key={i} className="w-1 rounded-full bg-white/25" style={{ height: `${h * 0.6}%` }} />
          ))}
        </div>
        <motion.div
          className="absolute top-2 h-[calc(100%-1rem)] w-0.5 bg-yellow-400"
          initial={{ left: "8%" }}
          animate={reduce ? undefined : { left: ["4%", "96%"] }}
          transition={{ duration: 7, ease: "linear", repeat: Infinity, repeatType: "reverse" }}
        >
          <span className="absolute -top-1 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-yellow-400" />
        </motion.div>
      </div>
      <span className="mt-2 inline-flex w-fit items-center gap-1.5 rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-red-400">
        <span className="h-1.5 w-1.5 rounded-full bg-red-400" /> REPLAY
      </span>
    </div>
  );
}

function ExportArt() {
  const reduce = useReducedMotion();
  return (
    <div className="relative flex-1 overflow-hidden rounded-2xl border border-white/10 bg-black/20" style={{ backgroundImage: "radial-gradient(circle, rgba(255,255,255,.09) 1px, transparent 1.2px)", backgroundSize: "18px 18px" }}>
      <motion.div
        className="absolute left-[10%] top-[18%] h-[58%] w-[34%] rounded-lg border-2 border-yellow-400 bg-yellow-400/10"
        animate={reduce ? undefined : { x: ["0%", "130%", "60%", "0%"], y: ["0%", "20%", "-10%", "0%"] }}
        transition={{ duration: 12, ease: "easeInOut", repeat: Infinity }}
      />
      <span className="absolute right-3 top-3 rounded-full border border-white/20 bg-black/60 px-2.5 py-1 text-[10px] font-semibold tracking-wider">PNG</span>
    </div>
  );
}

function CountUp({ to, prefix = "", suffix = "" }: { to: number; prefix?: string; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-10% 0px" });
  const reduce = useReducedMotion();
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!inView) return;
    if (reduce) {
      setV(to);
      return;
    }
    const c = animate(0, to, { duration: 1.8, ease: EASE, onUpdate: (l) => setV(Math.round(l)) });
    return () => c.stop();
  }, [inView, reduce, to]);
  return (
    <span ref={ref}>
      {prefix}
      {v}
      {suffix}
    </span>
  );
}

export default function Features() {
  return (
    <section id="features" className="relative border-t border-white/10 bg-[#070708] py-28 md:py-40" aria-labelledby="features-title">
      <div className="mx-auto max-w-[1400px] px-5 md:px-10">
        <div className="grid gap-8 md:grid-cols-12 md:items-end">
          <div className="md:col-span-8">
            <p className="text-xs uppercase tracking-[0.2em] text-white/50">02 — Everything in one room</p>
            <h2 id="features-title" className="mt-5 text-[clamp(2.5rem,6vw,5.5rem)] font-semibold leading-[0.95] tracking-[-0.04em]">
              <MaskLines
                lines={[
                  <>Built for the messy</>,
                  <>
                    middle of <em className="font-serif font-normal italic text-yellow-400">thinking.</em>
                  </>,
                ]}
              />
            </h2>
          </div>
          <Reveal className="md:col-span-4">
            <p className="max-w-sm text-base leading-relaxed text-white/60 md:ml-auto">
              Sketching, talking and deciding usually live in four different tabs. CanvasCraft puts them in one room, with the owner in control of who can draw.
            </p>
          </Reveal>
        </div>

        <div className="mt-16 grid gap-4 md:mt-20 md:grid-cols-2 lg:auto-rows-[minmax(250px,auto)] lg:grid-cols-4">
          <Card big className="md:col-span-2 lg:col-span-2 lg:row-span-2" title="Live cursors" desc="Everyone's pointer is on the board with a name attached, so you always know who is pointing at what.">
            <CursorsArt />
          </Card>
          <Card title="Owner-controlled drawing" desc="Viewers watch by default. The owner decides who gets a pen.">
            <PermissionsArt />
          </Card>
          <Card title="Room chat" desc="Messages stay with the board, not buried in another app.">
            <ChatArt />
          </Card>
          <Card className="md:col-span-2" title="Video and screen share" desc="Jump on a call right inside the room and share a window when words aren't enough.">
            <VideoArt />
          </Card>
          <Card className="md:col-span-1 lg:col-span-2" title="Session replay" desc="Scrub back through a recorded session on a timeline and watch it unfold again.">
            <ReplayArt />
          </Card>
          <Card className="md:col-span-1 lg:col-span-2" title="Infinite canvas, export to PNG" desc="Pan as far as the idea goes, then export what matters.">
            <ExportArt />
          </Card>
        </div>

        <ul className="mt-20 grid gap-10 border-t border-white/10 pt-12 sm:grid-cols-3 md:mt-28">
          {[
            { big: <CountUp to={50} prefix="<" suffix="ms" />, label: "typical stroke fan-out inside a room" },
            { big: <CountUp to={6} />, label: "people per video call" },
            { big: <span>∞</span>, label: "canvas to think on" },
          ].map((s, i) => (
            <li key={i}>
              <Reveal delay={i * 0.1}>
                <div className="text-[clamp(3.5rem,8vw,7rem)] font-semibold leading-none tracking-[-0.05em] tabular-nums">{s.big}</div>
                <p className="mt-3 text-sm text-white/55">{s.label}</p>
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
