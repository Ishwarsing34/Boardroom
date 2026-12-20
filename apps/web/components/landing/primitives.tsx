"use client";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import type { ReactNode } from "react";

const EASE = [0.22, 1, 0.36, 1] as const;

/** Fades and lifts children into view once. */
export function Reveal({ children, delay = 0, y = 28, className }: { children: ReactNode; delay?: number; y?: number; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-10% 0px" }}
      transition={{ duration: 0.9, ease: EASE, delay }}
    >
      {children}
    </motion.div>
  );
}

const lineVariants: Variants = {
  hidden: { y: "110%" },
  show: (i: number) => ({ y: "0%", transition: { duration: 1, ease: EASE, delay: 0.08 * i } }),
};

/** Editorial line-mask reveal. Pass one node per line. */
export function MaskLines({ lines, className, lineClassName, animateOnMount = false, delay = 0 }: {
  lines: ReactNode[];
  className?: string;
  lineClassName?: string;
  animateOnMount?: boolean;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  const common = animateOnMount
    ? { initial: "hidden", animate: "show" }
    : { initial: "hidden", whileInView: "show", viewport: { once: true, margin: "-10% 0px" } };
  return (
    <span className={className}>
      {lines.map((line, i) => (
        <span key={i} className="block overflow-hidden pb-[0.08em]">
          <motion.span
            className={`block ${lineClassName ?? ""}`}
            variants={reduce ? { hidden: { opacity: 0 }, show: { opacity: 1 } } : lineVariants}
            custom={i + delay * 10}
            {...common}
          >
            {line}
          </motion.span>
        </span>
      ))}
    </span>
  );
}

/** Infinite horizontal marquee. */
export function Marquee({ children, speed = 30, className }: { children: ReactNode; speed?: number; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <div className={`relative flex overflow-hidden ${className ?? ""}`}>
      {[0, 1].map((k) => (
        <motion.div
          key={k}
          className="flex shrink-0 items-center"
          aria-hidden={k === 1}
          animate={reduce ? undefined : { x: ["0%", "-100%"] }}
          transition={{ duration: speed, ease: "linear", repeat: Infinity }}
        >
          {children}
        </motion.div>
      ))}
    </div>
  );
}
