import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CART_STORAGE_KEY,
  loadCart,
  saveCart,
  type CartLine,
} from "@/lib/cart";
import { brand } from "@/lib/brand";
import { resetCatalogCache } from "@/lib/catalogClient";
import { CURRENCY_STORAGE_KEY, resetCurrencyChoice } from "@/lib/currency";
import { switchCurrency } from "@/lib/useStoreCurrency";
import { DESTINATION_STORAGE_KEY } from "@/lib/delivery";
import {
  MARKETING_CONSENT_STORAGE_KEY,
  loadMarketingConsent,
  marketingConsentText,
  saveMarketingConsent,
} from "@/lib/marketingConsent";
import { DELIVERY_CODE_STORAGE_KEY, PROMO_STORAGE_KEY } from "@/lib/promo";
import { NOTE_STORAGE_KEY } from "@/lib/note";
import {
  cartRestoreLines,
  commerce,
  type CommerceDelivery,
  type DeliveryQuote,
  type DeliveryQuoteInput,
} from "@/lib/shared/kliv-commerce.js";

import { BUY_AGAIN_STATE_KEY } from "@/components/store/BuyAgainButton";

import CartPage from "./CartPage";
import CheckoutPage from "./CheckoutPage";
import { goToHostedCheckout } from "@/lib/hostedCheckout";
import { writeCart } from "@/lib/useCart";

vi.mock("@/lib/shared/kliv-auth.js", () => ({ default: { getUser: vi.fn(async () => ({ email: "buyer@example.com" })) } }));
vi.mock("@/lib/hostedCheckout", () => ({ goToHostedCheckout: vi.fn() }));

vi.mock("@/lib/shared/kliv-commerce.js", () => {
  return {
    commerce: {
      promotionCodes: { validate: vi.fn() },
      checkoutSessions: { create: vi.fn() },
      delivery: { quote: vi.fn() },
      config: vi.fn(),
      customer: { get: vi.fn() },
      catalog: { list: vi.fn() },
    },
    cartRestoreLines: vi.fn(() => []),
    formatMoney: (amount: number) => `$${(amount / 100).toFixed(2)}`,
  };
});

/** "$5 at home, $20 to Europe, and pickup", with Express at home. */
type CommerceConfig = Awaited<ReturnType<typeof commerce.config>>;

const CARD_STORE: CommerceDelivery = {
  enabled: true,
  pickup_available: true,
  countries: ["DE", "FR", "US"],
  pickup: { label: "Pick up at the studio", address: "12 Main St, Portland" },
};

function storeDelivers(delivery: CommerceDelivery) {
  vi.mocked(commerce.config).mockResolvedValue({ delivery } as CommerceConfig);
}

/** What the server answers for each destination, for the card store above and one shipped bag. */
const SERVER_QUOTES: Record<string, DeliveryQuote> = {
  US: {
    outcome: "options",
    options: [
      { method: "standard", label: "Standard", kind: "ship", amount: 500, currency: "usd" },
      { method: "express", label: "Express", kind: "ship", amount: 1500, currency: "usd" },
    ],
    delivered_subtotal: 2500,
  },
  DE: {
    outcome: "options",
    options: [{ method: "standard", label: "Standard", kind: "ship", amount: 2000, currency: "usd" }],
    delivered_subtotal: 2500,
  },
  FR: {
    outcome: "options",
    options: [{ method: "standard", label: "Standard", kind: "ship", amount: 2000, currency: "usd" }],
    delivered_subtotal: 2500,
  },
  pickup: {
    outcome: "options",
    options: [{
      method: "pickup", label: "Pick up at the studio", kind: "pickup", amount: 0, currency: "usd",
      address: "12 Main St, Portland",
    }],
    delivered_subtotal: 2500,
  },
};

function serverQuotes(byDestination: Record<string, DeliveryQuote>) {
  vi.mocked(commerce.delivery.quote).mockImplementation(async (input: DeliveryQuoteInput) =>
    !loadCart().some((line) => line.ships === true) ? { outcome: "none" } : byDestination[input.delivery?.country ?? input.delivery?.method ?? ""] ?? {
      outcome: "refused", code: "delivery_country_required", message: "Choose where to deliver this order.",
    });
}

const bag: CartLine = {
  price_id: "price_bag",
  product_id: "prod_bag",
  product_name: "Canvas bag",
  unit_amount: 2500,
  currency: "usd",
  quantity: 1,
};

const mug: CartLine = {
  price_id: "price_mug",
  product_id: "prod_mug",
  product_name: "Enamel mug",
  unit_amount: 1200,
  currency: "usd",
  quantity: 2,
};

let savedCart: string | null = null;

function renderCart(state?: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: "/cart", state }]}>
      <Routes>
        <Route path="/cart" element={<CartPage />} />
        <Route path="/checkout" element={<p>Checkout reached</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("CartPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    savedCart = localStorage.getItem(CART_STORAGE_KEY);
    localStorage.removeItem(CART_STORAGE_KEY);
    sessionStorage.removeItem(PROMO_STORAGE_KEY);
    sessionStorage.removeItem(DELIVERY_CODE_STORAGE_KEY);
    sessionStorage.removeItem(DESTINATION_STORAGE_KEY);
    vi.mocked(commerce.config).mockRejectedValue(new Error("offline"));
    vi.mocked(commerce.customer.get).mockResolvedValue(null);
    vi.mocked(commerce.catalog.list).mockRejectedValue(new Error("offline"));
    serverQuotes(SERVER_QUOTES);
  });

  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.removeItem(NOTE_STORAGE_KEY);
    sessionStorage.removeItem(PROMO_STORAGE_KEY);
    sessionStorage.removeItem(DELIVERY_CODE_STORAGE_KEY);
    sessionStorage.removeItem(DESTINATION_STORAGE_KEY);
    if (savedCart === null) localStorage.removeItem(CART_STORAGE_KEY);
    else localStorage.setItem(CART_STORAGE_KEY, savedCart);
  });

  it("refreshes a regular-price cart to the sale and totals the charged amount", async () => {
    resetCatalogCache();
    saveCart([{ ...bag, quantity: 2 }]);
    vi.mocked(commerce.catalog.list).mockResolvedValue({ data: [{
      product: { id: bag.product_id, name: bag.product_name },
      prices: [{ id: bag.price_id, currency: "usd", unit_amount: 2500, sale_amount: 1800, sale_ends_at: 4_102_444_800 }],
    }], has_more: false } as never);
    renderCart();
    await waitFor(() => expect(loadCart()[0].sale_amount).toBe(1800));
    const row = screen.getByTestId("cart-line");
    expect(within(row).getByText("$50.00").tagName).toBe("S");
    expect(within(row).getByText("Regular price")).toBeInTheDocument();
    expect(within(row).getByText("$36.00")).toBeVisible();
    expect(screen.getAllByText("$36.00").length).toBeGreaterThan(1);
  });

  it("accepts a goods deal and FREESHIP through one field, quotes both and checks out with both", async () => {
    saveCart([{ ...bag, ships: true }]);
    storeDelivers(CARD_STORE);
    sessionStorage.setItem(DESTINATION_STORAGE_KEY, "US");
    vi.mocked(commerce.promotionCodes.validate).mockImplementation(async ({ code }: { code: string }) => ({
      code, active: true, kind: code === "FREESHIP" ? "delivery" : "goods", kliv: { applies_to_resolved_customer: true },
    } as never));
    vi.mocked(commerce.delivery.quote).mockImplementation(async (input: DeliveryQuoteInput) => ({
      outcome: "options", goods_discount: input.promotion_code === "TEA10" ? 400 : 0,
      options: [{ method: "standard", label: "Standard", kind: "ship", currency: "usd", amount: input.delivery_code ? 0 : 500 }],
      delivered_subtotal: 2100,
    }));
    vi.mocked(commerce.checkoutSessions.create).mockResolvedValue({ id: "cs_deal", url: "/payment" } as never);
    vi.mocked(commerce.catalog.list).mockResolvedValue({ data: [{
      product: { id: bag.product_id, name: bag.product_name, kliv: { ships: true } },
      prices: [{ id: bag.price_id, currency: "usd", unit_amount: 2500 }],
    }], has_more: false } as never);
    render(<MemoryRouter initialEntries={["/cart"]}><Routes>
      <Route path="/cart" element={<CartPage />} /><Route path="/checkout" element={<CheckoutPage />} />
    </Routes></MemoryRouter>);
    fireEvent.click(screen.getByText("Add promotion code"));
    for (const code of ["TEA10", "FREESHIP"]) {
      fireEvent.change(screen.getByLabelText("Promotion code"), { target: { value: code } });
      fireEvent.click(screen.getByRole("button", { name: "Apply" }));
      await screen.findByText(`${code} applied.`, { exact: false });
    }
    await waitFor(() => expect(commerce.delivery.quote).toHaveBeenLastCalledWith(expect.objectContaining({
      promotion_code: "TEA10", delivery_code: "FREESHIP",
    })));
    await waitFor(() => expect(screen.getByLabelText("Total")).toHaveTextContent("$21.00"));
    expect(screen.getByText("This order qualifies for free delivery.")).toBeVisible();
    expect(sessionStorage.getItem(PROMO_STORAGE_KEY)).toBe("TEA10");
    expect(sessionStorage.getItem(DELIVERY_CODE_STORAGE_KEY)).toBe("FREESHIP");
    fireEvent.click(screen.getByRole("button", { name: "Proceed to checkout" }));
    const pay = await screen.findByRole("button", { name: "Continue to payment" });
    await waitFor(() => expect(pay).toBeEnabled());
    fireEvent.click(pay);
    await waitFor(() => expect(commerce.checkoutSessions.create).toHaveBeenCalled());
    expect(commerce.checkoutSessions.create).toHaveBeenCalledWith(expect.objectContaining({
      promotion_code: "TEA10", delivery_code: "FREESHIP",
    }), expect.anything());
  });

  it.each([
    "This code doesn't apply to these products.",
    "This cart is under the code's minimum subtotal.",
    "This code has already been used by this buyer.",
  ])("drops a validated code refused by the cart quote: %s", async (message: string) => {
    saveCart([{ ...bag, ships: true }]);
    storeDelivers(CARD_STORE);
    sessionStorage.setItem(DESTINATION_STORAGE_KEY, "US");
    vi.mocked(commerce.promotionCodes.validate).mockResolvedValue({ code: "FIT", active: true, kind: "delivery" } as never);
    vi.mocked(commerce.delivery.quote).mockImplementation(async (input: DeliveryQuoteInput) => ({
      outcome: "options", goods_discount: 0, delivered_subtotal: 2500,
      options: [{ method: "standard", label: "Standard", kind: "ship", currency: "usd", amount: 500 }],
      codes: input.delivery_code ? [{ code: "FIT", status: "refused", message }] : [],
    }));
    renderCart();
    fireEvent.click(screen.getByText("Add promotion code"));
    fireEvent.change(screen.getByLabelText("Promotion code"), { target: { value: "FIT" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    await waitFor(() => expect(sessionStorage.getItem(DELIVERY_CODE_STORAGE_KEY)).toBeNull());
    expect(screen.queryByText(/FIT applied/)).toBeNull();
    await waitFor(() => expect(screen.getByLabelText("Total")).toHaveTextContent("$30.00"));
    expect(commerce.delivery.quote).toHaveBeenLastCalledWith(expect.not.objectContaining({ delivery_code: "FIT" }));
  });

  it("names the winning deal and explains a losing code without calling it applied", async () => {
    saveCart([bag]);
    vi.mocked(commerce.promotionCodes.validate).mockResolvedValue({ code: "TEA10", active: true, kind: "goods" } as never);
    vi.mocked(commerce.delivery.quote).mockImplementation(async (input: DeliveryQuoteInput) => ({
      outcome: "none", goods_discount: 500, discount_label: "Tea bundle",
      ...(input.promotion_code ? {
        codes: [{ code: "TEA10", status: "saves_less" as const, message: "TEA10 saves less than Tea bundle, so that deal applies." }] } : {}),
    }));
    renderCart();
    fireEvent.click(screen.getByText("Add promotion code"));
    fireEvent.change(screen.getByLabelText("Promotion code"), { target: { value: "TEA10" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText(/TEA10 saves less/)).toBeVisible();
    expect(screen.queryByText(/TEA10 applied/)).toBeNull();
    expect(screen.getByText("Tea bundle").closest("div")).toHaveTextContent("−$5.00");
  });

  it("keeps only the latest goods slot and never resurrects replaced or failed entries", async () => {
    saveCart([bag]);
    vi.mocked(commerce.promotionCodes.validate).mockImplementation(async ({ code, subtotal_amount }: Parameters<typeof commerce.promotionCodes.validate>[0]) => {
      if (code === "BAD") throw new Error("Bad code");
      return { code, kind: "goods", active: !(code === "SECOND" && subtotal_amount === 5000) } as never;
    });
    renderCart();
    fireEvent.click(screen.getByText("Add promotion code"));
    for (const code of ["FIRST", "SECOND", "BAD"]) {
      fireEvent.change(screen.getByLabelText("Promotion code"), { target: { value: code } });
      fireEvent.click(screen.getByRole("button", { name: "Apply" }));
      if (code === "BAD") await screen.findByText("Bad code");
      else await screen.findByText(`${code} applied.`, { exact: false });
    }
    vi.mocked(commerce.promotionCodes.validate).mockClear();
    fireEvent.click(screen.getByRole("button", { name: /Increase quantity/ }));
    await waitFor(() => expect(sessionStorage.getItem(PROMO_STORAGE_KEY)).toBeNull());
    expect(commerce.promotionCodes.validate).toHaveBeenCalledTimes(1);
    expect(commerce.promotionCodes.validate).toHaveBeenCalledWith({ code: "SECOND", currency: "usd", subtotal_amount: 5000 });
    expect(screen.queryByText(/FIRST applied/)).toBeNull();
    expect(screen.queryByText(/SECOND applied/)).toBeNull();
  });

  it("updates the subtotal, total and delivery quote when a sale ends while the cart stays open", async () => {
    resetCatalogCache();
    const end = Math.ceil(new Date().getTime() / 1000) + 1;
    saveCart([{ ...bag, ships: true, sale_amount: 1800, sale_ends_at: end }]);
    storeDelivers(CARD_STORE);
    sessionStorage.setItem(DESTINATION_STORAGE_KEY, "US");
    vi.mocked(commerce.delivery.quote).mockImplementation(async () => {
      const onSale = new Date().getTime() < end * 1000;
      return { outcome: "options", options: [{ method: "standard", label: "Standard", kind: "ship",
        amount: onSale ? 500 : 0, currency: "usd", free_above: 2000 }], delivered_subtotal: onSale ? 1800 : 2500 };
    });
    renderCart();
    const total = () => within(screen.getByLabelText("Total")).getByText("Total").closest("div");
    await waitFor(() => expect(total()).toHaveTextContent("$23.00"));
    expect(screen.getByLabelText("Subtotal")).toHaveTextContent("$18.00");
    await waitFor(() => {
      expect(screen.getByLabelText("Subtotal")).toHaveTextContent("$25.00");
      expect(total()).toHaveTextContent("$25.00");
    }, { timeout: 3000 });
    expect(within(screen.getByTestId("cart-line")).getByText("$25.00").tagName).not.toBe("S");
    expect(commerce.delivery.quote).toHaveBeenCalledTimes(2);
  });

  it("keeps a percentage code's total equal to checkout across sale expiry and a delivery threshold", async () => {
    vi.useFakeTimers();
    resetCatalogCache();
    const end = new Date().getTime() / 1000 + 10;
    saveCart([{ ...bag, unit_amount: 2400, ships: true, sale_amount: 1800, sale_ends_at: end }]);
    storeDelivers(CARD_STORE);
    sessionStorage.setItem(DESTINATION_STORAGE_KEY, "US");
    vi.mocked(commerce.catalog.list).mockResolvedValue({ data: [{
      product: { id: bag.product_id, name: bag.product_name, kliv: { ships: true } },
      prices: [{ id: bag.price_id, currency: "usd", unit_amount: 2400, sale_amount: 1800, sale_ends_at: end }],
    }], has_more: false } as never);
    vi.mocked(commerce.promotionCodes.validate).mockResolvedValue({ active: true, coupon: { percent_off: 10, valid: true } } as never);
    const checkoutAmounts = (code?: string | null) => {
      const subtotal = new Date().getTime() < end * 1000 ? 1800 : 2400;
      const goods = subtotal - (code === "TEN" ? Math.round(subtotal / 10) : 0);
      return { goods, delivery: goods >= 2000 ? 0 : 500 };
    };
    vi.mocked(commerce.delivery.quote).mockImplementation(async (input: DeliveryQuoteInput) => {
      const amounts = checkoutAmounts(input.promotion_code);
      return { outcome: "options", delivered_subtotal: amounts.goods, options: [{
        method: "standard", kind: "ship", label: "Standard", currency: "usd", free_above: 2000, amount: amounts.delivery,
      }] };
    });
    vi.mocked(commerce.checkoutSessions.create).mockImplementation(async (input: Parameters<typeof commerce.checkoutSessions.create>[0]) => {
      const amounts = checkoutAmounts(input.promotion_code);
      return { id: "cs_sale", url: "/fixture-payment", amount_total: amounts.goods + amounts.delivery } as never;
    });
    await act(async () => { render(<MemoryRouter initialEntries={["/cart"]}><Routes>
      <Route path="/cart" element={<CartPage />} /><Route path="/checkout" element={<CheckoutPage />} />
    </Routes></MemoryRouter>); });
    fireEvent.click(screen.getByText("Add promotion code"));
    fireEvent.change(screen.getByLabelText("Promotion code"), { target: { value: "TEN" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Apply" })); });
    const total = () => within(screen.getByLabelText("Total")).getByText("Total").closest("div");
    const discount = () => within(screen.getByLabelText("Totals")).getByText("Discount").closest("div");
    expect(discount()).toHaveTextContent("−$1.80");
    expect(total()).toHaveTextContent("$21.20");
    expect(screen.getByText(/Add \$3.80 more/)).toBeVisible();
    await act(async () => { vi.advanceTimersByTime(10_000); });
    expect(discount()).toHaveTextContent("−$2.40");
    expect(total()).toHaveTextContent("$21.60");
    expect(screen.getByText("This order qualifies for free delivery.")).toBeVisible();
    expect(commerce.promotionCodes.validate).toHaveBeenLastCalledWith({ code: "TEN", currency: "usd", subtotal_amount: 2400 });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Proceed to checkout" })); });
    expect(screen.getByRole("button", { name: "Continue to payment" })).toBeEnabled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Continue to payment" })); });
    expect(commerce.checkoutSessions.create).toHaveBeenCalledWith(expect.objectContaining({
      line_items: [{ price_id: bag.price_id, quantity: 1 }], promotion_code: "TEN", delivery: { country: "US" },
    }), expect.anything());
    expect(await vi.mocked(commerce.checkoutSessions.create).mock.results[0].value).toMatchObject({ amount_total: 2160 });
    expect(goToHostedCheckout).toHaveBeenCalledWith(expect.objectContaining({ id: "cs_sale" }));
  });

  it.each([true, false])("revalidates the saved code on reopening the cart (active=%s)", async (active: boolean) => {
    saveCart([{ ...bag, ships: true }]);
    sessionStorage.setItem(PROMO_STORAGE_KEY, "TEN");
    sessionStorage.setItem(DESTINATION_STORAGE_KEY, "US");
    storeDelivers(CARD_STORE);
    let release: (validation: Awaited<ReturnType<typeof commerce.promotionCodes.validate>>) => void = () => undefined;
    vi.mocked(commerce.promotionCodes.validate).mockReturnValueOnce(new Promise((resolve) => { release = resolve; }));
    renderCart();
    expect(screen.getByLabelText("Promotion code")).toHaveValue("TEN");
    expect(screen.getByRole("button", { name: "Proceed to checkout" })).toBeDisabled();
    await waitFor(() => expect(commerce.promotionCodes.validate).toHaveBeenCalledTimes(1));
    await act(async () => release({ active, coupon: { percent_off: 10 } } as never));
    if (active) {
      expect(screen.getByText(/TEN applied/)).toBeInTheDocument();
      expect(within(screen.getByLabelText("Totals")).getByText("Discount").closest("div")).toHaveTextContent("−$2.50");
      expect(commerce.delivery.quote).toHaveBeenLastCalledWith(expect.objectContaining({ promotion_code: "TEN" }));
    } else {
      expect(screen.getByRole("alert")).toHaveTextContent("no longer active");
      expect(within(screen.getByLabelText("Totals")).queryByText("Discount")).toBeNull();
    }
    expect(sessionStorage.getItem(PROMO_STORAGE_KEY)).toBe(active ? "TEN" : null);
  });

  it("rechecks a coupon minimum when the cart quantity changes", async () => {
    saveCart([{ ...bag, quantity: 2 }]);
    vi.mocked(commerce.promotionCodes.validate).mockResolvedValue({
      active: true, coupon: { percent_off: 10 }, restrictions: { minimum_amount: 4000 },
    } as never);
    renderCart();
    fireEvent.click(screen.getByText("Add promotion code"));
    fireEvent.change(screen.getByLabelText("Promotion code"), { target: { value: "TEN" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await screen.findByText(/TEN applied/);
    fireEvent.click(screen.getByRole("button", { name: /Decrease quantity/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("does not meet this code's minimum");
    await waitFor(() => expect(commerce.promotionCodes.validate).toHaveBeenLastCalledWith({ code: "TEN", currency: "usd", subtotal_amount: 2500 }));
    expect(sessionStorage.getItem(PROMO_STORAGE_KEY)).toBeNull();
    expect(within(screen.getByLabelText("Totals")).queryByText("Discount")).toBeNull();
  });

  it.each([true, false])("rejects stale validation after catalog refresh (latest active=%s)", async (active: boolean) => {
    resetCatalogCache();
    saveCart([bag]);
    let refresh: (catalog: Awaited<ReturnType<typeof commerce.catalog.list>>) => void = () => undefined;
    vi.mocked(commerce.catalog.list).mockReturnValueOnce(new Promise((resolve) => { refresh = resolve; }));
    let stale: (validation: Awaited<ReturnType<typeof commerce.promotionCodes.validate>>) => void = () => undefined;
    vi.mocked(commerce.promotionCodes.validate)
      .mockReturnValueOnce(new Promise((resolve) => { stale = resolve; }))
      .mockResolvedValue({ active, coupon: { percent_off: 10 } } as never);
    renderCart();
    await waitFor(() => expect(commerce.catalog.list).toHaveBeenCalled());
    fireEvent.click(screen.getByText("Add promotion code"));
    fireEvent.change(screen.getByLabelText("Promotion code"), { target: { value: "TEN" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(screen.getByRole("button", { name: "Proceed to checkout" })).toBeDisabled();
    await act(async () => refresh({ data: [{ product: { id: bag.product_id, name: bag.product_name },
      prices: [{ id: bag.price_id, currency: "usd", unit_amount: 2500, sale_amount: 1800 }],
    }], has_more: false } as never));
    await waitFor(() => expect(screen.getByRole("button", { name: "Apply" })).toBeEnabled());
    await act(async () => stale({ active: !active, coupon: { percent_off: 90 } } as never));
    const discount = within(screen.getByLabelText("Totals")).queryByText("Discount");
    if (active) {
      expect(discount?.closest("div")).toHaveTextContent("−$1.80");
      expect(screen.queryByRole("alert")).toBeNull();
    } else {
      expect(discount).toBeNull();
      expect(screen.getByRole("alert")).toHaveTextContent("no longer active");
    }
    expect(sessionStorage.getItem(PROMO_STORAGE_KEY)).toBe(active ? "TEN" : null);
  });

  it("does not restore a removed coupon when revalidation finishes", async () => {
    saveCart([bag]);
    vi.mocked(commerce.promotionCodes.validate).mockResolvedValueOnce({ active: true, coupon: { percent_off: 10 } } as never);
    renderCart();
    fireEvent.click(screen.getByText("Add promotion code"));
    fireEvent.change(screen.getByLabelText("Promotion code"), { target: { value: "TEN" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await screen.findByText(/TEN applied/);
    let finish: (validation: Awaited<ReturnType<typeof commerce.promotionCodes.validate>>) => void = () => undefined;
    vi.mocked(commerce.promotionCodes.validate).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    act(() => writeCart([{ ...bag, quantity: 2 }]));
    fireEvent.click(within(screen.getByText(/TEN applied/)).getByRole("button", { name: "Remove" }));
    await act(async () => finish({ active: true, coupon: { percent_off: 10 } } as never));
    expect(sessionStorage.getItem(PROMO_STORAGE_KEY)).toBeNull();
    expect(screen.queryByText(/TEN applied/)).toBeNull();
  });

  it("does not strike through an ended sale in a stored cart", () => {
    saveCart([{ ...bag, sale_amount: 1800, sale_ends_at: 1 }]);
    const { container } = renderCart();
    expect(container.querySelector("s")).toBeNull();
    expect(within(screen.getByTestId("cart-line")).getByText("$25.00")).toBeVisible();
  });

  it("renders the empty state", () => {
    renderCart();
    const emptyState = screen.getByText("Your cart is empty");
    expect(emptyState).toBeVisible();
    expect(emptyState.closest(".max-w-6xl")).not.toBeNull();
  });

  it("shows each personalized line on its own and changes only the one pressed", () => {
    const engraved = (value: string): CartLine => ({
      ...bag,
      personalization: [{ key: "engraving", label: "Engraving", value }],
    });
    saveCart([engraved("Mia"), engraved("Leo")]);
    renderCart();

    const [mia, leo] = screen.getAllByTestId("cart-line");
    expect(within(mia).getByText("Mia")).toBeVisible();
    expect(within(leo).getByText("Leo")).toBeVisible();
    fireEvent.click(within(leo).getByRole("button", { name: /^Increase quantity/ }));
    expect(loadCart().map((line) => line.quantity)).toEqual([1, 2]);
    fireEvent.click(within(mia).getByRole("button", { name: "Remove" }));
    expect(loadCart().map((line) => line.personalization?.[0]?.value)).toEqual(["Leo"]);
  });

  it("keeps the buyer's note behind an Add a note link, for the checkout to send", () => {
    saveCart([bag]);
    renderCart();

    const toggle = screen.getByText("Add a note");
    expect(toggle.closest("details")).not.toHaveAttribute("open");
    fireEvent.click(toggle);
    const note = screen.getByLabelText("Note for the store");
    expect(note).not.toHaveAttribute("maxlength");
    fireEvent.change(note, { target: { value: "Gift wrap, please" } });
    expect(sessionStorage.getItem(NOTE_STORAGE_KEY)).toBe("Gift wrap, please");
    expect(screen.getByText("17 / 500")).toBeVisible();
  });

  it("counts the note in characters, so 500 emoji fit and one more holds the checkout", async () => {
    saveCart([bag]);
    renderCart();
    fireEvent.click(screen.getByText("Add a note"));
    const note = screen.getByLabelText("Note for the store");
    const checkout = screen.getByRole("button", { name: "Proceed to checkout" });

    fireEvent.change(note, { target: { value: "🎁".repeat(500) } });
    expect(screen.getByText("500 / 500")).toBeVisible();
    expect(note).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByRole("alert")).toBeNull();
    await waitFor(() => expect(checkout).toBeEnabled());

    fireEvent.change(note, { target: { value: "🎁".repeat(501) } });
    expect(note).toHaveValue("🎁".repeat(501));
    expect(screen.getByText("501 / 500")).toBeVisible();
    expect(note).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Your note can be at most 500 characters.");
    expect(checkout).toBeDisabled();
  });

  it("opens the note box with a note already written", () => {
    saveCart([bag]);
    sessionStorage.setItem(NOTE_STORAGE_KEY, "Back door");
    renderCart();
    expect(screen.getByLabelText("Note for the store")).toHaveValue("Back door");
    expect(screen.getByText("Add a note").closest("details")).toHaveAttribute("open");
  });

  it("lists lines and a total the shopper can reconcile", () => {
    saveCart([bag, mug]);
    renderCart();

    expect(screen.getByText("Canvas bag")).toBeVisible();
    const items = screen.getByRole("list", { name: "Cart items" });
    expect(items.parentElement).toHaveClass(
      "grid",
      "items-start",
      "lg:grid-cols-[1fr_360px]",
    );
    const remove = within(screen.getAllByTestId("cart-line")[0]).getByRole(
      "button",
      { name: "Remove" },
    );
    // Remove belongs UNDER the product name, not beside it. Button renders inline-flex, so in
    // normal flow it shares a line box with the name link and a top margin only appears to move
    // it; the column is what actually breaks the line. Asserted structurally because jsdom
    // computes no layout — this is the property that regressed, not a border width.
    expect(remove.parentElement).toHaveClass("flex", "flex-col", "items-start");
    const totals = screen.getByLabelText("Totals");
    expect(
      within(totals).getByText("Subtotal").closest("div"),
    ).toHaveTextContent("$49.00");
    expect(within(totals).getByText("Total").closest("div")).toHaveTextContent(
      "$49.00",
    );
    // Nothing is discounted, so no discount row and no hedging about the total.
    expect(within(totals).queryByText("Discount")).toBeNull();
    expect(
      screen.queryByText("Final total is confirmed at payment."),
    ).toBeNull();
  });

  it("updates a quantity and persists it", async () => {
    saveCart([bag]);
    renderCart();

    fireEvent.click(
      screen.getByRole("button", { name: "Increase quantity for canvas bag" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Increase quantity for canvas bag" }),
    );

    await waitFor(() => expect(loadCart()[0].quantity).toBe(3));
    expect(
      within(screen.getByLabelText("Totals")).getByText("Total").closest("div"),
    ).toHaveTextContent("$75.00");
  });

  it("removes a line", async () => {
    saveCart([bag, mug]);
    renderCart();

    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[0]);
    await waitFor(() => expect(loadCart()).toHaveLength(1));
    expect(loadCart()[0].price_id).toBe("price_mug");
  });

  it("blocks checkout on a mixed-currency cart", () => {
    saveCart([bag, { ...mug, currency: "eur" }]);
    renderCart();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "more than one currency",
    );
    expect(
      screen.getByRole("button", { name: "Proceed to checkout" }),
    ).toBeDisabled();
  });

  it("applies a valid promotion code and shows the discount once, in the breakdown", async () => {
    saveCart([bag]);
    vi.mocked(commerce.promotionCodes.validate).mockResolvedValue({
      active: true,
      code: "WELCOME10",
      coupon: { percent_off: 10, valid: true },
    } as Awaited<ReturnType<typeof commerce.promotionCodes.validate>>);

    renderCart();
    fireEvent.click(screen.getByText("Add promotion code"));
    fireEvent.change(screen.getByLabelText("Promotion code"), {
      target: { value: "WELCOME10" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "WELCOME10 applied",
    );
    expect(commerce.promotionCodes.validate).toHaveBeenCalledWith({
      code: "WELCOME10",
      currency: "usd",
      subtotal_amount: 2500,
    });
    expect(sessionStorage.getItem(PROMO_STORAGE_KEY)).toBe("WELCOME10");
    // The discount is stated once, in the breakdown.
    const totals = screen.getByLabelText("Totals");
    expect(
      within(totals).getByText("Discount").closest("div"),
    ).toHaveTextContent("−$2.50");
    expect(within(totals).getByText("Total").closest("div")).toHaveTextContent(
      "$22.50",
    );
  });

  it("reports a rejected promotion code and stores nothing", async () => {
    saveCart([bag]);
    vi.mocked(commerce.promotionCodes.validate).mockResolvedValue({
      active: false,
    } as Awaited<ReturnType<typeof commerce.promotionCodes.validate>>);

    renderCart();
    fireEvent.click(screen.getByText("Add promotion code"));
    fireEvent.change(screen.getByLabelText("Promotion code"), {
      target: { value: "NOPE" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "no longer active",
    );
    expect(sessionStorage.getItem(PROMO_STORAGE_KEY)).toBeNull();
  });

  it("reports a promotion-code lookup failure without claiming the code is bad", async () => {
    saveCart([bag]);
    vi.mocked(commerce.promotionCodes.validate).mockRejectedValue(
      new Error("service unavailable"),
    );

    renderCart();
    fireEvent.click(screen.getByText("Add promotion code"));
    fireEvent.change(screen.getByLabelText("Promotion code"), {
      target: { value: "WELCOME10" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "service unavailable",
    );
  });

  it("navigates to checkout", async () => {
    saveCart([bag]);
    renderCart();
    const checkout = screen.getByRole("button", { name: "Proceed to checkout" });
    await waitFor(() => expect(checkout).toBeEnabled());
    fireEvent.click(checkout);
    expect(await screen.findByText("Checkout reached")).toBeVisible();
  });

  describe("delivery by destination", () => {
    const shippedBag: CartLine = { ...bag, ships: true };

    it("defaults to the saved address's country and prices that zone", async () => {
      storeDelivers(CARD_STORE);
      vi.mocked(commerce.customer.get).mockResolvedValue({
        shipping: { name: "A", address: { line1: "1 Str", country: "DE" } },
      } as Awaited<ReturnType<typeof commerce.customer.get>>);
      saveCart([shippedBag]);
      renderCart();

      const picker = (await screen.findByLabelText("Deliver to")) as HTMLSelectElement;
      await waitFor(() => expect(picker.value).toBe("DE"));
      const totals = screen.getByLabelText("Total");
      expect(within(totals).getByText("Standard").closest("div")).toHaveTextContent("$20.00");
      expect(within(totals).getByText("Total").closest("div")).toHaveTextContent("$45.00");
    });

    it("falls back to the browser's region and says the payment page offers more methods", async () => {
      storeDelivers(CARD_STORE);
      const languages = vi.spyOn(navigator, "languages", "get").mockReturnValue(["en-US"]);
      try {
        saveCart([shippedBag]);
        renderCart();

        const picker = (await screen.findByLabelText("Deliver to")) as HTMLSelectElement;
        await waitFor(() => expect(picker.value).toBe("US"));
        expect(within(screen.getByLabelText("Total")).getByText("Standard").closest("div")).toHaveTextContent("$5.00");
        expect(screen.getByText("More delivery options are offered on the payment page.")).toBeVisible();
      } finally {
        languages.mockRestore();
      }
    });

    it("switches to pickup, shows where, and remembers the choice for checkout", async () => {
      storeDelivers(CARD_STORE);
      saveCart([shippedBag]);
      renderCart();

      fireEvent.change(await screen.findByLabelText("Deliver to"), { target: { value: "pickup" } });
      expect(await screen.findByText("Collect from 12 Main St, Portland")).toBeVisible();
      expect(
        within(screen.getByLabelText("Total")).getByText("Pick up at the studio").closest("div"),
      ).toHaveTextContent("$0.00");
      expect(sessionStorage.getItem(DESTINATION_STORAGE_KEY)).toBe("pickup");
    });

    it("asks where to deliver before checkout when no default is a country the store delivers to", async () => {
      storeDelivers({ ...CARD_STORE, countries: ["FR"], pickup_available: false });
      vi.mocked(commerce.customer.get).mockResolvedValue({
        shipping: { name: "A", address: { line1: "1 Str", country: "JP" } },
      } as Awaited<ReturnType<typeof commerce.customer.get>>);
      saveCart([shippedBag]);
      renderCart();

      expect(await screen.findByRole("alert")).toHaveTextContent("Choose where to deliver this order.");
      expect(screen.getByRole("button", { name: "Proceed to checkout" })).toBeDisabled();
      fireEvent.change(screen.getByLabelText("Deliver to"), { target: { value: "FR" } });
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Proceed to checkout" })).toBeEnabled(),
      );
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("lists every country by name, sorted, when the card delivers everywhere (a rest-of-world zone)", async () => {
      const regions = new Intl.DisplayNames(["en"], { type: "region" });
      const everywhere = Array.from({ length: 26 * 26 }, (_, i) =>
        String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26)),
      ).filter((code) => regions.of(code) !== code);
      expect(everywhere.length).toBeGreaterThan(200);
      storeDelivers({ ...CARD_STORE, countries: everywhere, pickup_available: false });
      saveCart([shippedBag]);
      renderCart();

      const picker = (await screen.findByLabelText("Deliver to")) as HTMLSelectElement;
      const names = Array.from(picker.options).filter((o) => !o.disabled).map((o) => o.textContent ?? "");
      expect(names.length).toBe(everywhere.length);
      expect(names).toEqual([...names].sort((x, y) => x.localeCompare(y)));
      expect(names).toContain("Japan");
      fireEvent.change(picker, { target: { value: "JP" } });
      await waitFor(() => expect(sessionStorage.getItem(DESTINATION_STORAGE_KEY)).toBe("JP"));
    });

    it("shows the checkout's refusal plainly and leaves the decision to the checkout", async () => {
      storeDelivers(CARD_STORE);
      serverQuotes({
        DE: { outcome: "refused", code: "delivery_not_priced", message: "This store doesn't deliver in EUR yet." },
      });
      sessionStorage.setItem(DESTINATION_STORAGE_KEY, "DE");
      saveCart([{ ...shippedBag, currency: "eur" }]);
      renderCart();

      expect(await screen.findByRole("alert")).toHaveTextContent("This store doesn't deliver in EUR yet.");
      expect(screen.getByRole("button", { name: "Proceed to checkout" })).toBeEnabled();
    });

    it("asks nothing on a store with one flat price, and adds that price", async () => {
      storeDelivers({
        enabled: true, pickup_available: false, currency: "usd", flat_amount: 599, label: "Delivery",
        amounts: { usd: { flat_amount: 599 } },
      });
      serverQuotes({
        "": {
          outcome: "options",
          options: [{ method: null, label: "Delivery", kind: "ship", amount: 599, currency: "usd" }],
          delivered_subtotal: 2500,
        },
      });
      saveCart([shippedBag]);
      renderCart();

      await waitFor(() =>
        expect(within(screen.getByLabelText("Total")).getByText("Total").closest("div")).toHaveTextContent("$30.99"),
      );
      expect(screen.queryByLabelText("Deliver to")).toBeNull();
    });

    it("asks nothing when the cart has nothing to deliver", async () => {
      storeDelivers(CARD_STORE);
      saveCart([bag]);
      renderCart();

      await waitFor(() => expect(commerce.config).toHaveBeenCalled());
      expect(screen.queryByLabelText("Deliver to")).toBeNull();
      expect(screen.getByRole("button", { name: "Proceed to checkout" })).toBeEnabled();
      expect(commerce.delivery.quote).toHaveBeenCalledWith(expect.objectContaining({
        line_items: [{ price_id: bag.price_id, quantity: 1 }],
      }));
    });

    it("asks the server again with the applied code, and draws the delivery checkout will charge", async () => {
      storeDelivers({ ...CARD_STORE, pickup_available: false });
      sessionStorage.setItem(DESTINATION_STORAGE_KEY, "US");
      const threshold: DeliveryQuote = {
        outcome: "options",
        options: [{ method: "standard", label: "Standard", kind: "ship", amount: 0, currency: "usd", free_above: 2000 }],
        delivered_subtotal: 2500,
      };
      const halved: DeliveryQuote = {
        outcome: "options",
        options: [{ method: "standard", label: "Standard", kind: "ship", amount: 500, currency: "usd", free_above: 2000 }],
        delivered_subtotal: 1250,
      };
      vi.mocked(commerce.delivery.quote).mockImplementation(async (input: DeliveryQuoteInput) =>
        input.promotion_code === "HALF" ? halved : threshold);
      vi.mocked(commerce.promotionCodes.validate).mockResolvedValue({
        active: true,
        code: "HALF",
        coupon: { percent_off: 50, valid: true },
      } as Awaited<ReturnType<typeof commerce.promotionCodes.validate>>);
      saveCart([shippedBag]);
      renderCart();

      expect(await screen.findByText("This order qualifies for free delivery.")).toBeVisible();
      expect(commerce.delivery.quote).toHaveBeenLastCalledWith({
        line_items: [{ price_id: "price_bag", quantity: 1 }],
        delivery: { country: "US" },
      });

      fireEvent.click(screen.getByText("Add promotion code"));
      fireEvent.change(screen.getByLabelText("Promotion code"), { target: { value: "HALF" } });
      fireEvent.click(screen.getByRole("button", { name: "Apply" }));

      await waitFor(() =>
        expect(within(screen.getByLabelText("Total")).getByText("Standard").closest("div")).toHaveTextContent("$5.00"),
      );
      expect(commerce.delivery.quote).toHaveBeenLastCalledWith({
        line_items: [{ price_id: "price_bag", quantity: 1 }],
        delivery: { country: "US" },
        promotion_code: "HALF",
      });
      expect(screen.queryByText("This order qualifies for free delivery.")).toBeNull();
      expect(screen.getByText(/Add \$7\.50 more of delivered/)).toBeVisible();
    });

    it("draws no delivery line when the quote fails", async () => {
      storeDelivers(CARD_STORE);
      sessionStorage.setItem(DESTINATION_STORAGE_KEY, "US");
      vi.mocked(commerce.delivery.quote).mockRejectedValue(new Error("offline"));
      saveCart([shippedBag]);
      renderCart();

      await waitFor(() => expect(commerce.delivery.quote).toHaveBeenCalled());
      expect(within(screen.getByLabelText("Total")).queryByText("Standard")).toBeNull();
      expect(screen.getByRole("button", { name: "Proceed to checkout" })).toBeEnabled();
    });
  });

  describe("after Buy again", () => {
    it("holds the lines that were added and names the one that was not", async () => {
      saveCart([bag]);
      renderCart({ [BUY_AGAIN_STATE_KEY]: [{ name: "Green tea, 100 g", reason: "no_longer_sold" }] });

      const notice = await screen.findByText("Some items from your order could not be added to your cart:");
      expect(notice.closest("[role=status]")).toHaveTextContent("Green tea, 100 g is no longer sold.");
      expect(screen.getByRole("link", { name: "Canvas bag" })).toBeVisible();
    });

    it("says nothing about Buy again when everything was added, or nothing was bought again", async () => {
      saveCart([bag]);
      renderCart({ [BUY_AGAIN_STATE_KEY]: [] });
      await screen.findByRole("link", { name: "Canvas bag" });
      expect(screen.queryByText(/could not be added/)).toBeNull();
    });

    it("ignores state it did not write", async () => {
      saveCart([bag]);
      renderCart({ [BUY_AGAIN_STATE_KEY]: [{ name: "<b>x</b>", reason: "anything" }] });
      await screen.findByRole("link", { name: "Canvas bag" });
      expect(screen.queryByText(/could not be added/)).toBeNull();
    });
  });

  describe("the store's own marketing opt-in", () => {
    const label = marketingConsentText(brand.name);

    afterEach(() => {
      sessionStorage.removeItem(MARKETING_CONSENT_STORAGE_KEY);
      document.documentElement.lang = "";
    });

    it("offers the box unchecked, labeled with the store's name", async () => {
      saveCart([bag]);
      renderCart();
      const box = await screen.findByRole("checkbox", { name: label });
      expect(label).toContain(brand.name);
      expect(box).not.toBeChecked();
      expect(loadMarketingConsent(label)).toBeNull();
    });

    it("remembers a check with the exact label and the page language", async () => {
      document.documentElement.lang = "ja-JP";
      saveCart([bag]);
      renderCart();
      fireEvent.click(await screen.findByRole("checkbox", { name: label }));
      expect(screen.getByRole("checkbox", { name: label })).toBeChecked();
      expect(loadMarketingConsent(label)).toEqual({ text: label, language: "ja-JP" });
    });

    it("forgets the yes when the buyer unchecks it", async () => {
      saveCart([bag]);
      renderCart();
      const box = await screen.findByRole("checkbox", { name: label });
      fireEvent.click(box);
      fireEvent.click(box);
      expect(box).not.toBeChecked();
      expect(sessionStorage.getItem(MARKETING_CONSENT_STORAGE_KEY)).toBeNull();
    });

    it("shows a check from earlier in this tab as checked", async () => {
      saveMarketingConsent(label);
      saveCart([bag]);
      renderCart();
      expect(await screen.findByRole("checkbox", { name: label })).toBeChecked();
    });

    it("drops a yes given beside other words, and shows the box unchecked", async () => {
      saveMarketingConsent("Email me news and offers from Another store");
      saveCart([bag]);
      renderCart();
      expect(await screen.findByRole("checkbox", { name: label })).not.toBeChecked();
      expect(sessionStorage.getItem(MARKETING_CONSENT_STORAGE_KEY)).toBeNull();
    });
  });
  describe("a checkout reminder's link on a store that sells in two currencies", () => {
    type ListArgs = { currency?: string };
    const AMOUNTS: Record<string, Record<string, number>> = {
      prod_bag: { usd: 2500, eur: 2300 },
      prod_mug: { usd: 1200, eur: 1100 },
    };
    const NAMES: Record<string, string> = { prod_bag: "Canvas bag", prod_mug: "Enamel mug" };

    /** The catalog in `currency`, or every price in its own when none is chosen. */
    function catalogIn(currency: string | undefined) {
      const codes = currency === undefined ? ["usd", "eur"] : [currency];
      return {
        data: Object.keys(AMOUNTS).map((id) => ({
          product: { id, name: NAMES[id] },
          prices: codes.map((code) => ({
            id: `${id}_${code}`, active: true, currency: code, unit_amount: AMOUNTS[id][code], product_id: id,
          })),
        })),
        has_more: false,
      };
    }

    function LinkQuery() {
      return <output data-testid="query">{useLocation().search}</output>;
    }

    function renderReminder() {
      return render(
        <MemoryRouter initialEntries={["/cart?restore=prod_mug_usd:2"]}>
          <Routes>
            <Route path="/cart" element={<CartPage />} />
          </Routes>
          <LinkQuery />
        </MemoryRouter>,
      );
    }

    beforeEach(() => {
      resetCatalogCache();
      resetCurrencyChoice();
      vi.mocked(commerce.config).mockResolvedValue({
        currencies: { offered: ["usd", "eur"], primary: "usd" },
      } as CommerceConfig);
      localStorage.setItem(CURRENCY_STORAGE_KEY, "eur");
    });

    afterEach(() => {
      localStorage.removeItem(CURRENCY_STORAGE_KEY);
      vi.mocked(cartRestoreLines).mockReturnValue([]);
      resetCatalogCache();
      resetCurrencyChoice();
    });

    it("moves a stored cart in the other currency first, so the link's lines are added, not dropped", async () => {
      // A buyer who shopped in dollars comes back through the reminder on a euro visit, and the
      // catalog arrives before anything else has moved the stored cart.
      saveCart([{ ...bag, price_id: "prod_bag_usd" }]);
      vi.mocked(cartRestoreLines).mockReturnValue([{ price_id: "prod_mug_usd", quantity: 2 }]);
      vi.mocked(commerce.catalog.list).mockImplementation(
        (async (args: ListArgs) => catalogIn(args.currency)) as unknown as typeof commerce.catalog.list,
      );
      renderReminder();

      await waitFor(() =>
        expect(loadCart().map((line) => [line.price_id, line.currency, line.quantity])).toEqual([
          ["prod_bag_eur", "eur", 1],
          ["prod_mug_eur", "eur", 2],
        ]),
      );
      await waitFor(() => expect(screen.getByTestId("query")).toHaveTextContent(/^$/));
    });

    it("adds nothing and keeps the link, for a reload to retry, while the stored cart can't be moved", async () => {
      saveCart([{ ...bag, price_id: "prod_bag_usd" }]);
      vi.mocked(cartRestoreLines).mockReturnValue([{ price_id: "prod_mug_usd", quantity: 2 }]);
      vi.mocked(commerce.catalog.list).mockImplementation(
        (async (args: ListArgs) => {
          // The visit's euro catalog loads; the dollar one the cart's lines need does not.
          if (args.currency === "usd") throw new Error("offline");
          return catalogIn(args.currency);
        }) as unknown as typeof commerce.catalog.list,
      );
      renderReminder();

      await waitFor(() =>
        expect(commerce.catalog.list).toHaveBeenCalledWith(expect.objectContaining({ currency: "usd" })),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(loadCart().map((line) => line.price_id)).toEqual(["prod_bag_usd"]);
      expect(screen.getByTestId("query")).toHaveTextContent("?restore=prod_mug_usd:2");
    });
      it("moves nothing once the buyer has left the page and switched currency", async () => {
      saveCart([{ ...bag, price_id: "prod_bag_eur", unit_amount: 2300, currency: "eur" }]);
      vi.mocked(cartRestoreLines).mockReturnValue([{ price_id: "prod_mug_usd", quantity: 2 }]);
      let releaseAll: () => void = () => undefined;
      const allHeld = new Promise<void>((resolve) => { releaseAll = resolve; });
      vi.mocked(commerce.catalog.list).mockImplementation(
        (async (args: ListArgs) => {
          // The catalog with every currency, which the reminder's prices are found in, is slow.
          if (args.currency === undefined) await allHeld;
          return catalogIn(args.currency);
        }) as unknown as typeof commerce.catalog.list,
      );
      const { unmount } = renderReminder();
      await waitFor(() =>
        expect(commerce.catalog.list).toHaveBeenCalledWith(expect.not.objectContaining({ currency: expect.anything() })),
      );
      unmount();
      expect(await switchCurrency("usd")).toBe(true);
      releaseAll();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(loadCart().map((line) => line.price_id)).toEqual(["prod_bag_usd"]);
    });
  });
});
