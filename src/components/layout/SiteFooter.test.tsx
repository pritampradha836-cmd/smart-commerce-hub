import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { brand } from "@/lib/brand";

import SiteFooter from "./SiteFooter";

describe("SiteFooter", () => {
  it("renders only the name and year as one complete legal line when there are no links", () => {
    const { container } = render(
      <MemoryRouter>
        <SiteFooter links={[]} />
      </MemoryRouter>,
    );

    expect(
      screen.getByText(`© ${new Date().getFullYear()} ${brand.legalName}`),
    ).toBeVisible();
    expect(screen.queryByRole("navigation", { name: "Footer" })).toBeNull();
    expect(container.querySelector("footer")?.children).toHaveLength(1);
    expect(container.querySelector(".font-semibold")).toBeNull();
  });

  it("renders the brand and navigation when real footer links are supplied", () => {
    render(
      <MemoryRouter>
        <SiteFooter links={[{ label: "Returns", to: "/returns" }]} />
      </MemoryRouter>,
    );

    expect(screen.getByText(brand.name)).toHaveClass("font-semibold");
    expect(screen.getByRole("link", { name: "Returns" })).toHaveAttribute(
      "href",
      "/returns",
    );
    expect(screen.getByRole("navigation", { name: "Footer" })).toBeVisible();
  });
});
