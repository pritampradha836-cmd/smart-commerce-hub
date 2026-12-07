import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BUY_AGAIN_STATE_KEY } from "@/components/store/BuyAgainButton";
import { CART_STORAGE_KEY, loadCart, saveCart, type CartLine } from "@/lib/cart";
import { commerce } from "@/lib/shared/kliv-commerce.js";

import OrderDetail from "./OrderDetail";

vi.mock("@/lib/shared/kliv-commerce.js", () => ({
  commerce: { orders: { get: vi.fn(), requests: { create: vi.fn(), withdraw: vi.fn() } }, catalog: { list: vi.fn() } },
  formatMoney: (amount: number) => `$${(amount / 100).toFixed(2)}`,
}));

const order = {
  id: "in_1",
  created: 1_750_000_000,
  currency: "usd",
  amount_subtotal: 2500,
  amount_shipping: 500,
  amount_tax: 250,
  amount_total: 3250,
  amount_refunded: 500,
  payment_status: "paid",
  fulfillment_status: "fulfilled",
  shipped_on: 1_750_100_000,
  carrier: "Royal Mail",
  tracking_number: "RM123",
  tracking_url: "https://track.example/RM123",
  shipping_name: "Ada Lovelace",
  shipping_address: {
    line1: "400 Fayetteville St",
    city: "Raleigh",
    state: "NC",
    postal_code: "27601",
    country: "US",
  },
  line_items: [
    {
      description: "Canvas bag",
      quantity: 2,
      unit_amount: 1250,
      amount: 2500,
      currency: "usd",
    },
  ],
};

/** Stands in for the cart: shows what the order page handed it. */
function CartProbe() {
  const location = useLocation();
  const state = location.state as Record<string, unknown> | null;
  return <p>Cart opened: {JSON.stringify(state?.[BUY_AGAIN_STATE_KEY] ?? null)}</p>;
}

function renderDetail(id = "in_1") {
  return render(
    <MemoryRouter initialEntries={[`/account/orders/${id}`]}>
      <Routes>
        <Route path="/account/orders/:id" element={<OrderDetail />} />
        <Route path="/cart" element={<CartProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("OrderDetail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lets the signed-in buyer ask to cancel an unshipped order", async () => {
    vi.mocked(commerce.orders.get).mockResolvedValue({ ...order, fulfillment_status: "unfulfilled", shipped_on: undefined, requests: [], shipments: [] } as unknown as Awaited<ReturnType<typeof commerce.orders.get>>);
    vi.mocked(commerce.orders.requests.create).mockResolvedValue({ uuid: "r1", kind: "cancel", status: "requested", reason: "changed_mind", created: 1, buyer_note: null, owner_note: null, decided_on: null, completed_on: null });
    renderDetail();
    fireEvent.click(await screen.findByRole("button", { name: "Cancel order" }));
    fireEvent.click(screen.getByRole("button", { name: "Ask to cancel" }));
    await screen.findByText("Waiting for the store's decision");
    expect(commerce.orders.requests.create).toHaveBeenCalledWith("in_1", { kind: "cancel", reason: "changed_mind", note: undefined });
  });

  it("shows the buyer's note and each line's personalization as text", async () => {
    vi.mocked(commerce.orders.get).mockResolvedValue({
      ...order,
      buyer_note: "Happy birthday!\n<img src=x onerror=alert(1)>",
      line_items: [
        {
          ...order.line_items[0],
          personalization: [{ key: "engraving", label: "Engraving", value: "=HYPERLINK(\"x\")" }],
        },
        { ...order.line_items[0], description: "Enamel mug", personalization: null },
      ],
    } as Awaited<ReturnType<typeof commerce.orders.get>>);

    renderDetail();

    const personalization = (await screen.findByRole("heading", { name: "Personalization" }))
      .parentElement as HTMLElement;
    expect(within(personalization).getByText("Engraving:")).toBeVisible();
    expect(within(personalization).getByText('=HYPERLINK("x")')).toBeVisible();
    expect(within(personalization).queryByText("Enamel mug")).toBeNull();

    const note = screen.getByRole("heading", { name: "Your note" }).parentElement as HTMLElement;
    expect(note).toHaveTextContent("Happy birthday! <img src=x onerror=alert(1)>");
    expect(note.querySelector("img")).toBeNull();
  });

  it("says nothing about a note or personalization the order doesn't have", async () => {
    vi.mocked(commerce.orders.get).mockResolvedValue(
      { ...order, buyer_note: null } as Awaited<ReturnType<typeof commerce.orders.get>>,
    );
    renderDetail();
    await screen.findByText("Canvas bag");
    expect(screen.queryByRole("heading", { name: "Your note" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Personalization" })).toBeNull();
  });

  it("renders line items, the money breakdown, fulfillment and tracking", async () => {
    vi.mocked(commerce.orders.get).mockResolvedValue(
      order as Awaited<ReturnType<typeof commerce.orders.get>>,
    );

    renderDetail();

    const heading = await screen.findByRole("heading", {
      level: 1,
      name: "Order in_1",
    });
    expect(heading).toBeVisible();
    expect(heading.closest(".max-w-2xl")).not.toBeNull();
    expect(heading.closest(".max-w-6xl")).not.toBeNull();
    expect(screen.getByText("Canvas bag")).toBeVisible();
    expect(screen.getByRole("cell", { name: "2" })).toBeVisible();
    expect(screen.getByText("Subtotal")).toBeVisible();
    // The charge is "Delivery", the word Kliv's own payment page uses for it.
    const items = screen.getByRole("region", { name: "Items" });
    expect(within(items).getByText("Delivery")).toBeVisible();
    expect(screen.queryByText("Shipping")).toBeNull();
    expect(screen.getByText("Tax")).toBeVisible();
    expect(screen.getByText("$32.50")).toBeVisible();
    expect(screen.getByText("Refunded")).toBeVisible();
    expect(screen.getByText("Shipped")).toBeVisible();
    expect(screen.getByRole("link", { name: "RM123" })).toHaveAttribute(
      "href",
      "https://track.example/RM123",
    );
    expect(screen.getByText("Ada Lovelace")).toBeVisible();
    // The US way, on one line — never "27601 Raleigh" with the state and country stacked below.
    expect(screen.getByText("Raleigh, NC 27601")).toBeVisible();
    expect(screen.queryByText("27601 Raleigh")).toBeNull();
    expect(screen.queryByText("NC")).toBeNull();
    expect(screen.queryByText("US")).toBeNull();
  });

  it("renders a plain tracking number when the carrier gives no url", async () => {
    vi.mocked(commerce.orders.get).mockResolvedValue({
      ...order,
      tracking_url: undefined,
    } as Awaited<ReturnType<typeof commerce.orders.get>>);

    renderDetail();
    expect(await screen.findByText(/RM123/)).toBeVisible();
    expect(screen.queryByRole("link", { name: "RM123" })).toBeNull();
  });

  it("omits delivery for a digital order and absent tax and refund rows", async () => {
    vi.mocked(commerce.orders.get).mockResolvedValue({
      ...order,
      amount_shipping: 0,
      delivery_method: null,
      shipping_address: undefined,
      amount_tax: 0,
      amount_refunded: 0,
      tracking_number: undefined,
    } as Awaited<ReturnType<typeof commerce.orders.get>>);

    renderDetail();
    await screen.findByRole("heading", { level: 1, name: "Order in_1" });
    const items = screen.getByRole("region", { name: "Items" });
    expect(within(items).queryByText("Delivery")).toBeNull();
    expect(screen.queryByText("Tax")).toBeNull();
    expect(screen.queryByText("Refunded")).toBeNull();
  });

  it("says an order with no recorded lines has none rather than rendering an empty list", async () => {
    vi.mocked(commerce.orders.get).mockResolvedValue({
      ...order,
      line_items: [],
    } as unknown as Awaited<ReturnType<typeof commerce.orders.get>>);

    renderDetail();
    expect(
      await screen.findByText("This order has no itemized lines recorded."),
    ).toBeVisible();
  });

  it("renders a not-found state for an order that is not the caller's", async () => {
    vi.mocked(commerce.orders.get).mockRejectedValue(
      new Error("Order not found."),
    );
    renderDetail("in_other");
    expect(
      await screen.findByRole("heading", { name: "Order not found" }),
    ).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent("Order not found.");
  });

  it("leads with the reference a buyer can quote, not the internal id", async () => {
    vi.mocked(commerce.orders.get).mockResolvedValue({
      ...order,
      order_reference_display: "ACME-X7M4R2QB",
    } as Awaited<ReturnType<typeof commerce.orders.get>>);

    renderDetail();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Order ACME-X7M4R2QB",
      }),
    ).toBeVisible();
  });

  it("shows the id, not an empty label, for an order with no reference", async () => {
    // Orders recorded before references existed carry none. A heading reading "Order " is
    // worse than one carrying a long id.
    vi.mocked(commerce.orders.get).mockResolvedValue(
      order as Awaited<ReturnType<typeof commerce.orders.get>>,
    );

    renderDetail();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Order in_1" }),
    ).toBeVisible();
  });
});

describe("OrderDetail buy again", () => {
  /** A past order: a bag still sold, tea whose 100 g price was archived, and a discontinued whisk. */
  const pastOrder = {
    ...order,
    line_items: [
      { description: "Canvas bag", price_id: "price_bag", product_id: "prod_bag", quantity: 2, unit_amount: 2000, amount: 4000, currency: "usd" },
      { description: "Green tea", option_label: "100 g", price_id: "price_tea_old", product_id: "prod_tea", quantity: 1, unit_amount: 900, amount: 900, currency: "usd" },
      { description: "Matcha whisk", price_id: "price_whisk", product_id: "prod_whisk", quantity: 1, unit_amount: 1500, amount: 1500, currency: "usd" },
    ],
  };

  const catalogNow = {
    data: [
      { product: { id: "prod_bag", name: "Canvas bag" }, prices: [{ id: "price_bag", currency: "usd", unit_amount: 2500 }] },
      {
        product: { id: "prod_tea", name: "Green tea" },
        prices: [
          { id: "price_tea_old", active: false, currency: "usd", unit_amount: 900, nickname: "100 g" },
          { id: "price_tea_now", currency: "usd", unit_amount: 1100, nickname: "100 g" },
        ],
      },
    ],
    has_more: false,
    next_cursor: null,
  } as unknown as Awaited<ReturnType<typeof commerce.catalog.list>>;

  let savedCart: string | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    savedCart = localStorage.getItem(CART_STORAGE_KEY);
    localStorage.removeItem(CART_STORAGE_KEY);
    vi.mocked(commerce.catalog.list).mockResolvedValue(catalogNow);
  });

  afterEach(() => {
    if (savedCart === null) localStorage.removeItem(CART_STORAGE_KEY);
    else localStorage.setItem(CART_STORAGE_KEY, savedCart);
  });

  function showOrder(found: unknown) {
    vi.mocked(commerce.orders.get).mockResolvedValue(
      found as Awaited<ReturnType<typeof commerce.orders.get>>,
    );
    renderDetail();
  }

  it("adds what is still sold at today's prices, opens the cart, and names what is missing", async () => {
    showOrder(pastOrder);
    fireEvent.click(await screen.findByRole("button", { name: "Buy again" }));

    expect(await screen.findByText(/Cart opened/)).toHaveTextContent(
      'Cart opened: [{"name":"Matcha whisk","reason":"no_longer_sold"}]',
    );
    expect(loadCart().map((line) => [line.price_id, line.quantity, line.unit_amount])).toEqual([
      ["price_bag", 2, 2500],
      // The archived price is never added: the same option's current price is.
      ["price_tea_now", 1, 1100],
    ]);
  });

  it("keeps the cart as it was and says why when nothing can be bought again", async () => {
    const held: CartLine = {
      price_id: "price_mug",
      product_id: "prod_mug",
      product_name: "Enamel mug",
      unit_amount: 1200,
      currency: "usd",
      quantity: 1,
    };
    saveCart([held]);
    showOrder({ ...pastOrder, line_items: [pastOrder.line_items[2]] });
    fireEvent.click(await screen.findByRole("button", { name: "Buy again" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Nothing from this order can be added to your cart. Matcha whisk is no longer sold.",
    );
    expect(screen.queryByText(/Cart opened/)).toBeNull();
    expect(loadCart()).toEqual([held]);
  });

  it("says so when the store's prices cannot be read, and adds nothing", async () => {
    vi.mocked(commerce.catalog.list).mockRejectedValue(new Error("offline"));
    showOrder(pastOrder);
    fireEvent.click(await screen.findByRole("button", { name: "Buy again" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not check the store's current prices. Try again in a moment.",
    );
    expect(loadCart()).toEqual([]);
  });

  it("offers no Buy again on an order with no recorded lines", async () => {
    showOrder({ ...order, line_items: [] });
    await screen.findByText("This order has no itemized lines recorded.");
    expect(screen.queryByRole("button", { name: "Buy again" })).toBeNull();
  });
});
