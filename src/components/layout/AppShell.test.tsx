import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SiteLink } from "@/lib/brand";

import AppShell from "./AppShell";

vi.mock("@/components/layout/SiteHeader", () => ({
  default: () => <header>Header</header>,
}));

// The mock echoes the links it is handed, so this file can assert the pass-through without
// re-testing SiteFooter's own rendering, which SiteFooter.test.tsx already owns.
vi.mock("@/components/layout/SiteFooter", () => ({
  default: ({ links }: { links?: SiteLink[] }) => (
    <footer>Footer{(links ?? []).map((link) => link.label).join(",")}</footer>
  ),
}));

describe("AppShell", () => {
  afterEach(() => {
    document.querySelector("[data-payment-environment-notice]")?.remove();
  });

  it("places the published payment notice in flow immediately after the header", () => {
    const notice = document.createElement("div");
    notice.dataset.paymentEnvironmentNotice = "";
    notice.textContent =
      "Payments on this site are simulated. No card will be charged.";
    document.body.append(notice);

    const { container } = render(<AppShell>Shop</AppShell>);

    const shell = container.firstElementChild;
    const header = screen.getByText("Header").closest("header");
    expect(header?.nextElementSibling).toHaveAttribute(
      "data-payment-environment-notice-slot",
    );
    expect(header?.nextElementSibling).toContainElement(notice);
    expect(shell).toContainElement(notice);
  });

  // The storefront discovers its policy pages at run time and can only offer links to the ones
  // whose article exists, so the shell has to carry a per-section list rather than the static
  // one in brand.ts.
  it("hands a section's own footer links to the footer", () => {
    render(
      <AppShell footerLinks={[{ to: "/terms", label: "Terms" }]}>Shop</AppShell>,
    );
    expect(screen.getByText("FooterTerms")).toBeInTheDocument();
  });

  it("hands the footer nothing when the section supplies nothing, so brand.ts decides", () => {
    render(<AppShell>Shop</AppShell>);
    expect(screen.getByText("Footer")).toBeInTheDocument();
  });
});
