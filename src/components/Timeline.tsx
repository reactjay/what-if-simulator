import { useEffect, useRef } from 'react';
import {
  createChart,
  ColorType,
  CrosshairMode,
  PriceScaleMode,
  type IChartApi,
  type ISeriesApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { Candle, Decision, Trade } from '../lib/engine';
import { pricePrecision } from '../lib/format';

export type EquityLine = { id: string; name: string; color: string; equity: number[]; emphasize?: boolean };

type Props = {
  candles: Candle[];
  intrabar: boolean;
  lines: EquityLine[];
  cursorIdx: number;
  entryIdx: number;
  replay: boolean;
  decisions: Decision[];
  trades: Trade[];
  tradesColor: string;
  onCursor: (idx: number) => void;
  log: boolean;
  theme: Theme;
};

// Brand palette (mirrors CSS tokens): ink / ivory / signal.
const SIGNAL = '#e2471a';
type Theme = 'dark' | 'light';
const PAL = {
  dark: { fg: '#efe9dc', fgRgb: '239,233,220', muted: '#9a9286', label: '#2a2621' },
  light: { fg: '#14120f', fgRgb: '20,18,15', muted: '#5c5649', label: '#d9cfbb' },
};
const themeOptions = (t: Theme) => {
  const P = PAL[t];
  const crossLine = { color: `rgba(${P.fgRgb},0.35)`, width: 1 as const, style: 3 as const, labelBackgroundColor: P.label };
  return {
    layout: { textColor: P.muted },
    grid: { vertLines: { visible: false }, horzLines: { color: `rgba(${P.fgRgb},${t === 'light' ? 0.08 : 0.045})` } },
    crosshair: { mode: CrosshairMode.Normal, vertLine: crossLine, horzLine: crossLine },
    };
};
const base = {
  layout: {
    background: { type: ColorType.Solid, color: 'transparent' },
    fontFamily: "'Fragment Mono', ui-monospace, monospace",
    fontSize: 10.5,
    attributionLogo: false,
  },
  rightPriceScale: { borderVisible: false, minimumWidth: 86 },
  timeScale: { borderVisible: false, rightOffset: 4 },
  // let the page scroll normally over the charts; drag to pan, pinch / axis-drag to zoom
  handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
  handleScale: { mouseWheel: false, pinch: true, axisPressedMouseMove: { time: true, price: false } },
  autoSize: true,
};

function fade(hex: string, a: number) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function Timeline(p: Props) {
  const priceEl = useRef<HTMLDivElement>(null);
  const eqEl = useRef<HTMLDivElement>(null);
  const cursorPrice = useRef<HTMLDivElement>(null);
  const cursorEq = useRef<HTMLDivElement>(null);
  const charts = useRef<{ price: IChartApi; eq: IChartApi; priceSeries?: ISeriesApi<any>; vol?: ISeriesApi<'Histogram'>; lines: Map<string, ISeriesApi<'Line'>> } | null>(null);
  const latest = useRef(p);
  latest.current = p;

  // create charts once
  useEffect(() => {
    const price = createChart(priceEl.current!, { ...base, timeScale: { ...base.timeScale, visible: false } });
    const eq = createChart(eqEl.current!, base);
    charts.current = { price, eq, lines: new Map() };

    let syncing = false;
    const sync = (from: IChartApi, to: IChartApi) =>
      from.timeScale().subscribeVisibleLogicalRangeChange((r) => {
        if (syncing || !r) return;
        syncing = true;
        to.timeScale().setVisibleLogicalRange(r);
        syncing = false;
        placeCursor();
      });
    sync(price, eq);
    sync(eq, price);

    const onClick = (param: { time?: Time }) => {
      if (param.time === undefined) return;
      const idx = latest.current.candles.findIndex((c) => c.t === (param.time as number));
      if (idx >= 0) latest.current.onCursor(idx);
    };
    price.subscribeClick(onClick);
    eq.subscribeClick(onClick);

    let lastW = 0;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0].contentRect.width);
      if (w !== lastW) {
        lastW = w;
        requestAnimationFrame(fitAll);
      }
      placeCursor();
    });
    ro.observe(priceEl.current!);
    return () => {
      ro.disconnect();
      price.remove();
      eq.remove();
      charts.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function fitAll() {
    const c = charts.current;
    const n = latest.current.candles.length;
    if (!c || !n) return;
    const range = { from: -0.5, to: n - 0.5 + 3 };
    c.price.timeScale().setVisibleLogicalRange(range);
    c.eq.timeScale().setVisibleLogicalRange(range);
  }

  function placeCursor() {
    const c = charts.current;
    const { candles, cursorIdx } = latest.current;
    if (!c || !candles[cursorIdx]) return;
    const t = candles[cursorIdx].t as UTCTimestamp;
    for (const [chart, el] of [
      [c.price, cursorPrice.current],
      [c.eq, cursorEq.current],
    ] as const) {
      const x = chart.timeScale().timeToCoordinate(t);
      if (!el) continue;
      if (x === null) el.style.display = 'none';
      else {
        el.style.display = 'block';
        el.style.transform = `translateX(${x}px)`;
      }
    }
  }

  // price + volume series (rebuild when the asset/series type changes)
  useEffect(() => {
    const c = charts.current!;
    if (c.priceSeries) c.price.removeSeries(c.priceSeries);
    if (c.vol) c.price.removeSeries(c.vol);
    const F = PAL[p.theme].fg;
    const FR = PAL[p.theme].fgRgb;
    const prec = pricePrecision(p.candles.length ? p.candles[p.candles.length - 1].c : 1);
    const priceFormat = { type: 'price' as const, precision: prec, minMove: Math.pow(10, -prec) };
    // prices can't go below zero: clamp the autoscale floor so tiny-priced tokens never show negative ticks
    const autoscaleInfoProvider = (orig: () => any) => {
      const r = orig();
      if (r?.priceRange) r.priceRange.minValue = Math.max(0, r.priceRange.minValue);
      return r;
    };
    c.priceSeries = p.intrabar
      ? c.price.addCandlestickSeries({ upColor: F, downColor: SIGNAL, borderVisible: false, wickUpColor: `rgba(${FR},0.6)`, wickDownColor: 'rgba(226,71,26,0.7)', priceFormat, autoscaleInfoProvider })
      : c.price.addAreaSeries({ lineColor: F, topColor: `rgba(${FR},0.16)`, bottomColor: `rgba(${FR},0)`, lineWidth: 2, priceFormat, crosshairMarkerBackgroundColor: SIGNAL, crosshairMarkerBorderColor: F, autoscaleInfoProvider });
    c.vol = c.price.addHistogramSeries({ priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
    c.price.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    c.priceSeries.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.22 } });
  }, [p.intrabar, p.candles, p.theme]);

  // data + markers
  useEffect(() => {
    const c = charts.current!;
    if (!c.priceSeries || !c.vol) return;
    const end = p.replay ? p.cursorIdx : p.candles.length - 1;
    const visible = (i: number) => i <= end;
    const time = (i: number) => p.candles[i].t as UTCTimestamp;

    c.priceSeries.setData(
      p.candles.map((k, i) =>
        !visible(i) ? { time: time(i) } : p.intrabar ? { time: time(i), open: k.o, high: k.h, low: k.l, close: k.c } : { time: time(i), value: k.c },
      ),
    );
    c.vol.setData(p.candles.map((k, i) => (!visible(i) ? { time: time(i) } : { time: time(i), value: k.v, color: k.c >= k.o ? `rgba(${PAL[p.theme].fgRgb},0.16)` : 'rgba(226,71,26,0.32)' })));

    const markers: SeriesMarker<Time>[] = [];
    if (p.candles[p.entryIdx] && visible(p.entryIdx)) markers.push({ time: time(p.entryIdx), position: 'belowBar', color: PAL[p.theme].fg, shape: 'arrowUp', text: 'ENTRY' });
    for (const d of p.decisions) {
      if (!p.candles[d.idx] || !visible(d.idx)) continue;
      markers.push({ time: time(d.idx), position: d.action === 'buy' ? 'belowBar' : 'aboveBar', color: SIGNAL, shape: 'circle', text: `${d.action === 'buy' ? 'BUY' : 'SELL'} ${d.pct}%` });
    }
    for (const t of p.trades) {
      if (!visible(t.idx) || t.reason === 'Entry' || t.reason.startsWith('Decision')) continue;
      markers.push({ time: time(t.idx), position: t.side === 'sell' ? 'aboveBar' : 'belowBar', color: p.tradesColor, shape: t.side === 'sell' ? 'arrowDown' : 'arrowUp', text: t.side === 'sell' ? 'EXIT' : t.side === 'lp-in' ? 'LP' : 'BUY' });
    }
    markers.sort((a, b) => (a.time as number) - (b.time as number));
    c.priceSeries.setMarkers(markers);

    // equity lines
    const keep = new Set(p.lines.map((l) => l.id));
    for (const [id, s] of c.lines) if (!keep.has(id)) {
      c.eq.removeSeries(s);
      c.lines.delete(id);
    }
    for (const l of p.lines) {
      let s = c.lines.get(l.id);
      if (!s) {
        s = c.eq.addLineSeries({ lineWidth: 2, priceLineVisible: false, lastValueVisible: true, priceFormat: { type: 'price', precision: 0, minMove: 1 } });
        c.lines.set(l.id, s);
      }
      s.applyOptions({ color: l.emphasize || l.id === 'hold' ? l.color : fade(l.color, 0.5), lineWidth: l.emphasize ? 3 : l.id === 'hold' ? 2 : 1.5 as any, lineStyle: l.id === 'hold' ? 2 : 0, title: '' });
      s.setData(l.equity.map((v, i) => (!visible(i) ? { time: time(i) } : { time: time(i), value: v })));
    }
    requestAnimationFrame(placeCursor);
  }, [p.candles, p.intrabar, p.lines, p.cursorIdx, p.replay, p.entryIdx, p.decisions, p.trades, p.tradesColor, p.theme]);

  useEffect(() => {
    const c = charts.current!;
    c.price.applyOptions(themeOptions(p.theme));
    c.eq.applyOptions(themeOptions(p.theme));
  }, [p.theme]);

  useEffect(() => {
    const c = charts.current!;
    const mode = p.log ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal;
    c.price.priceScale('right').applyOptions({ mode });
    c.eq.priceScale('right').applyOptions({ mode });
  }, [p.log, p.candles]);

  // fit when a new series loads
  useEffect(() => {
    requestAnimationFrame(fitAll);
  }, [p.candles]);

  return (
    <div className="timeline-charts">
      <div className="chart-wrap price">
        <div ref={priceEl} className="chart" />
        <div ref={cursorPrice} className="cursor-line" />
        <span className="chart-label">
          <i>01</i> Price &amp; volume
        </span>
      </div>
      <div className="chart-wrap equity">
        <div ref={eqEl} className="chart" />
        <div ref={cursorEq} className="cursor-line" />
        <span className="chart-label">
          <i>02</i> Portfolio value by alternate history · USD
        </span>
      </div>
    </div>
  );
}
