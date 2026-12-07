import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import MoneyRow from "./MoneyRow";

vi.mock("@/lib/shared/kliv-commerce.js", () => ({
  formatMoney: (amount: number, currency: string) =>
    `${currency.toUpperCase()} ${amount}`,
}));

describe("MoneyRow", () => {
  it("passes the minor-unit amount and the currency straight to the SDK formatter", () => {
    // Never divide by 100 in a page: JPY has no minor unit and the result would be wrong by
    // two orders of magnitude. The SDK formatter is the only thing that knows.
    render(
      <dl>
        <MoneyRow amount={2500} currency="usd" label="Subtotal" />
      </dl>,
    );

    expect(screen.getByText("USD 2500")).toHaveClass("tabular-nums");
  });

  it("renders a discount with a minus sign without changing the number's sign", () => {
    render(
      <dl>
        <MoneyRow amount={500} currency="usd" label="Discount" negative />
      </dl>,
    );

    expect(screen.getByText("−USD 500")).toBeVisible();
  });

  it("renders a note beside the label", () => {
    render(
      <dl>
        <MoneyRow
          amount={100}
          currency="usd"
          label="Shipping"
          note="estimated"
        />
      </dl>,
    );

    expect(screen.getByText("estimated")).toBeVisible();
  });
});
