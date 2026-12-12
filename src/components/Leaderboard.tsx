import { motion } from 'motion/react';
import type { Scenario, SimResult } from '../lib/engine';
import { fmtPct, fmtSigned, fmtUsd } from '../lib/format';
import { AnimatedNumber } from './AnimatedNumber';
import { Sparkline } from './Sparkline';

export type Row = { s: Scenario; r: SimResult; value: number; ret: number; vsHold: number; mdd: number; trades: number };

export function Leaderboard({ rows, selectedId, onSelect, viewIdx, capital }: { rows: Row[]; selectedId: string; onSelect: (id: string) => void; viewIdx: number; capital: number }) {
  const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.vsHold)));
  return (
    <ol className="board">
      {rows.map((row, i) => {
        const isHold = row.s.id === 'hold';
        const w = (Math.abs(row.vsHold) / maxAbs) * 50;
        return (
          <motion.li
            layout
            key={row.s.id}
            transition={{ layout: { type: 'spring', stiffness: 380, damping: 34 } }}
            className={`board-row ${row.s.id === selectedId ? 'sel' : ''} ${isHold ? 'baseline' : ''}`}
            onClick={() => onSelect(row.s.id)}
            style={{ ['--c' as string]: row.s.color }}
          >
            <span className="rank">{String(i + 1).padStart(2, '0')}</span>
            <span className="who">
              <span className="name">
                <i className="swatch" />
                {row.s.name}
              </span>
              <span className="meta">
                {isHold ? 'baseline · what happened' : `${fmtPct(row.ret)} · DD ${fmtPct(row.mdd, false)} · ${row.trades} fills`}
              </span>
            </span>
            <Sparkline values={row.r.equity.slice(row.r.firstActionIdx, viewIdx + 1)} color={row.s.color} base={capital} width={64} />
            <span className="nums">
              <b>
                <AnimatedNumber value={row.value} format={(v) => fmtUsd(v)} />
              </b>
              <em className={isHold ? 'muted' : row.vsHold > 0.005 ? 'up' : row.vsHold < -0.005 ? 'down' : 'muted'}>
                {isHold ? fmtPct(row.ret) : <AnimatedNumber value={row.vsHold} format={fmtSigned} />}
              </em>
            </span>
            <span className="delta" aria-hidden>
              <span className="axis" />
              {!isHold && (
                <motion.span
                  className={`bar ${row.vsHold >= 0 ? 'up' : 'down'}`}
                  initial={false}
                  animate={{ width: `${w}%`, left: row.vsHold >= 0 ? '50%' : `${50 - w}%` }}
                  transition={{ type: 'spring', stiffness: 200, damping: 30 }}
                />
              )}
            </span>
          </motion.li>
        );
      })}
    </ol>
  );
}
