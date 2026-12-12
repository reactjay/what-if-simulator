/** Tiny inline equity curve. Downsamples to keep the DOM light. */
export function Sparkline({ values, color, width = 84, height = 26, base }: { values: number[]; color: string; width?: number; height?: number; base?: number }) {
  if (values.length < 2) return <svg width={width} height={height} />;
  const step = Math.max(1, Math.floor(values.length / 60));
  const pts = values.filter((_, i) => i % step === 0 || i === values.length - 1);
  const lo = Math.min(...pts, base ?? Infinity);
  const hi = Math.max(...pts, base ?? -Infinity);
  const span = hi - lo || 1;
  const x = (i: number) => (i / (pts.length - 1)) * (width - 2) + 1;
  const y = (v: number) => height - 2 - ((v - lo) / span) * (height - 4);
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  return (
    <svg width={width} height={height} className="spark" aria-hidden>
      {base !== undefined && <line x1="0" x2={width} y1={y(base)} y2={y(base)} stroke="var(--rule-on-ink)" strokeDasharray="2 3" />}
      <path d={d} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(pts.length - 1)} cy={y(pts[pts.length - 1])} r="2" fill={color} />
    </svg>
  );
}
