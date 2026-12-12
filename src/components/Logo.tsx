import { motion } from 'motion/react';

/**
 * The WHAT IF? mark: one timeline that forks at a decision node.
 * The solid middle line is what actually happened, the dashed lines are the paths not taken,
 * and the upper (signal) branch is the better alternate history.
 */
export function LogoMark({ size = 30, animate = true }: { size?: number; animate?: boolean }) {
  const draw = (delay: number) =>
    animate
      ? { initial: { pathLength: 0, opacity: 0 }, animate: { pathLength: 1, opacity: 1 }, transition: { duration: 0.9, delay, ease: [0.22, 1, 0.36, 1] as const } }
      : {};
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden className="logo-mark">
      <rect x="0.5" y="0.5" width="31" height="31" rx="8" fill="var(--ink-2)" stroke="var(--rule-on-ink)" />
      <motion.path d="M4 16.5 H12.5" stroke="var(--ivory)" strokeWidth="2" strokeLinecap="round" {...draw(0)} />
      <motion.path d="M12.5 16.5 H27.5" stroke="var(--ivory)" strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="1.5 2.6" {...draw(0.35)} />
      <motion.path d="M12.5 16.5 C17 16.5 18.5 23.5 27.5 24" stroke="var(--ivory)" strokeOpacity="0.4" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="1.5 2.6" {...draw(0.45)} />
      <motion.path d="M12.5 16.5 C17 16.5 18.5 8.5 26 8" stroke="var(--signal)" strokeWidth="2" strokeLinecap="round" {...draw(0.3)} />
      <motion.circle cx="12.5" cy="16.5" r="2.6" fill="var(--signal)" initial={animate ? { scale: 0 } : false} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 15, delay: 0.25 }} />
      <motion.circle cx="26.5" cy="8" r="1.9" fill="var(--signal)" initial={animate ? { scale: 0 } : false} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 14, delay: 1 }} />
    </svg>
  );
}

export function Logo() {
  return (
    <a className="logo" href="/" aria-label="WHAT IF? home">
      <LogoMark />
      <span className="wordmark">
        <span className="wm-what">WHAT</span>
        <span className="wm-if">if?</span>
      </span>
    </a>
  );
}
