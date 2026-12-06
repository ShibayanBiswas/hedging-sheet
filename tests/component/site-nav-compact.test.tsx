// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SiteNav } from "@/components/layout/site-nav";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useLinkStatus: () => ({ pending: false }),
}));

/** jsdom lays nothing out: the rail's content width and box width are set here, as a browser would measure them. */
function measure(content: number, box: number) {
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(content);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(box);
}

describe("the tab bar from 1024 px", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("keeps its icons where every tab fits, as on Windows", () => {
    vi.stubGlobal("innerWidth", 1024);
    measure(960, 975);
    render(<SiteNav />);
    expect(screen.getByTestId("nav-rail")).not.toHaveAttribute("data-compact");
  });

  it("drops its icons where a wider font overflows it by a few pixels, as Linux's fallback does", () => {
    vi.stubGlobal("innerWidth", 1024);
    measure(987, 975);
    render(<SiteNav />);
    expect(screen.getByTestId("nav-rail")).toHaveAttribute("data-compact");
  });

  it("scrolls below 1024 px instead, icons kept", () => {
    vi.stubGlobal("innerWidth", 768);
    measure(987, 700);
    render(<SiteNav />);
    expect(screen.getByTestId("nav-rail")).not.toHaveAttribute("data-compact");
  });
});
