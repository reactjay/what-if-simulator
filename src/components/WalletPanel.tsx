import { useEffect, useState } from 'react';

// A public, well-known Solana wallet so judges can try personalization without connecting their own.
const DEMO_WALLET = '86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY';
import { getHoldings, holdingToAsset, type Asset, type Holding } from '../lib/api';
import { connectWallet, detectWallets } from '../lib/wallet';
import { fmtQty, fmtUsd } from '../lib/format';

export function WalletPanel({ onSimulate }: { onSimulate: (a: Asset, amount: number, label: string) => void }) {
  const [addr, setAddr] = useState('');
  const [holdings, setHoldings] = useState<Holding[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const w = new URLSearchParams(location.search).get('wallet');
    if (w) {
      setAddr(w);
      load(w);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function load(owner: string) {
    setBusy(true);
    setErr(null);
    setOpen(true);
    try {
      setHoldings(await getHoldings(owner));
    } catch (e) {
      setErr((e as Error).message);
      setHoldings(null);
    } finally {
      setBusy(false);
    }
  }

  async function connect() {
    const wallets = detectWallets();
    if (!wallets.length) {
      setErr('No Solana wallet extension found. Install Phantom / Solflare / Backpack, or paste an address.');
      setOpen(true);
      return;
    }
    try {
      const pk = await connectWallet(wallets[0].provider);
      setAddr(pk);
      await load(pk);
    } catch (e) {
      setErr((e as Error).message);
      setOpen(true);
    }
  }

  const liquid = (h: Holding) => h.symbol === 'SOL' || ((h.liquidityUsd ?? 0) >= 5000 && (h.valueUsd ?? 0) >= 0.5);
  const shown = (holdings ?? []).filter(liquid).slice(0, 24);
  const hidden = (holdings?.length ?? 0) - shown.length;

  return (
    <div className={`wallet ${open ? 'open' : ''}`}>
      <div className="wallet-row">
        <span className="wallet-title">◎ Personalize with your Solana wallet</span>
        <button className="primary" onClick={connect} disabled={busy}>Connect wallet</button>
        <span className="muted">or</span>
        <input placeholder="paste any Solana address" value={addr} onChange={(e) => setAddr(e.target.value.trim())} onKeyDown={(e) => e.key === 'Enter' && addr && load(addr)} />
        <button onClick={() => addr && load(addr)} disabled={busy || !addr}>{busy ? 'Reading chain…' : 'Import holdings'}</button>
        <button className="ghost" onClick={() => { setAddr(DEMO_WALLET); load(DEMO_WALLET); }} disabled={busy} title="Load a public, well-known wallet">Try a demo wallet</button>
        {open && <button className="ghost" onClick={() => setOpen(false)}>Hide</button>}
      </div>
      {open && err && <div className="error">⚠ {err}</div>}
      {open && holdings && (
        <div className="holdings">
          {shown.length === 0 && <div className="muted">No liquid, priced token holdings found for this wallet.</div>}
          {shown.map((h) => {
            const asset = holdingToAsset(h);
            return (
              <button
                key={h.mint}
                className="holding"
                disabled={!asset}
                title={asset ? 'Simulate alternate histories for this holding' : 'No CoinGecko price history for this token'}
                onClick={() => asset && onSimulate(asset, h.amount, `${fmtQty(h.amount)} ${h.symbol ?? ''}`)}
              >
                {h.image && <img src={h.image} alt="" />}
                <b>{h.symbol ?? h.mint.slice(0, 4) + '…'}</b>
                <span>{fmtQty(h.amount)}</span>
                <span className="muted">{h.valueUsd !== undefined ? fmtUsd(h.valueUsd, true) : 'no price'}</span>
              </button>
            );
          })}
          {hidden > 0 && <span className="muted small">{hidden} dust / spam / illiquid tokens hidden (pool liquidity &lt; $5k)</span>}
        </div>
      )}
    </div>
  );
}
