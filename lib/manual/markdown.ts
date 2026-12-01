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
} from "@/lib/manual/content";

const pct = (x: number) => (Number.isFinite(x) ? `${+(x * 100).toFixed(2)}%` : "-");

function table(head: string[], rows: string[][]): string {
  const line = (cells: string[]) => `| ${cells.map((c) => c.replace(/\|/g, "\\|")).join(" | ")} |`;
  return [line(head), `|${head.map(() => "---").join("|")}|`, ...rows.map(line)].join("\n");
}

/** A worked example: its rows, the kinks and positions the app makes of them, and its payoff at a few levels. */
function exampleMarkdown(ex: ManualExample, heading = "###"): string {
  const f = exampleFacts(ex);
  const out = [`${heading} ${ex.title}`, "", ex.summary, ""];
  if (f.rows.length) out.push(table(["Row", "Payoff Terms"], f.rows.map((r, i) => [`Row ${i + 1}`, r])), "", `Anchor: ${f.anchor}.${f.coupon ? ` Coupon: ${f.coupon}.` : ""}`, "");
  else out.push("No payoff rows: the positions are the product.", "");
  if (f.kinks.length) out.push(`Kinks: ${f.kinks.join(" · ")}.`, "");
  out.push(`Positions: ${f.positions.join(" · ")}.`, "");
  out.push(table(["Final Level", ...f.table.map(([l]) => `${l}%`)], [["Client Return", ...f.table.map(([, r]) => pct(r))]]));
  return out.join("\n");
}

/** One field's help, as its "i" popover shows it. */
export function fieldMarkdown(key: HelpKey): string {
  const h = FIELD_HELP[key];
  const parts = (Object.keys(HELP_LABELS) as Array<keyof typeof HELP_LABELS>).filter((k) => (h as Record<string, string | undefined>)[k]);
  return [`#### ${h.title}`, "", ...parts.map((k) => `- **${HELP_LABELS[k]}:** ${(h as Record<string, string>)[k]}`)].join("\n");
}

/** GitHub's alert boxes carry the tone; the box's own name heads it. */
const ALERT: Record<CalloutTone, { kind: string; name: string }> = {
  tip: { kind: "TIP", name: "Tip" },
  example: { kind: "NOTE", name: "Example" },
  desk: { kind: "IMPORTANT", name: "For The Desk" },
  watch: { kind: "WARNING", name: "Watch Out" },
};

const quote = (text: string) => text.split("\n").map((l) => (l ? `> ${l}` : ">")).join("\n");

function pictureMarkdown(picture: "money" | "kinks"): string {
  if (picture === "money") {
    const m = MONEY_PICTURE;
    return [
      "**Where ₹100 Of Client Money Goes**, in round numbers from the default Accelerator:",
      "",
      table(
        ["Pot", "Day One, ₹", "Then"],
        [...m.dayOne.map((p) => [p.label, p.value.toFixed(1), p.grows]), [m.premium.label, `+${m.premium.value.toFixed(1)}`, m.premium.grows], [m.maturity.label, m.maturity.value.toFixed(1), m.maturity.parts.map((p) => `${p.label} ${p.value.toFixed(1)}`).join(", ")]],
      ),
    ].join("\n");
  }
  const f = exampleFacts(OWNER_EXAMPLE);
  return [
    "**Every Bend Is An Option**: the default Accelerator's payoff bends at six levels, and each bend is a Put.",
    "",
    table(["Kink", "Buy Or Sell", "Units"], f.kinkPoints.map((k) => [`${+k.level.toFixed(4)}%`, k.side, `${+k.units.toFixed(4)}`])),
  ].join("\n");
}

function blockMarkdown(b: ManualBlock): string {
  switch (b.kind) {
    case "p":
      return b.text;
    case "list":
      return b.items.map((i) => (/^\d+\. /.test(i) ? i : `- ${i}`)).join("\n");
    case "steps":
      return b.items.map(([title, text], i) => `${i + 1}. **${title}.** ${text}`).join("\n");
    case "table":
      return table(b.head, b.rows);
    case "callout": {
      const a = ALERT[b.tone];
      return quote([`[!${a.kind}]`, `**${b.title ? `${a.name}: ${b.title}` : a.name}**`, "", ...b.blocks.map(blockMarkdown).join("\n\n").split("\n")].join("\n"));
    }
    case "fields":
      return b.keys.map(fieldMarkdown).join("\n\n");
    case "group":
      return `**${GROUP_LABEL}:** ${GROUP_HELP[b.step]!.summary.join(" ")}`;
    case "glossary":
      return b.terms.map(([term, meaning]) => `- **${term}:** ${meaning}`).join("\n");
    case "faq":
      return b.items.map(([q, a]) => `**${q}**\n\n${a}`).join("\n\n");
    case "picture":
      return pictureMarkdown(b.picture);
    case "story": {
      const s = storyFacts(b.story);
      return [
        `### ${b.story.example.title}`,
        "",
        `- **The Client Wants:** ${s.wants}`,
        `- **So We Enter:** ${s.enter}`,
        `- **The Hedging Sheet Builds:** ${s.builds}`,
        `- **Result:** ${s.result}`,
      ].join("\n");
    }
    case "example":
      return exampleMarkdown(b.example);
  }
}

/** docs/MANUAL.md, written by scripts/build-manual.ts and kept equal by tests/unit/manual.test.ts. */
export function manualMarkdown(): string {
  const parts = [
    `# ${MANUAL_TITLE}`,
    "",
    `${MANUAL_SUBTITLE}. The same text is the Guide page and the Guide PDF on the Logic Atlas, and the help behind every i on the Inputs page; all of it comes from \`lib/manual/content.ts\` and \`lib/manual/field-help.ts\`, so edit it there and run \`npm run docs:manual\`.`,
  ];
  for (const s of MANUAL) {
    if (s.part) parts.push("", "---", "", `**Part ${s.part.number} · ${s.part.title}.** ${s.part.summary}`);
    parts.push("", `${"#".repeat(s.level)} ${s.title}`);
    for (const b of s.blocks) parts.push("", blockMarkdown(b));
  }
  return `${parts.join("\n")}\n`;
}
