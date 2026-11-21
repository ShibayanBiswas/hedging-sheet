"use client";

import { useMemo, useState } from "react";
import { m, useReducedMotion } from "framer-motion";
import { deskFade } from "@/lib/motion";
import { Area, ComposedChart, Line, ReferenceArea, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { clientReturn } from "@/lib/engine/structure";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import type { HedgingResult } from "@/lib/engine/types";
import { fmtNumber, fmtPercent } from "@/lib/format";

const PAYOFF = "#b8860b";
const UNDERLYING = "var(--accent)";

type TooltipRow = { name?: string; value?: number; color?: string; dataKey?: string };

function PayoffTooltip({ active, payload, label, underlying }: { active?: boolean; payload?: TooltipRow[]; label?: number | string; underlying: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip chart-tooltip-animated whitespace-nowrap">
      <p className="text-caption font-bold uppercase tracking-[0.2em] text-gold-dark">
        {underlying} Move {fmtPercent(Number(label), 1)}
      </p>
      {payload.map((entry) => (
        <p key={entry.dataKey} className="mt-1 font-ui text-body font-semibold" style={{ color: entry.color }}>
          {entry.name}: {entry.dataKey === "level" ? fmtNumber(entry.value ?? 0, 0) : fmtPercent(entry.value ?? 0, 2)}
        </p>
      ))}
    </div>
  );
}

/** Payoff and underlying chart in the Primary SP Dashboard style: gradient payoff area, kink markers, protection band. */
export function PayoffUnderlyingChart({ result }: { result: HedgingResult }) {
  const reduce = useReducedMotion();
  const phone = useMediaQuery("(max-width: 639px)");
  const inputs = result.inputs;
  const start = result.structure.startLevel;
  const u = result.underlyingLabel;
  const payoff = result.structure.payoff;
  const [moveText, setMoveText] = useState("0");
  const move = Number.isFinite(Number.parseFloat(moveText)) ? Number.parseFloat(moveText) / 100 : 0;

  // With no payoff rows the book draws its own payoff, with no protection band, over its positions give or take 20 points.
  const custom = payoff.bookOnly;
  const protection = payoff.protection ?? 0;
  const levels = useMemo(() => result.structure.strikes.map((s) => s.percent / 100 - 1), [result.structure.strikes]);
  const bottom = custom ? Math.min(-0.6, Math.min(...levels) - 0.2) : -0.6;

  const data = useMemo(() => {
    const top = custom ? Math.max(0.6, Math.max(...levels) + 0.2) : Math.max((payoff.targetLevel ?? 0) + 0.2, 0.3);
    const points = new Set<number>();
    for (let x = bottom; x <= top + 1e-9; x += 0.005) points.add(Math.round(x * 10000) / 10000);
    for (const z of levels) points.add(Math.round(z * 10000) / 10000);
    // Just below each Step, where the payoff drops.
    for (const row of payoff.rows) if (row.kind === "step") points.add(Math.round((row.level / 100 - 1 - 0.0001) * 10000) / 10000);
    return [...points]
      .sort((a, b) => a - b)
      .map((z) => ({ z, payoff: clientReturn(inputs, z), level: start * (1 + z) }));
  }, [bottom, custom, inputs, levels, start, payoff]);

  // A level two legs share is one kink.
  const kinks = useMemo(() => [...new Set(levels)].filter((z) => z >= bottom), [bottom, levels]);

  return (
    <div className="flex w-full flex-col gap-3" data-testid="payoff-chart">
      <div className="grid w-full gap-2 sm:grid-cols-3">
        <div>
          <p className="label-chip mb-2">{u} Move %</p>
          <div className="relative">
            <input
              className="hs-input w-full pr-8"
              inputMode="decimal"
              value={moveText}
              aria-label={`${u} Move %`}
              data-testid="payoff-move"
              onChange={(e) => {
                if (e.target.value === "" || /^-?\d*\.?\d*$/.test(e.target.value)) setMoveText(e.target.value);
              }}
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-ui text-body font-semibold text-muted">%</span>
          </div>
        </div>
        <div>
          <p className="label-chip mb-2">{u} Level</p>
          <p className="hs-output" data-testid="payoff-level">{fmtNumber(start * (1 + move), 0)}</p>
        </div>
        <div>
          <p className="label-chip mb-2">Client Return</p>
          <p className="hs-output" data-testid="payoff-return">{fmtPercent(clientReturn(inputs, move))}</p>
        </div>
      </div>
      <div className="chart-shell w-full p-2">
        <div className="chart-plot-surface h-[min(52dvh,420px)] min-h-[300px] w-full rounded-2xl">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={phone ? { top: 16, right: 8, left: 4, bottom: 36 } : { top: 20, right: 58, left: 20, bottom: 36 }}>
              <defs>
                <linearGradient id="hsPayoffGradient" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor={PAYOFF} stopOpacity={0.55} />
                  <stop offset="100%" stopColor={PAYOFF} stopOpacity={0.03} />
                </linearGradient>
              </defs>
              {custom || !(protection > 0) ? null : (
                <ReferenceArea
                  x1={-protection}
                  x2={0}
                  yAxisId="payoff"
                  fill="#10b981"
                  fillOpacity={0.08}
                  stroke="#10b981"
                  strokeOpacity={0.25}
                  label={{ value: "Protection", position: "insideTop", fill: "#047857", fontSize: 12, fontWeight: 600 }}
                />
              )}
              <ReferenceLine y={0} yAxisId="payoff" stroke="var(--ar-chart-border)" strokeDasharray="4 4" />
              <ReferenceLine x={move} yAxisId="payoff" stroke={UNDERLYING} strokeOpacity={0.5} strokeDasharray="4 4" />
              <XAxis
                dataKey="z"
                type="number"
                domain={["dataMin", "dataMax"]}
                tickFormatter={(v: number) => fmtPercent(v, 0)}
                stroke="var(--ar-chart-tick)"
                tick={{ fontSize: 12 }}
                tickCount={phone ? 4 : 9}
                minTickGap={phone ? 28 : 12}
                label={{ value: `${u} Performance`, position: "insideBottom", offset: -18, fill: "var(--ar-chart-tick)", fontSize: 12, fontWeight: 600 }}
              />
              <YAxis
                yAxisId="payoff"
                tickFormatter={(v: number) => fmtPercent(v, 0)}
                stroke={PAYOFF}
                tick={{ fontSize: 12, fill: PAYOFF }}
                tickCount={phone ? 4 : 6}
                width={phone ? 48 : 58}
                label={{ value: "Client Return", angle: -90, position: "insideLeft", fill: PAYOFF, fontSize: 12, fontWeight: 600 }}
              />
              <YAxis
                yAxisId="level"
                orientation="right"
                tickFormatter={(v: number) => fmtNumber(v, 0)}
                stroke={UNDERLYING}
                tick={{ fontSize: 12, fill: UNDERLYING }}
                tickCount={phone ? 4 : 6}
                width={phone ? 52 : 64}
                label={{ value: `${u} Level`, angle: 90, position: "insideRight", fill: UNDERLYING, fontSize: 12, fontWeight: 600 }}
              />
              <Tooltip content={<PayoffTooltip underlying={u} />} cursor={{ stroke: "var(--ar-chart-border)" }} isAnimationActive={false} />
              {kinks.map((z) => (
                <ReferenceDot key={z} x={z} y={clientReturn(inputs, z)} yAxisId="payoff" r={5} fill={PAYOFF} stroke="#fff" strokeWidth={2} />
              ))}
              <Area
                yAxisId="payoff"
                type="linear"
                dataKey="payoff"
                name="Client Return"
                stroke={PAYOFF}
                strokeWidth={2.5}
                fill="url(#hsPayoffGradient)"
                isAnimationActive={!reduce}
                animationDuration={900}
                activeDot={{ r: 5, fill: PAYOFF, stroke: "#fff", strokeWidth: 2 }}
              />
              <Line
                yAxisId="level"
                type="linear"
                dataKey="level"
                name={`${u} Level`}
                stroke={UNDERLYING}
                strokeWidth={2}
                strokeOpacity={0.75}
                dot={false}
                isAnimationActive={!reduce}
                animationDuration={900}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
      <m.div className="flex flex-wrap gap-4 font-ui text-caption text-muted" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={deskFade}>
        <span className="inline-flex items-center gap-2">
          <span className="inline-block w-6 border-t-[3px]" style={{ borderColor: PAYOFF }} aria-hidden />
          Client Return · Left Axis
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="inline-block w-6 border-t-[3px]" style={{ borderColor: UNDERLYING }} aria-hidden />
          {u} Level · Right Axis
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: PAYOFF }} aria-hidden />
          Strikes · Where The Slope Turns
        </span>
        {custom || !(protection > 0) ? null : (
          <span className="inline-flex items-center gap-2">
            <span className="inline-block h-2.5 w-4 rounded-sm border border-emerald-600" aria-hidden />
            Protection Band
          </span>
        )}
        <span className="italic">
          Start {u} Level <strong className="not-italic text-ink">{fmtNumber(start, 0)}</strong>
        </span>
      </m.div>
    </div>
  );
}
