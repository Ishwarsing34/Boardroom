"use client";
import Link from "next/link";
import BrandMark from "~/components/brand/BrandMark";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { MaskLines, Reveal } from "./primitives";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--land-bg)]";

export default function CtaFooter() {
  const reduce = useReducedMotion();
  const year = new Date().getFullYear();
  return (
    <>
      <section className="relative overflow-hidden border-t border-white/10 bg-[var(--land-bg)] py-28 md:py-40" aria-labelledby="cta-title">
        <svg aria-hidden viewBox="0 0 1400 600" preserveAspectRatio="xMidYMid slice" className="pointer-events-none absolute inset-0 h-full w-full" fill="none">
          <motion.path
            d="M-20 460 C180 320 260 560 440 420 S700 120 880 300 S1160 520 1420 180"
            stroke="#facc15"
            strokeOpacity={0.22}
            strokeWidth={4}
            strokeLinecap="round"
            initial={reduce ? { pathLength: 1 } : { pathLength: 0 }}
            whileInView={{ pathLength: 1 }}
            viewport={{ once: true, margin: "-20% 0px" }}
            transition={{ duration: 3.2, ease: [0.22, 1, 0.36, 1] }}
          />
        </svg>
        <div className="relative mx-auto max-w-[1400px] px-5 md:px-10">
          <p className="text-xs uppercase tracking-[0.2em] text-white/50">03 — Your turn</p>
          <h2 id="cta-title" className="mt-6 text-[clamp(3rem,10vw,9.5rem)] font-semibold leading-[0.92] tracking-[-0.045em]">
            <MaskLines
              lines={[
                <>Grab a pen.</>,
                <>
                  Invite your <em className="font-serif font-normal italic text-yellow-400">team.</em>
                </>,
              ]}
            />
          </h2>
          <Reveal delay={0.2} className="mt-12 flex flex-wrap items-center gap-3">
            <Link
              href="/dashboard"
              className={`magnet group inline-flex items-center gap-2 rounded-full bg-yellow-400 px-7 py-4 text-base font-semibold text-black shadow-[0_0_50px_-10px_rgba(250,204,21,.7)] transition-colors hover:bg-yellow-300 ${FOCUS}`}
            >
              Start a board
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <Link href="/auth" className={`rounded-full border border-white/15 px-6 py-4 text-base text-white/85 transition-colors hover:border-white/40 hover:text-white ${FOCUS}`}>
              Sign in
            </Link>
          </Reveal>
        </div>
      </section>

      <footer className="relative overflow-hidden border-t border-white/10 bg-[var(--land-bg)]">
        <div className="mx-auto max-w-[1400px] px-5 pt-16 md:px-10">
          <div className="grid gap-12 md:grid-cols-12">
            <div className="md:col-span-6">
              <p className="flex items-center gap-2.5 text-xl font-semibold tracking-tight"><BrandMark className="h-8 w-8" />Boardroom</p>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-white/55">A real-time whiteboard for drawing, talking and replaying ideas with your team.</p>
            </div>
            <nav aria-label="Product" className="md:col-span-3">
              <p className="text-xs uppercase tracking-[0.2em] text-white/50">Product</p>
              <ul className="mt-4 space-y-2 text-sm text-white/75">
                {[
                  ["Features", "#features"],
                  ["How it works", "#story"],
                  ["Replay", "#replay"],
                ].map(([l, h]) => (
                  <li key={h}>
                    <a href={h} className={`rounded transition-colors hover:text-yellow-400 ${FOCUS}`}>
                      {l}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <nav aria-label="App" className="md:col-span-3">
              <p className="text-xs uppercase tracking-[0.2em] text-white/50">App</p>
              <ul className="mt-4 space-y-2 text-sm text-white/75">
                {[
                  { l: "Dashboard", h: "/dashboard" },
                  { l: "Sign in", h: "/auth" },
                ].map(({ l, h }) => (
                  <li key={h}>
                    <Link href={h} className={`rounded transition-colors hover:text-yellow-400 ${FOCUS}`}>
                      {l}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </div>

          <div className="mt-14 flex flex-col gap-2 border-t border-white/10 py-6 text-xs text-white/45 sm:flex-row sm:justify-between">
            <p>© {year} Boardroom</p>
            <p>Built with Next.js, Three.js, Fabric.js &amp; WebRTC</p>
          </div>
        </div>
        <div aria-hidden className="pointer-events-none -mb-[0.22em] select-none overflow-hidden text-center text-[clamp(4rem,17vw,16rem)] font-semibold leading-[0.85] tracking-[-0.05em] text-transparent" style={{ WebkitTextStroke: "1px var(--land-outline)" }}>
          Boardroom
        </div>
      </footer>
    </>
  );
}
