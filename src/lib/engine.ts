// WHAT IF? simulation engine.
// Every scenario starts with the same USD capital and is replayed candle-by-candle over the same
// historical series, so results are directly comparable. No look-ahead: a rule evaluated at
// candle i only sees candles 0..i.

export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };

export type Decision = {
  id: string;
  idx: number;
  /** candle timestamp, used to re-anchor shared decisions when history is reloaded */
  t?: number;
  action: 'buy' | 'sell';
  /** buy: % of available cash; sell: % of current holdings */
  pct: number;
};

export type ScenarioKind =
  | 'hold'
  | 'shiftEntry'
  | 'partialSell'
  | 'stopLoss'
  | 'takeProfit'
  | 'volumeExit'
  | 'lp'
  | 'dca'
  | 'timeline';

export type Scenario = {
  id: string;
  kind: ScenarioKind;
  name: string;
  color: string;
  enabled: boolean;
  params: Record<string, number | boolean>;
  decisions?: Decision[];
};

export type SimInput = {
  candles: Candle[];
  entryIdx: number;
  capitalUsd: number;
  /** trading fee + slippage per trade, in percent (0.3 = 0.3%) */
  feePct: number;
  periodsPerYear: number;
  /** true when candles carry real intrabar high/low (pool OHLCV). Coin series are close-only. */
  intrabar: boolean;
};

export type Trade = {
  idx: number;
  side: 'buy' | 'sell' | 'lp-in' | 'lp-out';
  price: number;
  qty: number;
  usd: number;
  fee: number;
  reason: string;
};

export type SimResult = {
  scenarioId: string;
  equity: number[];
  firstActionIdx: number;
  trades: Trade[];
  final: number;
  pnl: number;
  retPct: number;
  maxDrawdownPct: number;
  exposurePct: number;
  feesPaid: number;
  lp?: { feesEarned: number; impermanentLossPct: number };
};

const clampIdx = (i: number, n: number) => Math.max(0, Math.min(n - 1, Math.round(i)));

class Book {
  cash: number;
  qty = 0;
  fees = 0;
  trades: Trade[] = [];
  feeRate: number;
  constructor(capital: number, feeRate: number) {
    this.cash = capital;
    this.feeRate = feeRate;
  }
  buyUsd(idx: number, usd: number, price: number, reason: string) {
    usd = Math.min(usd, this.cash);
    if (usd <= 1e-9 || price <= 0) return;
    const fee = usd * this.feeRate;
    const qty = (usd - fee) / price;
    this.cash -= usd;
    this.qty += qty;
    this.fees += fee;
    this.trades.push({ idx, side: 'buy', price, qty, usd, fee, reason });
  }
  sellQty(idx: number, qty: number, price: number, reason: string) {
    qty = Math.min(qty, this.qty);
    if (qty <= 1e-15 || price <= 0) return;
    const gross = qty * price;
    const fee = gross * this.feeRate;
    this.qty -= qty;
    if (this.qty < 1e-12) this.qty = 0;
    this.cash += gross - fee;
    this.fees += fee;
    this.trades.push({ idx, side: 'sell', price, qty, usd: gross, fee, reason });
  }
  value(price: number) {
    return this.cash + this.qty * price;
  }
}

function sma(values: number[], end: number, len: number): number {
  if (end - len + 1 < 0) return NaN;
  let s = 0;
  for (let k = end - len + 1; k <= end; k++) s += values[k];
  return s / len;
}

function finish(scenarioId: string, inp: SimInput, equity: number[], firstActionIdx: number, trades: Trade[], fees: number, inMarket: boolean[], lp?: SimResult['lp']): SimResult {
  const final = equity[equity.length - 1];
  let peak = -Infinity;
  let mdd = 0;
  for (let i = firstActionIdx; i < equity.length; i++) {
    peak = Math.max(peak, equity[i]);
    if (peak > 0) mdd = Math.min(mdd, equity[i] / peak - 1);
  }
  const span = inMarket.length - firstActionIdx;
  const exposed = inMarket.slice(firstActionIdx).filter(Boolean).length;
  return {
    scenarioId,
    equity,
    firstActionIdx,
    trades,
    final,
    pnl: final - inp.capitalUsd,
    retPct: (final / inp.capitalUsd - 1) * 100,
    maxDrawdownPct: mdd * 100,
    exposurePct: span > 0 ? (exposed / span) * 100 : 0,
    feesPaid: fees,
    lp,
  };
}

/** Generic candle loop. `onCandle` runs at the close of each candle after any intrabar exits. */
function runBook(
  s: Scenario,
  inp: SimInput,
  startIdx: number,
  onCandle: (i: number, c: Candle, b: Book) => void,
  intrabarExit?: (i: number, c: Candle, b: Book) => void,
): SimResult {
  const { candles } = inp;
  const b = new Book(inp.capitalUsd, inp.feePct / 100);
  const equity: number[] = new Array(candles.length);
  const inMarket: boolean[] = new Array(candles.length);
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (i >= startIdx && b.qty > 0 && intrabarExit) intrabarExit(i, c, b);
    if (i >= startIdx) onCandle(i, c, b);
    equity[i] = b.value(c.c);
    inMarket[i] = b.qty > 0;
  }
  return finish(s.id, inp, equity, startIdx, b.trades, b.fees, inMarket);
}

export function simulate(s: Scenario, inp: SimInput): SimResult {
  const n = inp.candles.length;
  const e = clampIdx(inp.entryIdx, n);
  const p = s.params;
  const num = (k: string, d: number) => (typeof p[k] === 'number' ? (p[k] as number) : d);

  switch (s.kind) {
    case 'hold':
      return runBook(s, inp, e, (i, c, b) => {
        if (i === e) b.buyUsd(i, b.cash, c.c, 'Entry');
      });

    case 'shiftEntry': {
      const at = clampIdx(e + num('periods', -3), n);
      return runBook(s, inp, Math.min(at, e), (i, c, b) => {
        if (i === at) b.buyUsd(i, b.cash, c.c, `Entry shifted ${num('periods', -3)} periods`);
      });
    }

    case 'partialSell': {
      const at = clampIdx(e + num('afterPeriods', 0), n);
      const pct = num('pct', 50) / 100;
      return runBook(s, inp, e, (i, c, b) => {
        if (i === e) b.buyUsd(i, b.cash, c.c, 'Entry');
        if (i === at) b.sellQty(i, b.qty * pct, c.c, `Sell ${Math.round(pct * 100)}%`);
      });
    }

    case 'stopLoss': {
      const pct = num('pct', 10) / 100;
      const trailing = p.trailing === true;
      let ref = 0;
      return runBook(
        s,
        inp,
        e,
        (i, c, b) => {
          if (i === e) {
            b.buyUsd(i, b.cash, c.c, 'Entry');
            ref = c.c;
          } else if (trailing && b.qty > 0) {
            ref = Math.max(ref, inp.intrabar ? c.h : c.c);
          }
          if (!inp.intrabar && i > e && b.qty > 0 && c.c <= ref * (1 - pct)) {
            b.sellQty(i, b.qty, c.c, `${trailing ? 'Trailing stop' : 'Stop-loss'} -${pct * 100}% (on close)`);
          }
        },
        (i, c, b) => {
          if (!inp.intrabar || i <= e) return;
          const stop = ref * (1 - pct);
          if (c.l <= stop) b.sellQty(i, b.qty, Math.min(c.o, stop), `${trailing ? 'Trailing stop' : 'Stop-loss'} -${pct * 100}%`);
        },
      );
    }

    case 'takeProfit': {
      const pct = num('pct', 50) / 100;
      const sellPct = num('sellPct', 100) / 100;
      let entryPrice = 0;
      let done = false;
      return runBook(
        s,
        inp,
        e,
        (i, c, b) => {
          if (i === e) {
            b.buyUsd(i, b.cash, c.c, 'Entry');
            entryPrice = c.c;
          } else if (!inp.intrabar && !done && c.c >= entryPrice * (1 + pct)) {
            b.sellQty(i, b.qty * sellPct, c.c, `Take-profit +${pct * 100}% (on close)`);
            done = true;
          }
        },
        (i, c, b) => {
          if (!inp.intrabar || i <= e || done) return;
          const target = entryPrice * (1 + pct);
          if (c.h >= target) {
            b.sellQty(i, b.qty * sellPct, Math.max(c.o, target), `Take-profit +${pct * 100}%`);
            done = true;
          }
        },
      );
    }

    case 'volumeExit': {
      const short = Math.max(1, Math.round(num('short', 3)));
      const long = Math.max(short + 1, Math.round(num('long', 14)));
      const drop = num('dropPct', 40) / 100;
      const vols = inp.candles.map((c) => c.v);
      return runBook(s, inp, e, (i, c, b) => {
        if (i === e) b.buyUsd(i, b.cash, c.c, 'Entry');
        else if (b.qty > 0) {
          const vs = sma(vols, i, short);
          const vl = sma(vols, i, long);
          if (vl > 0 && vs < vl * (1 - drop)) {
            b.sellQty(i, b.qty, c.c, `Volume ${short}-avg fell ${Math.round((1 - vs / vl) * 100)}% below ${long}-avg`);
          }
        }
      });
    }

    case 'dca': {
      const buys = Math.max(1, Math.round(num('buys', 4)));
      const every = Math.max(1, Math.round(num('every', 7)));
      const slice = inp.capitalUsd / buys;
      return runBook(s, inp, e, (i, c, b) => {
        const k = i - e;
        if (k >= 0 && k % every === 0 && k / every < buys) b.buyUsd(i, Math.min(slice, b.cash), c.c, `DCA buy ${k / every + 1}/${buys}`);
      });
    }

    case 'timeline': {
      const decisions = [...(s.decisions ?? [])].sort((a, b) => a.idx - b.idx);
      const autoEntry = p.autoEntry !== false;
      const first = Math.min(autoEntry ? e : n - 1, ...decisions.map((d) => d.idx));
      return runBook(s, inp, clampIdx(first, n), (i, c, b) => {
        if (autoEntry && i === e) b.buyUsd(i, b.cash, c.c, 'Entry');
        for (const d of decisions) {
          if (d.idx !== i) continue;
          if (d.action === 'buy') b.buyUsd(i, (b.cash * d.pct) / 100, c.c, `Decision: buy with ${d.pct}% of cash`);
          else b.sellQty(i, (b.qty * d.pct) / 100, c.c, `Decision: sell ${d.pct}%`);
        }
      });
    }

    case 'lp':
      return simulateLp(s, inp, e);
  }
}

/**
 * Full-range constant-product LP (TOKEN/USDC, x*y=k), entered at the entry close.
 * Position value tracks V0*sqrt(P/P0). Swap fees accrue each candle at `feeApr` on the
 * current position value and are kept as USD (not compounded).
 */
function simulateLp(s: Scenario, inp: SimInput, e: number): SimResult {
  const { candles } = inp;
  const feeRate = inp.feePct / 100;
  const apr = (typeof s.params.feeApr === 'number' ? s.params.feeApr : 30) / 100;
  const perPeriod = apr / inp.periodsPerYear;
  const swapFee = (inp.capitalUsd / 2) * feeRate; // swap half the capital into the token
  const v0 = inp.capitalUsd - swapFee;
  const p0 = candles[e].c;
  let fees = 0;
  let lpValue = 0;
  const equity: number[] = new Array(candles.length);
  const inMarket: boolean[] = new Array(candles.length);
  for (let i = 0; i < candles.length; i++) {
    if (i < e) {
      equity[i] = inp.capitalUsd;
      inMarket[i] = false;
      continue;
    }
    if (i > e) fees += lpValue * perPeriod;
    lpValue = v0 * Math.sqrt(candles[i].c / p0);
    equity[i] = lpValue + fees;
    inMarket[i] = true;
  }
  const pEnd = candles[candles.length - 1].c;
  const hold5050 = v0 * (1 + pEnd / p0) / 2;
  const trades: Trade[] = [
    { idx: e, side: 'lp-in', price: p0, qty: v0 / 2 / p0, usd: inp.capitalUsd, fee: swapFee, reason: `Provide liquidity 50/50 (fee APR ${(apr * 100).toFixed(1)}%)` },
  ];
  return finish(s.id, inp, equity, e, trades, swapFee, inMarket, {
    feesEarned: fees,
    impermanentLossPct: (lpValue / hold5050 - 1) * 100,
  });
}

/** Best single exit in hindsight after entry (for the "regret" insight). */
export function perfectExit(candles: Candle[], entryIdx: number): { idx: number; price: number; multiple: number } {
  let best = entryIdx;
  for (let i = entryIdx; i < candles.length; i++) if (candles[i].c > candles[best].c) best = i;
  return { idx: best, price: candles[best].c, multiple: candles[best].c / candles[entryIdx].c };
}

export function periodsPerYear(tf: Timeframe): number {
  return tf === 'day' ? 365 : tf === '4h' ? 6 * 365 : 24 * 365;
}

export type Timeframe = 'day' | '4h' | 'hour';
