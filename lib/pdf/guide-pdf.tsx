import { Document, Line, Page, Polyline, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";

import { exampleFacts, MANUAL, MANUAL_SUBTITLE, MANUAL_TITLE, type ManualBlock, type ManualExample } from "@/lib/manual/content";
import { pdfText } from "@/lib/pdf/blocks";

/** The Guide on the Logic Atlas: docs/MANUAL.md as a portrait A4 PDF, from the same content, with a payoff sketch per example. */

const MAROON = "#7a1e2c";
const GOLD = "#d4b24c";
const INK = "#1c1917";
const MUTED = "#78716c";
const RULE = "#e7e5e4";

const s = StyleSheet.create({
  page: { paddingTop: 66, paddingBottom: 40, paddingHorizontal: 32, fontFamily: "Helvetica", fontSize: 8.5, color: INK },
  band: { position: "absolute", top: 0, left: 0, right: 0, height: 48, backgroundColor: MAROON, paddingHorizontal: 32, justifyContent: "center" },
  brand: { color: GOLD, fontSize: 7.5 },
  title: { color: "#ffffff", fontSize: 13, fontFamily: "Helvetica-Bold", marginTop: 2 },
  footer: { position: "absolute", bottom: 16, left: 32, right: 32, flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: MUTED, borderTopWidth: 0.5, borderTopColor: RULE, paddingTop: 4 },
  cover: { fontSize: 20, fontFamily: "Helvetica-Bold", color: MAROON, marginBottom: 4 },
  coverSub: { fontSize: 11, color: INK, marginBottom: 14 },
  h2: { fontSize: 12, fontFamily: "Helvetica-Bold", color: MAROON, marginTop: 10, marginBottom: 4 },
  h3: { fontSize: 10, fontFamily: "Helvetica-Bold", color: MAROON, marginTop: 8, marginBottom: 3 },
  p: { marginBottom: 4 },
  li: { flexDirection: "row", marginBottom: 2 },
  bullet: { width: 10 },
  table: { marginBottom: 6 },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: RULE },
  head: { backgroundColor: "#faf7f2", borderBottomWidth: 1, borderBottomColor: GOLD },
  cell: { flexGrow: 1, flexBasis: 0, paddingVertical: 2, paddingHorizontal: 3, fontSize: 7.5 },
  headCell: { fontFamily: "Helvetica-Bold", color: MAROON },
  example: { marginBottom: 8 },
  muted: { color: MUTED },
});

function Table({ head, rows, first = 1.4 }: { head: string[]; rows: string[][]; first?: number }) {
  const grow = (k: number) => ({ flexGrow: k === 0 ? first : 1 });
  return (
    <View style={s.table}>
      <View style={[s.row, s.head]} wrap={false}>
        {head.map((h, k) => (
          <Text key={k} style={[s.cell, s.headCell, grow(k)]}>
            {pdfText(h)}
          </Text>
        ))}
      </View>
      {rows.map((r, i) => (
        <View key={i} style={s.row} wrap={false}>
          {r.map((c, k) => (
            <Text key={k} style={[s.cell, grow(k)]}>
              {pdfText(c)}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

const W = 240;
const H = 90;

/** The payoff from 0% to 300% of the start level, with the zero line and 100%. */
function Sketch({ curve }: { curve: Array<[number, number]> }) {
  const ys = curve.map(([, r]) => r).filter(Number.isFinite);
  const lo = Math.min(0, ...ys);
  const hi = Math.max(0, ...ys);
  const span = hi - lo || 1;
  const x = (l: number) => (l / 300) * W;
  const y = (r: number) => H - ((r - lo) / span) * H;
  const points = curve.filter(([, r]) => Number.isFinite(r)).map(([l, r]) => `${x(l).toFixed(1)},${y(r).toFixed(1)}`).join(" ");
  return (
    <View>
      <Svg width={W} height={H + 2}>
        <Line x1={0} y1={y(0)} x2={W} y2={y(0)} stroke={RULE} strokeWidth={0.8} />
        <Line x1={x(100)} y1={0} x2={x(100)} y2={H} stroke={RULE} strokeWidth={0.8} />
        <Polyline points={points} stroke={MAROON} strokeWidth={1.2} fill="none" />
      </Svg>
      <Text style={[s.muted, { fontSize: 6.5 }]}>{pdfText(`0% To 300% Of The Start Level · Return ${(lo * 100).toFixed(0)}% To ${(hi * 100).toFixed(0)}%`)}</Text>
    </View>
  );
}

function Example({ example }: { example: ManualExample }) {
  const f = exampleFacts(example);
  return (
    <View style={s.example}>
      <Text style={s.h3} minPresenceAhead={60}>
        {pdfText(example.title)}
      </Text>
      <Text style={s.p}>{pdfText(example.summary)}</Text>
      {f.rows.length ? <Table head={["Row", "Payoff Terms"]} rows={f.rows.map((r, i) => [`Row ${i + 1}`, r])} first={0.3} /> : <Text style={s.p}>No payoff rows: the positions are the product.</Text>}
      {f.rows.length ? <Text style={s.p}>{pdfText(`Anchor: ${f.anchor}.${f.coupon ? ` Coupon: ${f.coupon}.` : ""}`)}</Text> : null}
      {f.kinks.length ? <Text style={s.p}>{pdfText(`Kinks: ${f.kinks.join(" · ")}.`)}</Text> : null}
      <Text style={s.p}>{pdfText(`Positions: ${f.positions.join(" · ")}.`)}</Text>
      <View style={{ flexDirection: "row", gap: 12 }} wrap={false}>
        <Sketch curve={f.curve} />
        <View style={{ width: 200 }}>
          <Table head={["Final Level", "Client Return"]} rows={f.table.filter((_, i) => i % 2 === 0 || i === f.table.length - 1).map(([l, r]) => [`${l}%`, `${+(r * 100).toFixed(2)}%`])} first={1} />
        </View>
      </View>
    </View>
  );
}

function Block({ block }: { block: ManualBlock }) {
  if (block.kind === "p") return <Text style={s.p}>{pdfText(block.text)}</Text>;
  if (block.kind === "list")
    return (
      <View style={s.p}>
        {block.items.map((item, i) => (
          <View key={i} style={s.li} wrap={false}>
            <Text style={s.bullet}>{/^\d+\. /.test(item) ? "" : "•"}</Text>
            <Text style={{ flex: 1 }}>{pdfText(item)}</Text>
          </View>
        ))}
      </View>
    );
  if (block.kind === "table") return <Table head={block.head} rows={block.rows} />;
  return <Example example={block.example} />;
}

/** `title` is the document's, as @react-pdf's pdf() expects of the element it is given. */
export function GuidePdfDocument({ footer, title = `Hedging Sheet · ${MANUAL_TITLE}` }: { footer: string; title?: string }) {
  return (
    <Document title={title} author="Anand Rathi Wealth" creator="Hedging Sheet">
      <Page size="A4" style={s.page}>
        <View style={s.band} fixed>
          <Text style={s.brand}>Anand Rathi Wealth · Hedging Sheet</Text>
          <Text style={s.title}>Guide</Text>
        </View>
        <Text style={s.cover}>{pdfText(MANUAL_TITLE)}</Text>
        <Text style={s.coverSub}>{pdfText(MANUAL_SUBTITLE)}</Text>
        {MANUAL.map((section) => (
          <View key={section.title}>
            <Text style={section.level === 2 ? s.h2 : s.h3} minPresenceAhead={40}>
              {pdfText(section.title)}
            </Text>
            {section.blocks.map((b, i) => (
              <Block key={i} block={b} />
            ))}
          </View>
        ))}
        <View style={s.footer} fixed>
          <Text>{pdfText(footer)}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} Of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
