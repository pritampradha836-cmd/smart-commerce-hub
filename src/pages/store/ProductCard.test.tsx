import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { SalePrice } from "@/lib/salePrice";
import ProductCard from "./ProductCard";

vi.mock("@/lib/shared/kliv-commerce.js", () => ({
  formatMoney: (amount: number) => `$${(amount / 100).toFixed(2)}`,
}));

const product = { id: "fern", name: "Fern" };
const regular = { id: "price_fern", currency: "usd", unit_amount: 2400 };

describe("ProductCard sale display", () => {
  it("advertises the cheapest charged option with its regular price struck through", () => {
    render(<MemoryRouter><ProductCard item={{ product, prices: [
      { ...regular, sale_amount: 1800, sale_ends_at: 4_102_444_800 },
      { id: "other", currency: "usd", unit_amount: 2000 },
    ] }} /></MemoryRouter>);
    expect(screen.getByText("From")).toBeVisible();
    const link = screen.getByRole("link", { name: "Fern" });
    const description = link.getAttribute("aria-describedby");
    expect(description).not.toBeNull();
    expect(document.getElementById(description!)).toHaveTextContent(/Regular price.*\$24.00.*Sale price.*\$18.00/);
    expect(screen.getByText("$24.00").tagName).toBe("S");
    expect(screen.getByText("$18.00")).toBeVisible();
  });

  it.each([{}, { sale_amount: 1800, sale_ends_at: 1 }])("shows only the regular price without an active sale: %s", (sale: Omit<SalePrice, "unit_amount">) => {
    const { container } = render(<MemoryRouter><ProductCard item={{ product, prices: [{ ...regular, ...sale }] }} /></MemoryRouter>);
    expect(screen.getByText("$24.00")).toBeVisible();
    expect(container.querySelector("s")).toBeNull();
    expect(screen.queryByText("From")).not.toBeInTheDocument();
  });
});
