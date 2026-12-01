import type { ReactNode } from "react";

import { payoffChart } from "@/lib/manual/chart";
import {
  exampleFacts,
  FIELD_HELP,
  GROUP_HELP,
  GROUP_LABEL,
  HELP_LABELS,
  MANUAL,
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
import { cn } from "@/lib/cn";

/**
 * The Guide on the page: the same sections and blocks as the Guide PDF and docs/MANUAL.md, from lib/manual/content.ts, drawn
 * with the desk's own cards, tables and chips. Each field's card carries the id the "i" popovers link to, field-<key>, and each
 * input step the id step-<n>. Rendered on the server: no state, so no script ships with it.
 */

const TONE_NAME: Record<CalloutTone, string> = { tip: "Tip", example: "Example", desk: "For The Desk", watch: "Watch Out" };

const kinkMarks = (ex: ManualExample) => exampleFacts(ex).kinkPoints.map((k) => ({ level: k.level, label: `${+k.level.toFixed(2)}% ${k.side} ${+k.units.toFixed(4)}` }));

/** The payoff picture, as the PDF draws it, scaling to its box. */
function Chart({ curve, from = 0, to = 300, kinks, label, height = 220 }: { curve: Array<[number, number]>; from?: number; to?: number; kinks?: Array<{ level: number; label: string }>; label: string; height?: number }) {
  const width = 560;
  const g = payoffChart(curve, { width, height, from, to, kinks, badge: 18, pad: { left: 48, right: 10, top: kinks?.length ? 30 : 10, bottom: 22 } });
  return (
    <figure className="guide-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="guide-chart-svg">
        {g.yTicks.map((t, i) => (
          <line key={`y${i}`} x1={g.plot.left} y1={t.y} x2={g.plot.right} y2={t.y} className="guide-chart-grid" />
        ))}
        <polygon points={g.gain} className="guide-chart-gain" />
        <polygon points={g.loss} className="guide-chart-loss" />
        <line x1={g.plot.left} y1={g.zeroY} x2={g.plot.right} y2={g.zeroY} className="guide-chart-zero" />
        {g.startX != null ? <line x1={g.startX} y1={g.plot.top} x2={g.startX} y2={g.plot.bottom} className="guide-chart-start" /> : null}
        <polyline points={g.line} className="guide-chart-line" />
        {g.markers.map((m) => (
          <g key={m.n}>
            <line x1={m.badgeX} y1={m.badgeY + 9} x2={m.x} y2={m.y} className="guide-chart-leader" />
            <circle cx={m.x} cy={m.y} r={3.5} className="guide-chart-kink" />
            <circle cx={m.badgeX} cy={m.badgeY} r={9} className="guide-chart-badge" />
            <text x={m.badgeX} y={m.badgeY + 4} textAnchor="middle" className="guide-chart-badge-text">
              {m.n}
            </text>
          </g>
        ))}
        {g.yTicks.map((t, i) => (
          <text key={`yl${i}`} x={g.plot.left - 6} y={t.y + 4} textAnchor="end" className="guide-chart-tick">
            {t.label}
          </text>
        ))}
        {g.xTicks.map((t, i) => (
          <text key={`xl${i}`} x={t.x} y={g.plot.bottom + 16} textAnchor="middle" className="guide-chart-tick">
            {t.label}
          </text>
        ))}
      </svg>
      {kinks?.length ? (
        <figcaption className="guide-chart-legend">
          {[...kinks]
            .sort((a, b) => a.level - b.level)
            .map((k, i) => (
              <span key={i} className="guide-chart-key">
                <span className="guide-chart-key-n" aria-hidden>
                  {i + 1}
                </span>
                {k.label}
              </span>
            ))}
        </figcaption>
      ) : null}
    </figure>
  );
}

function Table({ head, rows, caption }: { head: string[]; rows: string[][]; caption?: string }) {
  return (
    <div className="desk-table-scroll guide-table-rail" tabIndex={0} role="region" aria-label={caption ?? head.join(", ")}>
      <table className="guide-table">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, k) => (
                <td key={k} className={k === 0 ? "guide-td-key" : undefined}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FieldCard({ k }: { k: HelpKey }) {
  const h = FIELD_HELP[k] as Record<string, string | undefined> & { title: string };
  const parts = (Object.keys(HELP_LABELS) as Array<keyof typeof HELP_LABELS>).filter((p) => h[p]);
  return (
    <article id={`field-${k}`} className="guide-field" data-testid={`guide-field-${k}`}>
      <h3 className="guide-field-title">
        <span className="guide-field-i" aria-hidden>
          i
        </span>
        {h.title}
      </h3>
      <dl className="guide-field-list">
        {parts.map((p) => (
          <div key={p} className={cn("guide-field-row", p === "tip" && "guide-field-row--tip")}>
            <dt>{HELP_LABELS[p]}</dt>
            <dd>
              <p>{h[p]}</p>
            </dd>
          </div>
        ))}
      </dl>
    </article>
  );
}

function MoneyPicture() {
  const m = MONEY_PICTURE;
  const scale = (v: number) => `${(v / 210) * 100}%`;
  const dayTones = ["guide-tone-maroon", "guide-tone-gold-rich", "guide-tone-maroon-deep", "guide-tone-muted"];
  const endTones = ["guide-tone-maroon", "guide-tone-gold", "guide-tone-gold-rich"];
  const bar = (title: string, total: number, parts: Array<{ label: string; value: number; tone: string }>) => (
    <div className="guide-money-row">
      <p className="guide-money-label">{`${title} · ${total.toFixed(1)}`}</p>
      <div className="guide-money-bar" aria-hidden>
        {parts.map((p) => (
          <span key={p.label} className={cn("guide-money-seg", p.tone)} style={{ width: scale(p.value) }} />
        ))}
      </div>
    </div>
  );
  return (
    <figure className="guide-picture">
      <p className="guide-picture-title">Where ₹100 Of Client Money Goes · An Illustration</p>
      {bar("Day One", 100, m.dayOne.map((p, i) => ({ label: p.label, value: p.value, tone: dayTones[i]! })))}
      {bar("Plus Premium", m.premium.value, [{ label: m.premium.label, value: m.premium.value, tone: "guide-tone-gold" }])}
      {bar("At Maturity", m.maturity.value, m.maturity.parts.map((p, i) => ({ label: p.label, value: p.value, tone: endTones[i]! })))}
      <ul className="guide-money-legend">
        {m.dayOne.map((p, i) => (
          <li key={p.label}>
            <span className={cn("guide-money-swatch", dayTones[i])} aria-hidden />
            {`${p.label} ${p.value.toFixed(1)} · ${p.grows}`}
          </li>
        ))}
        <li>
          <span className="guide-money-swatch guide-tone-gold" aria-hidden />
          {`${m.premium.label} ${m.premium.value.toFixed(1)} · ${m.premium.grows}`}
        </li>
        {m.maturity.parts.map((p, i) => (
          <li key={p.label}>
            <span className={cn("guide-money-swatch", endTones[i])} aria-hidden />
            {`${p.label} ${p.value.toFixed(1)}`}
          </li>
        ))}
      </ul>
      <p className="guide-picture-note">{`At maturity the three pots together pay ${m.maturity.value.toFixed(1)}: the client's money back plus the 102.5% Cash Part.`}</p>
    </figure>
  );
}

function KinksPicture() {
  const f = exampleFacts(OWNER_EXAMPLE);
  return (
    <div className="guide-picture">
      <p className="guide-picture-title">Every Bend Is An Option · The Default Accelerator</p>
      <Chart curve={f.curve} from={40} to={170} kinks={kinkMarks(OWNER_EXAMPLE)} label="The default Accelerator's payoff, with its six kinks numbered" height={250} />
      <p className="guide-picture-note">Across: the final level as a % of the Start Level. Up: the client&apos;s return. Each numbered bend is a Put, bought or sold.</p>
    </div>
  );
}

function Story({ story }: { story: ManualStory }) {
  const f = storyFacts(story);
  const cells: Array<[string, string]> = [
    ["The Client Wants", f.wants],
    ["So We Enter", f.enter],
    ["The Hedging Sheet Builds", f.builds],
    ["Result", f.result],
  ];
  return (
    <article className="guide-story" data-testid="guide-story">
      <header className="guide-story-head">
        <p className="guide-kicker">A Story From The Desk</p>
        <h3 className="guide-story-title">{story.example.title}</h3>
      </header>
      <div className="guide-story-body">
        <ol className="guide-story-cells">
          {cells.map(([label, text], i) => (
            <li key={label} className="guide-story-cell">
              <span className="guide-num guide-num--gold" aria-hidden>
                {i + 1}
              </span>
              <div>
                <p className="guide-story-label">{label}</p>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ol>
        <Chart curve={exampleFacts(story.example).curve} to={200} kinks={kinkMarks(story.example)} label={`${story.example.title}: the client's return against the final level`} />
      </div>
    </article>
  );
}

function Example({ example }: { example: ManualExample }) {
  const f = exampleFacts(example);
  const keep = f.table.filter((_, i) => i % 2 === 0 || i === f.table.length - 1);
  return (
    <article className="guide-example">
      <h3 className="guide-example-title">{example.title}</h3>
      <p>{example.summary}</p>
      {f.rows.length ? <Table head={["Row", "Payoff Terms"]} rows={f.rows.map((r, i) => [`Row ${i + 1}`, r])} caption={`${example.title}: Payoff Terms`} /> : <p>No payoff rows: the positions are the product.</p>}
      {f.rows.length ? <p>{`Anchor: ${f.anchor}.${f.coupon ? ` Coupon: ${f.coupon}.` : ""}`}</p> : null}
      <p>
        <strong>Positions:</strong> {`${f.positions.join(" · ")}.`}
      </p>
      <div className="guide-example-grid">
        <Chart curve={f.curve} kinks={kinkMarks(example)} label={`${example.title}: the client's return against the final level`} />
        <Table head={["Final Level", "Client Return"]} rows={keep.map(([l, r]) => [`${l}%`, `${+(r * 100).toFixed(2)}%`])} caption={`${example.title}: Client Return`} />
      </div>
    </article>
  );
}

function Block({ block }: { block: ManualBlock }): ReactNode {
  switch (block.kind) {
    case "p":
      return <p className="guide-p">{block.text}</p>;
    case "list": {
      const numbered = block.items.every((i) => /^\d+\. /.test(i));
      const items = block.items.map((i) => i.replace(/^\d+\. /, ""));
      return numbered ? (
        <ol className="guide-list guide-list--numbered">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
      ) : (
        <ul className="guide-list">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      );
    }
    case "steps":
      return (
        <ol className="guide-steps">
          {block.items.map(([title, text], i) => (
            <li key={title} className="guide-step">
              <span className="guide-num" aria-hidden>
                {i + 1}
              </span>
              <div>
                <p className="guide-step-title">{title}</p>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ol>
      );
    case "table":
      return <Table head={block.head} rows={block.rows} />;
    case "callout":
      return (
        <aside className={cn("guide-callout", `guide-callout--${block.tone}`)} aria-label={block.title ? `${TONE_NAME[block.tone]}: ${block.title}` : TONE_NAME[block.tone]}>
          <p className="guide-callout-label">{block.title ? `${TONE_NAME[block.tone]} · ${block.title}` : TONE_NAME[block.tone]}</p>
          {block.blocks.map((b, i) => (
            <Block key={i} block={b} />
          ))}
        </aside>
      );
    case "fields":
      return (
        <div className="guide-fields">
          {block.keys.map((k) => (
            <FieldCard key={k} k={k} />
          ))}
        </div>
      );
    case "group":
      return (
        <div className="guide-lead">
          <p className="guide-kicker">{GROUP_LABEL}</p>
          <p className="guide-lead-text">{GROUP_HELP[block.step]!.summary.join(" ")}</p>
        </div>
      );
    case "glossary":
      return (
        <dl className="guide-glossary">
          {block.terms.map(([term, meaning]) => (
            <div key={term} className="guide-glossary-item">
              <dt>{term}</dt>
              <dd>
                <p>{meaning}</p>
              </dd>
            </div>
          ))}
        </dl>
      );
    case "faq":
      return (
        <div className="guide-faq">
          {block.items.map(([q, a]) => (
            <div key={q} className="guide-faq-item">
              <h3 className="guide-faq-q">
                <span className="guide-faq-mark" aria-hidden>
                  Q
                </span>
                {q}
              </h3>
              <p>{a}</p>
            </div>
          ))}
        </div>
      );
    case "picture":
      return block.picture === "money" ? <MoneyPicture /> : <KinksPicture />;
    case "story":
      return <Story story={block.story} />;
    case "example":
      return <Example example={block.example} />;
  }
}

function PartBand({ part }: { part: ManualPart }) {
  return (
    <div className="guide-part" data-testid={`guide-part-${part.number}`}>
      <p className="guide-part-kicker">{`Part ${part.number} Of 5`}</p>
      <p className="guide-part-title">{part.title}</p>
      <p className="guide-part-summary">{part.summary}</p>
    </div>
  );
}

function Section({ section }: { section: ManualSection }) {
  const step = /^(\d) (.*)$/.exec(section.title);
  return (
    <section id={section.id} className="guide-section" aria-labelledby={`${section.id}-title`} data-testid={`guide-section-${section.id}`}>
      <h2 id={`${section.id}-title`} className="guide-section-title">
        {step ? (
          <>
            <span className="guide-step-badge">{step[1]}</span> <span>{step[2]}</span>
          </>
        ) : (
          <>
            <span className="guide-section-bar" aria-hidden />
            <span>{section.title}</span>
          </>
        )}
      </h2>
      {section.blocks.map((b, i) => (
        <Block key={i} block={b} />
      ))}
    </section>
  );
}

/** The contents: every part and its sections, linking to each on the page. */
function Contents() {
  return (
    <ol className="guide-toc-list">
      {MANUAL.filter((s) => s.part).map((first) => {
        const part = first.part!;
        const at = MANUAL.indexOf(first);
        const next = MANUAL.findIndex((s, i) => i > at && s.part);
        return (
          <li key={part.number}>
            <p className="guide-toc-part">
              <span className="guide-toc-n">{String(part.number).padStart(2, "0")}</span>
              {part.title}
            </p>
            <ul>
              {MANUAL.slice(at, next < 0 ? undefined : next).map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="guide-toc-link">
                    {s.title}
                  </a>
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}

export function GuideReader() {
  return (
    <div className="guide-layout">
      <details className="guide-toc guide-toc--compact">
        <summary className="guide-toc-summary">Contents</summary>
        <nav aria-label="Guide Contents">
          <Contents />
        </nav>
      </details>
      <nav className="guide-toc guide-toc--side" aria-label="Guide Contents">
        <p className="guide-kicker">Contents</p>
        <Contents />
      </nav>
      <div className="guide-body" data-testid="guide-body">
        {MANUAL.map((section) => (
          <div key={section.id}>
            {section.part ? <PartBand part={section.part} /> : null}
            <Section section={section} />
          </div>
        ))}
      </div>
    </div>
  );
}
