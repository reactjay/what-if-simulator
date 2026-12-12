import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { cg, holdingToAsset, search, trendingPools, POPULAR, type Asset, type Holding } from '../lib/api';
import { DEMO_WALLET, type WalletState } from '../lib/useWallet';
import { fmtQty, fmtUsd } from '../lib/format';

type Props = {
  open: boolean;
  onClose: () => void;
  asset: Asset;
  wallet: WalletState;
  onPick: (a: Asset) => void;
  onPickHolding: (a: Asset, h: Holding) => void;
  initialTab?: 'markets' | 'wallet';
};

const label = (a: Asset) => (a.kind === 'pool' ? a.poolName ?? a.name : a.symbol.toUpperCase());
const same = (a: Asset, b: Asset) => (a.kind === 'coin' && b.kind === 'coin' && a.id === b.id) || (a.kind === 'pool' && b.kind === 'pool' && a.address === b.address);

export function AssetSwitcher({ open, onClose, asset, wallet, onPick, onPickHolding, initialTab = 'markets' }: Props) {
  const [tab, setTab] = useState<'markets' | 'wallet'>(initialTab);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Asset[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [trending, setTrending] = useState<Asset[]>([]);
  const [addr, setAddr] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setTimeout(() => input.current?.focus(), 60);
      if (!trending.length) trendingPools().then(setTrending).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) {
      setResults(null);
      return;
    }
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(query)) {
          const tok = await cg(`/onchain/networks/solana/tokens/multi/${query}`, { include: 'top_pools' }).catch(() => null);
          const t0 = tok?.data?.[0];
          if (t0) {
            const a = t0.attributes;
            const top = t0.relationships?.top_pools?.data?.[0]?.id?.replace(/^solana_/, '');
            const out: Asset[] = [];
            if (a.coingecko_coin_id) out.push({ kind: 'coin', id: a.coingecko_coin_id, symbol: a.symbol, name: a.name, image: a.image_url });
            if (top) out.push({ kind: 'pool', address: top, symbol: a.symbol, name: a.name, poolName: `${a.symbol} · top Solana pool`, image: a.image_url });
            setResults(out);
          } else setResults([{ kind: 'pool', address: query, symbol: '?', name: 'Pool', poolName: `Pool ${query.slice(0, 6)}…` }]);
        } else setResults(await search(query));
      } catch {
        setResults([]);
      } finally {
        setBusy(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const pick = (a: Asset) => {
    onPick(a);
    setQ('');
    onClose();
  };

  const Item = ({ a, i, sub }: { a: Asset; i: number; sub?: string }) => (
    <motion.button
      className={`pal-item ${same(a, asset) ? 'on' : ''}`}
      onClick={() => pick(a)}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(i, 10) * 0.025 }}
    >
      <span className="pal-icon">{a.image ? <img src={a.image} alt="" /> : label(a).slice(0, 1)}</span>
      <span className="pal-name">{label(a)}</span>
      <span className="pal-sub">{sub ?? (a.kind === 'pool' ? 'Solana DEX pool' : a.name)}</span>
      <span className="pal-kind">{a.kind === 'pool' ? 'POOL' : 'COIN'}</span>
    </motion.button>
  );

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
          <motion.div
            className="palette"
            role="dialog"
            aria-label="Choose what to simulate"
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="pal-tabs">
              {(['markets', 'wallet'] as const).map((t) => (
                <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
                  {tab === t && <motion.span className="pal-tab-bg" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} />}
                  <span>{t === 'markets' ? 'Markets' : `Your wallet${wallet.liquid.length ? ` · ${wallet.liquid.length}` : ''}`}</span>
                </button>
              ))}
              <kbd>ESC</kbd>
            </div>

            {tab === 'markets' ? (
              <>
                <div className="pal-search">
                  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                    <circle cx="7" cy="7" r="5" stroke="currentColor" fill="none" strokeWidth="1.5" />
                    <path d="M11 11 L14.5 14.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                  <input ref={input} placeholder="Search a coin, a Solana pool, or paste a token / pool address" value={q} onChange={(e) => setQ(e.target.value)} />
                  {busy && <span className="spinner" />}
                </div>
                <div className="pal-body">
                  {results ? (
                    <>
                      <div className="pal-section">Results</div>
                      {results.length === 0 && <div className="pal-empty">Nothing found. Try a ticker like BONK, or paste a mint address.</div>}
                      {results.map((a, i) => <Item key={i} a={a} i={i} />)}
                    </>
                  ) : (
                    <>
                      <div className="pal-section">Popular</div>
                      <div className="pal-grid">
                        {POPULAR.map((a, i) => (
                          <motion.button key={i} className={`pal-chip ${same(a, asset) ? 'on' : ''}`} onClick={() => pick(a)} whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}>
                            <b>{a.symbol}</b>
                            <span>{a.name}</span>
                          </motion.button>
                        ))}
                      </div>
                      <div className="pal-section">
                        Trending on Solana <span className="live-dot" />
                      </div>
                      {trending.length === 0 && <div className="pal-empty">Loading trending pools…</div>}
                      {trending.map((a, i) => <Item key={i} a={a} i={i} />)}
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="pal-body wallet-tab">
                {!wallet.address && (
                  <div className="wallet-empty">
                    <h3>
                      Simulate <em>your</em> bags.
                    </h3>
                    <p>We read your SOL, SPL and Token-2022 balances straight from Solana, price them with CoinGecko, and filter out spam airdrops. Nothing is signed.</p>
                    <div className="wallet-actions">
                      <button className="btn primary" onClick={() => wallet.connect()} disabled={wallet.busy}>
                        Connect wallet
                      </button>
                      <button className="btn" onClick={() => wallet.load(DEMO_WALLET)} disabled={wallet.busy}>
                        Try a demo wallet
                      </button>
                    </div>
                    <div className="addr-row">
                      <input placeholder="…or paste any Solana address" value={addr} onChange={(e) => setAddr(e.target.value.trim())} onKeyDown={(e) => e.key === 'Enter' && addr && wallet.load(addr)} />
                      <button className="btn" onClick={() => addr && wallet.load(addr)} disabled={!addr || wallet.busy}>
                        Import
                      </button>
                    </div>
                  </div>
                )}
                {wallet.error && <div className="note error">{wallet.error}</div>}
                {wallet.busy && <div className="pal-empty">Reading balances from Solana…</div>}
                {wallet.address && !wallet.busy && (
                  <>
                    <div className="pal-section">
                      {wallet.address.slice(0, 4)}…{wallet.address.slice(-4)}
                      <button className="link" onClick={wallet.disconnect}>
                        change
                      </button>
                    </div>
                    {wallet.liquid.map((h, i) => {
                      const a = holdingToAsset(h);
                      return (
                        <motion.button
                          key={h.mint}
                          className="pal-item"
                          disabled={!a}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: Math.min(i, 12) * 0.03 }}
                          onClick={() => {
                            if (!a) return;
                            onPickHolding(a, h);
                            onClose();
                          }}
                        >
                          <span className="pal-icon">{h.image ? <img src={h.image} alt="" /> : (h.symbol ?? '?').slice(0, 1)}</span>
                          <span className="pal-name">{h.symbol ?? h.mint.slice(0, 4)}</span>
                          <span className="pal-sub">{fmtQty(h.amount)} tokens</span>
                          <span className="pal-kind">{h.valueUsd !== undefined ? fmtUsd(h.valueUsd, true) : '—'}</span>
                        </motion.button>
                      );
                    })}
                    {wallet.hidden > 0 && <div className="pal-empty">{wallet.hidden} dust, spam or illiquid tokens hidden (pool liquidity under $5k).</div>}
                  </>
                )}
              </div>
            )}
            <div className="pal-foot">
              <span>Market data by CoinGecko</span>
              <span>
                <kbd>⌘</kbd>
                <kbd>K</kbd> to open
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
