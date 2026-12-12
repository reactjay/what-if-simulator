import type { Scenario, ScenarioKind } from './engine';

export const COLORS = ['#efe9dc', '#e2471a', '#f2b84b', '#8fb8ff', '#a6e27e', '#c79bff', '#5fd4c4', '#ff8fb1', '#d9cfbb', '#7fd1ff'];

export type ParamSpec = { key: string; label: string; min: number; max: number; step: number; suffix?: string; kind?: 'bool' };

export const KINDS: Record<ScenarioKind, { label: string; question: string; params: ParamSpec[]; defaults: Scenario['params'] }> = {
  hold: { label: 'Hold', question: 'What actually happened if I just held?', params: [], defaults: {} },
  partialSell: {
    label: 'Partial sell',
    question: 'What if I had sold part of my position?',
    params: [
      { key: 'pct', label: 'Sell', min: 5, max: 100, step: 5, suffix: '%' },
      { key: 'afterPeriods', label: 'After', min: 0, max: 365, step: 1, suffix: 'candles' },
    ],
    defaults: { pct: 50, afterPeriods: 7 },
  },
  shiftEntry: {
    label: 'Different entry',
    question: 'What if I had entered earlier or later?',
    params: [{ key: 'periods', label: 'Shift', min: -60, max: 60, step: 1, suffix: 'candles' }],
    defaults: { periods: -3 },
  },
  stopLoss: {
    label: 'Stop-loss',
    question: 'What if I had used a stop-loss?',
    params: [
      { key: 'pct', label: 'Stop', min: 1, max: 80, step: 1, suffix: '%' },
      { key: 'trailing', label: 'Trailing', min: 0, max: 1, step: 1, kind: 'bool' },
    ],
    defaults: { pct: 10, trailing: false },
  },
  takeProfit: {
    label: 'Take-profit',
    question: 'What if I had taken profit at a target?',
    params: [
      { key: 'pct', label: 'Target', min: 5, max: 1000, step: 5, suffix: '%' },
      { key: 'sellPct', label: 'Sell', min: 10, max: 100, step: 10, suffix: '%' },
    ],
    defaults: { pct: 50, sellPct: 100 },
  },
  volumeExit: {
    label: 'Volume-fade exit',
    question: 'What if I had exited when volume started declining?',
    params: [
      { key: 'short', label: 'Fast avg', min: 1, max: 30, step: 1, suffix: 'candles' },
      { key: 'long', label: 'Slow avg', min: 3, max: 90, step: 1, suffix: 'candles' },
      { key: 'dropPct', label: 'Drop', min: 10, max: 90, step: 5, suffix: '%' },
    ],
    defaults: { short: 3, long: 14, dropPct: 40 },
  },
  lp: {
    label: 'Provide liquidity',
    question: 'What if I had provided liquidity instead of holding?',
    params: [{ key: 'feeApr', label: 'Fee APR', min: 0, max: 500, step: 1, suffix: '%' }],
    defaults: { feeApr: 25 },
  },
  dca: {
    label: 'DCA',
    question: 'What if I had averaged in over time?',
    params: [
      { key: 'buys', label: 'Buys', min: 2, max: 52, step: 1 },
      { key: 'every', label: 'Every', min: 1, max: 60, step: 1, suffix: 'candles' },
    ],
    defaults: { buys: 4, every: 7 },
  },
  timeline: { label: 'My timeline', question: 'What if I had made these decisions?', params: [], defaults: { autoEntry: true } },
};

let counter = 0;
export function makeScenario(kind: ScenarioKind, colorIdx: number, overrides: Partial<Scenario> = {}): Scenario {
  const k = KINDS[kind];
  return {
    id: `${kind}-${Date.now().toString(36)}-${counter++}`,
    kind,
    name: k.label,
    color: COLORS[colorIdx % COLORS.length],
    enabled: true,
    params: { ...k.defaults },
    decisions: kind === 'timeline' ? [] : undefined,
    ...overrides,
  };
}

export function defaultScenarios(): Scenario[] {
  return [
    makeScenario('hold', 0, { id: 'hold', name: 'Hold (what happened)' }),
    makeScenario('timeline', 1, { id: 'timeline', name: 'My timeline' }),
    makeScenario('partialSell', 2, { name: 'Sell 50% after 7' }),
    makeScenario('stopLoss', 3, { name: 'Stop-loss 10%' }),
    makeScenario('stopLoss', 4, { name: 'Trailing stop 20%', params: { pct: 20, trailing: true } }),
    makeScenario('volumeExit', 5, { name: 'Exit on volume fade' }),
    makeScenario('shiftEntry', 6, { name: 'Enter 3 earlier' }),
    makeScenario('lp', 7, { name: 'LP instead of hold' }),
    makeScenario('takeProfit', 8, { name: 'Take profit +50%', enabled: false }),
    makeScenario('dca', 9, { name: 'DCA 4×', enabled: false }),
  ];
}

/** Darker, higher-contrast twins of the scenario colors for the light (paper) theme. */
const LIGHT: Record<string, string> = {
  '#efe9dc': '#14120f', '#e2471a': '#e2471a', '#f2b84b': '#b7791f', '#8fb8ff': '#2f5fd0', '#a6e27e': '#3f8f2a',
  '#c79bff': '#7a3fd1', '#5fd4c4': '#14857a', '#ff8fb1': '#c43a6b', '#d9cfbb': '#8a7a5a', '#7fd1ff': '#1d7fb3',
};
export const themeColor = (c: string, theme: 'dark' | 'light') => (theme === 'light' ? LIGHT[c.toLowerCase()] ?? c : c);
