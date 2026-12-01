// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { InfoPopover } from "@/components/ui/info-popover";
import { FIELD_HELP, GROUP_HELP, GROUP_LABEL, HELP_LABELS, type HelpKey } from "@/lib/manual/field-help";

vi.mock("next/link", () => ({ default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a> }));

/** The help loads on the first press, so the dialog is awaited. */
const dialog = (name: string) => screen.findByRole("dialog", { name });

/** The "i" popovers show lib/manual/field-help.ts word for word, open on a click, and close on Escape, outside or another "i". */
describe("InfoPopover", () => {
  it("shows a field's help as written, part by part, and links to its card in the Guide", async () => {
    render(<InfoPopover field="coupon" name="Coupon" testId="info-coupon" />);
    const button = screen.getByRole("button", { name: "About Coupon" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    expect(button).not.toHaveAttribute("aria-controls");
    fireEvent.click(button);
    const d = (await dialog("Coupon"));
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveAttribute("aria-controls", d.id);
    expect(d).toHaveAttribute("aria-modal", "false");
    expect(d).toHaveFocus();
    const h = FIELD_HELP.coupon as Record<string, string | undefined>;
    for (const [part, label] of Object.entries(HELP_LABELS)) {
      if (!h[part]) continue;
      expect(within(d).getByText(label)).toBeInTheDocument();
      expect(within(d).getByText(h[part]!)).toBeInTheDocument();
    }
    expect(d).toHaveAttribute("aria-describedby", within(d).getByText(h.what!).id);
    expect(within(d).getByRole("link", { name: "Read More In The Guide" })).toHaveAttribute("href", "/logic-atlas/guide#field-coupon");
  });

  it("names itself after the field's label and shows what the field holds right now", async () => {
    render(<InfoPopover field="spot" name="Sensex Spot" now="Fetched From Yahoo" testId="info-spot" />);
    fireEvent.click(screen.getByRole("button", { name: "About Sensex Spot" }));
    expect(within((await dialog("Sensex Spot"))).getByTestId("info-spot-popover-now")).toHaveTextContent("On This Product Fetched From Yahoo");
  });

  it("gives a step its two lines and links to the step in the Guide", async () => {
    render(<InfoPopover step={5} name="Payoff Terms" testId="info-group-5" />);
    fireEvent.click(screen.getByRole("button", { name: "About Payoff Terms" }));
    const d = (await dialog("Payoff Terms"));
    expect(within(d).getByText(GROUP_LABEL)).toBeInTheDocument();
    for (const line of GROUP_HELP[5]!.summary) expect(within(d).getByText(line)).toBeInTheDocument();
    expect(within(d).getByRole("link")).toHaveAttribute("href", "/logic-atlas/guide#step-5");
  });

  it("closes on Escape and on its close button, focus back on the i; a press outside closes it without moving focus", async () => {
    render(<InfoPopover field="tenorDays" name="Tenor In Days" testId="info-tenor" />);
    const button = screen.getByRole("button", { name: "About Tenor In Days" });
    fireEvent.click(button);
    fireEvent.keyDown((await dialog("Tenor In Days")), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(button);
    fireEvent.click(within((await dialog("Tenor In Days"))).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button).toHaveFocus();

    fireEvent.click(button);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps Tab inside, cycling the close button and the Guide link", async () => {
    render(<InfoPopover field="nbfcRate" name="NBFC Rate" testId="info-nbfc" />);
    fireEvent.click(screen.getByRole("button", { name: "About NBFC Rate" }));
    const d = (await dialog("NBFC Rate"));
    const close = within(d).getByRole("button", { name: "Close" });
    const link = within(d).getByRole("link");
    fireEvent.keyDown(d, { key: "Tab" });
    expect(close).toHaveFocus();
    fireEvent.keyDown(close, { key: "Tab" });
    expect(link).toHaveFocus();
    fireEvent.keyDown(link, { key: "Tab" });
    expect(close).toHaveFocus();
    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    expect(link).toHaveFocus();
  });

  it("is one at a time: opening another closes the first", async () => {
    const keys: HelpKey[] = ["notionalCr", "tenorDays"];
    render(
      <>
        {keys.map((k) => (
          <InfoPopover key={k} field={k} name={FIELD_HELP[k].title} testId={`info-${k}`} />
        ))}
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "About Notional In Crore" }));
    expect(await dialog("Notional In Crore")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "About Tenor In Days" }));
    expect(await dialog("Tenor In Days")).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
    expect(screen.getByRole("button", { name: "About Notional In Crore" })).toHaveAttribute("aria-expanded", "false");
  });

  it("toggles shut when its own i is pressed again", async () => {
    render(<InfoPopover field="dailyVol" name="Daily Volatility" testId="info-vol" />);
    const button = screen.getByRole("button", { name: "About Daily Volatility" });
    fireEvent.click(button);
    fireEvent.pointerDown(button);
    fireEvent.click(button);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
