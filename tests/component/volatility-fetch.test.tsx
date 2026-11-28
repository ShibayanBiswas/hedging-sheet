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

/** Each underlying's row of the NSE FOVOLT file of 27-Oct-2026. */
const ROWS: Record<string, number> = { Sensex: 0.0088, Nifty: 0.0086 };

/** The desk's routes, with the volatility answer chosen per test; every volatility request is kept. */
function stubFetch(volatility: (underlying: string, date: string) => Response = (u) => Response.json({ underlying: u, dailyVol: ROWS[u], annualVol: ROWS[u]! * Math.sqrt(365), fileDate: "2026-10-27", source: "nse-fovolt" })) {
  const asked: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.includes("/api/market/volatility")) {
        const q = new URL(url, "http://localhost").searchParams;
        asked.push(`${q.get("underlying")} ${q.get("date")}`);
        return volatility(q.get("underlying")!, q.get("date")!);
      }
      const body = url.includes("/api/market/levels")
        ? { valuationDate: "2026-10-28", sensexLevel: 76835.78, niftyLevel: 23500, sessionPhase: "open", fetchedAt: "2026-10-28T04:30:00Z", source: "yahoo" }
        : { surface, params: pricingParams, surfaceSource: "database" };
      return Response.json(body);
    }),
  );
  return asked;
}

function renderDesk() {
  return render(
    <DeskDialogProvider>
      <DeskProvider today="2026-10-28">
        <InputsPage />
      </DeskProvider>
    </DeskDialogProvider>,
  );
}

const value = (id: string) => (screen.getByTestId(id) as HTMLInputElement).value;

function commit(id: string, text: string) {
  const input = screen.getByTestId(id) as HTMLInputElement;
  act(() => input.focus());
  fireEvent.change(input, { target: { value: text } });
  act(() => input.blur());
}

describe("Volatility · fetched from NSE FOVOLT", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-10-28T04:30:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("Default Values fills the Sensex row for the valuation date, marked Fetched, with the file and its date, and no button", async () => {
    const asked = stubFetch();
    renderDesk();
    await waitFor(() => expect(value("input-dailyVol")).toBe("0.880"));
    expect(value("input-annualVol")).toBe((0.88 * Math.sqrt(365)).toFixed(3));
    expect(screen.getByTestId("daily-vol-status")).toHaveTextContent("Fetched");
    expect(screen.getByTestId("vol-source-note")).toHaveTextContent("NSE FOVOLT · 27-Oct-2026");
    expect(asked).toEqual(["Sensex 2026-10-28"]);
    expect(screen.queryByTestId("compute-history")).toBeNull();
    expect(screen.queryByTestId("input-historyWindowDays")).toBeNull();
  });

  it("a new underlying or valuation date fetches again, and the row follows it", async () => {
    const asked = stubFetch();
    renderDesk();
    await waitFor(() => expect(value("input-dailyVol")).toBe("0.880"));
    fireEvent.change(screen.getByTestId("input-underlying"), { target: { value: "Nifty" } });
    await waitFor(() => expect(value("input-dailyVol")).toBe("0.860"));
    commit("input-valuationDate", "26-Oct-2026");
    await waitFor(() => expect(asked).toEqual(["Sensex 2026-10-28", "Nifty 2026-10-28", "Nifty 2026-10-26"]));
  });

  it("a typed volatility marks the card Edited and stays through a new underlying, while the note follows the new file", async () => {
    stubFetch();
    renderDesk();
    await waitFor(() => expect(value("input-dailyVol")).toBe("0.880"));
    commit("input-dailyVol", "1.25");
    expect(screen.getByTestId("daily-vol-status")).toHaveTextContent("Edited");
    fireEvent.change(screen.getByTestId("input-underlying"), { target: { value: "Nifty" } });
    await waitFor(() => expect(screen.getByTestId("vol-source-note")).toHaveTextContent("NSE FOVOLT · 27-Oct-2026"));
    expect(value("input-dailyVol")).toBe("1.250");
    expect(screen.getByTestId("daily-vol-status")).toHaveTextContent("Edited");
  });

  it("Blank Inputs fetches nothing until the underlying and valuation date are both set, then fills the field", async () => {
    const asked = stubFetch();
    renderDesk();
    await waitFor(() => expect(value("input-dailyVol")).toBe("0.880"));
    fireEvent.click(screen.getByTestId("mode-blank"));
    fireEvent.click(await screen.findByTestId("confirm-switch-mode"));
    await waitFor(() => expect(screen.getByTestId("mode-blank")).toHaveAttribute("aria-selected", "true"));
    expect(value("input-dailyVol")).toBe("");
    fireEvent.change(screen.getByTestId("input-underlying"), { target: { value: "Nifty" } });
    expect(asked).toEqual(["Sensex 2026-10-28"]);
    commit("input-valuationDate", "27-Oct-2026");
    await waitFor(() => expect(value("input-dailyVol")).toBe("0.860"));
    expect(asked).toEqual(["Sensex 2026-10-28", "Nifty 2026-10-27"]);
    // The group is still locked behind the earlier steps, so its chip waits; the note under the fields is there.
    expect(screen.getByTestId("vol-source-note")).toHaveTextContent("NSE FOVOLT · 27-Oct-2026");
  });

  it("when NSE's file cannot be read, the FOVOLT rule on the Yahoo closes fills it, named as such and marked Calculated", async () => {
    stubFetch((u) =>
      Response.json({ underlying: u, dailyVol: 0.0089, annualVol: 0.0089 * Math.sqrt(365), fileDate: "2026-10-27", source: "yahoo-closes", nseError: "NSE FOVOLT Could Not Be Reached" }),
    );
    renderDesk();
    await waitFor(() => expect(value("input-dailyVol")).toBe("0.890"));
    expect(screen.getByTestId("vol-source-note")).toHaveTextContent("FOVOLT Rule On Yahoo Closes · 27-Oct-2026");
    expect(screen.getByTestId("daily-vol-status")).toHaveTextContent("Calculated");
    commit("input-dailyVol", "1.05");
    expect(screen.getByTestId("daily-vol-status")).toHaveTextContent("Edited");
  });

  it("both sources failing says why under the fields, opens no popup, and leaves the field for typing", async () => {
    stubFetch(() => Response.json({ underlying: "Sensex", error: "NSE FOVOLT Could Not Be Reached; The Sensex Closes Could Not Be Fetched" }, { status: 502 }));
    renderDesk();
    await waitFor(() => expect(screen.getByTestId("vol-source-note")).toHaveTextContent("NSE FOVOLT Could Not Be Reached; The Sensex Closes Could Not Be Fetched - Type The Volatility"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    commit("input-dailyVol", "0.95");
    expect(value("input-dailyVol")).toBe("0.950");
    expect(screen.getByTestId("daily-vol-status")).toHaveTextContent("Edited");
  });

  for (const [source, label] of [
    ["nse-fovolt", "NSE FOVOLT · 27-Oct-2026"],
    ["yahoo-closes", "FOVOLT Rule On Yahoo Closes · 27-Oct-2026"],
  ] as const) {
    it(`a late answer from ${label.split(" · ")[0]} never replaces a volatility typed while it was on its way`, async () => {
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => (release = resolve));
      stubFetch((u) => {
        const answer = Response.json({ underlying: u, dailyVol: ROWS[u], annualVol: ROWS[u]! * Math.sqrt(365), fileDate: "2026-10-27", source });
        return held.then(() => answer) as unknown as Response;
      });
      renderDesk();
      commit("input-dailyVol", "1.1");
      await act(async () => release());
      await waitFor(() => expect(screen.getByTestId("vol-source-note")).toHaveTextContent(label));
      expect(value("input-dailyVol")).toBe("1.100");
      expect(screen.getByTestId("daily-vol-status")).toHaveTextContent("Edited");
    });
  }
});
