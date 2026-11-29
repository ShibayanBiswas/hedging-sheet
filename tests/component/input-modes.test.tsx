// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import InputsPage from "@/app/page";
import { ResultGate } from "@/components/ui/result-gate";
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

/** Type into a field and leave it, as the desk does. */
function commit(id: string, text: string) {
  const input = screen.getByTestId(id) as HTMLInputElement;
  act(() => input.focus());
  fireEvent.change(input, { target: { value: text } });
  act(() => input.blur());
}

function renderDesk() {
  return render(
    <DeskDialogProvider>
      <DeskProvider today="2026-10-28">
        <InputsPage />
        <ResultGate>{() => <p>Results</p>}</ResultGate>
      </DeskProvider>
    </DeskDialogProvider>,
  );
}

describe("Inputs modes", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-10-28T04:30:00Z"));
    stubFetch();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("starts in Default Values with the live spot and the run gate shown", async () => {
    renderDesk();
    expect(screen.getByTestId("mode-default")).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect((screen.getByTestId("input-spot") as HTMLInputElement).value).toBe("76,835.78"));
    expect((screen.getByTestId("input-coupon") as HTMLInputElement).value).toBe("102.500");
    expect(screen.getByTestId("run-gate")).toHaveTextContent("Run The Simulation To See Results");
  });

  it("switches to Blank Inputs after confirming, with every field empty and placeholders shown", async () => {
    renderDesk();
    fireEvent.click(screen.getByTestId("mode-blank"));
    expect(await screen.findByText("Switch Mode And Clear Results")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("confirm-switch-mode"));
    await waitFor(() => expect(screen.getByTestId("mode-blank")).toHaveAttribute("aria-selected", "true"));
    for (const id of ["input-spot", "input-coupon", "input-dailyVol", "input-stressSigmas", "input-notionalCr"]) {
      const input = screen.getByTestId(id) as HTMLInputElement;
      expect(input.value, id).toBe("");
      expect(input.placeholder, id).toMatch(/^Eg /);
    }
    expect((screen.getByTestId("input-underlying") as HTMLSelectElement).value).toBe("");
    // No count, no payoff rows and no positions yet: "Select …" and nothing below them.
    expect((screen.getByTestId("input-expiryCount") as HTMLInputElement).value).toBe("");
    expect(screen.queryByTestId("input-expiryDates-0")).toBeNull();
    expect(screen.getByTestId("payoff-empty")).toBeInTheDocument();
    expect(screen.getByTestId("positions-empty")).toBeInTheDocument();
    // Observation Expiries opens once the underlying, the valuation date and the Product Terms are in; Option Positions and
    // Payoff Terms once every expiry is.
    expect(screen.getByTestId("group-3-locked")).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("input-underlying"), { target: { value: "Sensex" } });
    for (const [id, text] of [["input-valuationDate", "2026-10-28"], ["input-notionalCr", "100"], ["input-tenorDays", "1940"], ["input-startLevelUplift", "0.6"]] as const) commit(id, text);
    await waitFor(() => expect(screen.queryByTestId("group-3-locked")).toBeNull());
    expect(screen.getByTestId("group-4-locked")).toHaveTextContent("Complete Step 3 First");
    fireEvent.change(screen.getByTestId("input-expiryCount"), { target: { value: "1" } });
    fireEvent.blur(screen.getByTestId("input-expiryCount"));
    commit("input-expiryDates-0", "2030-04-25");
    await waitFor(() => expect(screen.queryByTestId("group-4-locked")).toBeNull());
    // No position yet does not hold Payoff Terms: Positions From Payoff can fill them from its rows.
    expect(screen.queryByTestId("group-5-locked")).toBeNull();
    expect(screen.getByTestId("positions-chip")).toHaveTextContent("0 Positions");
    // A position and a row added in Blank Inputs come in empty, the type and side unpicked. An empty position is a missing
    // Option Positions field, which locks Payoff Terms again.
    fireEvent.click(screen.getByTestId("positions-add"));
    fireEvent.click(screen.getByTestId("positions-add"));
    expect(screen.getByTestId("positions-chip")).toHaveTextContent("2 Positions");
    for (const j of [0, 1]) {
      expect((screen.getByTestId(`input-positions-${j}-percent`) as HTMLInputElement).value).toBe("");
      expect(screen.getByTestId(`input-positions-${j}-type`)).toHaveAttribute("data-value", "");
      expect(screen.getByTestId(`input-positions-${j}-side`)).toHaveAttribute("data-value", "");
    }
    expect(screen.queryByTestId("input-positions-2-percent")).toBeNull();
    expect(screen.getByTestId("group-5-locked")).toHaveTextContent("Complete Step 4 First");
    expect(screen.getByTestId("fetch-live-spot")).toBeInTheDocument();
    // The volatility fills itself once the underlying and date are set, typed above, while its step is still locked; there is no
    // button for it.
    expect(screen.queryByTestId("compute-volatility")).toBeNull();
    expect(await screen.findByText("NSE FOVOLT · 27-Oct-2026")).toHaveAttribute("data-testid", "vol-source-note");
  });

  it("blocks Run Simulation in Blank Inputs with the grouped dialog and focuses the first field", async () => {
    renderDesk();
    fireEvent.click(screen.getByTestId("mode-blank"));
    fireEvent.click(await screen.findByTestId("confirm-switch-mode"));
    await waitFor(() => expect(screen.getByTestId("mode-blank")).toHaveAttribute("aria-selected", "true"));
    await act(async () => {
      fireEvent.click(screen.getByTestId("run-simulation"));
    });
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Missing Or Invalid Inputs");
    expect(screen.getByTestId("desk-dialog-groups")).toHaveTextContent("Underlying And Market");
    expect(screen.getByTestId("desk-dialog-groups")).toHaveTextContent("Underlying: Select Nifty or Sensex.");
    fireEvent.click(screen.getByTestId("go-to-first-field"));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId("input-underlying")));
    expect(screen.getByTestId("input-spot")).toHaveAttribute("aria-invalid", "true");
  });

  it("shows empty expiry dates once the number of expiries is picked, the stepper moving the count", async () => {
    renderDesk();
    fireEvent.click(screen.getByTestId("mode-blank"));
    fireEvent.click(await screen.findByTestId("confirm-switch-mode"));
    await waitFor(() => expect(screen.getByTestId("mode-blank")).toHaveAttribute("aria-selected", "true"));
    fireEvent.change(screen.getByTestId("input-expiryCount"), { target: { value: "3" } });
    fireEvent.blur(screen.getByTestId("input-expiryCount"));
    expect((screen.getByTestId("input-expiryDates-2") as HTMLInputElement).value).toBe("");
    expect(screen.queryByTestId("input-expiryDates-3")).toBeNull();
    // Three expiries: the median, Expiry 2, is the hedge option's, framed and named on its edge.
    expect(screen.getByTestId("expiry-role-0")).toHaveTextContent(/^Observation$/);
    expect(screen.getByTestId("expiry-role-1")).toHaveTextContent(/^Observation$/);
    expect(screen.getByTestId("expiry-card-1")).toHaveClass("expiry-card-hedge");
    expect(screen.getByTestId("expiry-card-1")).toContainElement(screen.getByTestId("expiry-hedge-badge"));
    fireEvent.click(screen.getByTestId("input-expiryCount-plus"));
    expect(screen.getByTestId("input-expiryDates-3")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("input-expiryCount-minus"));
    fireEvent.click(screen.getByTestId("input-expiryCount-minus"));
    expect(screen.queryByTestId("input-expiryDates-2")).toBeNull();
  });
});
