import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import CardBrandIcon from "./CardBrandIcon";

describe("CardBrandIcon", () => {
  // The badge replaces the brand's name in the row's visible text, so it has to BE the name to
  // anything that cannot see it. Decoration here would leave "•••• 4242" naming nothing.
  it("carries the brand name as its accessible label", () => {
    render(<CardBrandIcon brand="visa" />);
    expect(screen.getByRole("img", { name: "Visa" })).toBeInTheDocument();
  });

  it("labels an alternate slug by the same brand", () => {
    render(<CardBrandIcon brand="american_express" />);
    expect(
      screen.getByRole("img", { name: "American Express" }),
    ).toBeInTheDocument();
  });

  it("draws a different badge per brand", () => {
    const { rerender } = render(<CardBrandIcon brand="visa" />);
    expect(screen.getByRole("img")).toHaveAttribute("data-brand", "visa");
    rerender(<CardBrandIcon brand="mastercard" />);
    expect(screen.getByRole("img")).toHaveAttribute("data-brand", "mastercard");
  });

  // A brand with a name but no mark still renders — as the plain card, labelled properly.
  it("falls back to the generic card without losing the name", () => {
    render(<CardBrandIcon brand="link" />);
    const icon = screen.getByRole("img", { name: "Link" });
    expect(icon).toHaveAttribute("data-brand", "unknown");
  });

  it("renders something for a card whose brand was not given", () => {
    render(<CardBrandIcon brand={null} />);
    expect(screen.getByRole("img", { name: "Card" })).toHaveAttribute(
      "data-brand",
      "unknown",
    );
  });
});
