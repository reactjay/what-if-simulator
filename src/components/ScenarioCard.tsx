import type { Scenario, SimResult } from '../lib/engine';
import { KINDS } from '../lib/scenarios';
import { fmtPct } from '../lib/format';

type Props = {
  s: Scenario;
  result?: SimResult;
  selected: boolean;
  onSelect: () => void;
  onChange: (patch: Partial<Scenario>) => void;
  onRemove?: () => void;
};

export function ScenarioCard({ s, result, selected, onSelect, onChange, onRemove }: Props) {
  const spec = KINDS[s.kind];
  return (
    <div className={`scenario ${selected ? 'sel' : ''} ${s.enabled ? '' : 'off'}`} onClick={onSelect} style={{ borderLeftColor: s.color }}>
      <div className="scenario-head">
        <input type="checkbox" checked={s.enabled} onClick={(e) => e.stopPropagation()} onChange={(e) => onChange({ enabled: e.target.checked })} title="Include in comparison" />
        <input className="name" value={s.name} onClick={(e) => e.stopPropagation()} onChange={(e) => onChange({ name: e.target.value })} />
        {result && <span className={result.retPct >= 0 ? 'pos' : 'neg'}>{fmtPct(result.retPct)}</span>}
        {onRemove && (
          <button className="x" onClick={(e) => { e.stopPropagation(); onRemove(); }} title="Remove">
            ×
          </button>
        )}
      </div>
      <div className="q">{spec.question}</div>
      {spec.params.length > 0 && (
        <div className="params" onClick={(e) => e.stopPropagation()}>
          {spec.params.map((p) =>
            p.kind === 'bool' ? (
              <label key={p.key} className="param bool">
                <input type="checkbox" checked={s.params[p.key] === true} onChange={(e) => onChange({ params: { ...s.params, [p.key]: e.target.checked } })} />
                {p.label}
              </label>
            ) : (
              <label key={p.key} className="param">
                <span>{p.label}</span>
                <input
                  type="number"
                  min={p.min}
                  max={p.max}
                  step={p.step}
                  value={Number(s.params[p.key] ?? 0)}
                  onChange={(e) => onChange({ params: { ...s.params, [p.key]: Math.max(p.min, Math.min(p.max, Number(e.target.value))) } })}
                />
                {p.suffix && <em>{p.suffix}</em>}
              </label>
            ),
          )}
        </div>
      )}
      {s.kind === 'timeline' && (
        <div className="q">{s.decisions?.length ? `${s.decisions.length} decision(s) on the timeline` : 'Move the cursor and press Sell / Buy back to add decisions.'}</div>
      )}
    </div>
  );
}
