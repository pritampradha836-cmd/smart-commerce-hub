import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import CollectionNav from "./CollectionNav";

const wear = { name: "storefront_onetime.wear", label: "Wear", totalItems: 3 };
const carry = {
  name: "storefront_onetime.carry",
  label: "Everyday carry",
  totalItems: 3,
};

function renderNav(active: string | null, collections = [wear, carry]) {
  return render(
    <MemoryRouter>
      <CollectionNav active={active} collections={collections} />
    </MemoryRouter>,
  );
}

describe("CollectionNav", () => {
  it("renders All first, then the merchant's collections in their own order", () => {
    renderNav(null);
    const links = screen
      .getAllByRole("link")
      .map((node: HTMLElement) => node.textContent);
    expect(links).toEqual(["All", "Wear", "Everyday carry"]);
  });

  it("links each collection as a shareable URL, escaped", () => {
    renderNav(null, [{ name: "a b/c", label: "Odd", totalItems: 1 }]);
    expect(screen.getByRole("link", { name: "Odd" })).toHaveAttribute(
      "href",
      "/store/browse?collection=a%20b%2Fc",
    );
  });

  it("marks exactly one entry current, and All when nothing is filtered", () => {
    renderNav(null);
    expect(screen.getByRole("link", { name: "All" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Wear" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("marks the active collection and unmarks All", () => {
    renderNav(wear.name);
    expect(screen.getByRole("link", { name: "Wear" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "All" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("renders nothing at all in a shop with no collections", () => {
    const { container } = renderNav(null, []);
    // Not an empty row and not a lone "All": a nav offering one choice is furniture.
    expect(container).toBeEmptyDOMElement();
  });

  it("never shows the namespaced lookup key to a shopper", () => {
    renderNav(null);
    expect(screen.queryByText(/storefront_onetime\./)).not.toBeInTheDocument();
  });
});
