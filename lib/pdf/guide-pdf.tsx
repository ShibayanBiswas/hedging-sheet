import type { ReactElement, ReactNode } from "react";
import { Circle, Document, Line, Link, Page, Polygon, Polyline, StyleSheet, Svg, Text, View, type DocumentProps } from "@react-pdf/renderer";

import { EXCEL_THEME } from "@/lib/excel/export-theme";
import { payoffChart } from "@/lib/manual/chart";
import {
  exampleFacts,
  FIELD_HELP,
  GROUP_HELP,
  GROUP_LABEL,
  HELP_LABELS,
  MANUAL,
  MANUAL_SUBTITLE,
  MANUAL_TITLE,
  MONEY_PICTURE,
  OWNER_EXAMPLE,
  storyFacts,
  type CalloutTone,
  type HelpKey,
  type ManualBlock,
  type ManualExample,
  type ManualPart,
  type ManualSection,
  type ManualStory,
} from "@/lib/manual/content";
import { pdfText } from "@/lib/pdf/blocks";
import { BrandHeader, BrandLogo, HEADER_HEIGHT, logoSrc } from "@/lib/pdf/brand";

/**
 * The Guide on the Logic Atlas as a portrait A4 PDF, from the same content as docs/MANUAL.md and the Guide page: a cover, a
 * contents page with page numbers, each part opened by a maroon band, every field as a card, callouts for Tip, Example, For The
 * Desk and Watch Out, numbered steps, story cards, and a payoff chart drawn for every worked example. The Anand Rathi Wealth
 * header and a Page x Of y footer sit on every page after the cover, which carries the wordmark itself.
 *
 * Built only from the PDF's own fonts, Helvetica and Times, so nothing is fetched. Every colour is the Excel theme's maroon and
 * gold, and every box also carries its name in text and its own border, so a black and white print reads the same.
 *
 * The contents' page numbers need the finished layout: each section heading notes its page as the layout places it, and the
 * contents read those notes when @react-pdf resolves the page numbers of every page, after the last one is laid out.
 */

/** Words break at spaces only: the Guide never hyphenates. */
const whole = (word: string) => [word];

const hex = (argb: string) => `#${argb.slice(2)}`;
const C = {
  maroon: hex(EXCEL_THEME.maroon),
  maroonDeep: hex(EXCEL_THEME.maroonDeep),
  maroonSoft: hex(EXCEL_THEME.maroonSoft),
  gold: hex(EXCEL_THEME.gold),
  goldRich: hex(EXCEL_THEME.goldRich),
  goldSoft: hex(EXCEL_THEME.goldSoft),
  goldPale: hex(EXCEL_THEME.goldPale),
  ivory: hex(EXCEL_THEME.ivory),
  ink: hex(EXCEL_THEME.ink),
  inkSoft: hex(EXCEL_THEME.inkSoft),
  muted: hex(EXCEL_THEME.muted),
  border: hex(EXCEL_THEME.border),
  rule: hex(EXCEL_THEME.rule),
  goldDark: "#8a6d1f",
  white: "#ffffff",
};

const PAGE_W = 595.28;
const SIDES = 44;
const CONTENT_W = PAGE_W - 2 * SIDES;
const STORY_CHART_W = 230;

const s = StyleSheet.create({
  page: { paddingTop: HEADER_HEIGHT + 16, paddingBottom: 50, paddingHorizontal: SIDES, fontFamily: "Helvetica", fontSize: 9, color: C.ink },
  cover: { fontFamily: "Helvetica", color: C.ink, backgroundColor: C.white },
  footer: { position: "absolute", bottom: 18, left: SIDES, right: SIDES, flexDirection: "row", justifyContent: "space-between", alignItems: "center", fontSize: 7, color: C.muted, borderTopWidth: 0.75, borderTopColor: C.gold, paddingTop: 5 },
  footerLeft: { flexDirection: "row", alignItems: "center" },
  footerMark: { width: 5, height: 5, backgroundColor: C.maroon, marginRight: 5 },

  // Line heights sit on each text style: one inherited from the page compounds on the fixed header and footer.
  p: { marginBottom: 7, fontSize: 9, lineHeight: 1.4 },
  text: { fontSize: 9, lineHeight: 1.4 },
  strong: { fontFamily: "Helvetica-Bold" },
  caps: { fontFamily: "Helvetica-Bold", fontSize: 6.5, letterSpacing: 1.2 },

  partBand: { marginHorizontal: -SIDES, marginTop: -6, marginBottom: 0, paddingHorizontal: SIDES, paddingTop: 24, paddingBottom: 22, backgroundColor: C.maroon },
  partRule: { marginHorizontal: -SIDES, height: 3, backgroundColor: C.gold, marginBottom: 18 },
  partKicker: { fontFamily: "Helvetica-Bold", fontSize: 8, letterSpacing: 2.5, color: C.gold, marginBottom: 6 },
  partTitle: { fontFamily: "Times-Bold", fontSize: 28, color: C.white, lineHeight: 1.1, marginBottom: 6 },
  partSummary: { fontSize: 10, color: C.goldSoft, lineHeight: 1.45, maxWidth: 420 },

  sectionHead: { flexDirection: "row", alignItems: "center", marginTop: 14, marginBottom: 4 },
  sectionBar: { width: 4, height: 22, backgroundColor: C.maroon, marginRight: 9 },
  sectionStep: { width: 22, height: 22, borderRadius: 11, backgroundColor: C.gold, color: C.maroonDeep, fontFamily: "Helvetica-Bold", fontSize: 11, textAlign: "center", paddingTop: 5, marginRight: 9 },
  sectionTitle: { fontFamily: "Times-Bold", fontSize: 17, color: C.maroon, lineHeight: 1.15, flex: 1 },
  pageNote: { position: "absolute", top: 0, left: 0, fontSize: 1 },
  sectionRule: { height: 0.75, backgroundColor: C.rule, marginBottom: 10 },

  li: { flexDirection: "row", marginBottom: 3 },
  bullet: { width: 12, color: C.goldDark, fontFamily: "Helvetica-Bold" },

  step: { flexDirection: "row", marginBottom: 7 },
  stepNum: { width: 18, height: 18, borderRadius: 9, backgroundColor: C.maroon, color: C.white, fontFamily: "Helvetica-Bold", fontSize: 8.5, textAlign: "center", paddingTop: 4.2, marginRight: 9 },
  stepTitle: { fontFamily: "Helvetica-Bold", fontSize: 9.5, color: C.maroon, marginBottom: 1 },

  table: { marginBottom: 9, borderWidth: 0.75, borderColor: C.border, borderRadius: 3 },
  tr: { flexDirection: "row", borderTopWidth: 0.5, borderTopColor: C.border },
  thRow: { flexDirection: "row", backgroundColor: C.maroon },
  th: { flexGrow: 1, flexBasis: 0, paddingVertical: 4, paddingHorizontal: 5, fontFamily: "Helvetica-Bold", fontSize: 7.5, color: C.white },
  td: { flexGrow: 1, flexBasis: 0, paddingVertical: 3.5, paddingHorizontal: 5, fontSize: 7.8, lineHeight: 1.3 },

  callout: { marginBottom: 10, paddingTop: 8, paddingBottom: 2, paddingHorizontal: 10, borderLeftWidth: 3, borderRadius: 3 },
  calloutLabel: { flexDirection: "row", alignItems: "center", marginBottom: 4 },
  calloutDot: { width: 11, height: 11, borderRadius: 5.5, marginRight: 5, color: C.white, fontFamily: "Helvetica-Bold", fontSize: 7, textAlign: "center", paddingTop: 2 },

  group: { flexDirection: "row", marginBottom: 12, backgroundColor: C.goldPale, borderLeftWidth: 3, borderLeftColor: C.gold, paddingVertical: 9, paddingHorizontal: 11 },
  groupText: { fontFamily: "Times-Roman", fontSize: 11.5, lineHeight: 1.4, color: C.inkSoft },

  card: { marginBottom: 9, borderWidth: 0.75, borderColor: C.border, borderLeftWidth: 3, borderLeftColor: C.maroon, borderRadius: 3 },
  cardHead: { flexDirection: "row", alignItems: "center", paddingVertical: 5, paddingHorizontal: 8, backgroundColor: C.ivory, borderBottomWidth: 0.5, borderBottomColor: C.border },
  infoDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: C.maroon, color: C.maroon, fontFamily: "Times-Bold", fontSize: 8, textAlign: "center", paddingTop: 1.2, marginRight: 6 },
  cardTitle: { fontFamily: "Helvetica-Bold", fontSize: 10, color: C.maroon },
  cardRow: { flexDirection: "row", paddingVertical: 3, paddingHorizontal: 8, borderTopWidth: 0.4, borderTopColor: C.ivory },
  cardLabel: { width: 112, fontFamily: "Helvetica-Bold", fontSize: 6.6, letterSpacing: 0.7, color: C.goldDark, paddingTop: 1.4 },
  cardText: { flex: 1, fontSize: 8.4, lineHeight: 1.35 },

  story: { marginBottom: 14, borderWidth: 1, borderColor: C.goldRich, borderRadius: 5 },
  storyHead: { backgroundColor: C.maroonSoft, paddingVertical: 7, paddingHorizontal: 10, borderTopLeftRadius: 5, borderTopRightRadius: 5, borderBottomWidth: 0.75, borderBottomColor: C.goldRich },
  storyTitle: { fontFamily: "Times-Bold", fontSize: 13, color: C.maroon },
    storyCell: { paddingBottom: 7, flexDirection: "row" },
  storyNum: { width: 14, height: 14, borderRadius: 7, backgroundColor: C.gold, color: C.maroonDeep, fontFamily: "Helvetica-Bold", fontSize: 7.5, textAlign: "center", paddingTop: 2.6, marginRight: 6 },

  example: { marginBottom: 14, borderTopWidth: 1.5, borderTopColor: C.gold, paddingTop: 7 },
  exampleTitle: { fontFamily: "Times-Bold", fontSize: 12.5, color: C.maroon, marginBottom: 3 },
  muted: { color: C.muted },

  term: { width: "50%", paddingRight: 10, marginBottom: 6 },
  termName: { fontFamily: "Helvetica-Bold", fontSize: 8.6, color: C.maroon, marginBottom: 1 },
  q: { flexDirection: "row", marginBottom: 2 },
  qMark: { width: 15, height: 15, borderRadius: 3, backgroundColor: C.maroon, color: C.white, fontFamily: "Helvetica-Bold", fontSize: 8, textAlign: "center", paddingTop: 3, marginRight: 7 },
});

/** Each callout's name, its mark, and how it is told apart in colour and in black and white: fill, rule and border. */
const TONE: Record<CalloutTone, { name: string; mark: string; bar: string; fill: string; label: string; dashed?: boolean }> = {
  tip: { name: "TIP", mark: "+", bar: C.gold, fill: C.goldPale, label: C.goldDark },
  example: { name: "EXAMPLE", mark: "#", bar: C.inkSoft, fill: C.ivory, label: C.inkSoft },
  desk: { name: "FOR THE DESK", mark: "D", bar: C.maroon, fill: C.white, label: C.maroon, dashed: true },
  watch: { name: "WATCH OUT", mark: "!", bar: C.maroonDeep, fill: C.maroonSoft, label: C.maroonDeep },
};

// ------------------------------------------------------------------ tables, charts and pictures

/**
 * Each column takes room by the longest text it holds, within bounds, so a short first column stays short; and never less than
 * its longest word needs, as the Guide breaks lines at spaces only.
 */
function columnWeights(head: string[], rows: string[][]): number[] {
  return head.map((h, k) => {
    const cells = [h, ...rows.map((r) => r[k] ?? "")];
    const longest = Math.max(...cells.map((c) => c.length));
    const word = Math.max(...cells.flatMap((c) => c.split(/\s+/).map((w) => w.length)));
    return Math.max(Math.min(60, Math.max(10, longest)), word * 1.35);
  });
}

function Table({ head, rows, widths }: { head: string[]; rows: string[][]; widths?: number[] }) {
  const weights = widths ?? columnWeights(head, rows);
  const grow = (k: number) => ({ flexGrow: weights[k] ?? 1 });
  return (
    <View style={s.table}>
      <View style={s.thRow} wrap={false} minPresenceAhead={44}>
        {head.map((h, k) => (
          <Text hyphenationCallback={whole} key={k} style={[s.th, grow(k)]}>
            {pdfText(h)}
          </Text>
        ))}
      </View>
      {rows.map((r, i) => (
        <View key={i} style={[s.tr, i % 2 ? { backgroundColor: C.ivory } : {}]} wrap={false}>
          {r.map((c, k) => (
            <Text hyphenationCallback={whole} key={k} style={[s.td, grow(k), k === 0 ? s.strong : {}]}>
              {pdfText(c)}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

/** A payoff chart: gridlines, the gain and the loss shaded, the start level dashed, the curve, and numbered kink markers. */
function Chart({ curve, width, height, from, to, kinks }: { curve: Array<[number, number]>; width: number; height: number; from?: number; to?: number; kinks?: Array<{ level: number; label: string }> }) {
  const g = payoffChart(curve, { width, height, from, to, kinks });
  return (
    <Svg width={width} height={height}>
      {g.yTicks.map((t, i) => (
        <Line key={`y${i}`} x1={g.plot.left} y1={t.y} x2={g.plot.right} y2={t.y} stroke={C.border} strokeWidth={0.5} />
      ))}
      {g.xTicks.map((t, i) => (
        <Line key={`x${i}`} x1={t.x} y1={g.plot.top} x2={t.x} y2={g.plot.bottom} stroke={C.ivory} strokeWidth={0.5} />
      ))}
      <Polygon points={g.gain} fill={C.goldSoft} />
      <Polygon points={g.loss} fill={C.maroonSoft} />
      <Line x1={g.plot.left} y1={g.zeroY} x2={g.plot.right} y2={g.zeroY} stroke={C.inkSoft} strokeWidth={0.8} />
      {g.startX != null ? <Line x1={g.startX} y1={g.plot.top} x2={g.startX} y2={g.plot.bottom} stroke={C.goldDark} strokeWidth={0.8} strokeDasharray="2.5 2" /> : null}
      <Polyline points={g.line} stroke={C.maroon} strokeWidth={1.6} fill="none" />
      {g.markers.map((m) => (
        <Line key={`l${m.n}`} x1={m.badgeX} y1={m.badgeY + 6} x2={m.x} y2={m.y} stroke={C.goldDark} strokeWidth={0.4} strokeDasharray="1 1.2" />
      ))}
      {g.markers.map((m) => (
        <Circle key={`k${m.n}`} cx={m.x} cy={m.y} r={2.2} fill={C.white} stroke={C.maroon} strokeWidth={1} />
      ))}
      {g.markers.map((m) => (
        <Circle key={`b${m.n}`} cx={m.badgeX} cy={m.badgeY} r={6} fill={C.maroon} />
      ))}
      {g.markers.map((m) => (
        <Text key={`t${m.n}`} x={m.badgeX - (m.n > 9 ? 3.4 : 1.9)} y={m.badgeY + 2.4} style={{ fontSize: 6.5, fontFamily: "Helvetica-Bold" }} fill={C.white}>
          {String(m.n)}
        </Text>
      ))}
      {g.yTicks.map((t, i) => (
        <Text key={`yl${i}`} x={2} y={t.y + 2} style={{ fontSize: 5.8 }} fill={C.muted}>
          {pdfText(t.label)}
        </Text>
      ))}
      {g.xTicks.map((t, i) => (
        <Text key={`xl${i}`} x={t.x - 7} y={g.plot.bottom + 10} style={{ fontSize: 5.8 }} fill={C.muted}>
          {t.label}
        </Text>
      ))}
    </Svg>
  );
}

/** The chart's legend: each numbered marker and what the desk does there. */
function KinkLegend({ kinks }: { kinks: Array<{ level: number; label: string }> }) {
  const sorted = [...kinks].sort((a, b) => a.level - b.level);
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 4 }}>
      {sorted.map((k, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "center", marginRight: 10, marginBottom: 3 }}>
          <Text hyphenationCallback={whole} style={[s.storyNum, { backgroundColor: C.maroon, color: C.white, width: 12, height: 12, fontSize: 6.5, paddingTop: 2.2, marginRight: 4 }]}>{String(i + 1)}</Text>
          <Text hyphenationCallback={whole} style={{ fontSize: 7.6 }}>{pdfText(k.label)}</Text>
        </View>
      ))}
    </View>
  );
}

const kinkMarks = (ex: ManualExample) => exampleFacts(ex).kinkPoints.map((k) => ({ level: k.level, label: `${+k.level.toFixed(2)}% ${k.side} ${+k.units.toFixed(4)}` }));

/** The returns at a few levels, two to a row. */
function Returns({ table }: { table: Array<[number, number]> }) {
  const keep = table.filter((_, i) => i % 2 === 0 || i === table.length - 1);
  return <Table head={["Final Level", "Client Return"]} rows={keep.map(([l, r]) => [`${l}%`, `${+(r * 100).toFixed(2)}%`])} widths={[1, 1]} />;
}

const MONEY_LABEL_W = 92;
/** Points per rupee: 210 rupees fill the bars' width. */
const MONEY_SCALE = (CONTENT_W - MONEY_LABEL_W - 6) / 210;
const MONEY_FILLS = [C.maroon, C.goldRich, C.maroonDeep, C.muted];

/** One bar of the money picture: its parts side by side, each named inside when there is room. */
function MoneyBar({ title, parts }: { title: string; parts: Array<{ label: string; value: number; fill: string; text: string }> }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 6 }} wrap={false}>
      <Text hyphenationCallback={whole} style={[s.caps, { width: MONEY_LABEL_W, color: C.inkSoft, letterSpacing: 0.6 }]}>
        {pdfText(title.toUpperCase())}
      </Text>
      <View style={{ flexDirection: "row" }}>
        {parts.map((p, i) => (
          <View key={i} style={{ width: p.value * MONEY_SCALE, height: 22, backgroundColor: p.fill, borderRightWidth: 1, borderRightColor: C.white, justifyContent: "center", paddingHorizontal: 3 }}>
            {p.value * MONEY_SCALE > 46 ? (
              <Text hyphenationCallback={whole} style={{ fontSize: 6.8, color: p.text, fontFamily: "Helvetica-Bold" }}>
                {pdfText(`${p.label} ${p.value.toFixed(1)}`)}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );
}

/** Where ₹100 goes on day one, the premium it brings in, and what the pots grow to: bars on one scale. */
function MoneyPicture() {
  const m = MONEY_PICTURE;
  const labelW = MONEY_LABEL_W;
  const fills = MONEY_FILLS;
  return (
    <View style={{ marginBottom: 12, padding: 10, borderWidth: 0.75, borderColor: C.border, borderRadius: 4 }} wrap={false}>
      <Text hyphenationCallback={whole} style={[s.caps, { color: C.maroon, fontSize: 7.5, marginBottom: 8 }]}>WHERE 100 RUPEES OF CLIENT MONEY GOES · AN ILLUSTRATION</Text>
      <MoneyBar title="Day One" parts={m.dayOne.map((p, i) => ({ label: ["NBFC Deposit", "Margin", "Inbuilt", "Costs"][i]!, value: p.value, fill: fills[i]!, text: i === 1 ? C.ink : C.white }))} />
      <MoneyBar title="Plus Premium" parts={[{ label: "Premium", value: m.premium.value, fill: C.gold, text: C.ink }]} />
      <MoneyBar title="At Maturity" parts={m.maturity.parts.map((p, i) => ({ label: p.label.replace(", Grown", ""), value: p.value, fill: [C.maroon, C.gold, C.goldRich][i]!, text: i === 0 ? C.white : C.ink }))} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 4, marginLeft: labelW }}>
        {m.dayOne.map((p, i) => (
          <View key={i} style={{ flexDirection: "row", alignItems: "center", marginRight: 10, marginBottom: 2 }}>
            <View style={{ width: 7, height: 7, backgroundColor: fills[i], marginRight: 3 }} />
            <Text hyphenationCallback={whole} style={{ fontSize: 7 }}>{pdfText(`${p.label} ${p.value.toFixed(1)} · ${p.grows}`)}</Text>
          </View>
        ))}
      </View>
      <Text hyphenationCallback={whole} style={[s.muted, { fontSize: 7, marginTop: 4, marginLeft: labelW }]}>
        {pdfText(`Premium ${m.premium.value.toFixed(1)} grows at the ${m.premium.grows}. At maturity the three pots together pay ${m.maturity.value.toFixed(1)}: the client's money back plus the 102.5% Cash Part.`)}
      </Text>
    </View>
  );
}

function KinksPicture() {
  const f = exampleFacts(OWNER_EXAMPLE);
  const kinks = kinkMarks(OWNER_EXAMPLE);
  return (
    <View style={{ marginBottom: 12, padding: 10, borderWidth: 0.75, borderColor: C.border, borderRadius: 4 }} wrap={false}>
      <Text hyphenationCallback={whole} style={[s.caps, { color: C.maroon, fontSize: 7.5, marginBottom: 6 }]}>EVERY BEND IS AN OPTION · THE DEFAULT ACCELERATOR</Text>
      <Chart curve={f.curve} width={CONTENT_W - 20} height={190} from={40} to={170} kinks={kinks} />
      <KinkLegend kinks={kinks} />
      <Text hyphenationCallback={whole} style={[s.muted, { fontSize: 7.2, marginTop: 2 }]}>Across: the final level as a % of the Start Level. Up: the client&apos;s return. Each numbered bend is a Put, bought or sold.</Text>
    </View>
  );
}

// ------------------------------------------------------------------ blocks

function Callout({ tone, title, children }: { tone: CalloutTone; title?: string; children: ReactNode }) {
  const t = TONE[tone];
  return (
    <View style={[s.callout, { borderLeftColor: t.bar, backgroundColor: t.fill }, t.dashed ? { borderWidth: 0.75, borderStyle: "dashed", borderColor: C.rule, borderLeftWidth: 3, borderLeftColor: t.bar } : {}]} wrap={false}>
      <View style={s.calloutLabel}>
        <Text hyphenationCallback={whole} style={[s.calloutDot, { backgroundColor: t.bar }]}>{t.mark}</Text>
        <Text hyphenationCallback={whole} style={[s.caps, { color: t.label, fontSize: 7 }]}>{pdfText(title ? `${t.name} · ${title.toUpperCase()}` : t.name)}</Text>
      </View>
      {children}
    </View>
  );
}

function FieldCard({ k }: { k: HelpKey }) {
  const h = FIELD_HELP[k] as Record<string, string | undefined> & { title: string };
  const parts = (Object.keys(HELP_LABELS) as Array<keyof typeof HELP_LABELS>).filter((p) => h[p]);
  return (
    <View style={s.card} wrap={false} id={`field-${k}`}>
      <View style={s.cardHead}>
        <Text hyphenationCallback={whole} style={s.infoDot}>i</Text>
        <Text hyphenationCallback={whole} style={s.cardTitle}>{pdfText(h.title)}</Text>
      </View>
      {parts.map((p) => (
        <View key={p} style={[s.cardRow, p === "tip" ? { backgroundColor: C.goldPale } : {}]}>
          <Text hyphenationCallback={whole} style={s.cardLabel}>{HELP_LABELS[p].toUpperCase()}</Text>
          <Text hyphenationCallback={whole} style={s.cardText}>{pdfText(h[p]!)}</Text>
        </View>
      ))}
    </View>
  );
}

function Story({ story }: { story: ManualStory }) {
  const f = storyFacts(story);
  const facts = exampleFacts(story.example);
  const kinks = kinkMarks(story.example);
  const cells: Array<[string, string]> = [
    ["THE CLIENT WANTS", f.wants],
    ["SO WE ENTER", f.enter],
    ["THE HEDGING SHEET BUILDS", f.builds],
    ["RESULT", f.result],
  ];
  return (
    <View style={s.story} wrap={false}>
      <View style={s.storyHead}>
        <Text hyphenationCallback={whole} style={[s.caps, { color: C.goldDark, marginBottom: 2 }]}>A STORY FROM THE DESK</Text>
        <Text hyphenationCallback={whole} style={s.storyTitle}>{pdfText(story.example.title)}</Text>
      </View>
      <View style={{ flexDirection: "row", paddingTop: 8, paddingHorizontal: 8 }}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          {cells.map(([label, text], i) => (
            <View key={label} style={s.storyCell}>
              <Text hyphenationCallback={whole} style={s.storyNum}>{String(i + 1)}</Text>
              <View style={{ flex: 1 }}>
                <Text hyphenationCallback={whole} style={[s.caps, { color: C.maroon, marginBottom: 2 }]}>{label}</Text>
                <Text hyphenationCallback={whole} style={[s.text, { fontSize: 8.2 }]}>{pdfText(text)}</Text>
              </View>
            </View>
          ))}
        </View>
        <View style={{ width: STORY_CHART_W, paddingBottom: 8 }}>
          <Chart curve={facts.curve} width={STORY_CHART_W} height={150} from={0} to={200} kinks={kinks} />
          <KinkLegend kinks={kinks} />
        </View>
      </View>
    </View>
  );
}

function Example({ example }: { example: ManualExample }) {
  const f = exampleFacts(example);
  const kinks = kinkMarks(example);
  return (
    <View style={s.example}>
      <View wrap={false}>
        <Text hyphenationCallback={whole} style={s.exampleTitle} minPresenceAhead={80}>
          {pdfText(example.title)}
        </Text>
        <Text hyphenationCallback={whole} style={s.p}>{pdfText(example.summary)}</Text>
        {f.rows.length ? <Table head={["Row", "Payoff Terms"]} rows={f.rows.map((r, i) => [`Row ${i + 1}`, r])} widths={[0.25, 1]} /> : <Text hyphenationCallback={whole} style={s.p}>No payoff rows: the positions are the product.</Text>}
      </View>
      {f.rows.length ? <Text hyphenationCallback={whole} style={s.p}>{pdfText(`Anchor: ${f.anchor}.${f.coupon ? ` Coupon: ${f.coupon}.` : ""}`)}</Text> : null}
      <Text hyphenationCallback={whole} style={s.p}>
        <Text hyphenationCallback={whole} style={s.strong}>Positions: </Text>
        {pdfText(`${f.positions.join(" · ")}.`)}
      </Text>
      <View style={{ flexDirection: "row" }} wrap={false}>
        <View style={{ width: 300, marginRight: 12 }}>
          <Chart curve={f.curve} width={300} height={150} kinks={kinks} />
          <KinkLegend kinks={kinks} />
        </View>
        <View style={{ flex: 1 }}>
          <Returns table={f.table} />
        </View>
      </View>
    </View>
  );
}

function Block({ block }: { block: ManualBlock }): ReactElement {
  switch (block.kind) {
    case "p":
      return <Text hyphenationCallback={whole} style={s.p}>{pdfText(block.text)}</Text>;
    case "list":
      return (
        <View style={{ marginBottom: 7 }}>
          {block.items.map((item, i) => {
            const numbered = /^(\d+)\. (.*)$/.exec(item);
            return (
              <View key={i} style={s.li} wrap={false}>
                <Text hyphenationCallback={whole} style={s.bullet}>{numbered ? `${numbered[1]}.` : "•"}</Text>
                <Text hyphenationCallback={whole} style={[s.text, { flex: 1 }]}>{pdfText(numbered ? numbered[2]! : item)}</Text>
              </View>
            );
          })}
        </View>
      );
    case "steps":
      return (
        <View style={{ marginBottom: 6 }}>
          {block.items.map(([title, text], i) => (
            <View key={i} style={s.step} wrap={false}>
              <Text hyphenationCallback={whole} style={s.stepNum}>{String(i + 1)}</Text>
              <View style={{ flex: 1 }}>
                <Text hyphenationCallback={whole} style={s.stepTitle}>{pdfText(title)}</Text>
                <Text hyphenationCallback={whole} style={s.text}>{pdfText(text)}</Text>
              </View>
            </View>
          ))}
        </View>
      );
    case "table":
      return <Table head={block.head} rows={block.rows} />;
    case "callout":
      return (
        <Callout tone={block.tone} title={block.title}>
          {block.blocks.map((b, i) => (
            <Block key={i} block={b} />
          ))}
        </Callout>
      );
    case "fields":
      return (
        <View>
          {block.keys.map((k) => (
            <FieldCard key={k} k={k} />
          ))}
        </View>
      );
    case "group":
      return (
        <View style={s.group} wrap={false}>
          <View style={{ flex: 1 }}>
            <Text hyphenationCallback={whole} style={[s.caps, { color: C.goldDark, marginBottom: 3 }]}>{GROUP_LABEL.toUpperCase()}</Text>
            <Text hyphenationCallback={whole} style={s.groupText}>{pdfText(GROUP_HELP[block.step]!.summary.join(" "))}</Text>
          </View>
        </View>
      );
    case "glossary":
      return (
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {block.terms.map(([term, meaning]) => (
            <View key={term} style={s.term} wrap={false}>
              <Text hyphenationCallback={whole} style={s.termName}>{pdfText(term)}</Text>
              <Text hyphenationCallback={whole} style={[s.text, { fontSize: 8.2 }]}>{pdfText(meaning)}</Text>
            </View>
          ))}
        </View>
      );
    case "faq":
      return (
        <View>
          {block.items.map(([q, a]) => (
            <View key={q} style={{ marginBottom: 9 }} wrap={false}>
              <View style={s.q}>
                <Text hyphenationCallback={whole} style={s.qMark}>Q</Text>
                <Text hyphenationCallback={whole} style={[s.strong, { flex: 1, color: C.maroon, fontSize: 9.5, paddingTop: 2 }]}>{pdfText(q)}</Text>
              </View>
              <Text hyphenationCallback={whole} style={[s.text, { marginLeft: 22 }]}>{pdfText(a)}</Text>
            </View>
          ))}
        </View>
      );
    case "picture":
      return block.picture === "money" ? <MoneyPicture /> : <KinksPicture />;
    case "story":
      return <Story story={block.story} />;
    case "example":
      return <Example example={block.example} />;
  }
}

// ------------------------------------------------------------------ pages

type Pages = Record<string, number>;

/** An entry in the PDF outline: @react-pdf reads `bookmark` on any element, though its types list it on Page alone. */
const outline = (title: string, more: { expanded?: boolean; fit?: boolean }): Record<string, unknown> => ({ bookmark: { title, ...more } });

function Footer({ text, light }: { text: string; light?: boolean }) {
  return (
    <View style={[s.footer, light ? { color: C.goldSoft, borderTopColor: C.gold } : {}]} fixed>
      <View style={s.footerLeft}>
        <View style={[s.footerMark, light ? { backgroundColor: C.gold } : {}]} />
        <Text hyphenationCallback={whole}>{pdfText(text)}</Text>
      </View>
      <Text hyphenationCallback={whole} render={({ pageNumber, totalPages }) => `Page ${pageNumber} Of ${totalPages}`} />
    </View>
  );
}

/** A section's heading; as the layout places it, it notes its page for the contents. */
function SectionHead({ section, onPage }: { section: ManualSection; onPage: (id: string, page: number) => void }) {
  const step = /^(\d) (.*)$/.exec(section.title);
  const title = pdfText(step ? step[2]! : section.title);
  return (
    <View wrap={false} minPresenceAhead={110}>
      <View style={s.sectionHead}>
        {step ? <Text hyphenationCallback={whole} style={s.sectionStep}>{step[1]}</Text> : <View style={s.sectionBar} />}
        <Text hyphenationCallback={whole} style={s.sectionTitle}>
          {title}
        </Text>
        {/* Draws nothing: it only notes the page the heading lands on. */}
        <Text
          style={s.pageNote}
          render={({ pageNumber }) => {
            onPage(section.id, pageNumber);
            return "";
          }}
        />
      </View>
      <View style={s.sectionRule} />
    </View>
  );
}

function PartOpener({ part }: { part: ManualPart }) {
  return (
    <View wrap={false} minPresenceAhead={160}>
      <View style={s.partBand}>
        <Text hyphenationCallback={whole} style={s.partKicker}>{`PART ${part.number} OF 5`}</Text>
        <Text hyphenationCallback={whole} style={s.partTitle}>{pdfText(part.title)}</Text>
        <Text hyphenationCallback={whole} style={s.partSummary}>{pdfText(part.summary)}</Text>
      </View>
      <View style={s.partRule} />
    </View>
  );
}

/** The sections grouped by the part each belongs to. */
function partsOf(sections: ManualSection[]): Array<{ part: ManualPart; sections: ManualSection[] }> {
  const out: Array<{ part: ManualPart; sections: ManualSection[] }> = [];
  for (const section of sections) {
    if (section.part) out.push({ part: section.part, sections: [] });
    out[out.length - 1]!.sections.push(section);
  }
  return out;
}

function Cover({ src, footer }: { src: string | null; footer: string }) {
  const f = exampleFacts(OWNER_EXAMPLE);
  const g = payoffChart(f.curve, { width: PAGE_W, height: 210, from: 45, to: 160, kinks: kinkMarks(OWNER_EXAMPLE), pad: { left: 0, right: 0, top: 18, bottom: 18 } });
  return (
    <Page size="A4" style={s.cover}>
      <View style={{ paddingTop: 64, paddingHorizontal: 56 }}>
        <BrandLogo src={src} width={250} />
        <View style={{ marginTop: 26, height: 3, width: 70, backgroundColor: C.maroon }} />
        <Text hyphenationCallback={whole} style={{ marginTop: 14, fontFamily: "Helvetica-Bold", fontSize: 8, letterSpacing: 2.5, color: C.goldDark }}>ANAND RATHI WEALTH · HEDGING SHEET · GUIDE</Text>
        <Text hyphenationCallback={whole} style={{ marginTop: 8, fontSize: 10.5, color: C.inkSoft, maxWidth: 380, lineHeight: 1.45 }}>
          For everyone who prices, checks or explains the desk&apos;s structured products: plain words first, the desk&apos;s detail in its own boxes.
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 22 }}>
          {partsOf(MANUAL).map(({ part }) => (
            <View key={part.number} style={{ width: "33%", flexDirection: "row", alignItems: "flex-start", marginBottom: 9, paddingRight: 10 }}>
              <Text hyphenationCallback={whole} style={{ fontFamily: "Times-Bold", fontSize: 15, color: C.goldDark, width: 24 }}>
                {String(part.number).padStart(2, "0")}
              </Text>
              <Text hyphenationCallback={whole} style={{ flex: 1, fontFamily: "Helvetica-Bold", fontSize: 8.4, color: C.inkSoft, lineHeight: 1.3, paddingTop: 3 }}>
                {pdfText(part.title)}
              </Text>
            </View>
          ))}
        </View>
      </View>
      <View style={{ position: "absolute", left: 0, right: 0, top: 318, bottom: 0, backgroundColor: C.maroon }}>
        <Svg width={PAGE_W} height={210} style={{ marginTop: 10 }}>
          <Polygon points={g.gain} fill={C.maroonDeep} />
          <Line x1={0} y1={g.zeroY} x2={PAGE_W} y2={g.zeroY} stroke={C.goldRich} strokeWidth={0.6} strokeDasharray="3 3" />
          <Polyline points={g.line} stroke={C.gold} strokeWidth={3.2} fill="none" />
          {g.markers.map((m) => (
            <Circle key={m.n} cx={m.x} cy={m.y} r={3.4} fill={C.maroon} stroke={C.gold} strokeWidth={1.6} />
          ))}
          <Text x={PAGE_W - 228} y={34} style={{ fontSize: 6.5, fontFamily: "Helvetica-Bold" }} fill={C.gold}>
            THE DEFAULT ACCELERATOR, DRAWN: EVERY BEND IS AN OPTION
          </Text>
        </Svg>
        <View style={{ paddingHorizontal: 56, marginTop: 6 }}>
          <Text hyphenationCallback={whole} style={{ fontFamily: "Helvetica-Bold", fontSize: 8.5, letterSpacing: 3, color: C.gold, marginBottom: 8 }}>THE GUIDE</Text>
          <Text hyphenationCallback={whole} style={{ fontFamily: "Times-Bold", fontSize: 44, color: C.white, lineHeight: 1.05 }}>{pdfText(MANUAL_TITLE)}</Text>
          <View style={{ marginTop: 12, marginBottom: 12, height: 2, width: 120, backgroundColor: C.gold }} />
          <Text hyphenationCallback={whole} style={{ fontSize: 13, color: C.goldSoft, lineHeight: 1.4, maxWidth: 420 }}>{pdfText(MANUAL_SUBTITLE)}</Text>
          <View style={{ flexDirection: "row", marginTop: 22 }}>
            {["Plain Words First", "Every Field Explained", "Stories With Charts"].map((t) => (
              <Text hyphenationCallback={whole} key={t} style={{ borderWidth: 0.8, borderColor: C.gold, color: C.gold, fontSize: 7.5, fontFamily: "Helvetica-Bold", paddingVertical: 4, paddingHorizontal: 8, borderRadius: 9, marginRight: 8 }}>
                {t}
              </Text>
            ))}
          </View>
        </View>
      </View>
      <Footer text={footer} light />
    </Page>
  );
}

function Contents({ pages }: { pages: Pages }) {
  return (
    <View>
      <Text hyphenationCallback={whole} style={{ fontFamily: "Times-Bold", fontSize: 28, color: C.maroon, marginTop: 6 }}>Contents</Text>
      <View style={{ marginTop: 8, marginBottom: 16, height: 2, width: 60, backgroundColor: C.gold }} />
      {partsOf(MANUAL).map(({ part, sections }) => (
        <View key={part.number} style={{ marginBottom: 11 }} wrap={false}>
          <View style={{ flexDirection: "row", alignItems: "flex-end", marginBottom: 4, borderBottomWidth: 0.75, borderBottomColor: C.gold, paddingBottom: 3 }}>
            <Text hyphenationCallback={whole} style={{ fontFamily: "Times-Bold", fontSize: 20, color: C.goldDark, width: 34 }}>{String(part.number).padStart(2, "0")}</Text>
            <Text hyphenationCallback={whole} style={{ fontFamily: "Helvetica-Bold", fontSize: 10.5, color: C.maroon, flex: 1, paddingBottom: 3 }}>{pdfText(part.title)}</Text>
          </View>
          {sections.map((section) => (
            <Link key={section.id} src={`#${section.id}`} style={{ textDecoration: "none", color: C.ink }}>
              <View style={{ flexDirection: "row", alignItems: "flex-end", marginLeft: 34, marginBottom: 2.5 }}>
                <Text hyphenationCallback={whole} style={{ fontSize: 9.2 }}>{pdfText(section.title)}</Text>
                <View style={{ flex: 1, borderBottomWidth: 0.6, borderBottomColor: C.rule, borderBottomStyle: "dotted", marginHorizontal: 4, marginBottom: 2.5 }} />
                {/* Read once every page is laid out, when each section has noted its page. */}
                <Text hyphenationCallback={whole} style={{ fontSize: 9.2, fontFamily: "Helvetica-Bold", color: C.maroon, width: 18, textAlign: "right" }} render={() => String(pages[section.id] ?? "-")} />
              </View>
            </Link>
          ))}
        </View>
      ))}
    </View>
  );
}

/** The whole Guide as a <Document> element, ready for pdf() or renderToBuffer. `logo` is the wordmark as base64. */
export function GuidePdfDocument({ footer, logo }: { footer: string; logo?: string | null }): ReactElement<DocumentProps> {
  const src = logoSrc(logo);
  const pages: Pages = {};
  const notePage = (id: string, page: number) => {
    pages[id] = page;
  };
  return (
    <Document title={`Hedging Sheet · ${MANUAL_TITLE}`} author="Anand Rathi Wealth" creator="Hedging Sheet" subject={MANUAL_SUBTITLE} pageMode="useOutlines">
      <Cover src={src} footer={footer} />
      <Page size="A4" style={s.page}>
        <BrandHeader logo={src} title="Guide" subtitle={MANUAL_SUBTITLE} sides={SIDES} />
        <Contents pages={pages} />
        <Footer text={footer} />
      </Page>
      <Page size="A4" style={s.page}>
        <BrandHeader logo={src} title="Guide" subtitle={MANUAL_SUBTITLE} sides={SIDES} />
        {partsOf(MANUAL).map(({ part, sections }, i) => (
          <View key={part.number} break={i > 0} {...outline(`Part ${part.number} · ${part.title}`, { expanded: true })}>
            <PartOpener part={part} />
            {sections.map((section) => (
              <View key={section.id} id={section.id} {...outline(pdfText(section.title), { fit: true })}>
                <SectionHead section={section} onPage={notePage} />
                {section.blocks.map((b, j) => (
                  <Block key={j} block={b} />
                ))}
              </View>
            ))}
          </View>
        ))}
        <Footer text={footer} />
      </Page>
    </Document>
  );
}

