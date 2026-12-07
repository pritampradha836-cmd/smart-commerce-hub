import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetCatalogCache } from "@/lib/catalogClient";
import auth from "@/lib/shared/kliv-auth.js";
import { CART_STORAGE_KEY, loadCart, saveCart, type CartLine } from "@/lib/cart";
import { DESTINATION_STORAGE_KEY, FLAT_RATE_SHIP_TO } from "@/lib/delivery";
import { brand } from "@/lib/brand";
import { goToHostedCheckout } from "@/lib/hostedCheckout";
import {
  MARKETING_CONSENT_STORAGE_KEY,
  marketingConsentText,
  saveMarketingConsent,
} from "@/lib/marketingConsent";
import { DELIVERY_CODE_STORAGE_KEY, PROMO_STORAGE_KEY } from "@/lib/promo";
import { NOTE_STORAGE_KEY } from "@/lib/note";
import { writeCart } from "@/lib/useCart";
import {
  commerce,
  type CommerceDelivery,
  type DeliveryQuote,
  type DeliveryQuoteInput,
} from "@/lib/shared/kliv-commerce.js";

import { CURRENCY_STORAGE_KEY, resetCurrencyChoice } from "@/lib/currency";

import CheckoutPage from "./CheckoutPage";

vi.mock("@/lib/shared/kliv-auth.js", () => ({
  default: { getUser: vi.fn() },
}));

vi.mock("@/lib/shared/kliv-commerce.js", () => {
  return {
    commerce: {
      catalog: { list: vi.fn(() => Promise.reject(new Error("offline"))) },
      checkoutSessions: { create: vi.fn() },
      delivery: { quote: vi.fn() },
      config: vi.fn(),
      customer: { get: vi.fn() },
    },
    formatMoney: (amount: number) => `$${(amount / 100).toFixed(2)}`,
  };
});

/** "$5 at home, $20 to Europe, and pickup." */
type CommerceConfig = Awaited<ReturnType<typeof commerce.config>>;

const CARD_STORE: CommerceDelivery = {
  enabled: true,
  pickup_available: true,
  countries: ["DE", "US"],
  pickup: { label: "Pick up at the studio", address: "12 Main St, Portland" },
};

function storeDelivers(delivery: CommerceDelivery) {
  vi.mocked(commerce.config).mockResolvedValue({ delivery } as CommerceConfig);
}

/** What the server answers for the card store above and one shipped bag, by destination. */
function serverQuotes(): void {
  const option = (destination: string | null): DeliveryQuote => {
    if (destination === "DE") {
      return {
        outcome: "options", goods_discount: 0,
        options: [{ method: "standard", label: "Standard", kind: "ship", amount: 2000, currency: "usd" }],
        delivered_subtotal: 2500,
      };
    }
    if (destination === "pickup") {
      return {
        outcome: "options", goods_discount: 0,
        options: [{
          method: "pickup", label: "Pick up at the studio", kind: "pickup", amount: 0, currency: "usd",
          address: "12 Main St, Portland",
        }],
        delivered_subtotal: 2500,
      };
    }
    return { outcome: "refused", code: "delivery_country_required", message: "Choose where to deliver this order." };
  };
  vi.mocked(commerce.delivery.quote).mockImplementation(async (input: DeliveryQuoteInput) =>
    !loadCart().some((line) => line.ships === true) ? { outcome: "none", goods_discount: 0 } : option(input.delivery?.country ?? input.delivery?.method ?? null));
}

// The handoff performs a real navigation, which a test host must never do. Mocking it here
// keeps this file about what the PAGE decides; the handoff's own rules are proven in
// hostedCheckout.test.ts.
vi.mock("@/lib/hostedCheckout", () => ({ goToHostedCheckout: vi.fn() }));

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
  unit_amount: 900,
  currency: "eur",
  quantity: 1,
};

const openSession = {
  id: "cs_1",
  url: "/pay#sid=cs_1&at=tok_guest",
  checkout_attempt_token: "tok_guest",
  status: "open",
  payment_status: "unpaid",
} as Awaited<ReturnType<typeof commerce.checkoutSessions.create>>;

let savedCart: string | null = null;

function renderCheckout() {
  return render(
    <MemoryRouter initialEntries={["/checkout"]}>
      <Routes>
        <Route path="/checkout" element={<CheckoutPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Fill in the guest email and press the button, waiting until the create actually fires. */
async function continueAsGuest(email = "shopper@example.com") {
  renderCheckout();
  fireEvent.change(await screen.findByLabelText(/^Email/), {
    target: { value: email },
  });
  const button = await screen.findByRole("button", {
    name: "Continue to payment",
  });
  // Enabled once the store's currencies are known.
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  // The button is present from the first render, so awaiting it proves nothing about the
  // request. Wait on the create itself or callers race it.
  await waitFor(() =>
    expect(commerce.checkoutSessions.create).toHaveBeenCalled(),
  );
  return button;
}

describe("CheckoutPage on a store that sells in two currencies", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    resetCatalogCache();
    vi.mocked(commerce.catalog.list).mockResolvedValue({ data: [], has_more: false } as never);
    resetCurrencyChoice();
    savedCart = localStorage.getItem(CART_STORAGE_KEY);
    sessionStorage.removeItem(PROMO_STORAGE_KEY);
    sessionStorage.removeItem(DELIVERY_CODE_STORAGE_KEY);
    vi.mocked(commerce.checkoutSessions.create).mockResolvedValue(openSession);
    vi.mocked(auth.getUser).mockResolvedValue(null);
    vi.mocked(commerce.customer.get).mockResolvedValue(null);
    serverQuotes();
  });

  afterEach(() => {
    localStorage.removeItem(CURRENCY_STORAGE_KEY);
    if (savedCart === null) localStorage.removeItem(CART_STORAGE_KEY);
    else localStorage.setItem(CART_STORAGE_KEY, savedCart);
  });

  it.each([
    "This code doesn't apply to these products.",
    "This cart is under the code's minimum subtotal.",
    "This code has already been used by this buyer.",
  ])("offers code removal after a refused quote: %s", async (message: string) => {
    saveCart([bag]);
    sellsIn("usd");
    sessionStorage.setItem(DELIVERY_CODE_STORAGE_KEY, "FIT");
    vi.mocked(commerce.delivery.quote).mockImplementation(async (input: DeliveryQuoteInput) => ({
      outcome: "none", goods_discount: 0,
      codes: input.delivery_code ? [{ code: "FIT", status: "refused", message }] : [],
    }));
    renderCheckout();
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    const pay = screen.getByRole("button", { name: "Continue to payment" });
    expect(pay).toBeDisabled();
    expect(screen.getByRole("link", { name: "Back to cart" })).toHaveAttribute("href", "/cart");
    fireEvent.click(screen.getByRole("button", { name: "Remove FIT" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(sessionStorage.getItem(DELIVERY_CODE_STORAGE_KEY)).toBeNull();
    expect(pay).toBeEnabled();
    expect(commerce.checkoutSessions.create).not.toHaveBeenCalled();
  });

  it.each(["Too many quotes. Try again shortly.", "Quote unavailable"])("keeps payment available after a failed quote: %s", async (message: string) => {
    saveCart([bag]);
    sellsIn("usd");
    vi.mocked(commerce.delivery.quote).mockRejectedValue(new Error(message));
    renderCheckout();
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByText("Discounts and delivery have not been confirmed yet.")).toBeNull();
    expect(screen.getByRole("link", { name: "Back to cart" })).toHaveAttribute("href", "/cart");
    const pay = screen.getByRole("button", { name: "Continue to payment" });
    await waitFor(() => expect(pay).toBeEnabled());
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "shopper@example.com" } });
    fireEvent.click(pay);
    await waitFor(() => expect(commerce.checkoutSessions.create).toHaveBeenCalledTimes(1));
  });

  it("shows one cart link for two refused codes and keeps payment blocked until both are removed", async () => {
    saveCart([bag]);
    sellsIn("usd");
    sessionStorage.setItem(PROMO_STORAGE_KEY, "GOODS");
    sessionStorage.setItem(DELIVERY_CODE_STORAGE_KEY, "FREIGHT");
    vi.mocked(commerce.delivery.quote).mockImplementation(async (input: DeliveryQuoteInput) => ({
      outcome: "none", goods_discount: 0,
      codes: [input.promotion_code, input.delivery_code].filter((code): code is string => !!code)
        .map((code) => ({ code, status: "refused" as const, message: `${code} does not apply.` })),
    }));
    renderCheckout();
    await screen.findByText("GOODS does not apply.");
    const pay = screen.getByRole("button", { name: "Continue to payment" });
    expect(pay).toBeDisabled();
    expect(screen.getAllByRole("link", { name: "Back to cart" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Remove GOODS" }));
    await waitFor(() => expect(screen.queryByText("GOODS does not apply.")).toBeNull());
    expect(pay).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Remove FREIGHT" }));
    await waitFor(() => expect(pay).toBeEnabled());
    expect(screen.queryByRole("link", { name: "Back to cart" })).toBeNull();
  });

  function sellsIn(...offered: string[]) {
    vi.mocked(commerce.config).mockResolvedValue({
      delivery: { enabled: false },
      currencies: { offered, primary: offered[0] },
    } as unknown as CommerceConfig);
  }

  it("charges the cart's currency, the one the buyer chose", async () => {
    sellsIn("usd", "eur");
    localStorage.setItem(CURRENCY_STORAGE_KEY, "eur");
    saveCart([mug]);
    await continueAsGuest();
    const [input] = vi.mocked(commerce.checkoutSessions.create).mock.calls[0];
    expect(input).toMatchObject({ line_items: [{ price_id: "price_mug", quantity: 1 }], currency: "eur" });
  });

  it("opens no payment while the store's currencies are still loading", async () => {
    let answer: (config: CommerceConfig) => void = () => undefined;
    vi.mocked(commerce.config).mockReturnValue(new Promise<CommerceConfig>((resolve) => { answer = resolve; }));
    localStorage.setItem(CURRENCY_STORAGE_KEY, "eur");
    saveCart([mug]);
    renderCheckout();
    fireEvent.change(await screen.findByLabelText(/^Email/), { target: { value: "shopper@example.com" } });
    const button = await screen.findByRole("button", { name: "Continue to payment" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(commerce.checkoutSessions.create).not.toHaveBeenCalled();

    answer({ delivery: { enabled: false }, currencies: { offered: ["usd", "eur"], primary: "usd" } } as unknown as CommerceConfig);
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(commerce.checkoutSessions.create).toHaveBeenCalledTimes(1));
    expect(vi.mocked(commerce.checkoutSessions.create).mock.calls[0][0]).toMatchObject({ currency: "eur" });
  });

  it("waits while the cart is still in another currency than the chosen one", async () => {
    sellsIn("usd", "eur");
    localStorage.setItem(CURRENCY_STORAGE_KEY, "usd");
    saveCart([mug]);
    renderCheckout();
    const button = await screen.findByRole("button", { name: "Continue to payment" });
    await waitFor(() => expect(commerce.config).toHaveBeenCalled());
    expect(button).toBeDisabled();
  });

  it("doesn't leave for a payment page the buyer has switched away from", async () => {
    sellsIn("usd", "eur");
    localStorage.setItem(CURRENCY_STORAGE_KEY, "eur");
    saveCart([mug]);
    let answer: (session: typeof openSession) => void = () => undefined;
    vi.mocked(commerce.checkoutSessions.create).mockReturnValue(
      new Promise((resolve) => { answer = resolve; }) as ReturnType<typeof commerce.checkoutSessions.create>,
    );
    await continueAsGuest();
    // A switch of currency replaces the page; the old page's answer arrives after.
    cleanup();
    await act(async () => {
      answer(openSession);
    });
    expect(goToHostedCheckout).not.toHaveBeenCalled();
  });
});

describe("CheckoutPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    resetCatalogCache();
    vi.mocked(commerce.catalog.list).mockResolvedValue({ data: [], has_more: false } as never);
    resetCurrencyChoice();
    localStorage.removeItem(CURRENCY_STORAGE_KEY);
    savedCart = localStorage.getItem(CART_STORAGE_KEY);
    saveCart([bag]);
    sessionStorage.removeItem(PROMO_STORAGE_KEY);
    sessionStorage.removeItem(DELIVERY_CODE_STORAGE_KEY);

    vi.mocked(commerce.checkoutSessions.create).mockResolvedValue(openSession);
    vi.mocked(auth.getUser).mockResolvedValue(null);
    vi.mocked(commerce.config).mockRejectedValue(new Error("offline"));
    vi.mocked(commerce.customer.get).mockResolvedValue(null);
    serverQuotes();
  });

  afterEach(() => {
    sessionStorage.removeItem(NOTE_STORAGE_KEY);
    sessionStorage.removeItem(PROMO_STORAGE_KEY);
    sessionStorage.removeItem(DELIVERY_CODE_STORAGE_KEY);
    sessionStorage.removeItem(DESTINATION_STORAGE_KEY);
    if (savedCart === null) localStorage.removeItem(CART_STORAGE_KEY);
    else localStorage.setItem(CART_STORAGE_KEY, savedCart);
  });

  it.each([true, false])("blocks payment until a restored cart's refreshed estimate is visible (sale=%s)", async (sale: boolean) => {
    saveCart([{ ...bag, unit_amount: 2400, ...(sale ? {} : { sale_amount: 1800 }) }]);
    vi.mocked(auth.getUser).mockResolvedValue({ email: "buyer@example.com" } as never);
    let release: (catalog: Awaited<ReturnType<typeof commerce.catalog.list>>) => void = () => undefined;
    vi.mocked(commerce.catalog.list).mockReturnValue(new Promise((resolve) => { release = resolve; }));
    renderCheckout();
    await screen.findByText(/Signed in as buyer@example.com/);
    const button = screen.getByRole("button", { name: "Continue to payment" });
    expect(screen.getByText("Updating your cart prices…")).toBeVisible();
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(commerce.checkoutSessions.create).not.toHaveBeenCalled();
    await act(async () => release({ data: [{
      product: { id: bag.product_id, name: bag.product_name },
      prices: [{ id: bag.price_id, currency: "usd", unit_amount: 2400,
        ...(sale ? { sale_amount: 1800 } : {}) }],
    }], has_more: false } as never));
    expect(screen.getByLabelText("Totals")).toHaveTextContent(sale ? "$18.00" : "$24.00");
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() => expect(commerce.checkoutSessions.create).toHaveBeenCalledTimes(1));
    expect(vi.mocked(commerce.checkoutSessions.create).mock.calls[0][0].line_items)
      .toEqual([{ price_id: bag.price_id, quantity: 1 }]);
  });

  it("refreshes prices when an empty checkout gains a cart from another tab", async () => {
    localStorage.removeItem(CART_STORAGE_KEY);
    let release: (catalog: Awaited<ReturnType<typeof commerce.catalog.list>>) => void = () => undefined;
    vi.mocked(commerce.catalog.list).mockReturnValueOnce(new Promise((resolve) => { release = resolve; }));
    renderCheckout();
    await screen.findByText("There is nothing in your cart to check out.");
    expect(commerce.catalog.list).not.toHaveBeenCalled();
    act(() => writeCart([bag]));
    await waitFor(() => expect(commerce.catalog.list).toHaveBeenCalledTimes(1));
    const button = screen.getByRole("button", { name: "Continue to payment" });
    expect(button).toBeDisabled();
    await act(async () => release({ data: [{
      product: { id: bag.product_id, name: bag.product_name },
      prices: [{ id: bag.price_id, currency: "usd", unit_amount: 2500, sale_amount: 1800 }],
    }], has_more: false } as never));
    expect(screen.getByLabelText("Totals")).toHaveTextContent("$18.00");
    expect(button).toBeEnabled();
  });

  it("identifies a stale estimate when refresh fails and permits payment only after a successful retry", async () => {
    vi.mocked(commerce.catalog.list).mockRejectedValueOnce(new Error("offline"));
    vi.mocked(auth.getUser).mockResolvedValue({ email: "buyer@example.com" } as never);
    renderCheckout();
    expect(await screen.findByRole("alert")).toHaveTextContent("Your cart estimate may be out of date.");
    const button = screen.getByRole("button", { name: "Continue to payment" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(commerce.checkoutSessions.create).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Refresh prices" }));
    await waitFor(() => expect(button).toBeEnabled());
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(button);
    await waitFor(() => expect(commerce.checkoutSessions.create).toHaveBeenCalledTimes(1));
  });

  it("refreshes the sale estimate, strikes the regular line total, and sends the base price", async () => {
    resetCatalogCache();
    saveCart([{ ...bag, quantity: 2 }]);
    vi.mocked(commerce.catalog.list).mockResolvedValue({ data: [{
      product: { id: bag.product_id, name: bag.product_name },
      prices: [{ id: bag.price_id, currency: "usd", unit_amount: 2500, sale_amount: 1800, sale_ends_at: 4_102_444_800 }],
    }], has_more: false } as never);
    const { container } = renderCheckout();
    await waitFor(() => expect(container.querySelector("s")).toHaveTextContent("$50.00"));
    expect(screen.getByText("Regular price")).toBeInTheDocument();
    expect(screen.getAllByText("$36.00").length).toBeGreaterThan(1);
    fireEvent.change(await screen.findByLabelText(/^Email/), { target: { value: "buyer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue to payment" }));
    await waitFor(() => expect(commerce.checkoutSessions.create).toHaveBeenCalled());
    expect(vi.mocked(commerce.checkoutSessions.create).mock.calls[0][0]).toMatchObject({
      line_items: [{ price_id: bag.price_id, quantity: 2 }],
    });
  });

  it("tells the shopper when there is nothing to check out", async () => {
    localStorage.removeItem(CART_STORAGE_KEY);
    renderCheckout();
    const emptyState = await screen.findByText(
      "There is nothing in your cart to check out.",
    );
    expect(emptyState).toBeVisible();
    expect(emptyState.closest(".max-w-6xl")).not.toBeNull();
  });

  it("keeps contact and payment beside the order summary in the wide frame", async () => {
    renderCheckout();

    const email = (await screen.findByLabelText(/^Email/)) as HTMLInputElement;
    expect(email).toBeRequired();
    expect(email).toHaveAttribute("placeholder", "name@example.com");
    expect(email.labels?.[0]).toHaveTextContent("*");

    const pageHeading = screen.getByRole("heading", {
      level: 1,
      name: "Checkout",
    });
    expect(pageHeading.closest(".max-w-6xl")).not.toBeNull();

    const summary = screen
      .getByRole("heading", { name: "Order summary" })
      .closest("aside");
    expect(summary).toHaveClass(
      "h-fit",
      "rounded-lg",
      "border",
      "bg-card",
      "p-6",
      "shadow-xs",
      "lg:sticky",
      "lg:top-20",
    );
    expect(summary?.parentElement).toHaveClass(
      "grid",
      "items-start",
      "lg:grid-cols-[1fr_360px]",
    );
    expect(
      screen.getByRole("heading", { name: "Contact" }).parentElement
        ?.parentElement,
    ).toHaveClass("space-y-6");
    expect(
      screen.getByRole("heading", { name: "Payment" }).parentElement
        ?.parentElement,
    ).toHaveClass("space-y-6");
  });

  it("sends the cart's note and each line's personalization, and shows them in the summary", async () => {
    const engraved = (value: string): CartLine => ({
      ...bag,
      personalization: [{ key: "engraving", label: "Engraving", value }],
    });
    saveCart([engraved("Mia"), engraved("<b>Leo</b>")]);
    sessionStorage.setItem(NOTE_STORAGE_KEY, "  Happy birthday!\nFrom us  ");
    await continueAsGuest();

    const [input] = vi.mocked(commerce.checkoutSessions.create).mock.calls[0];
    expect(input.line_items).toEqual([
      { price_id: "price_bag", quantity: 1, personalization: { engraving: "Mia" } },
      { price_id: "price_bag", quantity: 1, personalization: { engraving: "<b>Leo</b>" } },
    ]);
    expect(input.note).toBe("Happy birthday!\nFrom us");

    const summary = screen.getByRole("heading", { name: "Order summary" }).closest("aside");
    expect(within(summary as HTMLElement).getByText("Mia")).toBeVisible();
    // The buyer's own text, shown as text: the markup is not rendered.
    expect(within(summary as HTMLElement).getByText("<b>Leo</b>")).toBeVisible();
    expect(within(summary as HTMLElement).getByText(/Happy birthday!/)).toBeVisible();
  });

  it("sends no note when the cart has none", async () => {
    await continueAsGuest();
    const [input] = vi.mocked(commerce.checkoutSessions.create).mock.calls[0];
    expect(input).not.toHaveProperty("note");
    // A store that sells in one currency sends none, as it always has.
    expect(input).not.toHaveProperty("currency");
    expect(input.line_items[0]).not.toHaveProperty("personalization");
  });

  it("composes the checkout from the cart and asks a guest for an email", async () => {
    await continueAsGuest();

    expect(commerce.checkoutSessions.create).toHaveBeenCalledTimes(1);
    const [input] = vi.mocked(commerce.checkoutSessions.create).mock.calls[0];
    expect(input).toMatchObject({
      mode: "payment",
      line_items: [{ price_id: "price_bag", quantity: 1 }],
      email: "shopper@example.com",
    });
  });

  it("does NOT send an email for a signed-in buyer — the session identifies them", async () => {
    vi.mocked(auth.getUser).mockResolvedValue({
      email: "member@example.com",
    } as Awaited<ReturnType<typeof auth.getUser>>);

    renderCheckout();
    expect(
      await screen.findByText(/Signed in as member@example.com/),
    ).toBeVisible();
    expect(screen.queryByLabelText(/^Email/)).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "Continue to payment" }),
    );
    await waitFor(() =>
      expect(commerce.checkoutSessions.create).toHaveBeenCalled(),
    );

    const [input] = vi.mocked(commerce.checkoutSessions.create).mock.calls[0];
    expect(input).not.toHaveProperty("email");
  });

  it("refuses to open a checkout for a guest who gave no email", async () => {
    renderCheckout();
    fireEvent.click(
      await screen.findByRole("button", { name: "Continue to payment" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Enter an email",
    );
    expect(commerce.checkoutSessions.create).not.toHaveBeenCalled();
  });

  it("returns the buyer to this app, naming the checkout the payment page sends back", async () => {
    await continueAsGuest();

    const [input] = vi.mocked(commerce.checkoutSessions.create).mock.calls[0];
    const origin = window.location.origin;
    // The marker is replaced with the checkout's own id, which is how the confirmation
    // page knows what to verify even when this browser's own note is gone.
    expect(input.success_url).toBe(
      `${origin}/checkout/confirmation?session={CHECKOUT_SESSION_ID}`,
    );
    // Cancelling is a return to the cart, with the cart still intact.
    expect(input.cancel_url).toBe(`${origin}/cart`);
  });

  it("asks the payment page to collect an address on a store without a rate card", async () => {
    await continueAsGuest();

    const [input] = vi.mocked(commerce.checkoutSessions.create).mock.calls[0];
    expect(input.shipping_address_collection).toEqual({
      allowed_countries: FLAT_RATE_SHIP_TO,
    });
    expect(input).not.toHaveProperty("delivery");
  });

  describe("on a store with a rate card", () => {
    const shippedBag: CartLine = { ...bag, ships: true };

    it("creates the checkout for the country chosen in the cart, at that zone's price", async () => {
      storeDelivers(CARD_STORE);
      sessionStorage.setItem(DESTINATION_STORAGE_KEY, "DE");
      saveCart([shippedBag]);
      renderCheckout();

      const totals = await screen.findByLabelText("Totals");
      await waitFor(() =>
        expect(within(totals).getByText("Standard").closest("div")).toHaveTextContent("$20.00"),
      );
      expect(within(totals).getByText("Total").closest("div")).toHaveTextContent("$45.00");

      fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "shopper@example.com" } });
      fireEvent.click(screen.getByRole("button", { name: "Continue to payment" }));
      await waitFor(() => expect(commerce.checkoutSessions.create).toHaveBeenCalled());
      const [input] = vi.mocked(commerce.checkoutSessions.create).mock.calls[0];
      expect(input.delivery).toEqual({ country: "DE" });
      // The server sets the payment page's countries from the destination: exactly that one.
      expect(input).not.toHaveProperty("shipping_address_collection");
    });

    it("creates a pickup checkout that asks for no address", async () => {
      storeDelivers(CARD_STORE);
      sessionStorage.setItem(DESTINATION_STORAGE_KEY, "pickup");
      saveCart([shippedBag]);
      renderCheckout();

      expect(await screen.findByText("12 Main St, Portland")).toBeVisible();
      expect(screen.getByText("Card details are entered on the hosted payment page.")).toBeVisible();
      fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "shopper@example.com" } });
      fireEvent.click(screen.getByRole("button", { name: "Continue to payment" }));
      await waitFor(() => expect(commerce.checkoutSessions.create).toHaveBeenCalled());
      expect(vi.mocked(commerce.checkoutSessions.create).mock.calls[0][0].delivery).toEqual({ method: "pickup" });
    });

    it("prices delivery with the promotion code this checkout sends", async () => {
      storeDelivers(CARD_STORE);
      sessionStorage.setItem(DESTINATION_STORAGE_KEY, "DE");
      sessionStorage.setItem(PROMO_STORAGE_KEY, "HALF");
      saveCart([shippedBag]);
      renderCheckout();

      const totals = await screen.findByLabelText("Totals");
      await waitFor(() =>
        expect(within(totals).getByText("Standard").closest("div")).toHaveTextContent("$20.00"),
      );
      expect(commerce.delivery.quote).toHaveBeenLastCalledWith({
        line_items: [{ price_id: "price_bag", quantity: 1 }],
        delivery: { country: "DE" },
        promotion_code: "HALF",
      });
    });

    it("sends the buyer back to the cart when no destination is known", async () => {
      storeDelivers({ ...CARD_STORE, countries: ["DE"], pickup_available: false });
      const languages = vi.spyOn(navigator, "languages", "get").mockReturnValue(["ja-JP"]);
      try {
        saveCart([shippedBag]);
        renderCheckout();

        expect(await screen.findByRole("alert")).toHaveTextContent("Choose where to deliver this order.");
        expect(screen.getByRole("link", { name: "Choose in your cart" })).toHaveAttribute("href", "/cart");
        expect(screen.getByRole("button", { name: "Continue to payment" })).toBeDisabled();
        expect(commerce.checkoutSessions.create).not.toHaveBeenCalled();
        expect(commerce.delivery.quote).not.toHaveBeenCalled();
      } finally {
        languages.mockRestore();
      }
    });
  });

  it("hands the created session to the handoff so it is recorded before the redirect", async () => {
    await continueAsGuest();

    await waitFor(() => expect(goToHostedCheckout).toHaveBeenCalled());
    expect(vi.mocked(goToHostedCheckout).mock.calls[0][0]).toEqual({
      id: "cs_1",
      url: "/pay#sid=cs_1&at=tok_guest",
      checkout_attempt_token: "tok_guest",
    });
  });

  it("does not send the buyer anywhere when the checkout came back without a payment page", async () => {
    vi.mocked(commerce.checkoutSessions.create).mockResolvedValue({
      ...openSession,
      url: null,
    });

    await continueAsGuest();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "could not open the payment page",
    );
    expect(goToHostedCheckout).not.toHaveBeenCalled();
  });

  it("reports a failed checkout in the server's own words and stays put", async () => {
    vi.mocked(commerce.checkoutSessions.create).mockRejectedValue(
      new Error("guest checkout is not enabled for this site"),
    );

    await continueAsGuest();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "guest checkout is not enabled",
    );
    expect(goToHostedCheckout).not.toHaveBeenCalled();
  });

  it("resumes the same checkout when a failed attempt is pressed again", async () => {
    vi.mocked(commerce.checkoutSessions.create).mockRejectedValue(
      new Error("network down"),
    );

    const button = await continueAsGuest();
    await screen.findByRole("alert");

    fireEvent.click(button);
    await waitFor(() =>
      expect(
        vi.mocked(commerce.checkoutSessions.create).mock.calls,
      ).toHaveLength(2),
    );

    const calls = vi.mocked(commerce.checkoutSessions.create).mock.calls;
    const firstKey = calls[0][1]?.idempotency_key;
    expect(typeof firstKey).toBe("string");
    // Same cart, same buyer, same press: replaying the key resumes the checkout the first
    // attempt may already have opened instead of stranding it behind a second one.
    expect(calls[1][1]?.idempotency_key).toBe(firstKey);
  });

  it("mints a new key once the cart changes", async () => {
    vi.mocked(commerce.checkoutSessions.create).mockRejectedValue(
      new Error("network down"),
    );

    const button = await continueAsGuest();
    await screen.findByRole("alert");
    const firstKey = vi.mocked(commerce.checkoutSessions.create).mock
      .calls[0][1]?.idempotency_key;

    // A key derived from the cart would be the same key for a different basket — and the
    // server would correctly replay a checkout for goods the shopper no longer wants.
    act(() => writeCart([{ ...bag, quantity: 3 }]));
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() =>
      expect(
        vi.mocked(commerce.checkoutSessions.create).mock.calls,
      ).toHaveLength(2),
    );

    const calls = vi.mocked(commerce.checkoutSessions.create).mock.calls;
    expect(calls[1][0].line_items).toEqual([
      { price_id: "price_bag", quantity: 3 },
    ]);
    expect(calls[1][1]?.idempotency_key).not.toBe(firstKey);
  });

  it.each([
    { goods: null, delivery: "FREESHIP" },
    { goods: "TEA10", delivery: null },
    { goods: "TEA10", delivery: "FREESHIP" },
  ])("forwards the cart's independent code slots: %j", async ({ goods, delivery }: { goods: string | null; delivery: string | null }) => {
    if (goods !== null) sessionStorage.setItem(PROMO_STORAGE_KEY, goods);
    if (delivery !== null) sessionStorage.setItem(DELIVERY_CODE_STORAGE_KEY, delivery);
    await continueAsGuest();
    const [input] = vi.mocked(commerce.checkoutSessions.create).mock.calls[0];
    expect(input.promotion_code).toBe(goods ?? undefined);
    expect(input.delivery_code).toBe(delivery ?? undefined);
  });

  it("shows the quoted goods discount and total with free delivery and sends both codes", async () => {
    storeDelivers(CARD_STORE);
    saveCart([{ ...bag, unit_amount: 10000, ships: true }]);
    sessionStorage.setItem(DESTINATION_STORAGE_KEY, "DE");
    sessionStorage.setItem(PROMO_STORAGE_KEY, "TEA10");
    sessionStorage.setItem(DELIVERY_CODE_STORAGE_KEY, "FREESHIP");
    vi.mocked(commerce.delivery.quote).mockResolvedValue({
      outcome: "options", goods_discount: 1000, discount_label: "Tea ten percent",
      options: [{ method: "standard", label: "Standard", kind: "ship", amount: 0, currency: "usd" }],
      delivered_subtotal: 9000,
    });
    await continueAsGuest();
    const totals = screen.getByLabelText("Totals");
    await waitFor(() => expect(within(totals).getByText("Tea ten percent").closest("div")).toHaveTextContent("−$10.00"));
    expect(within(totals).getByText("Total").closest("div")).toHaveTextContent("$90.00");
    const [input] = vi.mocked(commerce.checkoutSessions.create).mock.calls[0];
    expect(input).toMatchObject({ promotion_code: "TEA10", delivery_code: "FREESHIP" });
  });

  it("shows no confirmed total while its discount quote is pending", async () => {
    vi.mocked(commerce.delivery.quote).mockReturnValue(new Promise(() => {}));
    renderCheckout();
    const totals = await screen.findByLabelText("Totals");
    expect(within(totals).queryByText("Total")).toBeNull();
    expect(within(totals).getByText("Discounts and delivery have not been confirmed yet.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Continue to payment" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Continue to payment" }));
    expect(commerce.checkoutSessions.create).not.toHaveBeenCalled();
  });

  it("forwards a promotion code the cart stored, and shows it as applied", async () => {
    sessionStorage.setItem(PROMO_STORAGE_KEY, "WELCOME10");

    await continueAsGuest();

    const totals = screen.getByLabelText("Totals");
    expect(
      within(totals).getByText("Promotion code").closest("div"),
    ).toHaveTextContent("WELCOME10");
    const [input] = vi.mocked(commerce.checkoutSessions.create).mock.calls[0];
    expect(input.promotion_code).toBe("WELCOME10");
  });

  it("shows the items total as an estimate the payment page settles", async () => {
    renderCheckout();

    const totals = await screen.findByLabelText("Totals");
    expect(
      within(totals).getByText("Items total").closest("div"),
    ).toHaveTextContent("$25.00");
    expect(
      screen.getByText(/payment page confirms the amount you pay/),
    ).toBeVisible();
  });

  it("blocks a mixed-currency cart instead of opening a checkout it cannot price", async () => {
    saveCart([bag, mug]);
    renderCheckout();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "different currencies",
    );
    expect(
      screen.getByRole("button", { name: "Continue to payment" }),
    ).toBeDisabled();
    expect(commerce.checkoutSessions.create).not.toHaveBeenCalled();
  });

  it("treats an unreadable session as no session rather than assuming one", async () => {
    vi.mocked(auth.getUser).mockRejectedValue(
      new Error("session lookup failed"),
    );

    renderCheckout();

    // Guest checkout is the safe fallback: it asks for an email, where assuming a session
    // would send a checkout that identifies nobody.
    expect(await screen.findByLabelText(/^Email/)).toBeVisible();
  });

  describe("the store's own marketing opt-in", () => {
    const label = marketingConsentText(brand.name);

    afterEach(() => {
      sessionStorage.removeItem(MARKETING_CONSENT_STORAGE_KEY);
      document.documentElement.lang = "";
    });

    it("sends the exact words of a checked box and the page language", async () => {
      document.documentElement.lang = "en";
      saveMarketingConsent(label);

      await continueAsGuest();

      const [input] = vi.mocked(commerce.checkoutSessions.create).mock.calls[0];
      expect(input.marketing_consent).toEqual({ text: label, language: "en" });
      expect(screen.getByText(/We'll send one email to confirm first/)).toBeVisible();
    });

    it("sends no consent when the box was left unchecked", async () => {
      await continueAsGuest();

      const [input] = vi.mocked(commerce.checkoutSessions.create).mock.calls[0];
      expect("marketing_consent" in input).toBe(false);
      expect(screen.queryByText(/news and offers/)).toBeNull();
    });

    it("sends a signed-in buyer's consent too, without promising a confirmation email", async () => {
      vi.mocked(auth.getUser).mockResolvedValue({
        email: "member@example.com",
      } as Awaited<ReturnType<typeof auth.getUser>>);
      saveMarketingConsent(label);
      renderCheckout();
      fireEvent.click(await screen.findByRole("button", { name: "Continue to payment" }));
      await waitFor(() => expect(commerce.checkoutSessions.create).toHaveBeenCalled());

      const [input] = vi.mocked(commerce.checkoutSessions.create).mock.calls[0];
      expect(input.marketing_consent).toEqual({ text: label });
      expect(screen.getByText(/You asked for news and offers by email\./)).toBeVisible();
      expect(screen.queryByText(/confirm first/)).toBeNull();
    });

    it("reports a refused opt-in in the server's words and opens no payment page", async () => {
      saveMarketingConsent(label);
      vi.mocked(commerce.checkoutSessions.create).mockRejectedValue(
        new Error("This store can't confirm newsletter signups yet."),
      );

      await continueAsGuest();

      expect(await screen.findByText("This store can't confirm newsletter signups yet.")).toBeVisible();
      expect(goToHostedCheckout).not.toHaveBeenCalled();
    });
  });
});
