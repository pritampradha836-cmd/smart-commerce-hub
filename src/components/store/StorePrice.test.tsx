import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SalePrice } from "@/lib/salePrice";
import StorePrice from "./StorePrice";

vi.mock("@/lib/shared/kliv-commerce.js", () => ({
  formatMoney: (amount: number, currency: string) => currency === "jpy" ? `¥${amount}` : `$${(amount / 100).toFixed(2)}`,
}));

const now = 1_900_000_000_000;

describe("StorePrice", () => {
  it("names the struck price for screen readers and totals both amounts by quantity", () => {
    render(<StorePrice price={{ unit_amount: 2400, sale_amount: 1800 }} currency="usd" quantity={2} now={now} />);
    expect(screen.getByText("Regular price")).toHaveClass("sr-only");
    expect(screen.getByText("$48.00").tagName).toBe("S");
    expect(screen.getByText("Sale price")).toHaveClass("sr-only");
    expect(screen.getByText("$36.00")).toBeVisible();
  });

  it.each([{}, { sale_amount: null }, { sale_amount: 1800, sale_ends_at: now / 1000 }])("keeps regular prices unstruck without an active sale: %s", (fields: Omit<SalePrice, "unit_amount">) => {
    const { container } = render(<StorePrice price={{ unit_amount: 2400, ...fields }} currency="usd" now={now} />);
    expect(screen.getByText("$24.00")).toBeVisible();
    expect(container.querySelector("s")).toBeNull();
    expect(screen.queryByText("Regular price")).not.toBeInTheDocument();
    expect(screen.queryByText("Sale price")).not.toBeInTheDocument();
  });

  it("formats a zero-decimal currency using the SDK", () => {
    render(<StorePrice price={{ unit_amount: 2400, sale_amount: 1800 }} currency="jpy" now={now} />);
    expect(screen.getByText("¥2400").tagName).toBe("S");
    expect(screen.getByText("¥1800")).toBeVisible();
  });
});
