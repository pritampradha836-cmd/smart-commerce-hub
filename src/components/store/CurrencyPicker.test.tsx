import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { switchCurrency } from "@/lib/useStoreCurrency";

import CurrencyPicker, { currencyCode, currencyName } from "./CurrencyPicker";

vi.mock("@/lib/useStoreCurrency", () => ({ switchCurrency: vi.fn() }));

/** Radix opens a dropdown on pointerdown, not on click (see SortMenu.test). */
function openMenu() {
  const trigger = screen.getByRole("button", { name: /^Currency/ });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
  fireEvent.click(trigger);
  return trigger;
}

describe("CurrencyPicker", () => {
  beforeEach(() => {
    vi.mocked(switchCurrency).mockReset();
    vi.mocked(switchCurrency).mockResolvedValue(true);
  });

  it("is absent on a store that sells in one currency", () => {
    const { container } = render(<CurrencyPicker currency="usd" offered={["usd"]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the chosen currency on the button", () => {
    render(<CurrencyPicker currency="eur" offered={["usd", "eur"]} />);
    expect(screen.getByRole("button", { name: /^Currency/ })).toHaveTextContent("EUR");
  });

  it("offers every offered currency and switches to the one picked", async () => {
    render(<CurrencyPicker currency="usd" offered={["usd", "eur"]} />);
    openMenu();
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((item: HTMLElement) => item.textContent?.slice(0, 3))).toEqual(["USD", "EUR"]);
    fireEvent.click(items[1]);
    expect(switchCurrency).toHaveBeenCalledWith("eur");
  });

  it("doesn't switch to the currency already chosen", async () => {
    render(<CurrencyPicker currency="usd" offered={["usd", "eur"]} />);
    openMenu();
    fireEvent.click((await screen.findAllByRole("menuitem"))[0]);
    expect(switchCurrency).not.toHaveBeenCalled();
  });

  it("names a currency, or shows its code when it can't", () => {
    expect(currencyCode("eur")).toBe("EUR");
    expect(currencyName("eur").length).toBeGreaterThan(0);
    expect(currencyName("zzz")).toMatch(/ZZZ/);
  });
});
