"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { motion, useScroll, useTransform, useReducedMotion, useMotionValueEvent } from "framer-motion";
import { ArrowRight, ArrowDownRight } from "lucide-react";
import SmoothScroll from "./SmoothScroll";
import { useShery } from "./useShery";
import { MaskLines, Marquee } from "./primitives";
import Story from "./Story";
import Features from "./Features";
import CtaFooter from "./CtaFooter";

const HeroScene = dynamic(() => import("./HeroScene"), {
  ssr: false,
  loading: () => <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_70%_40%,rgba(250,204,21,.12),transparent_70%)]" />,
});

function Logo() {
  return (
    <Link href="/" className="group flex items-center gap-2.5" aria-label="CanvasCraft home">
      <span className="relative flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg bg-yellow-400">
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-black transition-transform duration-500 group-hover:rotate-[-12deg]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <path d="M4 18c3-1 4-6 7-7s3 4 6 3 3-5 3-5" />
        </svg>
      </span>
      <span className="text-[15px] font-semibold tracking-tight">CanvasCraft</span>
    </Link>
  );
}

function Nav() {
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  useMotionValueEvent(scrollY, "change", (y) => setScrolled(y > 40));
  return (
    <motion.header
      initial={{ y: -30, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1], delay: 0.2 }}
      className={`fixed inset-x-0 top-0 z-50 transition-[background-color,backdrop-filter,border-color] duration-500 border-b ${
        scrolled ? "border-white/10 bg-[#070708]/70 backdrop-blur-xl" : "border-transparent"
      }`}
    >
      <nav className="mx-auto flex max-w-[1400px] items-center justify-between px-5 py-4 md:px-10">
        <Logo />
        <div className="hidden items-center gap-1 rounded-full border border-white/10 bg-black/30 p-1 text-sm text-white/70 backdrop-blur-xl md:flex">
          {[
            ["Features", "#features"],
            ["How it works", "#story"],
            ["Replay", "#replay"],
          ].map(([label, href]) => (
            <a key={href} href={href} className="rounded-full px-4 py-1.5 transition-colors hover:bg-white/10 hover:text-white">
              {label}
            </a>
          ))}
        </div>
        <div className="flex items-center gap-2 text-sm">
          <Link href="/auth" className="hidden rounded-full px-4 py-2 text-white/80 transition-colors hover:text-white sm:block">
            Sign in
          </Link>
          <Link
            href="/dashboard"
            className="magnet rounded-full bg-white px-4 py-2 font-medium text-black transition-colors hover:bg-yellow-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
          >
            Open app
          </Link>
        </div>
      </nav>
    </motion.header>
  );
}

function Hero() {
  const reduce = useReducedMotion();
  const { scrollY } = useScroll();
  const textY = useTransform(scrollY, [0, 800], [0, reduce ? 0 : -120]);
  const textOpacity = useTransform(scrollY, [0, 600], [1, 0]);

  return (
    <section className="relative h-[100svh] min-h-[640px] w-full overflow-hidden" aria-label="Introduction">
      <HeroScene className="absolute inset-0" />
      {/* Legibility gradient over the 3D scene. */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070708] via-[#070708]/30 to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 left-0 w-2/3 bg-gradient-to-r from-[#070708]/80 to-transparent" />

      <motion.div style={{ y: textY, opacity: textOpacity }} className="relative z-10 mx-auto flex h-full max-w-[1400px] flex-col justify-end px-5 pb-14 md:px-10 md:pb-20">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5, duration: 0.8 }}
          className="mb-6 inline-flex w-fit items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white/70 backdrop-blur"
        >
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-green-400" />
          </span>
          Real-time whiteboard · cursors, chat, video, replay
        </motion.div>

        <h1 className="max-w-[14ch] text-[clamp(3.2rem,9.5vw,9.5rem)] font-semibold leading-[0.9] tracking-[-0.045em]">
          <MaskLines
            animateOnMount
            delay={0.04}
            lines={[
              <>Ideas move</>,
              <>
                faster <em className="font-serif font-normal italic tracking-[-0.02em] text-yellow-400">together.</em>
              </>,
            ]}
          />
        </h1>

        <div className="mt-8 flex flex-col gap-8 md:mt-10 md:flex-row md:items-end md:justify-between">
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.9, duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            className="max-w-md text-base leading-relaxed text-white/65 md:text-lg"
          >
            One shared canvas where every stroke lands live. Sketch with your team, talk face to face, and replay the whole session later.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1.05, duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-auto flex flex-wrap items-center gap-3"
          >
            <Link
              href="/dashboard"
              className="magnet group inline-flex items-center gap-2 rounded-full bg-yellow-400 px-6 py-3.5 text-[15px] font-semibold text-black shadow-[0_0_40px_-8px_rgba(250,204,21,.7)] transition-colors hover:bg-yellow-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-200 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
            >
              Start drawing, it&apos;s free
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <a
              href="#story"
              className="inline-flex items-center gap-2 rounded-full border border-white/15 px-5 py-3.5 text-[15px] text-white/85 transition-colors hover:border-white/40 hover:text-white"
            >
              See how it works <ArrowDownRight className="h-4 w-4" />
            </a>
          </motion.div>
        </div>
      </motion.div>
    </section>
  );
}

function Ticker() {
  const items = ["Live cursors", "Owner-controlled access", "Chat that remembers", "Face-to-face video", "Screen share", "Session replay", "Export to PNG", "Infinite canvas"];
  return (
    <div className="border-y border-white/10 bg-[#070708] py-5">
      <Marquee speed={40}>
        {items.map((t) => (
          <span key={t} className="flex items-center gap-8 pr-8 text-sm uppercase tracking-[0.2em] text-white/50">
            {t}
            <span className="h-1.5 w-1.5 rounded-full bg-yellow-400" />
          </span>
        ))}
      </Marquee>
    </div>
  );
}

export default function LandingPage() {
  useShery();
  return (
    <main className="dark theme-dark relative bg-[#070708] text-zinc-50">
      <SmoothScroll />
      <Nav />
      <Hero />
      <Ticker />
      <Story />
      <Features />
      <CtaFooter />
    </main>
  );
}
