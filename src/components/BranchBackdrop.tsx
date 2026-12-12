import { motion } from 'motion/react';

/** Hero backdrop: a timeline that forks into alternate histories. Pure decoration. */
export function BranchBackdrop() {
  const ease = [0.22, 1, 0.36, 1] as const;
  const branches = [
    { d: 'M0 22 H690 C820 22 860 10 1000 8 S1300 6 1440 6', signal: true },
    { d: 'M690 22 C820 22 880 96 1040 104 S1320 110 1440 112' },
    { d: 'M690 22 C800 22 860 170 1020 190 S1300 200 1440 204' },
    { d: 'M690 22 C780 22 830 250 990 280 S1300 296 1440 300' },
  ];
  return (
    <>
    <svg className="backdrop" viewBox="0 0 1440 320" preserveAspectRatio="none" aria-hidden>
      {[110, 200, 290].map((y) => (
        <line key={y} x1="0" x2="1440" y1={y} y2={y} stroke="var(--rule-faint)" />
      ))}
      {branches.map((b, i) => (
        <motion.path
          key={i}
          d={b.d}
          fill="none"
          stroke={b.signal ? 'var(--signal)' : 'var(--ivory)'}
          strokeOpacity={b.signal ? 0.75 : 0.16}
          strokeWidth={b.signal ? 1.4 : 1}
          strokeDasharray={b.signal ? undefined : '2 6'}
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 2.2, delay: 0.2 + i * 0.12, ease }}
        />
      ))}
      <path d="M0 22 H690 C820 22 860 10 1000 8 S1300 6 1440 6" fill="none" stroke="var(--signal)" strokeWidth="2" className="flow-dash" />
    </svg>
      <span className="fork-node" aria-hidden>
        <motion.i initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.4, type: 'spring', stiffness: 300, damping: 14 }} />
        <b />
      </span>
    </>
  );
}
