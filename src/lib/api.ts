// Browser-side client. All CoinGecko calls go through our /api/cg proxy so the key stays server-side.
import type { Candle, Timeframe } from './engine';

export type Asset =
  | { kind: 'coin'; id: string; symbol: string; name: string; image?: string }
  | { kind: 'pool'; address: string; symbol: string; name: string; image?: string; poolName?: string };

export type PoolInfo = { reserveUsd: number; volume24h: number; name: string; dex?: string; createdAt?: string };

export async function cg<T = any>(path: string, params: Record<string, string | number> = {}): Promise<T> {
  const qs = new URLSearchParams({ p: path });
  for (const [k, v] of Object.entries(params)) qs.set(k, String(v));
  const res = await fetch(`/api/cg?${qs}`);
  const text = await res.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`CoinGecko returned ${res.status}`);
  }
  if (!res.ok) throw new Error(json?.status?.error_message || json?.error || json?.errors?.[0]?.title || `CoinGecko error ${res.status}`);
  return json as T;
}

export async function getStatus(): Promise<{ source: string }> {
  try {
    return await (await fetch('/api/status')).json();
  } catch {
    return { source: 'unknown' };
  }
}

export async function search(query: string): Promise<Asset[]> {
  const [coins, pools] = await Promise.allSettled([
    cg('/search', { query }),
    cg('/onchain/search/pools', { query, network: 'solana' }),
  ]);
  const out: Asset[] = [];
  if (coins.status === 'fulfilled') {
    for (const c of (coins.value.coins ?? []).slice(0, 6)) out.push({ kind: 'coin', id: c.id, symbol: c.symbol, name: c.name, image: c.thumb });
  }
  if (pools.status === 'fulfilled') {
    for (const p of (pools.value.data ?? []).slice(0, 8)) out.push(poolToAsset(p));
  }
  return out;
}

function poolToAsset(p: any): Asset {
  const name: string = p.attributes.name;
  return { kind: 'pool', address: p.attributes.address, symbol: name.split(' / ')[0], name, poolName: name };
}

export async function trendingPools(): Promise<Asset[]> {
  const r = await cg('/onchain/networks/solana/trending_pools', { page: 1, include: 'base_token' });
  const images = new Map<string, string>();
  for (const t of r.included ?? []) if (t.attributes?.image_url && t.attributes.image_url !== 'missing.png') images.set(t.id, t.attributes.image_url);
  return (r.data ?? []).slice(0, 8).map((p: any) => ({ ...poolToAsset(p), image: images.get(p.relationships?.base_token?.data?.id) }) as Asset);
}

export async function poolInfo(address: string): Promise<PoolInfo> {
  const r = await cg(`/onchain/networks/solana/pools/${address}`);
  const a = r.data.attributes;
  return {
    reserveUsd: Number(a.reserve_in_usd ?? 0),
    volume24h: Number(a.volume_usd?.h24 ?? 0),
    name: a.name,
    dex: r.data.relationships?.dex?.data?.id,
    createdAt: a.pool_created_at,
  };
}

export async function loadCandles(asset: Asset, tf: Timeframe): Promise<{ candles: Candle[]; intrabar: boolean }> {
  if (asset.kind === 'coin') {
    // days<=90 returns hourly points; 365 with interval=daily returns daily closes.
    const params: Record<string, string | number> = tf === 'day' ? { vs_currency: 'usd', days: 365, interval: 'daily' } : { vs_currency: 'usd', days: tf === 'hour' ? 14 : 90 };
    const r = await cg(`/coins/${asset.id}/market_chart`, params);
    let pts: [number, number, number][] = (r.prices as [number, number][]).map(([t, p], i) => [t, p, r.total_volumes?.[i]?.[1] ?? 0]);
    if (tf === '4h') pts = pts.filter(([t]) => Math.floor(t / 3600000) % 4 === 0);
    // de-duplicate timestamps (the last point is "now" and may share a bucket)
    const seen = new Set<number>();
    const candles: Candle[] = [];
    for (const [t, c, v] of pts) {
      const sec = Math.floor(t / 1000 / (tf === 'day' ? 86400 : 3600)) * (tf === 'day' ? 86400 : 3600);
      if (seen.has(sec)) {
        candles[candles.length - 1] = { ...candles[candles.length - 1], c, v };
        continue;
      }
      seen.add(sec);
      const o = candles.length ? candles[candles.length - 1].c : c;
      candles.push({ t: sec, o, h: Math.max(o, c), l: Math.min(o, c), c, v });
    }
    return { candles, intrabar: false };
  }
  const timeframe = tf === 'day' ? 'day' : 'hour';
  const r = await cg(`/onchain/networks/solana/pools/${asset.address}/ohlcv/${timeframe}`, {
    aggregate: tf === '4h' ? 4 : 1,
    limit: tf === 'day' ? 365 : 1000,
    currency: 'usd',
    token: 'base',
  });
  const list: number[][] = r.data.attributes.ohlcv_list ?? [];
  const candles = list
    .map(([t, o, h, l, c, v]) => ({ t, o, h, l, c, v }))
    .sort((a, b) => a.t - b.t);
  return { candles, intrabar: true };
}

export type Holding = {
  mint: string;
  amount: number;
  symbol?: string;
  name?: string;
  image?: string;
  priceUsd?: number;
  valueUsd?: number;
  coingeckoId?: string | null;
  topPool?: string | null;
  liquidityUsd?: number;
};

export async function getHoldings(owner: string): Promise<Holding[]> {
  const res = await fetch(`/api/holdings?owner=${encodeURIComponent(owner)}`);
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Could not read wallet');
  return json.holdings;
}

export function holdingToAsset(h: Holding): Asset | null {
  if (h.coingeckoId) return { kind: 'coin', id: h.coingeckoId, symbol: h.symbol ?? '?', name: h.name ?? h.mint, image: h.image };
  if (h.topPool) return { kind: 'pool', address: h.topPool, symbol: h.symbol ?? '?', name: h.name ?? h.mint, image: h.image };
  return null;
}

export const POPULAR: Asset[] = [
  { kind: 'coin', id: 'solana', symbol: 'SOL', name: 'Solana' },
  { kind: 'coin', id: 'jupiter-exchange-solana', symbol: 'JUP', name: 'Jupiter' },
  { kind: 'coin', id: 'bonk', symbol: 'BONK', name: 'Bonk' },
  { kind: 'coin', id: 'dogwifcoin', symbol: 'WIF', name: 'dogwifhat' },
  { kind: 'coin', id: 'jito-governance-token', symbol: 'JTO', name: 'Jito' },
  { kind: 'coin', id: 'raydium', symbol: 'RAY', name: 'Raydium' },
];
