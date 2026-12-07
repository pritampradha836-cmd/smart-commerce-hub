import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import SortMenu, { SORT_OPTIONS, sortLabel } from "./SortMenu";

/**
 * Radix opens a dropdown on pointerdown, not on click, so a test that only clicks the trigger
 * asserts against a menu that never opened.
 */
function openMenu() {
  const trigger = screen.getByRole("button", { name: /^Sort/ });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
  fireEvent.click(trigger);
  return trigger;
}

describe("SortMenu", () => {
  it("names the four keys and nothing else", () => {
    expect(SORT_OPTIONS.map((option) => option.key)).toEqual([
      "featured",
      "price_asc",
      "price_desc",
      "name",
    ]);
    // "Featured" is the merchant's own catalog order. It is not a claim about what sells, and
    // no fifth key may assert one.
    expect(SORT_OPTIONS.map((option) => option.label)).not.toContain(
      "Best selling",
    );
  });

  it("shows the current order on the button so nothing is hidden behind a click", () => {
    render(<SortMenu onChange={() => undefined} value="price_desc" />);
    expect(
      screen.getByRole("button", { name: /Price: high to low/ }),
    ).toBeVisible();
  });

  it("falls back to Featured for a key it does not know", () => {
    expect(sortLabel("featured")).toBe("Featured");
    expect(sortLabel("nonsense" as never)).toBe("Featured");
  });

  it("is a menu button, not a native select", () => {
    render(<SortMenu onChange={() => undefined} value="featured" />);
    // The native control was the least slick element on the browse page.
    expect(document.querySelector("select")).toBeNull();
    expect(screen.getByRole("button", { name: /^Sort/ })).toHaveAttribute(
      "aria-haspopup",
    );
  });

  it("reports the chosen key to its owner", async () => {
    const onChange = vi.fn();
    render(<SortMenu onChange={onChange} value="featured" />);

    openMenu();
    const item = await screen.findByRole("menuitem", {
      name: "Price: low to high",
    });
    fireEvent.click(item);

    expect(onChange).toHaveBeenCalledWith("price_asc");
  });
});
