import { exampleFacts, MANUAL, MANUAL_SUBTITLE, MANUAL_TITLE, type ManualBlock, type ManualExample } from "@/lib/manual/content";

const pct = (x: number) => (Number.isFinite(x) ? `${+(x * 100).toFixed(2)}%` : "-");

function table(head: string[], rows: string[][]): string {
  const line = (cells: string[]) => `| ${cells.map((c) => c.replace(/\|/g, "\\|")).join(" | ")} |`;
  return [line(head), `|${head.map(() => "---").join("|")}|`, ...rows.map(line)].join("\n");
}

/** A worked example: its rows, the kinks and positions the app makes of them, and its payoff at a few levels. */
function exampleMarkdown(ex: ManualExample): string {
  const f = exampleFacts(ex);
  const out = [`### ${ex.title}`, "", ex.summary, ""];
  if (f.rows.length) out.push(table(["Row", "Payoff Terms"], f.rows.map((r, i) => [`Row ${i + 1}`, r])), "", `Anchor: ${f.anchor}.${f.coupon ? ` Coupon: ${f.coupon}.` : ""}`, "");
  else out.push("No payoff rows: the positions are the product.", "");
  if (f.kinks.length) out.push(`Kinks: ${f.kinks.join(" · ")}.`, "");
  out.push(`Positions: ${f.positions.join(" · ")}.`, "");
  out.push(table(["Final Level", ...f.table.map(([l]) => `${l}%`)], [["Client Return", ...f.table.map(([, r]) => pct(r))]]));
  return out.join("\n");
}

function blockMarkdown(b: ManualBlock): string {
  if (b.kind === "p") return b.text;
  if (b.kind === "list") return b.items.map((i) => (/^\d+\. /.test(i) ? i : `- ${i}`)).join("\n");
  if (b.kind === "table") return table(b.head, b.rows);
  return exampleMarkdown(b.example);
}

/** docs/MANUAL.md, written by scripts/build-manual.ts and kept equal by tests/unit/manual.test.ts. */
export function manualMarkdown(): string {
  const parts = [`# ${MANUAL_TITLE}`, "", `${MANUAL_SUBTITLE}. The same text is the Guide PDF on the Logic Atlas; both come from \`lib/manual/content.ts\`, so edit it there and run \`npm run docs:manual\`.`];
  for (const s of MANUAL) {
    parts.push("", `${"#".repeat(s.level)} ${s.title}`);
    for (const b of s.blocks) parts.push("", blockMarkdown(b));
  }
  return `${parts.join("\n")}\n`;
}
