import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { Scenario, ScenarioKind, SimResult } from '../lib/engine';
import { KINDS } from '../lib/scenarios';
import { fmtPct } from '../lib/format';

type Props = {
  s: Scenario;
  index: number;
  result?: SimResult;
  selected: boolean;
  onSelect: () => void;
  onChange: (patch: Partial<Scenario>) => void;
  onRemove?: () => void;
};

function Stepper({ value, min, max, step, onChange }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  return (
    <span className="stepper">
      <button onClick={() => onChange(clamp(value - step))} aria-label="Decrease">−</button>
      <input type="number" value={value} min={min} max={max} step={step} onChange={(e) => onChange(clamp(Number(e.target.value)))} />
      <button onClick={() => onChange(clamp(value + step))} aria-label="Increase">+</button>
    </span>
  );
}

export function ScenarioCard({ s, result, selected, onSelect, onChange, onRemove }: Props) {
  const spec = KINDS[s.kind];
  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 320, damping: 30 }}
      className={`sc ${selected ? 'sel' : ''} ${s.enabled ? '' : 'off'}`}
      onClick={onSelect}
      style={{ ['--c' as string]: s.color }}
    >
      <header>
        <i className="swatch" />
        <button
          className={`switch ${s.enabled ? 'on' : ''}`}
          role="switch"
          aria-checked={s.enabled}
          aria-label="Include in comparison"
          onClick={(e) => {
            e.stopPropagation();
            onChange({ enabled: !s.enabled });
          }}
        >
          <motion.span layout transition={{ type: 'spring', stiffness: 600, damping: 32 }} />
        </button>
        {onRemove && (
          <button className="sc-x" aria-label="Remove scenario" onClick={(e) => { e.stopPropagation(); onRemove(); }}>
            ×
          </button>
        )}
      </header>
      <p className="sc-q">{spec.question}</p>
      {selected ? (
        <input className="sc-name" value={s.name} onClick={(e) => e.stopPropagation()} onChange={(e) => onChange({ name: e.target.value })} aria-label="Scenario name" />
      ) : (
        <span className="sc-name">{s.name}</span>
      )}
      {selected && spec.params.length > 0 && (
        <div className="sc-params" onClick={(e) => e.stopPropagation()}>
          {spec.params.map((p) =>
            p.kind === 'bool' ? (
              <label key={p.key} className="sc-param check">
                <input type="checkbox" checked={s.params[p.key] === true} onChange={(e) => onChange({ params: { ...s.params, [p.key]: e.target.checked } })} />
                <span>{p.label}</span>
              </label>
            ) : (
              <label key={p.key} className="sc-param">
                <span>{p.label}</span>
                <Stepper value={Number(s.params[p.key] ?? 0)} min={p.min} max={p.max} step={p.step} onChange={(v) => onChange({ params: { ...s.params, [p.key]: v } })} />
                {p.suffix && <em>{p.suffix}</em>}
              </label>
            ),
          )}
        </div>
      )}
      {s.kind === 'timeline' && <div className="sc-note">{s.decisions?.length ? `${s.decisions.length} decision${s.decisions.length > 1 ? 's' : ''} placed on the timeline` : 'Scrub the timeline and press Sell or Buy back.'}</div>}
      <footer>
        {result && s.enabled ? <span className={result.retPct >= 0 ? 'up' : 'down'}>{fmtPct(result.retPct)}</span> : <span className="muted">off</span>}
      </footer>
    </motion.article>
  );
}

export function AddScenario({ onAdd }: { onAdd: (k: ScenarioKind) => void }) {
  const [open, setOpen] = useState(false);
  const kinds = (Object.keys(KINDS) as ScenarioKind[]).filter((k) => k !== 'timeline' && k !== 'hold');
  return (
    <div className="sc add" onMouseLeave={() => setOpen(false)}>
      <AnimatePresence mode="wait" initial={false}>
        {!open ? (
          <motion.button key="cta" className="add-cta" onClick={() => setOpen(true)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <span className="plus">+</span>
            <span>
              Ask another <em>what if</em>
            </span>
          </motion.button>
        ) : (
          <motion.ul key="menu" className="add-menu" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {kinds.map((k, i) => (
              <motion.li key={k} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.03 }}>
                <button
                  onClick={() => {
                    onAdd(k);
                    setOpen(false);
                  }}
                >
                  {KINDS[k].question}
                </button>
              </motion.li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
