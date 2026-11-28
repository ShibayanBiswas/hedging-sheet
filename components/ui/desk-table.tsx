"use client";

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";

import { cn } from "@/lib/cn";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { ungroup, volText } from "@/lib/format";
import { cellKey, displayCell, gridColumnLabel, tableRowLabel, type CellKind, type CellValue, type GridSpec, type KeyValueSpec, type TableSpec } from "@/lib/tables";

/** Raw number behind a cell, for tests that compare values beyond the shown digits. */
function rawValue(value: CellValue): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** The Primary SP Dashboard DataTable frame: the table scrolls inside it both ways, with an animated reveal. */
function TableFrame({
  children,
  testId,
  title,
  note,
  scrollRef,
}: {
  children: ReactNode;
  testId: string;
  title: string;
  note?: string;
  scrollRef?: React.Ref<HTMLDivElement>;
}) {
  return (
    <div className="w-full min-w-0" data-testid={testId}>
      <div className="relative min-w-0">
        <div ref={scrollRef} className="data-table-premium-wrap desk-table-scroll" tabIndex={0} role="region" aria-label={title}>
          {children}
        </div>
      </div>
      {note ? <p className="mt-2 font-ui text-caption italic text-muted">{note}</p> : null}
    </div>
  );
}

/** Numbers are right aligned; text and dates are left aligned. */
const rightAligned = (kind: CellKind) => kind !== "text" && kind !== "date";

function Cell({ value, kind, digits, label, cell }: { value: CellValue; kind: CellKind; digits?: number; label?: boolean; cell: string }) {
  const d = displayCell(value, kind, digits);
  return (
    <td
      className={cn(rightAligned(kind) && "text-right", label && "font-semibold")}
      title={d.title}
      data-cell={cell}
      data-value={rawValue(value)}
      data-kind={kind}
    >
      {d.text}
    </td>
  );
}

export type PairItem = { label: string; value: CellValue; kind: CellKind; digits?: number };

/**
 * Label and value pairs laid out across the full width: four pairs a row from 1024 px, two from 640 px, one on phones.
 * The columns share the width, so the table never scrolls sideways.
 */
export function PairsTable({ items, testId, title }: { items: PairItem[]; testId: string; title: string }) {
  const wide = useMediaQuery("(min-width: 1024px)");
  const medium = useMediaQuery("(min-width: 640px)");
  const perRow = wide ? 4 : medium ? 2 : 1;
  const rows = Array.from({ length: Math.ceil(items.length / perRow) }, (_, r) => items.slice(r * perRow, r * perRow + perRow));
  return (
    <div className="relative min-w-0">
    <div className="data-table-premium-wrap desk-table-scroll" data-testid={testId} tabIndex={0} role="region" aria-label={title}>
      <table className="data-table-premium hs-pairs">
        <colgroup>
          {Array.from({ length: perRow }, (_, i) => (
            <Fragment key={i}>
              <col style={{ width: `${42 / perRow}%` }} />
              <col style={{ width: `${58 / perRow}%` }} />
            </Fragment>
          ))}
        </colgroup>
        <tbody>
          {rows.map((pairs, r) => (
            <tr key={r}>
              {pairs.map((item) => {
                const d = displayCell(item.value, item.kind, item.digits);
                return (
                  <Fragment key={item.label}>
                    <th scope="row" data-cell={cellKey(item.label, "Item")}>
                      {item.label}
                    </th>
                    <td
                      className={cn(rightAligned(item.kind) && "text-right")}
                      title={d.title}
                      data-cell={cellKey(item.label, "Value")}
                      data-value={rawValue(item.value)}
                      data-kind={item.kind}
                    >
                      {d.text}
                    </td>
                  </Fragment>
                );
              })}
              {pairs.length < perRow ? <td colSpan={(perRow - pairs.length) * 2} aria-hidden /> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </div>
  );
}

export function TableCard({ spec, testId }: { spec: TableSpec; testId?: string }) {
  return (
    <TableFrame testId={testId ?? `table-${spec.id}`} title={spec.title} note={spec.note}>
      <table className="data-table-premium min-w-full">
        <thead>
          <tr className="hs-head-row">
            {spec.columns.map((c) => (
              <th key={c.key} className={cn(rightAligned(c.kind) && "text-right")} title={c.tip}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {spec.rows.map((row, r) => {
            const label = tableRowLabel(spec, row);
            return (
              <tr
                key={r}
                data-row={label}
                className={cn(r % 2 === 1 && "data-table-row-alt", spec.highlightRow === r && "hs-row-highlight", spec.totalRow === r && "hs-row-total")}
              >
                {spec.columns.map((c, i) => (
                  <Cell key={c.key} value={row[c.key] ?? null} kind={c.kind} digits={c.digits} label={i === 0} cell={cellKey(label, c.label)} />
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableFrame>
  );
}

/** Item and value pairs side by side on wide screens, so a two-column card is not stretched across the 1680 px of content. */
function usePairColumns(count: number): number {
  const two = useMediaQuery("(min-width: 1920px)");
  return Math.max(1, Math.min(count, two ? 2 : 1));
}

export function KeyValueCard({ spec }: { spec: KeyValueSpec }) {
  const columns = usePairColumns(spec.items.length);
  const rows = Math.ceil(spec.items.length / columns);
  const grouped = Array.from({ length: rows }, (_, r) => Array.from({ length: columns }, (_, c) => spec.items[c * rows + r]));
  return (
    <TableFrame testId={`table-${spec.id}`} title={spec.title} note={spec.note}>
      <table className="data-table-premium min-w-full">
        <thead>
          <tr>
            {Array.from({ length: columns }, (_, c) => (
              <Fragment key={c}>
                <th>Item</th>
                <th className="text-right">Value</th>
              </Fragment>
            ))}
          </tr>
        </thead>
        <tbody>
          {grouped.map((pairs, r) => (
            <tr key={pairs[0]!.label} data-row={pairs[0]!.label} className={cn(r % 2 === 1 && "data-table-row-alt")}>
              {pairs.map((item, c) => {
                if (!item) return <td key={c} colSpan={2} aria-hidden />;
                const d = displayCell(item.value, item.kind, item.digits);
                return (
                  <Fragment key={item.label}>
                    <td className="font-semibold" data-cell={cellKey(item.label, "Item")}>
                      {item.label}
                    </td>
                    <td className="text-right" title={d.title} data-cell={cellKey(item.label, "Value")} data-value={rawValue(item.value)}>
                      {d.text}
                    </td>
                  </Fragment>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </TableFrame>
  );
}

export type GridEdit = {
  /** Row label that becomes editable, such as Volatility. */
  rowLabel: string;
  /** Column key, then the new value as a decimal, or null to clear the override. */
  onChange: (columnKey: string, value: number | null) => void;
  /** The overrides the desk holds now, by column key. */
  overrides: Record<string, number>;
};

/** One editable cell. It shows what the desk holds, follows any change made elsewhere while idle, and commits on leaving. */
function GridEditCell({ shown, label, testId, onCommit }: { shown: string; label: string; testId: string; onCommit: (value: number) => void }) {
  const [draft, setDraft] = useState(shown);
  const [focused, setFocused] = useState(false);
  /** What it showed on arrival: leaving it unchanged stores nothing, so a shown value is never rounded into an override. */
  const shownOnFocus = useRef(shown);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mirror outside changes while the cell is idle
    if (!focused) setDraft(shown);
  }, [shown, focused]);

  return (
    <input
      className="w-20 rounded-lg border border-[color:var(--ar-border)] bg-[color:var(--ar-input-bg)] px-2 py-1 text-right font-ui text-caption tabular-nums outline-none focus:border-gold"
      inputMode="decimal"
      aria-label={label}
      value={draft}
      data-testid={testId}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => {
        setFocused(true);
        shownOnFocus.current = e.target.value;
      }}
      onBlur={(e) => {
        setFocused(false);
        if (e.target.value === shownOnFocus.current) return;
        // Text it cannot use stores nothing, and the cell goes back to what the desk holds once idle.
        const text = ungroup(e.target.value.replace(/[%\s]/g, ""));
        const n = text != null && /^(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : 0;
        if (n > 0) onCommit(n / 100);
      }}
    />
  );
}

/** A grid wider than this many columns renders only the columns in view, with spacers either side, so a book of 100 positions by 120 expiries scrolls. */
const WINDOW_COLUMNS = 240;
/** The fixed width of a windowed grid's columns, and of its field column. */
const WINDOW_COLUMN_PX = 132;
const WINDOW_LABEL_PX = 220;
const WINDOW_OVERSCAN = 8;

/** The columns in view of a windowed grid, from the scroll position: all of them for a grid of at most WINDOW_COLUMNS. */
function useColumnWindow(count: number) {
  const windowed = count > WINDOW_COLUMNS;
  const box = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState<[number, number]>([0, Math.min(count, 24)]);
  useEffect(() => {
    const el = box.current;
    if (!windowed || !el) return;
    const update = () => {
      const first = Math.max(0, Math.floor((el.scrollLeft - WINDOW_LABEL_PX) / WINDOW_COLUMN_PX) - WINDOW_OVERSCAN);
      const last = Math.min(count, Math.ceil((el.scrollLeft + el.clientWidth) / WINDOW_COLUMN_PX) + WINDOW_OVERSCAN);
      setRange((r) => (r[0] === first && r[1] === last ? r : [first, last]));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [windowed, count]);
  const [first, last] = windowed ? range : [0, count];
  return { windowed, box, first, last };
}

export function GridCard({ spec, edit }: { spec: GridSpec; edit?: GridEdit }) {
  const count = spec.columnLabels.length;
  const { windowed, box, first, last } = useColumnWindow(count);
  const shownColumns = (i: number) => i >= first && i < last;
  // The group bands over the columns in view, each cut to its part in view.
  const starts = spec.groups.map((_, k) => spec.groups.slice(0, k).reduce((a, g) => a + g.span, 0));
  const groups = spec.groups.flatMap((g, k) => {
    const from = Math.max(starts[k]!, first);
    const to = Math.min(starts[k]! + g.span, last);
    return to > from ? [{ label: g.label, span: to - from }] : [];
  });
  const spacer = (n: number, key: string, head = false) =>
    windowed && n > 0 ? (head ? <th key={key} aria-hidden style={{ width: n * WINDOW_COLUMN_PX }} /> : <td key={key} aria-hidden style={{ width: n * WINDOW_COLUMN_PX }} />) : null;
  return (
    <TableFrame testId={`table-${spec.id}`} title={spec.title} note={windowed ? `${spec.note ?? ""} ${count.toLocaleString("en-IN")} columns: scroll sideways to read them.`.trim() : spec.note} scrollRef={box}>
      <table
        className="data-table-premium hs-has-groups min-w-full"
        style={windowed ? { tableLayout: "fixed", width: WINDOW_LABEL_PX + count * WINDOW_COLUMN_PX } : undefined}
        data-windowed={windowed || undefined}
      >
        {windowed ? (
          <colgroup>
            <col style={{ width: WINDOW_LABEL_PX }} />
            {first > 0 ? <col style={{ width: first * WINDOW_COLUMN_PX }} /> : null}
            {Array.from({ length: last - first }, (_, k) => (
              <col key={k} style={{ width: WINDOW_COLUMN_PX }} />
            ))}
            {count - last > 0 ? <col style={{ width: (count - last) * WINDOW_COLUMN_PX }} /> : null}
          </colgroup>
        ) : null}
        <thead>
          <tr className="hs-group-row">
            <th>{spec.corner[0]}</th>
            {spacer(first, "lead", true)}
            {groups.map((g, k) => (
              <th key={`${g.label}-${k}`} colSpan={g.span} className="hs-strike-band">
                {g.label}
              </th>
            ))}
            {spacer(count - last, "trail", true)}
          </tr>
          <tr className="hs-head-row">
            <th>{spec.corner[1]}</th>
            {spacer(first, "lead", true)}
            {spec.columnLabels.map((label, i) =>
              shownColumns(i) ? (
                <th key={i} className="text-right">
                  {label}
                </th>
              ) : null,
            )}
            {spacer(count - last, "trail", true)}
          </tr>
        </thead>
        <tbody>
          {spec.rows.map((row, r) => {
            const editable = edit && row.label === edit.rowLabel && spec.columnKeys;
            return (
              <tr key={row.label} data-row={row.label} className={cn(r % 2 === 1 && "data-table-row-alt")}>
                <td className="font-semibold" data-cell={cellKey(row.label, spec.corner[1])}>
                  {row.label}
                </td>
                {spacer(first, "lead")}
                {row.values.map((v, i) => {
                  if (!shownColumns(i)) return null;
                  const overridden = row.overridden?.[i] ?? false;
                  const cell = cellKey(row.label, gridColumnLabel(spec, i));
                  if (!editable) {
                    const d = displayCell(v, row.kind, row.digits);
                    return (
                      <td
                        key={i}
                        className={cn("text-right", overridden && "hs-overridden-cell")}
                        title={overridden ? "Overridden" : d.title}
                        data-cell={cell}
                        data-value={rawValue(v)}
                      >
                        {d.text}
                      </td>
                    );
                  }
                  const key = spec.columnKeys![i]!;
                  const override = edit.overrides[key];
                  const surface = row.surface?.[i] ?? v;
                  // An override shows as typed; a surface value has many decimals and keeps its 2.
                  const shown = override != null ? volText(override * 100).text : typeof surface === "number" ? (surface * 100).toFixed(2) : "";
                  return (
                    <td key={i} className={cn("hs-edit-cell text-right", override != null && "hs-overridden-cell")} data-cell={cell} data-value={rawValue(v)}>
                      <div className="flex items-center justify-end gap-2">
                        <GridEditCell shown={shown} label={`${row.label} for ${spec.columnLabels[i]} leg ${i + 1}`} testId={`grid-edit-${key}`} onCommit={(value) => edit.onChange(key, value)} />
                        {override != null ? (
                          <button type="button" className="hs-overridden-badge" onClick={() => edit.onChange(key, null)} title="Reset To The Surface">
                            Overridden ×
                          </button>
                        ) : null}
                      </div>
                    </td>
                  );
                })}
                {spacer(count - last, "trail")}
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableFrame>
  );
}
