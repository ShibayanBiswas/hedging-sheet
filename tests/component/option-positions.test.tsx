// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import InputsPage from "@/app/page";
import { DeskDialogProvider } from "@/lib/context/desk-dialog-provider";
import { DeskProvider } from "@/lib/context/desk-provider";
import { INPUT_SECTIONS } from "@/lib/validation/inputRules";

import pricingParams from "../fixtures/pricing-params.json";
import surface from "../fixtures/surface.json";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/" }));
vi.mock("next/link", () => ({ default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a> }));

function stubFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const body = url.includes("/api/market/levels")
        ? { valuationDate: "2026-10-28", sensexLevel: 76835.78, niftyLevel: 23500, sessionPhase: "open", fetchedAt: "2026-10-28T04:30:00Z", source: "yahoo" }
        : url.includes("/api/market/daily-vol")
          ? { dailyVol: 0.0087, observations: 260, from: "2025-10-28", to: "2026-10-27" }
          : { surface, params: pricingParams, surfaceSource: "database" };
      return new Response(JSON.stringify(body), { status: 200 });
    }),
  );
}

async function renderDesk() {
  render(
    <DeskDialogProvider>
      <DeskProvider today="2026-10-28">
        <InputsPage />
      </DeskProvider>
    </DeskDialogProvider>,
  );
  await waitFor(() => expect(value("input-spot")).toBe("76,835.78"));
}

const value = (id: string) => (screen.getByTestId(id) as HTMLInputElement).value;
const picked = (id: string) => screen.getByTestId(id).getAttribute("data-value");
const rows = () => screen.queryAllByTestId(/^payoff-row-\d+$/);
const positions = () => screen.queryAllByTestId(/^position-row-\d+$/);
/** A position as the row shows it: Strike %, type, side and quantity, typed or from the payoff. */
const position = (i: number) => {
  const q = screen.getByTestId(`input-positions-${i}-quantity`);
  return `${value(`input-positions-${i}-percent`)} ${picked(`input-positions-${i}-type`)} ${picked(`input-positions-${i}-side`)} ${q instanceof HTMLInputElement ? q.value : q.textContent}`;
};
/** G0's six positions, each quantity the change in the payoff's slope across its strike. */
const G0 = ["137.000 P S 10.050", "127.000 P B 9.050", "125.000 P B 1.000", "85.000 P S 25.600", "84.000 P B 24.000", "70.000 P B 1.000"];

/** Type into a field and leave it, as the desk does. */
function commit(id: string, text: string) {
  const input = screen.getByTestId(id) as HTMLInputElement;
  act(() => input.focus());
  fireEvent.change(input, { target: { value: text } });
  act(() => input.blur());
}

describe("Payoff Terms and Option Positions on the Inputs page", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-10-28T04:30:00Z"));
    stubFetch();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("numbers the eight sections 1 to 8 in the order of INPUT_SECTIONS, Product Terms second, then the expiries and positions before the payoff", async () => {
    await renderDesk();
    expect(INPUT_SECTIONS).toEqual(["Underlying And Market", "Product Terms", "Observation Expiries", "Option Positions", "Payoff Terms", "Rates", "Volatility", "Margin And Desk Terms"]);
    const groups = INPUT_SECTIONS.map((_, i) => screen.getByTestId(`group-${i + 1}`));
    groups.forEach((g, i) => expect(g.querySelector("h2")).toHaveTextContent(`${i + 1}${INPUT_SECTIONS[i]}`));
    for (let i = 1; i < groups.length; i++) expect(groups[i - 1]!.compareDocumentPosition(groups[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("starts with G0's five payoff rows and six positions whose quantities follow the payoff", async () => {
    await renderDesk();
    expect(rows().map((_, i) => (screen.getByTestId(`payoff-kind-${i}`) as HTMLSelectElement).value)).toEqual(["spread", "spread", "step", "slope", "slope"]);
    expect(screen.getByTestId("positions-chip")).toHaveTextContent("6 Positions");
    expect(positions().map((_, i) => position(i))).toEqual(G0);
    // The Override switch is the row's one status: off, the quantity follows the payoff.
    for (let i = 0; i < 6; i++) expect(screen.getByTestId(`input-positions-${i}-override`)).not.toBeChecked();
  });

  it("adds and removes payoff rows and positions, at most 100 positions", async () => {
    await renderDesk();
    fireEvent.click(screen.getByTestId("payoff-add-step"));
    expect(rows()).toHaveLength(6);
    expect(screen.getByTestId("payoff-kind-5")).toHaveValue("step");
    fireEvent.click(screen.getByTestId("payoff-remove-5"));
    expect(rows()).toHaveLength(5);
    // A new position in Default Values is a Put at 100%; no kink there, so the payoff gives it no quantity and no side.
    fireEvent.click(screen.getByTestId("positions-add"));
    expect(positions()).toHaveLength(7);
    expect(screen.getByTestId("positions-chip")).toHaveTextContent("7 Positions");
    expect(value("input-positions-6-percent")).toBe("100.000");
    expect(picked("input-positions-6-type")).toBe("P");
    expect(picked("input-positions-6-side")).toBe("");
    fireEvent.click(screen.getByTestId("positions-remove-0"));
    expect(positions()).toHaveLength(6);
    expect(value("input-positions-0-percent")).toBe("127.000");
    for (let n = 6; n < 100; n++) fireEvent.click(screen.getByTestId("positions-add"));
    expect(positions()).toHaveLength(100);
    expect(screen.getByTestId("positions-chip")).toHaveTextContent("100 Positions");
    expect(screen.getByTestId("positions-add")).toBeDisabled();
  });

  it("Positions From Payoff fills the six Puts at G0's kinks, each quantity from the payoff", async () => {
    await renderDesk();
    for (let n = 0; n < 6; n++) fireEvent.click(screen.getByTestId("positions-remove-0"));
    expect(screen.getByTestId("positions-empty")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("positions-from-payoff"));
    expect(positions().map((_, i) => position(i))).toEqual(G0);
  });

  it("Override types a quantity, Edited, and turning it off follows the payoff again", async () => {
    await renderDesk();
    fireEvent.click(screen.getByTestId("input-positions-0-override"));
    expect(screen.getByTestId("input-positions-0-quantity")).toBeInstanceOf(HTMLInputElement);
    expect(position(0)).toBe("137.000 P S 10.050");
    expect(screen.getByTestId("input-positions-0-override")).toBeChecked();
    commit("input-positions-0-quantity", "12");
    expect(position(0)).toBe("137.000 P S 12.000");
    fireEvent.click(screen.getByTestId("input-positions-0-override"));
    expect(position(0)).toBe("137.000 P S 10.050");
    expect(screen.getByTestId("input-positions-0-override")).not.toBeChecked();
  });

  it("Bulk Edit applies pasted positions only when every row reads", async () => {
    await renderDesk();
    fireEvent.click(screen.getByTestId("positions-bulk"));
    const dialog = await screen.findByTestId("bulk-positions");
    expect(dialog).toHaveTextContent("Bulk Edit Positions");
    const text = within(dialog).getByTestId("bulk-positions-text") as HTMLTextAreaElement;
    // The positions on the page, a side and quantity that follow the payoff left out.
    expect(text.value.split("\n")).toEqual(["137\tPut\t\t", "127\tPut\t\t", "125\tPut\t\t", "85\tPut\t\t", "84\tPut\t\t", "70\tPut\t\t"]);
    fireEvent.change(text, { target: { value: "100\tCall\tBuy\t2\n90\tSwap" } });
    expect(within(dialog).getByTestId("bulk-positions-row-1")).toHaveTextContent("The type must be Put, Call or Futures.");
    expect(within(dialog).getByTestId("bulk-positions-apply")).toBeDisabled();
    fireEvent.change(text, { target: { value: "100\tCall\tBuy\t2\n90\tPut" } });
    fireEvent.click(within(dialog).getByTestId("bulk-positions-apply"));
    await waitFor(() => expect(screen.queryByTestId("bulk-positions")).toBeNull());
    expect(positions()).toHaveLength(2);
    expect(position(0)).toBe("100.000 C B 2.000");
    expect(screen.getByTestId("input-positions-0-override")).toBeChecked();
    expect(value("input-positions-1-percent")).toBe("90.000");
    expect(picked("input-positions-1-type")).toBe("P");
    expect(screen.getByTestId("input-positions-1-override")).not.toBeChecked();
  });
});
