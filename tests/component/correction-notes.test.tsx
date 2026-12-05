// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import InputsPage from "@/app/page";
import { DeskDialogProvider } from "@/lib/context/desk-dialog-provider";
import { DeskProvider } from "@/lib/context/desk-provider";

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
        : url.includes("/api/market/volatility")
          ? { underlying: "Sensex", dailyVol: 0.0087, annualVol: 0.0087 * Math.sqrt(365), fileDate: "2026-10-27", source: "nse-fovolt" }
          : { surface, params: pricingParams, surfaceSource: "database" };
      return new Response(JSON.stringify(body), { status: 200 });
    }),
  );
}

const field = (id: string) => screen.getByTestId(id) as HTMLInputElement;

/** Type into a field and leave it, as the desk does. */
function commit(id: string, text: string) {
  const input = field(id);
  act(() => input.focus());
  fireEvent.change(input, { target: { value: text } });
  act(() => input.blur());
}

async function renderDefault() {
  render(
    <DeskDialogProvider>
      <DeskProvider today="2026-10-28">
        <InputsPage />
      </DeskProvider>
    </DeskDialogProvider>,
  );
  await waitFor(() => expect(field("input-spot").value).toBe("76,835.78"));
}

describe("Correction notes under the fields", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-10-28T04:30:00Z"));
    stubFetch();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  // The Decay and the Decay Reduction Below Floor are Row 4's and Row 5's slopes now, so their notes move to the Payoff Terms rows.
  it("a Slope past its maximum becomes the maximum with a note, no popup, and the note goes on the next edit", async () => {
    await renderDefault();
    // Typed in %: 20,000% is a slope of 200, past the 100 maximum.
    commit("input-payoffRows-3-slope", "20000");
    expect(field("input-payoffRows-3-slope")).toHaveAttribute("data-value", "100");
    expect(screen.getByTestId("note-payoffRows-3-slope")).toHaveTextContent("Lowered To The Maximum, 10,000.000%");
    expect(field("input-payoffRows-3-slope")).not.toHaveAttribute("aria-invalid");
    await act(async () => vi.advanceTimersByTime(1_500));
    expect(screen.queryByTestId("desk-dialog")).toBeNull();
    fireEvent.change(field("input-payoffRows-3-slope"), { target: { value: "120" } });
    expect(screen.queryByTestId("note-payoffRows-3-slope")).toBeNull();
  });

  it("a Spread's From past its To lands one point below it, with the note under its row", async () => {
    await renderDefault();
    commit("input-payoffRows-0-lower", "130");
    expect(field("input-payoffRows-0-lower")).toHaveAttribute("data-value", "126");
    expect(screen.getByTestId("note-payoffRows-0-lower")).toHaveTextContent("Lowered Below Upper, 126.000%");
    expect(screen.queryByTestId("payoff-error-0")).toBeNull();
  });

  it("a Coupon the other rows already pay is raised just above it, the top Spread staying From Coupon, and the anchor is held to its range", async () => {
    await renderDefault();
    commit("input-coupon", "1");
    expect(field("input-coupon")).toHaveAttribute("data-value", "0.02001");
    expect(screen.getByTestId("note-coupon")).toHaveTextContent("Raised Above What The Other Rows Pay, 2.001%");
    expect(screen.getByTestId("payoff-1-participation-status")).toHaveTextContent("From Coupon");
    commit("input-payoffAnchor-value", "-200");
    expect(field("input-payoffAnchor-value")).toHaveAttribute("data-value", "-1");
    expect(screen.getByTestId("note-payoffAnchor-value")).toHaveTextContent("Raised To The Minimum, -100.000%");
  });

  it("a future Valuation Date moves to today, and an expiry before the one before moves after it", async () => {
    await renderDefault();
    commit("input-valuationDate", "2026-11-05");
    expect(field("input-valuationDate").value).toBe("28-Oct-2026");
    expect(screen.getByTestId("note-valuationDate")).toHaveTextContent("Moved To Today, 28-Oct-2026");
    commit("input-expiryDates-1", "2030-02-10");
    expect(field("input-expiryDates-1").value).toBe("25-Apr-2030");
    expect(screen.getByTestId("expiry-note-1")).toHaveTextContent("Moved After Expiry 1, 25-Apr-2030");
  });

  it("text that is no number still goes back with a popup", async () => {
    await renderDefault();
    commit("input-payoffRows-3-slope", "abc");
    expect(field("input-payoffRows-3-slope").value).toBe("160.00");
    expect(screen.getByTestId("desk-dialog")).toHaveTextContent("Row 4 Slope % Reverted");
  });

  it("switching mode clears every note", async () => {
    await renderDefault();
    commit("input-payoffRows-3-slope", "20000");
    expect(screen.getByTestId("note-payoffRows-3-slope")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("mode-blank"));
    fireEvent.click(screen.getByTestId("confirm-switch-mode"));
    await waitFor(() => expect(field("input-valuationDate").value).toBe(""));
    expect(screen.queryByTestId("note-payoffRows-3-slope")).toBeNull();
  });
});
