import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Timeline, type EquityLine } from './components/Timeline';
import { ScenarioCard, AddScenario } from './components/ScenarioCard';
import { Logo } from './components/Logo';
import { BranchBackdrop } from './components/BranchBackdrop';
import { Scrubber } from './components/Scrubber';
import { Leaderboard } from './components/Leaderboard';
import { AssetSwitcher } from './components/AssetSwitcher';
import { AnimatedNumber } from './components/AnimatedNumber';
import { simulate, perfectExit, periodsPerYear, type Candle, type Scenario, type ScenarioKind, type SimResult, type Timeframe } from './lib/engine';
import { getStatus, loadCandles, poolInfo, POPULAR, type Asset, type Holding, type PoolInfo } from './lib/api';
import { defaultScenarios, makeScenario, themeColor } from './lib/scenarios';
import { fmtDate, fmtPct, fmtPrice, fmtQty, fmtSigned, fmtUsd } from './lib/format';
import { useWallet } from './lib/useWallet';

/** Turns a scenario into the second half of "What if you'd …?" */
function phrase(s: Scenario, tf: Timeframe): string {
  const p = s.params as Record<string, number | boolean>;
  const unit = (k: number) => {
    const hours = tf === 'day' ? k * 24 : tf === '4h' ? k * 4 : k;
    return hours % 24 === 0 ? `${hours / 24} day${hours === 24 ? '' : 's'}` : `${hours} hour${hours === 1 ? '' : 's'}`;
  };
  switch (s.kind) {
    case 'hold': return 'just held';
    case 'partialSell': return `sold ${p.pct}% ${Number(p.afterPeriods) ? `${unit(Number(p.afterPeriods))} in` : 'at entry'}`;
    case 'shiftEntry': return `bought ${unit(Math.abs(Number(p.periods)))} ${Number(p.periods) < 0 ? 'earlier' : 'later'}`;
    case 'stopLoss': return p.trailing ? `used a ${p.pct}% trailing stop` : `set a ${p.pct}% stop-loss`;
    case 'takeProfit': return `taken profit at +${p.pct}%`;
    case 'volumeExit': return 'sold when volume faded';
    case 'lp': return 'provided liquidity instead';
    case 'dca': return `averaged in over ${p.buys} buys`;
    case 'timeline': return 'followed your own timeline';
  }
}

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
  const [showOff, setShowOff] = useState(false);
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
  const wallet = useWallet();
  const [palette, setPalette] = useState<{ open: boolean; tab: 'markets' | 'wallet' }>({ open: false, tab: 'markets' });
  const [toast, setToast] = useState<string | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => (localStorage.getItem('whatif-theme') as 'dark' | 'light') || 'dark');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('whatif-theme', theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#e6dece' : '#0d0c0a');
  }, [theme]);
  const closePalette = useCallback(() => setPalette((p) => ({ ...p, open: false })), []);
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
  // display copy with theme-adjusted colors (state keeps the canonical palette)
  const shown = useMemo(() => scenarios.map((s) => ({ ...s, color: themeColor(s.color, theme) })), [scenarios, theme]);

  const rows = useMemo(() => {
    return shown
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
  }, [shown, results, viewIdx, capitalUsd, hold]);

  const lines: EquityLine[] = useMemo(
    () => shown.filter((s) => s.enabled && results.has(s.id)).map((s) => ({ id: s.id, name: s.name, color: s.color, equity: results.get(s.id)!.equity, emphasize: s.id === selectedId })),
    [shown, results, selectedId],
  );

  const selected = shown.find((s) => s.id === selectedId);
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

  function pickHolding(a: Asset, h: Holding) {
    pickAsset(a, { tokens: h.amount >= 1000 ? Math.round(h.amount) : +h.amount.toPrecision(6), label: `${fmtQty(h.amount)} ${h.symbol ?? ''}`.trim() });
  }
  function togglePlay() {
    if (playing) setPlaying(false);
    else if (replay && cursorIdx < n - 1) setPlaying(true);
    else startReplay();
  }
  function share() {
    navigator.clipboard?.writeText(location.href).catch(() => {});
    setToast('Link copied. Anyone can open this exact counterfactual.');
  }

  // keyboard: ⌘K palette, space play/pause
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName ?? '');
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette({ open: true, tab: 'markets' });
      } else if (e.key === ' ' && !typing && !palette.open && n > 0) {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // wallet passed via ?wallet= opens straight onto the holdings
  useEffect(() => {
    if (new URLSearchParams(location.search).get('wallet')) setPalette({ open: true, tab: 'wallet' });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const lastPrice = n ? candles[viewIdx].c : 0;
  const sinceEntry = entryPrice ? (lastPrice / entryPrice - 1) * 100 : 0;
  const holdRow = rows.find((r) => r.s.id === 'hold');
  const winner = best && best.vsHold > 0.005 ? best : null;
  const assetTitle = asset.kind === 'pool' ? asset.poolName ?? asset.name : asset.name;
  const decisions = timelineScenario?.enabled ? timelineScenario.decisions ?? [] : [];
  const ease = [0.22, 1, 0.36, 1] as const;
  const rise = (d: number) => ({ initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.7, delay: d, ease } });

  return (
    <MotionConfig reducedMotion="user">
      <div className="app">
        <div className="grain" aria-hidden />

        <motion.header className="nav" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease }}>
          <Logo />
          <nav className="nav-mid">
            <a href="#method">How it works</a>
            <a href="https://github.com/reactjay/what-if-simulator" target="_blank" rel="noreferrer">
              Source
            </a>
          </nav>
          <div className="nav-right">
            <span className={`src src-${source}`} title="Where market data comes from">
              <span className="live-dot" />
              {source === 'coingecko-pro' ? 'CoinGecko Pro' : source === 'coingecko-demo' ? 'CoinGecko Demo' : source === 'keyless' ? 'CoinGecko Public' : 'Connecting'}
            </span>
            <button className="btn ghost" onClick={share}>
              Share sim
            </button>
            <motion.button className="theme-btn" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} whileTap={{ scale: 0.9 }} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} title="Toggle light / dark">
              <AnimatePresence mode="wait" initial={false}>
                {theme === 'dark' ? (
                  <motion.svg key="moon" width="16" height="16" viewBox="0 0 16 16" initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }} transition={{ duration: 0.25 }}>
                    <path d="M13.5 9.5 A5.5 5.5 0 1 1 6.5 2.5 A4.5 4.5 0 0 0 13.5 9.5 Z" fill="currentColor" />
                  </motion.svg>
                ) : (
                  <motion.svg key="sun" width="16" height="16" viewBox="0 0 16 16" initial={{ rotate: 90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: -90, opacity: 0 }} transition={{ duration: 0.25 }}>
                    <circle cx="8" cy="8" r="3" fill="currentColor" />
                    {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
                      <line key={a} x1="8" y1="1.2" x2="8" y2="2.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" transform={`rotate(${a} 8 8)`} />
                    ))}
                  </motion.svg>
                )}
              </AnimatePresence>
            </motion.button>
            <motion.button className={`btn ${wallet.address ? 'wallet-on' : 'primary'}`} whileTap={{ scale: 0.97 }} onClick={() => setPalette({ open: true, tab: 'wallet' })}>
              {wallet.address ? (
                <>
                  <span className="sol-dot" />
                  {wallet.address.slice(0, 4)}…{wallet.address.slice(-4)}
                </>
              ) : (
                <>Connect wallet</>
              )}
            </motion.button>
          </div>
        </motion.header>

        <section className="hero">
          <BranchBackdrop />
          <div className="hero-left">
            <motion.div className="eyebrow" {...rise(0.1)}>
              Asset
            </motion.div>
            <motion.button className="asset-btn" onClick={() => setPalette({ open: true, tab: 'markets' })} {...rise(0.18)} whileHover={{ x: 4 }}>
              {asset.image && <img src={asset.image} alt="" />}
              <span className="asset-name">{assetTitle}</span>
              <span className="asset-switch">
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
                  <path d="M3.5 5.5 L7 2 L10.5 5.5 M3.5 8.5 L7 12 L10.5 8.5" stroke="currentColor" fill="none" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <kbd>⌘K</kbd>
              </span>
            </motion.button>
            <motion.div className="asset-meta" {...rise(0.26)}>
              <span>
                <label>{replay ? 'Price at cursor' : 'Price'}</label>
                <b>{n ? fmtPrice(lastPrice) : '—'}</b>
              </span>
              <span>
                <label>Since entry</label>
                <b className={sinceEntry >= 0 ? 'up' : 'down'}>{n ? fmtPct(sinceEntry) : '—'}</b>
              </span>
              {pool ? (
                <>
                  <span>
                    <label>Liquidity</label>
                    <b>{fmtUsd(pool.reserveUsd, true)}</b>
                  </span>
                  <span>
                    <label>24h volume</label>
                    <b>{fmtUsd(pool.volume24h, true)}</b>
                  </span>
                </>
              ) : (
                <span>
                  <label>Series</label>
                  <b>{n ? `${n} candles` : '—'}</b>
                </span>
              )}
              <span>
                <label>Type</label>
                <b>{asset.kind === 'pool' ? `Solana pool${pool?.dex ? ` · ${pool.dex}` : ''}` : 'Coin'}</b>
              </span>
            </motion.div>
            {walletLabel && (
              <motion.div className="wallet-badge" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}>
                <span className="sol-dot" /> Your wallet · {walletLabel}
              </motion.div>
            )}
          </div>

          <div className="hero-right">
            <motion.div className="eyebrow" {...rise(0.3)}>
              The verdict {replay && n ? `· as of ${fmtDate(candles[viewIdx].t, intraday)}` : ''}
            </motion.div>
              <motion.div
                key={(winner?.s.id ?? 'hold') + tf}
                className="verdict"
                initial={{ opacity: 0, y: 16, filter: 'blur(6px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                transition={{ duration: 0.5, ease }}
              >
                {winner ? (
                  <h1>
                    What if you’d <em style={{ ['--c' as string]: winner.s.color }}>{phrase(winner.s, tf)}</em>?
                  </h1>
                ) : (
                  <h1>
                    Holding was <em>the right call</em>.
                  </h1>
                )}
              </motion.div>
            <motion.div className="verdict-num" {...rise(0.45)}>
              {winner ? (
                <>
                  <b className="up">
                    <AnimatedNumber value={winner.vsHold} format={fmtSigned} />
                  </b>
                  <span>
                    more than holding
                    <br />
                    {holdRow ? `which ${holdRow.ret >= 0 ? 'made' : 'lost'} ${fmtPct(Math.abs(holdRow.ret), false)}` : ''}
                  </span>
                </>
              ) : (
                <>
                  <b>{holdRow ? fmtPct(holdRow.ret) : '—'}</b>
                  <span>
                    no alternative here
                    <br />
                    beat simply holding
                  </span>
                </>
              )}
            </motion.div>
            {oracle && oracle.multiple > 1.0001 && n > 0 && (
              <motion.p className="hindsight" {...rise(0.55)}>
                Perfect hindsight: sell {fmtDate(candles[oracle.idx].t, intraday)} at {fmtPrice(oracle.price)} for {oracle.multiple.toFixed(2)}×.
              </motion.p>
            )}
          </div>
        </section>

        <ol className="steps" aria-label="How to use">
          <li>
            <b>1</b>
            <span>
              <button className="link" onClick={() => setPalette({ open: true, tab: 'markets' })}>Pick a coin</button> or connect your wallet
            </span>
          </li>
          <li>
            <b>2</b>
            <span>Drag the chart to any day, then press <em>Sell</em> or <em>Buy back</em></span>
          </li>
          <li>
            <b>3</b>
            <span>See which choice beat simply holding</span>
          </li>
        </ol>

        <main className="layout">
          <motion.section className="panel chart-panel" {...rise(0.35)}>
            <div className="panel-head">
              <div className="eyebrow">Price history</div>
              <div className="tools">
                <div className="seg">
                  {(['day', '4h', 'hour'] as Timeframe[]).map((t) => (
                    <button key={t} className={t === tf ? 'on' : ''} onClick={() => setTf(t)}>
                      {t === tf && <motion.span className="seg-bg" initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 32 }} />}
                      <span>{t === 'day' ? '1D' : t === '4h' ? '4H' : '1H'}</span>
                    </button>
                  ))}
                </div>
                <button className={`chip-toggle ${logScale ? 'on' : ''}`} onClick={() => setLogScale(!logScale)} title="Logarithmic price scale">
                  LOG
                </button>
              </div>
            </div>

            <div className="chart-shell">
              {n > 0 && (
                <Timeline
                  candles={candles}
                  intrabar={intrabar}
                  lines={lines}
                  cursorIdx={cursorIdx}
                  entryIdx={entryIdx}
                  replay={replay}
                  decisions={decisions}
                  trades={selectedResult?.trades ?? []}
                  tradesColor={selected?.color ?? '#efe9dc'}
                  log={logScale}
                  theme={theme}
                  onCursor={(i) => {
                    setPlaying(false);
                    setCursorIdx(i);
                  }}
                />
              )}
              <AnimatePresence>
                {(loading || error || n === 0) && (
                  <motion.div className={`chart-overlay ${error ? 'err' : ''}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                    {error ? (
                      <p>{error}</p>
                    ) : (
                      <>
                        <div className="loader-line" />
                        <p>Reconstructing market history from CoinGecko…</p>
                      </>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {n > 0 && (
              <>
                <Scrubber
                  candles={candles}
                  cursor={cursorIdx}
                  entry={entryIdx}
                  decisions={decisions}
                  replay={replay}
                  playing={playing}
                  intraday={intraday}
                  onCursor={(i) => {
                    setPlaying(false);
                    setCursorIdx(i);
                  }}
                  onTogglePlay={togglePlay}
                />

                <div className="decide">
                  <span className="pct-pick" aria-label="How much to trade">
                    {[25, 50, 100].map((v) => (
                      <button key={v} className={decisionPct === v ? 'on' : ''} onClick={() => setDecisionPct(v)}>
                        {v}%
                      </button>
                    ))}
                  </span>
                  <motion.button className="btn sell" whileTap={{ scale: 0.95 }} onClick={() => addDecision('sell')}>
                    Sell {decisionPct}%
                  </motion.button>
                  <motion.button className="btn buy" whileTap={{ scale: 0.95 }} onClick={() => addDecision('buy')}>
                    Buy back {decisionPct}%
                  </motion.button>
                  <span className="decide-more">
                    <button className="link" onClick={() => setEntryIdx(cursorIdx)} title="Start every strategy from the day under the cursor">
                      Start here
                    </button>
                    <button
                      className={`blind ${replay ? 'on' : ''}`}
                      role="switch"
                      aria-checked={replay}
                      onClick={() => {
                        setReplay(!replay);
                        setPlaying(false);
                      }}
                      title="Hide everything after the cursor and decide blind, the way you had to in real life"
                    >
                      <span className="switch-ui">
                        <motion.span layout transition={{ type: 'spring', stiffness: 600, damping: 32 }} />
                      </span>
                      Hide the future
                    </button>
                  </span>
                </div>

                <AnimatePresence initial={false}>
                  {decisions.length > 0 && (
                    <motion.div className="chips" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
                      <AnimatePresence>
                        {[...decisions]
                          .sort((a, b) => a.idx - b.idx)
                          .map((d) => (
                            <motion.span
                              layout
                              key={d.id}
                              className={`chip ${d.action}`}
                              initial={{ opacity: 0, scale: 0.8 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.8 }}
                              onClick={() => setCursorIdx(d.idx)}
                            >
                              <b>{d.action === 'buy' ? 'BUY' : 'SELL'}</b> {d.pct}% · {fmtDate(candles[d.idx]?.t ?? 0, intraday)}
                              <button
                                aria-label="Remove decision"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  updateScenario(timelineScenario!.id, { decisions: timelineScenario!.decisions!.filter((x) => x.id !== d.id) });
                                }}
                              >
                                ×
                              </button>
                            </motion.span>
                          ))}
                      </AnimatePresence>
                    </motion.div>
                  )}
                </AnimatePresence>
              </>
            )}
          </motion.section>

          <motion.aside className="panel board-panel" {...rise(0.45)}>
            <div className="panel-head">
              <div className="eyebrow">Results vs. holding</div>
              <span className="mono-dim">{n ? `${replay ? 'as of' : 'to'} ${fmtDate(candles[viewIdx].t, intraday)}` : ''}</span>
            </div>
            <Leaderboard rows={rows} selectedId={selectedId} onSelect={setSelectedId} viewIdx={viewIdx} capital={capitalUsd} />
            <p className="board-foot">
              Every history starts with the same {fmtUsd(capitalUsd)} and pays {feePct}% per trade. Bars show the gap to holding.
            </p>
          </motion.aside>

          <motion.section className="panel scen-panel" {...rise(0.5)}>
            <div className="panel-head">
              <div className="eyebrow">Strategies</div>
              <span className="mono-dim">Click a card to change its settings</span>
            </div>
            <div className="sc-grid">
              <AnimatePresence>
                {shown.filter((s) => s.enabled || showOff).map((s, i) => (
                  <ScenarioCard
                    key={s.id}
                    s={s}
                    index={i}
                    result={results.get(s.id)}
                    selected={s.id === selectedId}
                    onSelect={() => setSelectedId(s.id)}
                    onChange={(patch) => updateScenario(s.id, patch)}
                    onRemove={s.id === 'hold' || s.kind === 'timeline' ? undefined : () => setScenarios((ss) => ss.filter((x) => x.id !== s.id))}
                  />
                ))}
              </AnimatePresence>
              <AddScenario onAdd={(k: ScenarioKind) => addScenario(k)} />
            </div>
            {shown.some((s) => !s.enabled) && (
              <button className="link more-sc" onClick={() => setShowOff(!showOff)}>
                {showOff ? 'Hide switched-off strategies' : `Show ${shown.filter((s) => !s.enabled).length} switched-off strateg${shown.filter((s) => !s.enabled).length > 1 ? 'ies' : 'y'}`}
              </button>
            )}
          </motion.section>

          <div className="side-stack">
            <motion.section className="panel position" {...rise(0.55)}>
              <div className="panel-head">
                <div className="eyebrow">Your position</div>
                <div className="seg small">
                  {(['usd', 'tokens'] as const).map((m) => (
                    <button key={m} className={capMode === m ? 'on' : ''} onClick={() => setCapMode(m)}>
                      {capMode === m && <motion.span className="seg-bg" initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} />}
                      <span>{m === 'usd' ? 'USD' : 'Tokens'}</span>
                    </button>
                  ))}
                </div>
              </div>
              <label className="big-input">
                <span>{capMode === 'usd' ? '$' : asset.symbol.toUpperCase()}</span>
                {capMode === 'usd' ? (
                  <input type="number" min={1} value={capital} onChange={(e) => setCapital(Math.max(1, Number(e.target.value)))} />
                ) : (
                  <input type="number" min={0} value={tokens} onChange={(e) => setTokens(Math.max(0, Number(e.target.value)))} />
                )}
              </label>
              <dl className="kv">
                <dt>Entry</dt>
                <dd>{n ? fmtDate(candles[entryIdx].t, intraday) : '—'}</dd>
                <dt>Entry price</dt>
                <dd>{fmtPrice(entryPrice)}</dd>
                <dt>Position value</dt>
                <dd>{fmtUsd(capitalUsd)}</dd>
                <dt>Fee + slippage</dt>
                <dd>
                  <span className="mini-step">
                    <button onClick={() => setFeePct(Math.max(0, +(feePct - 0.05).toFixed(2)))}>−</button>
                    {feePct.toFixed(2)}%
                    <button onClick={() => setFeePct(+(feePct + 0.05).toFixed(2))}>+</button>
                  </span>
                </dd>
              </dl>
              <div className="panel-head sub">
                <div className="eyebrow">Trades</div>
                {selected && (
                  <span className="log-who" style={{ ['--c' as string]: selected.color }}>
                    <i className="swatch" />
                    {selected.name}
                  </span>
                )}
              </div>
              {selectedResult?.lp && (
                <div className="lp-note">
                  Fees earned <b>{fmtUsd(selectedResult.lp.feesEarned)}</b> · Impermanent loss <b className="down">{fmtPct(selectedResult.lp.impermanentLossPct)}</b>
                  {pool ? ` · APR from pool volume ÷ liquidity at ${LP_FEE_TIER * 100}% fee tier` : ''}
                </div>
              )}
              <ul className="fills">
                <AnimatePresence initial={false}>
                  {(selectedResult?.trades ?? []).map((t, i) => (
                    <motion.li
                      key={`${selectedId}-${i}-${t.idx}`}
                      className={t.idx > viewIdx ? 'future' : ''}
                      onClick={() => setCursorIdx(t.idx)}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ delay: i * 0.03 }}
                    >
                      <span className={`side ${t.side}`}>{t.side === 'lp-in' ? 'LP' : t.side.toUpperCase()}</span>
                      <span className="when">{n ? fmtDate(candles[t.idx].t, intraday) : ''}</span>
                      <span className="what">
                        {fmtQty(t.qty)} @ {fmtPrice(t.price)}
                      </span>
                      <span className="why">{t.reason}</span>
                    </motion.li>
                  ))}
                </AnimatePresence>
                {selectedResult && !selectedResult.trades.length && <li className="empty">No trades yet. Drag the chart and press Sell.</li>}
              </ul>
            </motion.section>
          </div>
        </main>

        <footer id="method">
          <div className="foot-mark">
            What <em>if?</em>
          </div>
          <div className="foot-cols">
            <div>
              <h4>
                <i>A</i> Data
              </h4>
              <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className="cg">
                <img src="https://static.coingecko.com/s/coingecko-logo-8903d34ce19ca4be1c81f0db30e924154750d208683fad7ae6f2ce06c76d0a56.png" alt="CoinGecko" />
              </a>
              <p>Data provided by CoinGecko: onchain pool OHLCV, pool and token data, market charts, search and trending pools.</p>
            </div>
            <div>
              <h4>
                <i>B</i> Method
              </h4>
              <p>Candle-by-candle replay with no look-ahead. Fees and slippage on every fill. Pool series fill stops intrabar; coin series use closes. LP is modelled as x·y=k against USDC.</p>
            </div>
            <div>
              <h4>
                <i>C</i> Solana
              </h4>
              <p>Holdings are read from mainnet (SOL, SPL and Token-2022) and simulated at your real position size. Not financial advice.</p>
            </div>
          </div>
          <div className="foot-base">
            <span>Built for Long Tail · CoinGecko × Solana</span>
            <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">
              Charts by TradingView Lightweight Charts
            </a>
          </div>
        </footer>

        <AssetSwitcher
          open={palette.open}
          initialTab={palette.tab}
          onClose={closePalette}
          asset={asset}
          wallet={wallet}
          onPick={(a) => pickAsset(a)}
          onPickHolding={pickHolding}
        />

        <AnimatePresence>
          {toast && (
            <motion.div className="toast" initial={{ opacity: 0, y: 20, x: '-50%' }} animate={{ opacity: 1, y: 0, x: '-50%' }} exit={{ opacity: 0, y: 20, x: '-50%' }}>
              <span className="live-dot" /> {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
