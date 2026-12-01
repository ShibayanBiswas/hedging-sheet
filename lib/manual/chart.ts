/**
 * The geometry of a payoff picture, shared by the Guide PDF (lib/pdf/guide-pdf.tsx) and the Guide page
 * (components/guide/guide-reader.tsx), so both draw the same chart: the client's return against the final level, with the zero
 * line, the start level, gridlines, the gain and the loss shaded apart, and a numbered marker at each kink.
 */

export type ChartOptions = {
  width: number;
  height: number;
  /** The final levels shown, % of the start level. */
  from?: number;
  to?: number;
  /** Kinks to mark, level % and their label; markers too close together are spread along a row above the plot. */
  kinks?: Array<{ level: number; label: string }>;
  /** Room for the axis labels. */
  pad?: { left: number; right: number; top: number; bottom: number };
  /** How wide a marker's badge is drawn, so neighbours never touch. */
  badge?: number;
};

export type ChartGeometry = {
  width: number;
  height: number;
  plot: { left: number; top: number; right: number; bottom: number };
  /** The payoff as SVG points. */
  line: string;
  /** The gain above the zero line and the loss below it, as closed polygons. */
  gain: string;
  loss: string;
  zeroY: number;
  /** The start level, 100%, when it is on the chart. */
  startX: number | null;
  xTicks: Array<{ x: number; label: string }>;
  yTicks: Array<{ y: number; label: string }>;
  /** Each kink's point on the curve and the marker that names it, numbered from 1. */
  markers: Array<{ n: number; label: string; x: number; y: number; badgeX: number; badgeY: number }>;
};

const fmt = (x: number) => `${+x.toFixed(2)}%`;

/** A round step for about `count` gridlines across `span`. */
function niceStep(span: number, count: number): number {
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw);
  return step ?? 10 * mag;
}

/** The chart for a curve of [level %, return] points, every 1% from 0% to 300% as exampleFacts gives it. */
export function payoffChart(curve: Array<[number, number]>, o: ChartOptions): ChartGeometry {
  const from = o.from ?? 0;
  const to = o.to ?? 300;
  const pad = o.pad ?? { left: 34, right: 8, top: o.kinks?.length ? 22 : 8, bottom: 16 };
  const plot = { left: pad.left, top: pad.top, right: o.width - pad.right, bottom: o.height - pad.bottom };
  const pts = curve.filter(([l, r]) => l >= from && l <= to && Number.isFinite(r));
  const ys = pts.map(([, r]) => r * 100);
  const step = niceStep(Math.max(1, Math.max(0, ...ys) - Math.min(0, ...ys)), 4);
  const lo = Math.floor(Math.min(0, ...ys) / step) * step;
  const hi = Math.max(lo + step, Math.ceil(Math.max(0, ...ys) / step) * step);
  const x = (l: number) => plot.left + ((l - from) / (to - from)) * (plot.right - plot.left);
  const y = (pctReturn: number) => plot.bottom - ((pctReturn - lo) / (hi - lo)) * (plot.bottom - plot.top);
  const p = (n: number) => n.toFixed(1);
  const line = pts.map(([l, r]) => `${p(x(l))},${p(y(r * 100))}`).join(" ");
  const zeroY = y(0);
  const band = (keep: (v: number) => number) =>
    [`${p(x(pts[0]![0]))},${p(zeroY)}`, ...pts.map(([l, r]) => `${p(x(l))},${p(y(keep(r * 100)))}`), `${p(x(pts[pts.length - 1]![0]))},${p(zeroY)}`].join(" ");
  const xStep = to - from > 200 ? 50 : to - from > 100 ? 25 : 10;
  const xTicks: ChartGeometry["xTicks"] = [];
  for (let l = Math.ceil(from / xStep) * xStep; l <= to; l += xStep) xTicks.push({ x: x(l), label: `${l}%` });
  const yTicks: ChartGeometry["yTicks"] = [];
  for (let v = lo; v <= hi + 1e-9; v += step) yTicks.push({ y: y(v), label: fmt(v) });

  // Markers sit in a row above the plot, each over its kink unless that would crowd the one before.
  const badge = o.badge ?? 12;
  const markers: ChartGeometry["markers"] = [];
  const kinks = (o.kinks ?? []).filter((k) => k.level >= from && k.level <= to).sort((a, b) => a.level - b.level);
  let last = -Infinity;
  kinks.forEach((k, i) => {
    const at = curve.find(([l]) => l === Math.round(k.level));
    const kx = x(k.level);
    const badgeX = Math.min(plot.right - badge / 2, Math.max(kx, last + badge + 2));
    last = badgeX;
    markers.push({ n: i + 1, label: k.label, x: kx, y: y((at?.[1] ?? 0) * 100), badgeX, badgeY: plot.top - badge / 2 - 3 });
  });
  return { width: o.width, height: o.height, plot, line, gain: band((v) => Math.max(0, v)), loss: band((v) => Math.min(0, v)), zeroY, startX: from <= 100 && to >= 100 ? x(100) : null, xTicks, yTicks, markers };
}
