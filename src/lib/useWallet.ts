import { useCallback, useEffect, useState } from 'react';
import { getHoldings, type Holding } from './api';
import { connectWallet, detectWallets } from './wallet';

// A public, well-known Solana wallet so judges can try personalization without connecting their own.
export const DEMO_WALLET = '86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY';

export type WalletState = ReturnType<typeof useWallet>;

export function useWallet() {
  const [address, setAddress] = useState<string | null>(null);
  const [holdings, setHoldings] = useState<Holding[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connectedVia, setConnectedVia] = useState<string | null>(null);

  const load = useCallback(async (owner: string) => {
    setBusy(true);
    setError(null);
    setAddress(owner);
    try {
      setHoldings(await getHoldings(owner));
    } catch (e) {
      setError((e as Error).message);
      setHoldings(null);
    } finally {
      setBusy(false);
    }
  }, []);

  const connect = useCallback(async () => {
    const wallets = detectWallets();
    if (!wallets.length) {
      setError('No Solana wallet extension found. Install Phantom, Solflare or Backpack, or paste an address.');
      return false;
    }
    try {
      const pk = await connectWallet(wallets[0].provider);
      setConnectedVia(wallets[0].name);
      await load(pk);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  }, [load]);

  const disconnect = useCallback(() => {
    setAddress(null);
    setHoldings(null);
    setConnectedVia(null);
    setError(null);
  }, []);

  useEffect(() => {
    const w = new URLSearchParams(location.search).get('wallet');
    if (w) load(w);
  }, [load]);

  const liquid = (holdings ?? []).filter((h) => h.symbol === 'SOL' || ((h.liquidityUsd ?? 0) >= 5000 && (h.valueUsd ?? 0) >= 0.5)).slice(0, 30);
  const hidden = (holdings?.length ?? 0) - liquid.length;

  return { address, holdings, liquid, hidden, busy, error, connectedVia, load, connect, disconnect, setError };
}
