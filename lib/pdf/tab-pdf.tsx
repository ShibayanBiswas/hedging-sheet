import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";

import { pdfText, type PdfBlock } from "@/lib/pdf/blocks";
import { BrandHeader, GOLD, HEADER_HEIGHT, INK, logoSrc, MAROON, MUTED, RULE } from "@/lib/pdf/brand";

/** The page's side margin, which the header shares. */
const SIDES = 28;

const s = StyleSheet.create({
  // Content starts 70 pt down, as it always has, so every table breaks across pages where it did.
  page: { paddingTop: HEADER_HEIGHT + 8, paddingBottom: 40, paddingHorizontal: SIDES, fontFamily: "Helvetica", fontSize: 7.5, color: INK, backgroundColor: "#ffffff" },
  footer: { position: "absolute", bottom: 16, left: 28, right: 28, flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: MUTED, borderTopWidth: 0.5, borderTopColor: RULE, paddingTop: 4 },
  block: { marginBottom: 10 },
  blockTitle: { fontSize: 10, fontFamily: "Helvetica-Bold", color: MAROON, marginBottom: 2 },
  note: { fontSize: 7, color: MUTED, marginBottom: 3 },
  headRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: GOLD, backgroundColor: "#faf7f2" },
  headCell: { paddingVertical: 3, paddingHorizontal: 3, fontFamily: "Helvetica-Bold", color: MAROON, fontSize: 7 },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: RULE },
  cell: { paddingVertical: 2.5, paddingHorizontal: 3 },
  strong: { fontFamily: "Helvetica-Bold" },
  empty: { color: MUTED, fontSize: 8, marginTop: 8 },
});

export type TabPdfProps = {
  /** The tab's title, such as Day 1 Vega Hedge. */
  title: string;
  subtitle: string;
  /** Footer text before the page number: the Valuation Date and the run time in IST. */
  footer: string;
  blocks: PdfBlock[];
  /** The Anand Rathi Wealth wordmark as base64, for the header on every page. */
  logo?: string | null;
};

function Table({ block }: { block: PdfBlock }) {
  const n = block.right.length;
  // The first column carries labels, so it gets more room.
  const width = (k: number) => (k === 0 ? { flexGrow: n > 6 ? 1.6 : 2, flexBasis: 0 } : { flexGrow: 1, flexBasis: 0 });
  const size = n > 10 ? { fontSize: 6.5 } : {};
  return (
    <View style={s.block}>
      <View wrap={false}>
        <Text style={s.blockTitle}>{pdfText(block.title)}</Text>
        {block.note ? <Text style={s.note}>{pdfText(block.note)}</Text> : null}
      </View>
      {block.head.map((h, i) => (
        <View key={`h${i}`} style={s.headRow} fixed>
          {h.map((label, k) => (
            <Text key={k} style={[s.headCell, size, width(k), { textAlign: block.right[k] ? "right" : "left" }]}>
              {pdfText(label)}
            </Text>
          ))}
        </View>
      ))}
      {block.rows.map((r, i) => (
        <View key={i} style={s.row} wrap={false}>
          {r.cells.map((c, k) => (
            <Text key={k} style={[s.cell, size, width(k), { textAlign: block.right[k] ? "right" : "left" }, r.strong || k === 0 ? s.strong : {}]}>
              {pdfText(c)}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

/**
 * A tab with more blocks than this, such as the Pricer leg grid of a large book, starts a new page every PAGE_GROUP blocks:
 * the PDF renderer lays out one flowing page again at every break, so a single page of hundreds of blocks takes minutes.
 * Tabs of this many blocks or fewer flow on one page as before.
 */
const FLOW_BLOCKS = 24;
const PAGE_GROUP = 3;

/** A whole tab as a landscape A4 document: the branded header, every table with its header repeated on each page, numbered footer. */
export function TabPdfDocument({ title, subtitle, footer, blocks, logo }: TabPdfProps) {
  const src = logoSrc(logo);
  const groups =
    blocks.length > FLOW_BLOCKS ? Array.from({ length: Math.ceil(blocks.length / PAGE_GROUP) }, (_, g) => blocks.slice(g * PAGE_GROUP, (g + 1) * PAGE_GROUP)) : [blocks];
  return (
    <Document title={`Hedging Sheet · ${title}`} author="Anand Rathi Wealth" creator="Hedging Sheet">
      {groups.map((group, g) => (
        <Page key={g} size="A4" orientation="landscape" style={s.page}>
          <BrandHeader logo={src} title={title} subtitle={subtitle} sides={SIDES} />
          {group.length ? group.map((b, i) => <Table key={i} block={b} />) : <Text style={s.empty}>-</Text>}
          <View style={s.footer} fixed>
            <Text>{pdfText(footer)}</Text>
            <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} Of ${totalPages}`} />
          </View>
        </Page>
      ))}
    </Document>
  );
}
