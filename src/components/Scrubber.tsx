import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { Candle, Decision } from '../lib/engine';
import { fmtDate, fmtPrice } from '../lib/format';

type Props = {
  candles: Candle[];
  cursor: number;
  entry: number;
  decisions: Decision[];
  replay: boolean;
  playing: boolean;
  intraday: boolean;
  onCursor: (i: number) => void;
  onTogglePlay: () => void;
};

/** A range navigator for history: mini price line, entry flag, decision ticks and a draggable playhead. */
export function Scrubber({ candles, cursor, entry, decisions, replay, playing, intraday, onCursor, onTogglePlay }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(800);
  const [hover, setHover] = useState<number | null>(null);
  const dragging = useRef(false);
  const n = candles.length;
  const H = 44;

  useEffect(() => {
    const el = track.current!;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pct = (i: number) => (n > 1 ? (i / (n - 1)) * 100 : 0);
  const idxFromX = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    return Math.max(0, Math.min(n - 1, Math.round(((clientX - r.left) / r.width) * (n - 1))));
  };

  const path = useMemo(() => {
    if (n < 2) return '';
    const closes = candles.map((c) => Math.log(Math.max(c.c, 1e-18)));
    const lo = Math.min(...closes);
    const hi = Math.max(...closes);
    const span = hi - lo || 1;
    const step = Math.max(1, Math.floor(n / w));
    let d = '';
    for (let i = 0; i < n; i += step) d += `${d ? 'L' : 'M'}${((i / (n - 1)) * w).toFixed(1)},${(H - 6 - ((closes[i] - lo) / span) * (H - 12)).toFixed(1)}`;
    return d;
  }, [candles, w, n]);

  const cx = (pct(cursor) / 100) * w;

  return (
    <div className="scrubber">
      <motion.button className={`play ${playing ? 'on' : ''}`} onClick={onTogglePlay} whileTap={{ scale: 0.92 }} aria-label={playing ? 'Pause replay' : 'Replay history'}>
        <AnimatePresence mode="wait" initial={false}>
          {playing ? (
            <motion.svg key="pause" viewBox="0 0 16 16" width="16" height="16" initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }}>
              <rect x="3" y="2" width="3.5" height="12" rx="1" fill="currentColor" />
              <rect x="9.5" y="2" width="3.5" height="12" rx="1" fill="currentColor" />
            </motion.svg>
          ) : (
            <motion.svg key="play" viewBox="0 0 16 16" width="16" height="16" initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }}>
              <path d="M4 2.5 L13.5 8 L4 13.5 Z" fill="currentColor" />
            </motion.svg>
          )}
        </AnimatePresence>
      </motion.button>

      <div
        ref={track}
        className="track"
        role="slider"
        tabIndex={0}
        aria-valuemin={0}
        aria-valuemax={n - 1}
        aria-valuenow={cursor}
        aria-valuetext={n ? fmtDate(candles[cursor].t, intraday) : ''}
        onPointerDown={(e) => {
          dragging.current = true;
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          onCursor(idxFromX(e.clientX));
        }}
        onPointerMove={(e) => {
          const i = idxFromX(e.clientX);
          setHover(i);
          if (dragging.current) onCursor(i);
        }}
        onPointerUp={() => (dragging.current = false)}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') onCursor(Math.min(n - 1, cursor + (e.shiftKey ? 10 : 1)));
          if (e.key === 'ArrowLeft') onCursor(Math.max(0, cursor - (e.shiftKey ? 10 : 1)));
        }}
      >
        <svg width={w} height={H} className="track-svg">
          <defs>
            <clipPath id="played">
              <rect x="0" y="0" width={cx} height={H} />
            </clipPath>
            <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" stroke="var(--rule-on-ink)" strokeWidth="2" />
            </pattern>
          </defs>
          <path d={path} fill="none" stroke="var(--muted-on-ink)" strokeOpacity="0.45" strokeWidth="1.2" />
          <path d={path} fill="none" stroke="var(--ivory)" strokeWidth="1.5" clipPath="url(#played)" />
          {replay && <rect x={cx} y="0" width={Math.max(0, w - cx)} height={H} fill="url(#hatch)" />}
        </svg>

        <div className="flag" style={{ left: `${pct(entry)}%` }} title="Entry">
          <span>ENTRY</span>
        </div>
        <AnimatePresence>
          {decisions.map((d) => (
            <motion.div
              key={d.id}
              className={`tick ${d.action}`}
              style={{ left: `${pct(d.idx)}%` }}
              initial={{ scaleY: 0, opacity: 0 }}
              animate={{ scaleY: 1, opacity: 1 }}
              exit={{ scaleY: 0, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 500, damping: 26 }}
            />
          ))}
        </AnimatePresence>

        <div className="playhead" style={{ left: `${pct(cursor)}%` }}>
          <span className="knob" />
        </div>

        {hover !== null && !dragging.current && (
          <div className="hover-tip" style={{ left: `${pct(hover)}%` }}>
            {fmtDate(candles[hover].t, intraday)} · {fmtPrice(candles[hover].c)}
          </div>
        )}
      </div>

      <div className="readout">
        <span className="label">{replay ? 'Replaying' : 'Cursor'}</span>
        <b>{n ? fmtDate(candles[cursor].t, intraday) : '—'}</b>
        <em>{n ? fmtPrice(candles[cursor].c) : ''}</em>
      </div>
    </div>
  );
}
