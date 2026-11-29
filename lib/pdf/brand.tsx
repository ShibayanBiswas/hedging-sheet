import { Image, StyleSheet, Text, View } from "@react-pdf/renderer";

import { pdfText } from "@/lib/pdf/blocks";

/**
 * The Anand Rathi Wealth header every PDF carries on every page: the wordmark, public/brand/arwl-logo.png, at its own
 * 1280 by 290 proportions, then the tab's title. The logo arrives as base64, fetched in the browser as the Excel exports fetch
 * it (fetchBrandLogoBase64), or read from disk in tests; without it the header names the firm in text.
 */

export const MAROON = "#7a1e2c";
export const GOLD = "#d4b24c";
export const INK = "#1c1917";
export const MUTED = "#78716c";
export const RULE = "#e7e5e4";
const GOLD_DARK = "#8a6d1f";

/** Height over width of the wordmark, 290 ÷ 1280. */
const LOGO_RATIO = 290 / 1280;
/** The header's logo, about 2.3 inches wide. */
const HEADER_LOGO_WIDTH = 165;
/** How much of the page the header takes: content starts below it. */
export const HEADER_HEIGHT = 62;

/** A PNG as base64 becomes the data URL @react-pdf reads; nothing when there is none. */
export function logoSrc(base64: string | null | undefined): string | null {
  return base64 ? `data:image/png;base64,${base64}` : null;
}

const s = StyleSheet.create({
  header: { position: "absolute", top: 0, left: 0, right: 0, height: HEADER_HEIGHT, backgroundColor: "#ffffff" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 12 },
  right: { alignItems: "flex-end", maxWidth: "60%" },
  brand: { color: GOLD_DARK, fontSize: 7 },
  title: { color: MAROON, fontSize: 14, fontFamily: "Helvetica-Bold", marginTop: 2 },
  subtitle: { color: MUTED, fontSize: 7.5, marginTop: 2, textAlign: "right" },
  maroon: { position: "absolute", left: 0, right: 0, bottom: 4, height: 2, backgroundColor: MAROON },
  gold: { position: "absolute", left: 0, right: 0, bottom: 1, height: 1, backgroundColor: GOLD },
  wordmark: { fontSize: 15, fontFamily: "Times-Bold", color: INK, letterSpacing: 1 },
  tagline: { fontSize: 7.5, fontFamily: "Helvetica-Bold", color: INK },
});

/** The wordmark at a width, its height following its own proportions; the firm's name in text when the image is missing. */
export function BrandLogo({ src, width }: { src: string | null; width: number }) {
  // @react-pdf's Image takes no alt text; the PDF carries the firm's name in the header text beside it.
  // eslint-disable-next-line jsx-a11y/alt-text
  if (src) return <Image src={src} style={{ width, height: width * LOGO_RATIO }} />;
  return (
    <View style={{ width, height: width * LOGO_RATIO, justifyContent: "center" }}>
      <Text style={s.wordmark}>ANAND RATHI</Text>
      <Text style={s.tagline}>Private Wealth. uncomplicated</Text>
    </View>
  );
}

/** The fixed header, repeated on every page, inside the page's side margins. */
export function BrandHeader({ logo, title, subtitle, sides }: { logo: string | null; title: string; subtitle?: string; sides: number }) {
  return (
    <View style={[s.header, { paddingHorizontal: sides }]} fixed>
      <View style={s.row}>
        <BrandLogo src={logo} width={HEADER_LOGO_WIDTH} />
        <View style={s.right}>
          <Text style={s.brand}>Anand Rathi Wealth · Hedging Sheet</Text>
          <Text style={s.title}>{pdfText(title)}</Text>
          {subtitle ? <Text style={s.subtitle}>{pdfText(subtitle)}</Text> : null}
        </View>
      </View>
      <View style={[s.maroon, { left: sides, right: sides }]} />
      <View style={[s.gold, { left: sides, right: sides }]} />
    </View>
  );
}
