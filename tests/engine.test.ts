import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate, type Candle, type Scenario, type SimInput } from '../src/lib/engine.ts';

const mk = (closes: number[], vols?: number[]): Candle[] =>
  closes.map((c, i) => ({ t: i * 86400, o: i ? closes[i - 1] : c, h: Math.max(c, i ? closes[i - 1] : c), l: Math.min(c, i ? closes[i - 1] : c), c, v: vols?.[i] ?? 100 }));
const sc = (kind: Scenario['kind'], params: Scenario['params'] = {}, decisions?: Scenario['decisions']): Scenario => ({ id: kind, kind, name: kind, color: '#fff', enabled: true, params, decisions });
const inp = (candles: Candle[], extra: Partial<SimInput> = {}): SimInput => ({ candles, entryIdx: 0, capitalUsd: 1000, feePct: 0, periodsPerYear: 365, intrabar: false, ...extra });

test('hold doubles with price', () => {
  const r = simulate(sc('hold'), inp(mk([10, 15, 20])));
  assert.equal(r.final, 2000);
  assert.equal(r.retPct, 100);
});

test('fees are charged on entry', () => {
  const r = simulate(sc('hold'), inp(mk([10, 10]), { feePct: 1 }));
  assert.ok(Math.abs(r.final - 990) < 1e-9);
});

test('partial sell locks half', () => {
  const r = simulate(sc('partialSell', { pct: 50, afterPeriods: 1 }), inp(mk([10, 20, 5])));
  // buy 100 @10, sell 50 @20 = 1000 cash, 50 @5 = 250
  assert.equal(r.final, 1250);
});

test('stop-loss on close exits and ignores the rebound', () => {
  const r = simulate(sc('stopLoss', { pct: 10 }), inp(mk([10, 9.5, 8.5, 20])));
  assert.equal(r.final, 850);
  assert.equal(r.trades.length, 2);
});

test('intrabar stop fills at stop level (or gap open)', () => {
  const candles: Candle[] = [
    { t: 0, o: 10, h: 10, l: 10, c: 10, v: 1 },
    { t: 1, o: 10, h: 10.5, l: 8, c: 9.8, v: 1 },
  ];
  const r = simulate(sc('stopLoss', { pct: 10 }), inp(candles, { intrabar: true }));
  assert.ok(Math.abs(r.final - 900) < 1e-9);
});

test('trailing stop follows the peak', () => {
  const r = simulate(sc('stopLoss', { pct: 10, trailing: true }), inp(mk([10, 20, 17, 30])));
  // peak 20 -> stop 18 -> exits at 17 close
  assert.equal(r.final, 1700);
});

test('take profit sells at target', () => {
  const r = simulate(sc('takeProfit', { pct: 50, sellPct: 100 }), inp(mk([10, 16, 4])));
  assert.equal(r.final, 1600);
});

test('volume exit fires when short avg collapses', () => {
  const r = simulate(sc('volumeExit', { short: 1, long: 3, dropPct: 50 }), inp(mk([10, 11, 12, 13, 5], [100, 100, 100, 10, 10])));
  assert.equal(r.trades[1].idx, 3);
  assert.equal(r.final, 1300);
});

test('LP value follows sqrt(P/P0) and IL is correct at 4x', () => {
  const r = simulate(sc('lp', { feeApr: 0 }), inp(mk([1, 4])));
  assert.ok(Math.abs(r.final - 2000) < 1e-9);
  // hold 50/50 = 2500 -> IL = -20%
  assert.ok(Math.abs(r.lp!.impermanentLossPct + 20) < 1e-9);
});

test('shifted entry earlier holds cash until entry', () => {
  const r = simulate(sc('shiftEntry', { periods: -2 }), inp(mk([5, 8, 10, 20]), { entryIdx: 2 }));
  assert.equal(r.firstActionIdx, 0);
  assert.equal(r.final, 4000);
});

test('DCA spreads buys', () => {
  const r = simulate(sc('dca', { buys: 2, every: 1 }), inp(mk([10, 20, 20])));
  // 50 @10 + 25 @20 = 75 * 20
  assert.equal(r.final, 1500);
});

test('timeline decisions apply in order', () => {
  const r = simulate(sc('timeline', {}, [
    { id: 'a', idx: 1, action: 'sell', pct: 100 },
    { id: 'b', idx: 2, action: 'buy', pct: 100 },
  ]), inp(mk([10, 20, 10, 30])));
  // 100 @10 -> sell @20 = 2000 -> buy 200 @10 -> 200*30
  assert.equal(r.final, 6000);
});

test('max drawdown', () => {
  const r = simulate(sc('hold'), inp(mk([10, 20, 10, 15])));
  assert.equal(r.maxDrawdownPct, -50);
});
