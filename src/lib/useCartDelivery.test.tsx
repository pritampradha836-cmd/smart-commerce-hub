import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { commerce } from "@/lib/shared/kliv-commerce.js";
import { type CartLine } from "./cart";
import { useCartDelivery } from "./useCartDelivery";
import { useSaleTime } from "./useSaleTime";

vi.mock("@/lib/shared/kliv-commerce.js", () => ({
  commerce: { delivery: { quote: vi.fn() } },
}));

const delivery = { enabled: true, amount: 500, currency: "usd" };

function Quoted({ lines }: { lines: CartLine[] }) {
  useSaleTime(lines);
  const quote = useCartDelivery(lines, delivery, null, null, undefined);
  return <p>{quote.line === null ? "Loading" : quote.free ? "Free delivery" : "Paid delivery"}</p>;
}

describe("delivery estimates at a sale boundary", () => {
  it("quotes again when a sale ends and crosses the free-delivery threshold", async () => {
    const end = Math.ceil(new Date().getTime() / 1000) + 1;
    const lines: CartLine[] = [{ price_id: "regular", product_id: "fern", product_name: "Fern",
      unit_amount: 2400, sale_amount: 1800, sale_ends_at: end, quantity: 1, currency: "usd", ships: true }];
    vi.mocked(commerce.delivery.quote).mockImplementation(async () => {
      const onSale = new Date().getTime() < end * 1000;
      return { outcome: "options", options: [{ method: "standard", label: "Standard", kind: "ship",
        amount: onSale ? 500 : 0, currency: "usd", free_above: 2000 }], delivered_subtotal: onSale ? 1800 : 2400 };
    });
    render(<Quoted lines={lines} />);
    expect(await screen.findByText("Paid delivery")).toBeVisible();
    await waitFor(() => expect(screen.getByText("Free delivery")).toBeVisible(), { timeout: 3000 });
    expect(commerce.delivery.quote).toHaveBeenCalledTimes(2);
    expect(vi.mocked(commerce.delivery.quote).mock.calls[1][0]).toMatchObject({
      line_items: [{ price_id: "regular", quantity: 1 }],
    });
  });
});
