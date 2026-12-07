import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SHOW_PHOTO_CREDITS } from "@/lib/photoCredits";

import PhotoCredits from "./PhotoCredits";

const tote = { kliv: { metadata: { photo_credit: "Stephanie Ho" } } };
const mug = { kliv: { metadata: { photo_credit: "Stephanie Ho" } } };
const cap = {
  kliv: {
    metadata: { photo_credit: "Ron Lach" },
    gallery: [{ photo_credit: "Ron Lach" }, { photo_credit: "Marek Ruczaj" }],
  },
};

describe("PhotoCredits", () => {
  // The shop-wide switch is the merchant's: photoCredits.ts tells the builder to turn it on when
  // the merchant asks. So the default render follows the switch, whichever way it is set.
  it("follows the shop's switch when the page does not override it", () => {
    const { container } = render(<PhotoCredits products={[tote, cap]} />);
    expect(container.textContent !== "").toBe(SHOW_PHOTO_CREDITS);
  });

  it("prints nothing when switched off", () => {
    const { container } = render(<PhotoCredits products={[tote, cap]} show={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("names each photographer once when switched on", () => {
    render(<PhotoCredits products={[tote, mug, cap]} show />);
    expect(
      screen.getByText(
        "Product photography: Stephanie Ho, Ron Lach, Marek Ruczaj (Pexels).",
      ),
    ).toBeVisible();
  });

  it("prints nothing when switched on but no photo carries a credit", () => {
    const { container } = render(<PhotoCredits products={[{}, { kliv: {} }]} show />);
    expect(container).toBeEmptyDOMElement();
  });
});
