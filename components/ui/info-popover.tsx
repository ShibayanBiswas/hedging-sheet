"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { BookOpen, Info, X } from "lucide-react";

import type { HelpKey } from "@/lib/manual/field-help";

type HelpTexts = typeof import("@/lib/manual/field-help");

/**
 * The help itself, fetched the first time an "i" is pointed at, focused or pressed, and kept: the words of 64 fields stay out of
 * every page's first load, which has a 250 KB budget.
 */
let helpTexts: HelpTexts | null = null;
let helpLoading: Promise<HelpTexts> | null = null;
const loadHelp = () => (helpLoading ??= import("@/lib/manual/field-help").then((m) => (helpTexts = m)));

/** Space between the popover and its button, and between the popover and the window's edges. */
const GAP = 6;
const EDGE = 8;

/** The close of the one open popover, so opening another closes it. */
let closeOpenInfo: (() => void) | null = null;

/** Where the Guide page explains a field or a step. */
const GUIDE_HREF = "/logic-atlas/guide";

type Help = { field: HelpKey; step?: never } | { step: number; field?: never };

/**
 * The "i" beside a field, a column or a step: a button that opens the plain-language help from lib/manual/field-help.ts in a
 * small dialog, the same words the Guide prints. `name` is the field's label as the page shows it. It opens on a click or a tap, and on Enter or Space; Escape, the close button
 * or a press outside closes it and focus goes back to the "i". One is open at a time. The dialog sits on the page body in fixed
 * position below or above its button, inside the window, so no card, table rail or phone width cuts it off.
 */
export function InfoPopover({ name, now, testId, ...help }: Help & { name: string; now?: string; testId: string }) {
  const [open, setOpen] = useState(false);
  const [texts, setTexts] = useState<HelpTexts | null>(helpTexts);
  const button = useRef<HTMLButtonElement>(null);
  const title = name;
  return (
    <>
      <button
        ref={button}
        type="button"
        className="field-tip"
        aria-label={`About ${title}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-testid={testId}
        onPointerEnter={() => void loadHelp()}
        onFocus={() => void loadHelp()}
        onClick={() => {
          if (open) {
            setOpen(false);
            return;
          }
          void loadHelp().then((m) => {
            setTexts(m);
            setOpen(true);
          });
        }}
      />
      {open && texts ? <InfoDialog texts={texts} title={title} now={now} help={help} toggle={button} testId={`${testId}-popover`} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function InfoDialog({ texts, title, now, help, toggle, testId, onClose }: { texts: HelpTexts; title: string; now?: string; help: Help; toggle: RefObject<HTMLButtonElement | null>; testId: string; onClose: () => void }) {
  const { FIELD_HELP, GROUP_HELP, GROUP_LABEL, HELP_LABELS } = texts;
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const latestClose = useRef(onClose);
  useEffect(() => {
    latestClose.current = onClose;
  });

  const close = (refocus: boolean) => {
    latestClose.current();
    if (refocus) toggle.current?.focus({ preventScroll: true });
  };

  // The button names the dialog it controls while it is open.
  useEffect(() => {
    const b = toggle.current;
    b?.setAttribute("aria-controls", id);
    return () => b?.removeAttribute("aria-controls");
  }, [toggle, id]);

  // Below the button when it fits, else above it, else on the roomier side, kept inside the window and scrolling inside itself
  // when the window is shorter. It follows the button as the page or a card scrolls.
  useLayoutEffect(() => {
    const place = () => {
      const el = box.current;
      const at = toggle.current;
      if (!el || !at) return;
      const vw = document.documentElement.clientWidth;
      const vh = document.documentElement.clientHeight;
      const a = at.getBoundingClientRect();
      const room = vh - 2 * EDGE;
      // Its borders too: scrollHeight leaves them out.
      const height = Math.min(el.scrollHeight + el.offsetHeight - el.clientHeight, room);
      const below = vh - a.bottom - GAP - EDGE;
      const above = a.top - GAP - EDGE;
      const top = height <= below ? a.bottom + GAP : height <= above ? a.top - GAP - height : below >= above ? vh - EDGE - height : EDGE;
      el.style.maxHeight = `${room}px`;
      el.style.top = `${Math.min(Math.max(EDGE, top), vh - EDGE - height)}px`;
      el.style.left = `${Math.max(EDGE, Math.min(a.left - EDGE, vw - el.offsetWidth - EDGE))}px`;
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [toggle]);

  // A press or focus outside closes it, and only one is open at a time.
  useEffect(() => {
    const outside = (e: Event) => {
      const t = e.target as Node;
      if (!box.current?.contains(t) && !toggle.current?.contains(t)) latestClose.current();
    };
    const mine = () => latestClose.current();
    closeOpenInfo?.();
    closeOpenInfo = mine;
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    box.current?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside);
      if (closeOpenInfo === mine) closeOpenInfo = null;
    };
  }, [toggle]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
      return;
    }
    // Tab cycles through the dialog's own controls: it is drawn at the end of the page, so leaving it would lose the field.
    if (e.key !== "Tab") return;
    const stops = [...e.currentTarget.querySelectorAll<HTMLElement>("a[href], button")];
    const at = stops.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    stops[e.shiftKey ? (at <= 0 ? stops.length - 1 : at - 1) : (at + 1) % stops.length]?.focus();
  };

  const field = help.field ? FIELD_HELP[help.field] : null;
  const rows = field ? (Object.keys(HELP_LABELS) as Array<keyof typeof HELP_LABELS>).filter((k) => (field as Record<string, string | undefined>)[k]) : [];
  const href = help.field ? `${GUIDE_HREF}#field-${help.field}` : `${GUIDE_HREF}#step-${help.step}`;
  const lead = `${id}-lead`;

  return createPortal(
    <div ref={box} id={id} role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} aria-describedby={lead} tabIndex={-1} className="info-pop" data-testid={testId} onKeyDown={onKey}>
      <div className="info-pop-head">
        <span className="info-pop-mark" aria-hidden>
          <Info className="icon-sm" aria-hidden />
        </span>
        <h3 id={`${id}-title`} className="info-pop-title">
          {title}
        </h3>
        <button type="button" className="glass-control info-pop-close" aria-label="Close" title="Close" data-testid={`${testId}-close`} onClick={() => close(true)}>
          <X className="icon-sm" aria-hidden />
        </button>
      </div>
      {field ? (
        <dl className="info-pop-list">
          {rows.map((k, i) => (
            <div key={k} className={k === "tip" ? "info-pop-row info-pop-row--tip" : "info-pop-row"}>
              <dt>{HELP_LABELS[k]}</dt>
              <dd>
                <p id={i === 0 ? lead : undefined}>{(field as Record<string, string>)[k]}</p>
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className="info-pop-list">
          <div className="info-pop-row">
            <p className="info-pop-label">{GROUP_LABEL}</p>
            <p id={lead}>{GROUP_HELP[help.step!]!.summary[0]}</p>
            <p>{GROUP_HELP[help.step!]!.summary[1]}</p>
          </div>
        </div>
      )}
      {now ? (
        <p className="info-pop-now" data-testid={`${testId}-now`}>
          <span className="info-pop-label">On This Product</span> {now}
        </p>
      ) : null}
      <Link href={href} className="info-pop-link" onClick={() => close(false)} data-testid={`${testId}-guide`}>
        <BookOpen className="icon-xs" aria-hidden />
        Read More In The Guide
      </Link>
    </div>,
    document.body,
  );
}
