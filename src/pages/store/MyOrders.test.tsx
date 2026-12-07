import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CART_STORAGE_KEY, loadCart } from "@/lib/cart";
import { commerce } from "@/lib/shared/kliv-commerce.js";

import MyOrders, { ORDERS_PAGE_SIZE } from "./MyOrders";

vi.mock("@/lib/shared/kliv-commerce.js", () => ({
  commerce: { orders: { list: vi.fn() }, catalog: { list: vi.fn() } },
  formatMoney: (amount: number) => `$${(amount / 100).toFixed(2)}`,
}));

const order = (over: Record<string, unknown> = {}) => ({
  id: "in_1",
  created: 1_750_000_000,
  currency: "usd",
  amount_total: 2500,
  payment_status: "paid",
  fulfillment_status: "unfulfilled",
  ...over,
});

function page(data: unknown[], hasMore = false, cursor: string | null = null) {
  return { data, has_more: hasMore, next_cursor: cursor } as Awaited<
    ReturnType<typeof commerce.orders.list>
  >;
}

function renderOrders() {
  return render(
    <MemoryRouter initialEntries={["/account/orders"]}>
      <MyOrders />
    </MemoryRouter>,
  );
}

describe("MyOrders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("marks an order whose cancellation is waiting for a decision", async () => {
    vi.mocked(commerce.orders.list).mockResolvedValue(page([order({ requests: [{ uuid: "r1", status: "requested" }] })]));
    renderOrders();
    expect(await screen.findByText("Cancellation pending")).toBeVisible();
  });

  it("shows a loading state and then the first page of orders", async () => {
    vi.mocked(commerce.orders.list).mockResolvedValue(page([order()]));
    renderOrders();

    expect(
      screen
        .getByRole("heading", { level: 1, name: "Orders" })
        .closest(".max-w-6xl"),
    ).not.toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Loading your orders");
    expect(await screen.findByRole("link", { name: "in_1" })).toBeVisible();
    expect(screen.getByText("$25.00")).toBeVisible();
    expect(screen.getByText("Paid")).toBeVisible();
    expect(commerce.orders.list).toHaveBeenCalledWith({
      limit: ORDERS_PAGE_SIZE,
    });
  });

  it("shows an empty state with a way back to the store", async () => {
    vi.mocked(commerce.orders.list).mockResolvedValue(page([]));
    renderOrders();
    expect(await screen.findByText("No orders yet")).toBeVisible();
    expect(screen.getByRole("link", { name: "Go to store" })).toBeVisible();
  });

  it("reports a load failure", async () => {
    vi.mocked(commerce.orders.list).mockRejectedValue(
      new Error("orders unavailable"),
    );
    renderOrders();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "orders unavailable",
    );
  });

  it("appends the next page with the server's cursor", async () => {
    vi.mocked(commerce.orders.list)
      .mockResolvedValueOnce(page([order()], true, "cursor_1"))
      .mockResolvedValueOnce(page([order({ id: "in_2", amount_total: 1000 })]));

    renderOrders();
    fireEvent.click(
      await screen.findByRole("button", { name: "Load more orders" }),
    );

    expect(await screen.findByRole("link", { name: "in_2" })).toBeVisible();
    expect(screen.getByRole("link", { name: "in_1" })).toBeVisible();
    expect(commerce.orders.list).toHaveBeenLastCalledWith({
      limit: ORDERS_PAGE_SIZE,
      starting_after: "cursor_1",
    });
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Load more orders" }),
      ).toBeNull(),
    );
  });

  it("does not offer a load-more button on the last page", async () => {
    vi.mocked(commerce.orders.list).mockResolvedValue(page([order()]));
    renderOrders();
    await screen.findByRole("link", { name: "in_1" });
    expect(
      screen.queryByRole("button", { name: "Load more orders" }),
    ).toBeNull();
  });

  it("shows the payment status rather than a second status column", async () => {
    vi.mocked(commerce.orders.list).mockResolvedValue(
      page([order({ fulfillment_status: "fulfilled" })]),
    );
    renderOrders();
    await screen.findByText("Paid");
    expect(screen.queryByText("Shipped")).not.toBeInTheDocument();
  });

  it("lists the order by the reference the confirmation email leads with", async () => {
    // The reference is on the DTO as order_reference_display and was missing from the
    // spine's type, so the email quoted a number the site never printed.
    vi.mocked(commerce.orders.list).mockResolvedValue(
      page([order({ order_reference_display: "ACME-X7M4R2QB" })]),
    );
    renderOrders();

    expect(
      await screen.findByRole("link", { name: "ACME-X7M4R2QB" }),
    ).toHaveAttribute("href", "/account/orders/in_1");
  });

  it("falls back to the id for an order placed before references existed", async () => {
    vi.mocked(commerce.orders.list).mockResolvedValue(page([order()]));
    renderOrders();

    expect(await screen.findByRole("link", { name: "in_1" })).toBeVisible();
  });

  it("buys an order again from the list without opening the order", async () => {
    localStorage.removeItem(CART_STORAGE_KEY);
    vi.mocked(commerce.catalog.list).mockResolvedValue({
      data: [{ product: { id: "prod_bag", name: "Canvas bag" }, prices: [{ id: "price_bag", currency: "usd", unit_amount: 2500 }] }],
      has_more: false,
      next_cursor: null,
    } as unknown as Awaited<ReturnType<typeof commerce.catalog.list>>);
    vi.mocked(commerce.orders.list).mockResolvedValue(
      page([
        order({
          order_reference_display: "ACME-1",
          line_items: [
            { description: "Canvas bag", price_id: "price_bag", product_id: "prod_bag", quantity: 1, unit_amount: 2500, amount: 2500, currency: "usd" },
            { description: "Matcha whisk", price_id: "price_whisk", product_id: "prod_whisk", quantity: 1, unit_amount: 1500, amount: 1500, currency: "usd" },
          ],
        }),
      ]),
    );
    render(
      <MemoryRouter initialEntries={["/account/orders"]}>
        <Routes>
          <Route path="/account/orders" element={<MyOrders />} />
          <Route path="/account/orders/:id" element={<p>Order opened</p>} />
          <Route path="/cart" element={<p>Cart opened</p>} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Buy again: order ACME-1" }));

    expect(await screen.findByText("Cart opened")).toBeVisible();
    expect(screen.queryByText("Order opened")).toBeNull();
    expect(loadCart().map((line) => line.price_id)).toEqual(["price_bag"]);
    localStorage.removeItem(CART_STORAGE_KEY);
  });

  it("offers no Buy again on an order with no recorded lines", async () => {
    vi.mocked(commerce.orders.list).mockResolvedValue(page([order()]));
    renderOrders();
    await screen.findByRole("link", { name: "in_1" });
    expect(screen.queryByRole("button", { name: /Buy again/ })).toBeNull();
  });
});
