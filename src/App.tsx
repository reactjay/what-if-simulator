import { useEffect, useMemo, useRef, useState } from 'react';
import { Timeline, type EquityLine } from './components/Timeline';
import { WalletPanel } from './components/WalletPanel';
import { ScenarioCard } from './components/ScenarioCard';
import { simulate, perfectExit, periodsPerYear, type Candle, type Scenario, type ScenarioKind, type SimResult, type Timeframe } from './lib/engine';
import { cg, getStatus, loadCandles, poolInfo, search, trendingPools, POPULAR, type Asset, type PoolInfo } from './lib/api';
import { defaultScenarios, makeScenario, KINDS } from './lib/scenarios';
import { fmtDate, fmtPct, fmtPrice, fmtQty, fmtSigned, fmtUsd } from './lib/format';

type Saved = { a: Asset; tf: Timeframe; e?: number; cm: 'usd' | 'tokens'; cap: number; tok: number; fee: number; sc: Scenario[]; rp?: number };

function readHash(): Saved | null {
  try {
    const h = location.hash.slice(1);
    if (!h) return null;
    return JSON.parse(decodeURIComponent(escape(atob(h))));
  } catch {
    return null;
  }
}
function writeHash(s: Saved) {
  history.replaceState(null, '', '#' + btoa(unescape(encodeURIComponent(JSON.stringify(s)))));
}

const LP_FEE_TIER = 0.0025; // standard Raydium/Orca CPMM-style fee tier used for the APR estimate

export default function App() {
  const saved = useMemo(readHash, []);
  const [asset, setAsset] = useState<Asset>(saved?.a ?? POPULAR[0]);
  const [tf, setTf] = useState<Timeframe>(saved?.tf ?? 'day');
  const [candles, setCandles] = useState<Candle[]>([]);
  const [intrabar, setIntrabar] = useState(false);
  const [pool, setPool] = useState<PoolInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entryIdx, setEntryIdx] = useState(0);
  const [cursorIdx, setCursorIdx] = useState(0);
  const [replay, setReplay] = useState(false);
  const [logScale, setLogScale] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [capMode, setCapMode] = useState<'usd' | 'tokens'>(saved?.cm ?? 'usd');
  const [capital, setCapital] = useState(saved?.cap ?? 1000);
  const [tokens, setTokens] = useState(saved?.tok ?? 10);
  const [feePct, setFeePct] = useState(saved?.fee ?? 0.3);
  const [scenarios, setScenarios] = useState<Scenario[]>(saved?.sc ?? defaultScenarios());
  const [selectedId, setSelectedId] = useState<string>('timeline');
  const [decisionPct, setDecisionPct] = useState(50);
  const [source, setSource] = useState('…');
  const [walletLabel, setWalletLabel] = useState<string | null>(null);
  const pendingEntryT = useRef<number | undefined>(saved?.e);
  const pendingReplayT = useRef<number | undefined>(saved?.rp);

  useEffect(() => {
    getStatus().then((s) => setSource(s.source));
  }, []);

  // load market data
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPlaying(false);
    (async () => {
      try {
        const { candles, intrabar } = await loadCandles(asset, tf);
        if (cancelled) return;
        if (candles.length < 5) throw new Error('Not enough history for this asset/timeframe yet. Try a shorter timeframe.');
        setCandles(candles);
        setIntrabar(intrabar);
        const lo = Math.min(...candles.map((c) => c.c));
        const hi = Math.max(...candles.map((c) => c.c));
        setLogScale(lo > 0 && hi / lo > 8);
        const want = pendingEntryT.current;
        pendingEntryT.current = undefined;
        let e = Math.floor(candles.length * 0.5);
        if (want) {
          const found = candles.findIndex((c) => c.t >= want);
          if (found >= 0) e = found;
        }
        setEntryIdx(e);
        const idxAt = (t: number) => {
          const i = candles.findIndex((c) => c.t >= t);
          return i < 0 ? candles.length - 1 : i;
        };
        const rp = pendingReplayT.current;
        pendingReplayT.current = undefined;
        if (rp) {
          setReplay(true);
          setCursorIdx(idxAt(rp));
        } else setCursorIdx(candles.length - 1);
        // re-anchor timeline decisions to this series by timestamp
        setScenarios((ss) =>
          ss.map((s) => (s.decisions?.length ? { ...s, decisions: s.decisions.filter((d) => d.t !== undefined).map((d) => ({ ...d, idx: idxAt(d.t!) })) } : s)),
        );
        if (asset.kind === 'pool') {
          const info = await poolInfo(asset.address).catch(() => null);
          if (cancelled) return;
          setPool(info);
          if (info && info.reserveUsd > 0) {
            const apr = Math.min(500, Math.round(((info.volume24h * LP_FEE_TIER) / info.reserveUsd) * 365 * 100));
            setScenarios((ss) => ss.map((s) => (s.kind === 'lp' ? { ...s, params: { ...s.params, feeApr: apr } } : s)));
          }
        } else setPool(null);
      } catch (e) {
        if (!cancelled) {
          setError((e as Error).message);
          setCandles([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [asset, tf]);

  // persist to URL (shareable)
  useEffect(() => {
    if (!candles.length) return;
    const t = setTimeout(() => writeHash({ a: asset, tf, e: candles[entryIdx]?.t, cm: capMode, cap: capital, tok: tokens, fee: feePct, sc: scenarios, rp: replay ? candles[cursorIdx]?.t : undefined }), 300);
    return () => clearTimeout(t);
  }, [asset, tf, entryIdx, capMode, capital, tokens, feePct, scenarios, candles, replay, cursorIdx]);

  // replay playback
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setCursorIdx((c) => {
        if (c >= candles.length - 1) {
          setPlaying(false);
          return c;
        }
        return c + 1;
      });
    }, 140);
    return () => clearInterval(id);
  }, [playing, candles.length]);

  const n = candles.length;
  const entryPrice = candles[entryIdx]?.c ?? 0;
  const capitalUsd = capMode === 'usd' ? capital : tokens * entryPrice;
  const viewIdx = replay ? cursorIdx : n - 1;
  const timelineScenario = scenarios.find((s) => s.kind === 'timeline');

  const results = useMemo(() => {
    const map = new Map<string, SimResult>();
    if (n < 2 || !(capitalUsd > 0)) return map;
    const inp = { candles, entryIdx, capitalUsd, feePct, periodsPerYear: periodsPerYear(tf), intrabar };
    for (const s of scenarios) if (s.enabled) map.set(s.id, simulate(s, inp));
    return map;
  }, [candles, entryIdx, capitalUsd, feePct, tf, intrabar, scenarios, n]);

  const hold = results.get('hold') ?? [...results.values()][0];

  const rows = useMemo(() => {
    return scenarios
      .filter((s) => s.enabled && results.has(s.id))
      .map((s) => {
        const r = results.get(s.id)!;
        const value = r.equity[viewIdx];
        let peak = -Infinity;
        let mdd = 0;
        for (let i = r.firstActionIdx; i <= viewIdx; i++) {
          peak = Math.max(peak, r.equity[i]);
          mdd = Math.min(mdd, r.equity[i] / peak - 1);
        }
        return {
          s,
          r,
          value,
          ret: (value / capitalUsd - 1) * 100,
          vsHold: hold ? value - hold.equity[viewIdx] : 0,
          mdd: mdd * 100,
          trades: r.trades.filter((t) => t.idx <= viewIdx).length,
        };
      })
      .sort((a, b) => b.value - a.value);
  }, [scenarios, results, viewIdx, capitalUsd, hold]);

  const lines: EquityLine[] = useMemo(
    () => scenarios.filter((s) => s.enabled && results.has(s.id)).map((s) => ({ id: s.id, name: s.name, color: s.color, equity: results.get(s.id)!.equity, emphasize: s.id === selectedId })),
    [scenarios, results, selectedId],
  );

  const selected = scenarios.find((s) => s.id === selectedId);
  const selectedResult = results.get(selectedId);
  const best = rows.find((r) => r.s.id !== 'hold');
  const oracle = n > 1 && entryIdx < n ? perfectExit(candles.slice(0, viewIdx + 1), Math.min(entryIdx, viewIdx)) : null;
  const intraday = tf !== 'day';

  function updateScenario(id: string, patch: Partial<Scenario>) {
    setScenarios((ss) => ss.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }
  function addDecision(action: 'buy' | 'sell') {
    if (!timelineScenario) return;
    const decisions = [...(timelineScenario.decisions ?? []), { id: Math.random().toString(36).slice(2), idx: cursorIdx, t: candles[cursorIdx].t, action, pct: decisionPct }];
    updateScenario(timelineScenario.id, { decisions, enabled: true });
    setSelectedId(timelineScenario.id);
  }
  function addScenario(kind: ScenarioKind) {
    const s = makeScenario(kind, scenarios.length);
    setScenarios((ss) => [...ss, s]);
    setSelectedId(s.id);
  }
  function startReplay() {
    setReplay(true);
    setCursorIdx(entryIdx);
    setPlaying(true);
  }
  function pickAsset(a: Asset, opts?: { tokens?: number; label?: string }) {
    if (opts?.tokens !== undefined) {
      setCapMode('tokens');
      setTokens(opts.tokens);
      setWalletLabel(opts.label ?? null);
    } else setWalletLabel(null);
    setScenarios((ss) => ss.map((s) => (s.kind === 'timeline' ? { ...s, decisions: [] } : s)));
    setAsset(a);
  }

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="logo">WHAT IF?</span>
          <span className="tag">alternative-history simulator for crypto traders</span>
        </div>
        <div className="top-right">
          <span className={`source src-${source}`} title="Where market data is coming from">
            {source === 'coingecko-pro' ? 'CoinGecko Pro API' : source === 'coingecko-demo' ? 'CoinGecko Demo API' : source === 'keyless' ? 'CoinGecko public (no key)' : source}
          </span>
          <button className="ghost" onClick={() => navigator.clipboard.writeText(location.href)} title="Copy a link to this exact simulation">
            Share sim
          </button>
        </div>
      </header>

      <AssetBar asset={asset} onPick={(a) => pickAsset(a)} />

      <WalletPanel onSimulate={(a, amount, label) => pickAsset(a, { tokens: amount, label })} />

      <main className="grid">
        <section className="card timeline-card">
          <div className="card-head">
            <div>
              <h2>
                {asset.image && <img src={asset.image} alt="" className="asset-icon" />}
                {asset.kind === 'pool' ? asset.poolName ?? asset.name : `${asset.name} (${asset.symbol.toUpperCase()})`}
                <span className="kind-pill">{asset.kind === 'pool' ? 'Solana DEX pool' : 'Coin'}</span>
              </h2>
              <div className="sub">
                {pool && (
                  <>
                    Liquidity {fmtUsd(pool.reserveUsd, true)} · 24h vol {fmtUsd(pool.volume24h, true)}
                    {pool.dex ? ` · ${pool.dex}` : ''} ·{' '}
                  </>
                )}
                {n > 0 && `${n} candles · ${fmtDate(candles[0].t, intraday)} → ${fmtDate(candles[n - 1].t, intraday)}`}
              </div>
            </div>
            <div className="tf">
              <button className={logScale ? 'on' : ''} onClick={() => setLogScale(!logScale)} title="Logarithmic price scale">LOG</button>
              {(['day', '4h', 'hour'] as Timeframe[]).map((t) => (
                <button key={t} className={t === tf ? 'on' : ''} onClick={() => setTf(t)}>
                  {t === 'day' ? '1D' : t === '4h' ? '4H' : '1H'}
                </button>
              ))}
            </div>
          </div>

          {error && <div className="error">⚠ {error}</div>}
          {loading && <div className="loading">Reconstructing market history…</div>}

          {n > 0 && (
            <>
              <Timeline
                candles={candles}
                intrabar={intrabar}
                lines={lines}
                cursorIdx={cursorIdx}
                entryIdx={entryIdx}
                replay={replay}
                decisions={timelineScenario?.enabled ? timelineScenario.decisions ?? [] : []}
                trades={selectedResult?.trades ?? []}
                tradesColor={selected?.color ?? '#fff'}
                log={logScale}
                onCursor={(i) => {
                  setPlaying(false);
                  setCursorIdx(i);
                }}
              />

              <div className="scrubber">
                <button className="play" onClick={() => (playing ? setPlaying(false) : replay ? setPlaying(true) : startReplay())} title="Replay history candle by candle">
                  {playing ? '❚❚' : '▶'}
                </button>
                <input
                  type="range"
                  min={0}
                  max={n - 1}
                  value={cursorIdx}
                  onChange={(e) => {
                    setPlaying(false);
                    setCursorIdx(Number(e.target.value));
                  }}
                />
                <div className="cursor-readout">
                  <b>{fmtDate(candles[cursorIdx].t, intraday)}</b>
                  <span>{fmtPrice(candles[cursorIdx].c)}</span>
                </div>
              </div>

              <div className="decision-bar">
                <label className="toggle" title="Hide everything after the cursor and make decisions blind, like you did in real life">
                  <input type="checkbox" checked={replay} onChange={(e) => { setReplay(e.target.checked); setPlaying(false); }} />
                  Hide the future
                </label>
                <span className="sep" />
                <button onClick={() => setEntryIdx(cursorIdx)}>⚑ Set entry here</button>
                <span className="sep" />
                <span className="muted">At cursor:</span>
                <input className="pct" type="number" min={1} max={100} value={decisionPct} onChange={(e) => setDecisionPct(Math.max(1, Math.min(100, Number(e.target.value))))} />
                <span className="muted">%</span>
                <button className="sell" onClick={() => addDecision('sell')}>Sell</button>
                <button className="buy" onClick={() => addDecision('buy')}>Buy back</button>
                {(timelineScenario?.decisions?.length ?? 0) > 0 && (
                  <div className="chips">
                    {[...(timelineScenario!.decisions ?? [])]
                      .sort((a, b) => a.idx - b.idx)
                      .map((d) => (
                        <span key={d.id} className={`chip ${d.action}`} onClick={() => setCursorIdx(d.idx)}>
                          {d.action === 'buy' ? 'Buy' : 'Sell'} {d.pct}% · {fmtDate(candles[d.idx]?.t ?? 0, intraday)}
                          <button
                            onClick={(ev) => {
                              ev.stopPropagation();
                              updateScenario(timelineScenario!.id, { decisions: timelineScenario!.decisions!.filter((x) => x.id !== d.id) });
                            }}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                  </div>
                )}
              </div>
            </>
          )}
        </section>

        <aside className="card setup">
          <h3>Position</h3>
          {walletLabel && <div className="wallet-note">From your wallet: {walletLabel}</div>}
          <div className="seg">
            <button className={capMode === 'usd' ? 'on' : ''} onClick={() => setCapMode('usd')}>USD</button>
            <button className={capMode === 'tokens' ? 'on' : ''} onClick={() => setCapMode('tokens')}>Tokens</button>
          </div>
          {capMode === 'usd' ? (
            <label className="field">
              Capital (USD)
              <input type="number" min={1} value={capital} onChange={(e) => setCapital(Math.max(1, Number(e.target.value)))} />
            </label>
          ) : (
            <label className="field">
              Amount ({asset.symbol.toUpperCase()})
              <input type="number" min={0} value={tokens} onChange={(e) => setTokens(Math.max(0, Number(e.target.value)))} />
            </label>
          )}
          <div className="kv">
            <span>Entry</span>
            <b>{n ? fmtDate(candles[entryIdx].t, intraday) : '—'}</b>
          </div>
          <div className="kv">
            <span>Entry price</span>
            <b>{fmtPrice(entryPrice)}</b>
          </div>
          <div className="kv">
            <span>Position value</span>
            <b>{fmtUsd(capitalUsd)}</b>
          </div>
          <label className="field">
            Fee + slippage per trade (%)
            <input type="number" min={0} max={10} step={0.05} value={feePct} onChange={(e) => setFeePct(Math.max(0, Number(e.target.value)))} />
          </label>
          <p className="hint">
            Drag the slider or click a chart to move through history. <b>Set entry</b> marks when you bought. Add Sell / Buy-back decisions to build <i>My timeline</i>. Turn on <b>Hide the future</b> and press ▶ to replay blind.
          </p>
        </aside>

        <section className="card results">
          <div className="card-head">
            <h3>{replay ? `Outcome as of ${n ? fmtDate(candles[viewIdx].t, intraday) : ''}` : 'Outcome today'}</h3>
            {hold && best && (
              <div className="insight">
                {best.vsHold > 0 ? (
                  <>
                    <b style={{ color: best.s.color }}>{best.s.name}</b> beats holding by <b className="pos">{fmtSigned(best.vsHold)}</b>.
                  </>
                ) : (
                  <>Holding beat every alternative here.</>
                )}{' '}
                {oracle && oracle.multiple > 1.0001 && (
                  <span className="muted">
                    Perfect hindsight: sell on {fmtDate(candles[oracle.idx].t, intraday)} at {fmtPrice(oracle.price)} ({oracle.multiple.toFixed(2)}×).
                  </span>
                )}
              </div>
            )}
          </div>
          <table>
            <thead>
              <tr>
                <th>Scenario</th>
                <th>Value</th>
                <th>Return</th>
                <th>vs Hold</th>
                <th>Max DD</th>
                <th>Trades</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={row.s.id} className={row.s.id === selectedId ? 'sel' : ''} onClick={() => setSelectedId(row.s.id)}>
                  <td>
                    <span className="dot" style={{ background: row.s.color }} />
                    {i === 0 && <span className="crown">★</span>}
                    {row.s.name}
                  </td>
                  <td>{fmtUsd(row.value)}</td>
                  <td className={row.ret >= 0 ? 'pos' : 'neg'}>{fmtPct(row.ret)}</td>
                  <td className={row.vsHold > 0.005 ? 'pos' : row.vsHold < -0.005 ? 'neg' : 'muted'}>{row.s.id === 'hold' ? '—' : fmtSigned(row.vsHold)}</td>
                  <td className="neg">{fmtPct(row.mdd, false)}</td>
                  <td>{row.trades}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {selected && selectedResult && (
            <div className="log">
              <h4>
                <span className="dot" style={{ background: selected.color }} /> {selected.name} — trade log
              </h4>
              {selectedResult.lp && (
                <div className="lp-stats">
                  Fees earned {fmtUsd(selectedResult.lp.feesEarned)} · Impermanent loss {fmtPct(selectedResult.lp.impermanentLossPct)} vs 50/50 hold
                  {pool ? ` · fee APR estimated from pool 24h volume / liquidity at ${LP_FEE_TIER * 100}% fee tier` : ''}
                </div>
              )}
              <ul>
                {selectedResult.trades.map((t, i) => (
                  <li key={i} className={t.idx > viewIdx ? 'future' : ''} onClick={() => setCursorIdx(t.idx)}>
                    <span className="when">{fmtDate(candles[t.idx].t, intraday)}</span>
                    <span className={`side ${t.side}`}>{t.side.toUpperCase()}</span>
                    <span>
                      {fmtQty(t.qty)} @ {fmtPrice(t.price)}
                    </span>
                    <span className="muted">{t.reason}</span>
                  </li>
                ))}
                {!selectedResult.trades.length && <li className="muted">No trades — add decisions on the timeline.</li>}
              </ul>
            </div>
          )}
        </section>

        <section className="card scenarios">
          <div className="card-head">
            <h3>Alternate histories</h3>
            <select value="" onChange={(e) => e.target.value && addScenario(e.target.value as ScenarioKind)}>
              <option value="">+ Add scenario</option>
              {(Object.keys(KINDS) as ScenarioKind[])
                .filter((k) => k !== 'timeline' && k !== 'hold')
                .map((k) => (
                  <option key={k} value={k}>
                    {KINDS[k].question}
                  </option>
                ))}
            </select>
          </div>
          <div className="scenario-list">
            {scenarios.map((s) => (
              <ScenarioCard
                key={s.id}
                s={s}
                result={results.get(s.id)}
                selected={s.id === selectedId}
                onSelect={() => setSelectedId(s.id)}
                onChange={(patch) => updateScenario(s.id, patch)}
                onRemove={s.id === 'hold' || s.kind === 'timeline' ? undefined : () => setScenarios((ss) => ss.filter((x) => x.id !== s.id))}
              />
            ))}
          </div>
        </section>
      </main>

      <footer>
        <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className="cg-attr">
          <img src="https://static.coingecko.com/s/coingecko-logo-8903d34ce19ca4be1c81f0db30e924154750d208683fad7ae6f2ce06c76d0a56.png" alt="CoinGecko" />
          Data provided by CoinGecko
        </a>
        <span className="muted">
          Simulations use historical CoinGecko prices &amp; volume with no look-ahead. Coin series are evaluated on candle closes; DEX pool series use intrabar high/low for stops. Not financial advice.
        </span>
      </footer>
    </div>
  );
}

function AssetBar({ asset, onPick }: { asset: Asset; onPick: (a: Asset) => void }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Asset[] | null>(null);
  const [trending, setTrending] = useState<Asset[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    trendingPools().then(setTrending).catch(() => setTrending([]));
  }, []);

  useEffect(() => {
    if (q.trim().length < 2) {
      setResults(null);
      return;
    }
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        // A pasted Solana address: treat as pool address, or resolve token -> top pool
        if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q.trim())) {
          const addr = q.trim();
          const tok = await cg(`/onchain/networks/solana/tokens/multi/${addr}`, { include: 'top_pools' }).catch(() => null);
          const t0 = tok?.data?.[0];
          if (t0) {
            const a = t0.attributes;
            const top = t0.relationships?.top_pools?.data?.[0]?.id?.replace(/^solana_/, '');
            const out: Asset[] = [];
            if (a.coingecko_coin_id) out.push({ kind: 'coin', id: a.coingecko_coin_id, symbol: a.symbol, name: a.name, image: a.image_url });
            if (top) out.push({ kind: 'pool', address: top, symbol: a.symbol, name: `${a.symbol} top pool`, poolName: `${a.symbol} · top Solana pool`, image: a.image_url });
            setResults(out);
          } else setResults([{ kind: 'pool', address: addr, symbol: '?', name: 'Pool ' + addr.slice(0, 6) + '…', poolName: 'Pool ' + addr.slice(0, 6) + '…' }]);
        } else setResults(await search(q.trim()));
      } catch {
        setResults([]);
      } finally {
        setBusy(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const isActive = (a: Asset) => (a.kind === 'coin' && asset.kind === 'coin' && a.id === asset.id) || (a.kind === 'pool' && asset.kind === 'pool' && a.address === asset.address);
  const chip = (a: Asset, key: string) => (
    <button key={key} className={`asset-chip ${isActive(a) ? 'on' : ''}`} onClick={() => { onPick(a); setQ(''); }}>
      {a.image && <img src={a.image} alt="" />}
      {a.kind === 'pool' ? a.poolName ?? a.name : a.symbol.toUpperCase()}
      {a.kind === 'pool' && <i>pool</i>}
    </button>
  );

  return (
    <div className="asset-bar">
      <div className="search">
        <input placeholder="Search a coin, Solana pool, or paste a token / pool address…" value={q} onChange={(e) => setQ(e.target.value)} />
        {busy && <span className="spin" />}
        {results && (
          <div className="dropdown">
            {results.length === 0 && <div className="muted pad">No matches</div>}
            {results.map((a, i) => (
              <button key={i} onClick={() => { onPick(a); setQ(''); }}>
                {a.image && <img src={a.image} alt="" />}
                <b>{a.kind === 'pool' ? a.poolName ?? a.name : a.symbol.toUpperCase()}</b>
                <span className="muted">{a.kind === 'pool' ? 'Solana DEX pool' : a.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="chips-row">
        <span className="muted label">Popular</span>
        {POPULAR.map((a) => chip(a, a.kind === 'coin' ? a.id : a.address))}
        {trending.length > 0 && <span className="muted label">Trending on Solana</span>}
        {trending.slice(0, 5).map((a, i) => chip(a, 't' + i))}
      </div>
    </div>
  );
}
