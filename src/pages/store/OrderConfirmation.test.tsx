import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CART_STORAGE_KEY,
  loadCart,
  saveCart,
  type CartLine,
} from "@/lib/cart";
import { CHECKOUT_RECORD_KEY, saveCheckoutRecord } from "@/lib/checkoutRecord";
import { DELIVERY_CODE_STORAGE_KEY, PROMO_STORAGE_KEY, loadPromoCode } from "@/lib/promo";
import {
  MARKETING_CONSENT_STORAGE_KEY,
  loadMarketingConsent,
  saveMarketingConsent,
} from "@/lib/marketingConsent";
import { commerce } from "@/lib/shared/kliv-commerce.js";

import OrderConfirmation, {
  MAX_ORDER_LOOKUP_ATTEMPTS,
  ORDER_LOOKUP_DELAY_MS,
  PENDING_ORDER_RETRY_DELAYS_MS,
} from "./OrderConfirmation";

// Real timers: the preview's Vitest shim has no `advanceTimersByTimeAsync`, and the retry
// budget is deliberately short enough to just wait it out.
//
// Budgeted against the THROTTLED rate, not the nominal one. Tests run in an offscreen iframe on a
// browser donor, which Chromium clamps to roughly one timer wake-up per second; the harness shims
// only `setTimeout(<= 4ms)` onto a MessageChannel, so the page's own 400ms retry sleep is left on
// the throttled path and takes about 1000ms. Three of them overran a 2400ms budget by 600ms and
// failed a test that had nothing wrong with it. See docs/BROWSER_DONOR_RUNTIME.md section 8.
const THROTTLED_TIMER_FLOOR_MS = 1_000;
const RETRY_BUDGET_MS =
  Math.max(ORDER_LOOKUP_DELAY_MS, THROTTLED_TIMER_FLOOR_MS) *
  (MAX_ORDER_LOOKUP_ATTEMPTS + 2);

vi.mock("@/lib/shared/kliv-commerce.js", () => ({
  commerce: {
    checkoutSessions: { get: vi.fn() },
    orders: { get: vi.fn() },
    config: vi.fn(),
  },
  formatMoney: (amount: number) => `$${(amount / 100).toFixed(2)}`,
}));

const bag: CartLine = {
  price_id: "price_bag",
  product_id: "prod_bag",
  product_name: "Canvas bag",
  unit_amount: 2500,
  currency: "usd",
  quantity: 1,
};

const paidSession = {
  id: "cs_1",
  status: "complete",
  payment_status: "paid",
  amount_total: 2500,
  currency: "usd",
  created: 1_750_000_000,
  customer_email: "shopper@example.com",
  order_reference: "4EAFW4XK",
  order_reference_display: "4EAFW4XK",
  line_items: [
    {
      price_id: "price_bag",
      quantity: 1,
      description: "Canvas bag",
      option_label: "Three-pack",
      unit_amount: 2500,
      amount_total: 2500,
      currency: "usd",
    },
  ],
} as Awaited<ReturnType<typeof commerce.checkoutSessions.get>>;

/** A store whose environment can actually reach the outside world — live, or Stripe test. */
const sendingConfig = { external_effects_enabled: true } as Awaited<
  ReturnType<typeof commerce.config>
>;

const paidOrder = {
  id: "cs_1",
  created: 1_750_000_000,
  currency: "usd",
  amount_subtotal: 2500,
  amount_total: 2500,
  amount_shipping: 0,
  amount_tax: 0,
  payment_status: "paid",
  fulfillment_status: "unfulfilled",
  line_items: [
    {
      description: "Canvas bag",
      quantity: 1,
      unit_amount: 2500,
      amount: 2500,
      currency: "usd",
    },
  ],
  shipping_name: "Ada Lovelace",
  shipping_address: {
    line1: "1 Main St",
    city: "London",
    postal_code: "E1",
    country: "GB",
  },
};

/** The paid checkout as the server answers it before its order has been written. */
const sessionAwaitingOrder = {
  ...paidSession,
  order_reference: undefined,
  order_reference_display: undefined,
  downloads: [],
} as Awaited<ReturnType<typeof commerce.checkoutSessions.get>>;

/** Lets the page's mocked reads settle, which are promise callbacks rather than timers. */
async function settle() {
  await act(async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  });
}

/**
 * Runs fake time past every wait the page could make: the pending-order re-reads and the
 * signed-in order lookups, in steps so each awaited read settles before the next wait starts.
 * Fake timers only, with the synchronous advance the preview's Vitest shim provides.
 */
async function runPastEveryRetry() {
  const total =
    PENDING_ORDER_RETRY_DELAYS_MS.reduce((sum, delay) => sum + delay, 0) +
    ORDER_LOOKUP_DELAY_MS * MAX_ORDER_LOOKUP_ATTEMPTS;
  const step = 250;
  for (let elapsed = 0; elapsed <= total + step; elapsed += step) {
    await act(async () => {
      vi.advanceTimersByTime(step);
    });
    await settle();
  }
}

let savedCart: string | null = null;

function renderConfirmation(search = "") {
  return render(
    <MemoryRouter initialEntries={[`/checkout/confirmation${search}`]}>
      <Routes>
        <Route path="/checkout/confirmation" element={<OrderConfirmation />} />
        <Route path="/cart" element={<p>Cart reached</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("OrderConfirmation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(commerce.config).mockResolvedValue(sendingConfig);
    savedCart = localStorage.getItem(CART_STORAGE_KEY);
    saveCart([bag]);
    sessionStorage.removeItem(CHECKOUT_RECORD_KEY);
    sessionStorage.removeItem(PROMO_STORAGE_KEY);
    sessionStorage.removeItem(MARKETING_CONSENT_STORAGE_KEY);
  });

  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.removeItem(CHECKOUT_RECORD_KEY);
    sessionStorage.removeItem(PROMO_STORAGE_KEY);
    sessionStorage.removeItem(MARKETING_CONSENT_STORAGE_KEY);
    if (savedCart === null) localStorage.removeItem(CART_STORAGE_KEY);
    else localStorage.setItem(CART_STORAGE_KEY, savedCart);
  });

  it("does NOT claim an order when nothing names a checkout to verify", async () => {
    renderConfirmation();

    expect(
      await screen.findByRole("heading", { name: "No recent order here" }),
    ).toBeVisible();
    expect(commerce.checkoutSessions.get).not.toHaveBeenCalled();
    // Nothing was proven paid, so the shopper keeps their basket.
    expect(loadCart()).toHaveLength(1);
  });

  it("refuses to call a landing on the success URL a purchase", async () => {
    // Anyone can navigate here. An unpaid session is the honest reason to say nothing
    // happened, and it must not be softened into a confirmation.
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue({
      ...paidSession,
      status: "open",
      payment_status: "unpaid",
    });

    renderConfirmation("?session=cs_1");

    expect(
      await screen.findByRole("heading", { name: "Checkout not confirmed" }),
    ).toBeVisible();
    expect(screen.queryByText("Order confirmed")).toBeNull();
    expect(commerce.orders.get).not.toHaveBeenCalled();
    expect(loadCart()).toHaveLength(1);
  });

  it("treats a complete-but-unpaid checkout as unpaid", async () => {
    // Both halves are required. A session can complete without the money arriving.
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue({
      ...paidSession,
      payment_status: "unpaid",
    });

    renderConfirmation("?session=cs_1");

    expect(
      await screen.findByRole("heading", { name: "Checkout not confirmed" }),
    ).toBeVisible();
    expect(loadCart()).toHaveLength(1);
  });

  it("gives a guest their order number and what they bought", async () => {
    // C19. The orders API is session-scoped and a guest has no session, so this one read is
    // everything they will ever be able to see. It used to say "Payment received" and nothing
    // else, and a guest who needed support had to find the email or could not talk to us at all.
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: "tok_guest" });
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue(paidSession);

    renderConfirmation("?session=cs_1");

    const heading = await screen.findByRole("heading", {
      name: "Order confirmed",
    });
    expect(heading).toBeVisible();
    expect(heading.closest(".max-w-2xl")).not.toBeNull();
    expect(heading.closest(".max-w-6xl")).not.toBeNull();
    expect(commerce.checkoutSessions.get).toHaveBeenCalledWith("cs_1", {
      checkout_attempt_token: "tok_guest",
    });
    expect(screen.getByText(/Order 4EAFW4XK/)).toBeVisible();
    expect(screen.getByText("Canvas bag")).toBeVisible();
    expect(screen.getByText("Three-pack")).toBeVisible();
    expect(screen.getByText(/shopper@example\.com/)).toBeVisible();
    expect(screen.getByText(/Guest orders are not browsable/)).toBeVisible();
    // A guest read of the order surface is refused, so the page must not even try.
    expect(commerce.orders.get).not.toHaveBeenCalled();
    await waitFor(() => expect(loadCart()).toHaveLength(0));
  });

  for (const guest of [true, false]) {
    for (const delivery of [
      { name: "waived shipping", amount: 0, method: "standard", text: "Free" },
      { name: "charged shipping", amount: 500, method: "express", text: "$5.00" },
      { name: "free flat shipping", amount: 0, method: "standard", text: "Free" },
      { name: "digital goods", amount: 0, method: null, text: null },
      { name: "pickup", amount: 0, method: "pickup", text: null },
      { name: "missing delivery amount", amount: undefined, method: "standard", text: null },
    ]) {
      it(`shows recorded delivery for ${guest ? "a guest" : "a signed-in buyer"}: ${delivery.name}`, async () => {
        saveCheckoutRecord({ session_id: "cs_1", attempt_token: guest ? "tok_guest" : null });
        vi.mocked(commerce.checkoutSessions.get).mockResolvedValue({
          ...paidSession,
          shipping_total: delivery.amount,
          delivery_method: delivery.method ?? undefined,
          shipping_address_collection: { allowed_countries: ["GB"] },
        });
        vi.mocked(commerce.orders.get).mockResolvedValue({
          ...paidOrder,
          amount_shipping: delivery.amount,
          delivery_method: delivery.method,
          shipping_address: paidOrder.shipping_address,
        } as Awaited<ReturnType<typeof commerce.orders.get>>);

        renderConfirmation("?session=cs_1");
        await screen.findByRole("heading", { name: "Order confirmed" });
        const items = screen.getByRole("region", { name: "Items" });
        if (delivery.text === null) {
          expect(within(items).queryByText("Delivery")).toBeNull();
          expect(within(items).queryByText("Free")).toBeNull();
        } else {
          const label = within(items).getByText("Delivery");
          expect(label).toBeVisible();
          expect(label.nextElementSibling).toHaveTextContent(delivery.text);
        }
      });
    }
  }

  /** A paid checkout whose first line was engraved and whose buyer left a note, all hostile text. */
  const personalizedSession = {
    ...paidSession,
    buyer_note: "Gift, <b>no receipt</b> please\n**rush**",
    line_items: [
      {
        ...paidSession.line_items[0],
        personalization: [
          { key: "engraving", label: "Engraving", value: "<img src=x onerror=alert(1)>" },
        ],
      },
      { ...paidSession.line_items[0], description: "Enamel mug", option_label: undefined },
    ],
  } as Awaited<ReturnType<typeof commerce.checkoutSessions.get>>;

  /** The Personalization and note blocks under a page's items, as markup. */
  function personalizationMarkup(): string {
    return ["Personalization", "Your note"]
      .map((name) => (screen.getByRole("heading", { name }).parentElement as HTMLElement).outerHTML)
      .join("\n");
  }

  it("shows a guest the note and each line's personalization, as text", async () => {
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: "tok_guest" });
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue(personalizedSession);

    renderConfirmation("?session=cs_1");

    const personalization = (await screen.findByRole("heading", { name: "Personalization" }))
      .parentElement as HTMLElement;
    expect(personalization).toHaveTextContent("Canvas bag, Three-pack");
    expect(within(personalization).getByText("Engraving:")).toBeVisible();
    expect(within(personalization).getByText("<img src=x onerror=alert(1)>")).toBeVisible();
    expect(personalization).not.toHaveTextContent("Enamel mug");
    expect(personalization.querySelector("img")).toBeNull();

    const note = screen.getByRole("heading", { name: "Your note" }).parentElement as HTMLElement;
    expect(note).toHaveTextContent("Gift, <b>no receipt</b> please **rush**");
    expect(note.querySelector("b, strong")).toBeNull();
    expect(commerce.orders.get).not.toHaveBeenCalled();
  });

  it("shows a guest the same personalization block a signed-in buyer sees", async () => {
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: "tok_guest" });
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue(personalizedSession);
    const guest = renderConfirmation("?session=cs_1");
    await screen.findByRole("heading", { name: "Personalization" });
    const guestMarkup = personalizationMarkup();
    guest.unmount();

    saveCheckoutRecord({ session_id: "cs_1", attempt_token: null });
    vi.mocked(commerce.orders.get).mockResolvedValue({
      ...paidOrder,
      buyer_note: personalizedSession.buyer_note,
      line_items: personalizedSession.line_items.map((line) => ({
        ...line,
        amount: line.amount_total,
      })),
    } as Awaited<ReturnType<typeof commerce.orders.get>>);
    renderConfirmation("?session=cs_1");
    await screen.findByRole("heading", { name: "Personalization" });

    expect(commerce.orders.get).toHaveBeenCalled();
    expect(personalizationMarkup()).toBe(guestMarkup);
  });

  it("says nothing about personalization or a note a guest's order doesn't have", async () => {
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: "tok_guest" });
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue(paidSession);

    renderConfirmation("?session=cs_1");

    await screen.findByRole("heading", { name: "Order confirmed" });
    expect(screen.queryByRole("heading", { name: "Personalization" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Your note" })).toBeNull();
  });

  it("gives a guest the download links the verified checkout carries", async () => {
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: "tok_guest" });
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue({
      ...paidSession,
      downloads: [
        { name: "PDF guide", url: "https://shop.example/api/v2/commerce/downloads/abc.def" },
      ],
    });

    renderConfirmation("?session=cs_1");

    const link = await screen.findByRole("link", { name: "PDF guide" });
    expect(link).toHaveAttribute(
      "href",
      "https://shop.example/api/v2/commerce/downloads/abc.def",
    );
    expect(screen.getByRole("heading", { name: "Your downloads" })).toBeVisible();
    expect(screen.getByText(/These links work for 30 days/)).toBeVisible();
  });

  it("shows no downloads section for an order without digital products", async () => {
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: "tok_guest" });
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue(paidSession);

    renderConfirmation("?session=cs_1");

    await screen.findByRole("heading", { name: "Order confirmed" });
    expect(screen.queryByRole("heading", { name: "Your downloads" })).toBeNull();
  });

  it("reads the checkout again while its order is being written, then shows its downloads", async () => {
    // On a live store the buyer often lands here before the payment provider has told the
    // server the checkout completed: paid, but no order yet, so no download links either.
    vi.useFakeTimers();
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: "tok_guest" });
    vi.mocked(commerce.checkoutSessions.get)
      .mockResolvedValueOnce(sessionAwaitingOrder)
      .mockResolvedValue({
        ...paidSession,
        downloads: [{ name: "PDF guide", url: "https://shop.example/api/v2/commerce/downloads/abc.def" }],
        has_digital_lines: true,
      } as Awaited<ReturnType<typeof commerce.checkoutSessions.get>>);

    renderConfirmation("?session=cs_1");
    await settle();

    expect(screen.getByText("Preparing your order and any downloads…")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Payment received" })).toBeNull();

    await runPastEveryRetry();

    expect(screen.getByRole("heading", { name: "Order confirmed" })).toBeVisible();
    expect(screen.getByRole("link", { name: "PDF guide" })).toHaveAttribute(
      "href",
      "https://shop.example/api/v2/commerce/downloads/abc.def",
    );
    expect(vi.mocked(commerce.checkoutSessions.get).mock.calls).toHaveLength(2);
    expect(screen.queryByText(/links are in your receipt email/)).toBeNull();
  });

  it("stops waiting for the order after a bounded number of reads and points to the receipt", async () => {
    // An order becomes readable a beat after the money settles for async and manual-capture
    // payments. A heading claiming a number the page does not have would be worse than this.
    vi.useFakeTimers();
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: "tok_guest" });
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue(sessionAwaitingOrder);

    renderConfirmation("?session=cs_1");
    await runPastEveryRetry();

    expect(screen.getByRole("heading", { name: "Payment received" })).toBeVisible();
    // Scoped to the sentence: the same amount is now also the line total and the order total,
    // so a bare /\$25\.00/ matches three elements.
    expect(screen.getByText("Your payment of $25.00 went through.")).toBeVisible();
    expect(
      screen.getByText("If this order includes downloads, the links are in your receipt email."),
    ).toBeVisible();
    expect(vi.mocked(commerce.checkoutSessions.get).mock.calls).toHaveLength(
      1 + PENDING_ORDER_RETRY_DELAYS_MS.length,
    );
  });

  it("shows the receipt at once for an order the checkout already names", async () => {
    vi.useFakeTimers();
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: "tok_guest" });
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue(paidSession);

    renderConfirmation("?session=cs_1");
    await settle();

    expect(screen.getByRole("heading", { name: "Order confirmed" })).toBeVisible();
    expect(vi.mocked(commerce.checkoutSessions.get).mock.calls).toHaveLength(1);
    expect(screen.queryByText(/links are in your receipt email/)).toBeNull();
  });

  it("does not read again a checkout that already names its order and its downloads", async () => {
    vi.useFakeTimers();
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: "tok_guest" });
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue({
      ...paidSession,
      downloads: [{ name: "PDF guide", url: "https://shop.example/api/v2/commerce/downloads/abc.def" }],
    } as Awaited<ReturnType<typeof commerce.checkoutSessions.get>>);

    renderConfirmation("?session=cs_1");
    await runPastEveryRetry();

    expect(screen.getByRole("link", { name: "PDF guide" })).toBeVisible();
    expect(vi.mocked(commerce.checkoutSessions.get).mock.calls).toHaveLength(1);
    expect(screen.queryByText(/links are in your receipt email/)).toBeNull();
  });

  it("keeps reading after the order appears until its downloads do", async () => {
    // The live webhook commits the order before the purchase grant, so a read can name the
    // order and still carry no download links.
    vi.useFakeTimers();
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: "tok_guest" });
    vi.mocked(commerce.checkoutSessions.get)
      .mockResolvedValueOnce(sessionAwaitingOrder)
      .mockResolvedValueOnce({ ...paidSession, downloads: [], has_digital_lines: true } as Awaited<
        ReturnType<typeof commerce.checkoutSessions.get>
      >)
      .mockResolvedValue({
        ...paidSession,
        downloads: [{ name: "PDF guide", url: "https://shop.example/api/v2/commerce/downloads/abc.def" }],
        has_digital_lines: true,
      } as Awaited<ReturnType<typeof commerce.checkoutSessions.get>>);

    renderConfirmation("?session=cs_1");
    await settle();
    expect(screen.getByText("Preparing your order and any downloads…")).toBeVisible();

    await act(async () => {
      vi.advanceTimersByTime(PENDING_ORDER_RETRY_DELAYS_MS[0]);
    });
    await settle();
    // The order exists: its receipt shows while the page waits for the links.
    expect(screen.getByRole("heading", { name: "Order confirmed" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "PDF guide" })).toBeNull();
    expect(screen.queryByText(/links are in your receipt email/)).toBeNull();

    await runPastEveryRetry();

    expect(screen.getByRole("link", { name: "PDF guide" })).toHaveAttribute(
      "href",
      "https://shop.example/api/v2/commerce/downloads/abc.def",
    );
    expect(vi.mocked(commerce.checkoutSessions.get).mock.calls).toHaveLength(3);
    expect(screen.queryByText(/links are in your receipt email/)).toBeNull();
  });

  it("points to the receipt when an order's downloads never appear within the bound", async () => {
    vi.useFakeTimers();
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: "tok_guest" });
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue({ ...paidSession, downloads: [], has_digital_lines: true } as Awaited<
      ReturnType<typeof commerce.checkoutSessions.get>
    >);

    renderConfirmation("?session=cs_1");
    await runPastEveryRetry();

    expect(screen.getByRole("heading", { name: "Order confirmed" })).toBeVisible();
    expect(
      screen.getByText("Your download links are in your receipt email."),
    ).toBeVisible();
    expect(vi.mocked(commerce.checkoutSessions.get).mock.calls).toHaveLength(
      1 + PENDING_ORDER_RETRY_DELAYS_MS.length,
    );
  });

  it("reads a physical order once and says nothing about downloads", async () => {
    vi.useFakeTimers();
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: "tok_guest" });
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue({
      ...paidSession,
      downloads: [],
      has_digital_lines: false,
    } as Awaited<ReturnType<typeof commerce.checkoutSessions.get>>);

    renderConfirmation("?session=cs_1");
    await runPastEveryRetry();

    expect(screen.getByRole("heading", { name: "Order confirmed" })).toBeVisible();
    expect(vi.mocked(commerce.checkoutSessions.get).mock.calls).toHaveLength(1);
    expect(screen.queryByText(/download/i)).toBeNull();
  });

  it("reads a signed-in buyer's order once while it waits for downloads", async () => {
    vi.useFakeTimers();
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: null });
    vi.mocked(commerce.checkoutSessions.get)
      .mockResolvedValueOnce({ ...paidSession, downloads: [], has_digital_lines: true } as Awaited<
        ReturnType<typeof commerce.checkoutSessions.get>
      >)
      .mockResolvedValue({
        ...paidSession,
        downloads: [{ name: "PDF guide", url: "https://shop.example/api/v2/commerce/downloads/abc.def" }],
        has_digital_lines: true,
      } as Awaited<ReturnType<typeof commerce.checkoutSessions.get>>);
    vi.mocked(commerce.orders.get).mockResolvedValue(
      paidOrder as Awaited<ReturnType<typeof commerce.orders.get>>,
    );

    renderConfirmation("?session=cs_1");
    await runPastEveryRetry();

    expect(screen.getByRole("heading", { name: "Order confirmed" })).toBeVisible();
    expect(screen.getByText("Ada Lovelace")).toBeVisible();
    expect(screen.getByRole("link", { name: "PDF guide" })).toBeVisible();
    expect(vi.mocked(commerce.orders.get).mock.calls).toHaveLength(1);
    expect(vi.mocked(commerce.checkoutSessions.get).mock.calls).toHaveLength(2);
  });

  it("says no receipt was emailed when the environment cannot send one", async () => {
    // C20. order_placed is skipped as sandbox_external_effects_off, and the page promised a
    // receipt anyway — which is exactly what a merchant evaluating Kliv meets when they buy
    // from their own store. The page asks the platform rather than guessing.
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: "tok_guest" });
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue(paidSession);
    vi.mocked(commerce.config).mockResolvedValue({
      external_effects_enabled: false,
    } as Awaited<ReturnType<typeof commerce.config>>);

    renderConfirmation("?session=cs_1");

    expect(await screen.findByText(/no receipt was emailed/)).toBeVisible();
    // Vague is not the fix: a merchant must be able to tell what production would do.
    expect(
      screen.getByText(
        /Once it is live, a receipt would go to shopper@example\.com/,
      ),
    ).toBeVisible();
    expect(screen.queryByText(/A receipt is on its way/)).toBeNull();
  });

  it("promises the receipt when the environment really sends one", async () => {
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: "tok_guest" });
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue(paidSession);

    renderConfirmation("?session=cs_1");

    expect(
      await screen.findByText(
        /A receipt is on its way to shopper@example\.com/,
      ),
    ).toBeVisible();
    expect(screen.queryByText(/no receipt was emailed/)).toBeNull();
  });

  it("sends NO token for a signed-in buyer, whose session is the credential", async () => {
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: null });
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue(paidSession);
    vi.mocked(commerce.orders.get).mockResolvedValue(
      paidOrder as Awaited<ReturnType<typeof commerce.orders.get>>,
    );

    renderConfirmation("?session=cs_1");

    await screen.findByRole("heading", { name: "Order confirmed" });
    // A second argument of undefined is the SDK's "no token" — an empty one would be
    // answered on in preference to the session and refuse a read that should succeed.
    expect(commerce.checkoutSessions.get).toHaveBeenCalledWith(
      "cs_1",
      undefined,
    );
  });

  it("reads the authoritative order back for a signed-in buyer, then clears the basket", async () => {
    sessionStorage.setItem(PROMO_STORAGE_KEY, "WELCOME10");
    sessionStorage.setItem(DELIVERY_CODE_STORAGE_KEY, "FREESHIP");
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: null });
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue(paidSession);
    vi.mocked(commerce.orders.get).mockResolvedValue(
      paidOrder as Awaited<ReturnType<typeof commerce.orders.get>>,
    );

    renderConfirmation("?session=cs_1");

    expect(
      await screen.findByRole("heading", { name: "Order confirmed" }),
    ).toBeVisible();
    // The checkout's own id is the order's id.
    expect(commerce.orders.get).toHaveBeenCalledWith("cs_1");
    expect(screen.getByText("Canvas bag")).toBeVisible();
    expect(screen.getByText("Ada Lovelace")).toBeVisible();
    expect(screen.getByText("Not yet shipped")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "View order history" }),
    ).toBeVisible();
    await waitFor(() => expect(loadCart()).toHaveLength(0));
    expect(loadPromoCode()).toBeNull();
    expect(loadPromoCode(DELIVERY_CODE_STORAGE_KEY)).toBeNull();
  });

  it("forgets the email opt-in with the basket, so the next order in this tab starts unchecked", async () => {
    saveMarketingConsent("Email me news and offers from Shop");
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: null });
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue(paidSession);
    vi.mocked(commerce.orders.get).mockResolvedValue(
      paidOrder as Awaited<ReturnType<typeof commerce.orders.get>>,
    );

    renderConfirmation("?session=cs_1");

    await waitFor(() => expect(loadCart()).toHaveLength(0));
    expect(loadMarketingConsent("Email me news and offers from Shop")).toBeNull();
  });

  it("keeps the email opt-in while the checkout is not paid", async () => {
    saveMarketingConsent("Email me news and offers from Shop");
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue({
      ...paidSession,
      payment_status: "unpaid",
    });

    renderConfirmation("?session=cs_1");

    expect(
      await screen.findByRole("heading", { name: "Checkout not confirmed" }),
    ).toBeVisible();
    expect(loadMarketingConsent("Email me news and offers from Shop")).not.toBeNull();
  });

  it("omits a tax line when the order carries no tax", async () => {
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: null });
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue(paidSession);
    vi.mocked(commerce.orders.get).mockResolvedValue(
      paidOrder as Awaited<ReturnType<typeof commerce.orders.get>>,
    );

    renderConfirmation("?session=cs_1");
    await screen.findByRole("heading", { name: "Order confirmed" });
    expect(screen.queryByText("Tax")).toBeNull();
  });

  it("retries a lagging order read before giving up", async () => {
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: null });
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue(paidSession);
    vi.mocked(commerce.orders.get)
      .mockRejectedValueOnce(new Error("not found"))
      .mockResolvedValueOnce(
        paidOrder as Awaited<ReturnType<typeof commerce.orders.get>>,
      );

    renderConfirmation("?session=cs_1");

    expect(
      await screen.findByRole(
        "heading",
        { name: "Order confirmed" },
        { timeout: RETRY_BUDGET_MS },
      ),
    ).toBeVisible();
    expect(vi.mocked(commerce.orders.get).mock.calls).toHaveLength(2);
  });

  it("still reports the verified payment when the order stays unreadable", async () => {
    vi.useFakeTimers();
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: null });
    // No reference on the session either: an order the orders API cannot see is one the
    // checkout read cannot name, so this is the shape that actually reaches this branch.
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue({
      ...paidSession,
      order_reference: undefined,
      order_reference_display: undefined,
    } as Awaited<ReturnType<typeof commerce.checkoutSessions.get>>);
    vi.mocked(commerce.orders.get).mockRejectedValue(new Error("not found"));

    renderConfirmation("?session=cs_1");
    await runPastEveryRetry();

    expect(screen.getByText(/not readable yet/)).toBeVisible();
    expect(vi.mocked(commerce.orders.get).mock.calls).toHaveLength(
      MAX_ORDER_LOOKUP_ATTEMPTS,
    );
    expect(
      screen.getByRole("heading", { name: "Payment received" }),
    ).toBeVisible();
    expect(screen.queryByText("Order confirmed")).toBeNull();
    // The payment is verified even though the order is not, so the basket is spent.
    expect(loadCart()).toHaveLength(0);
    // No order was read, so no history link is offered — the route only exists alongside
    // the accounts the read would have proven.
    expect(
      screen.queryByRole("link", { name: "View order history" }),
    ).toBeNull();
  });

  it("says nothing about payment when the checkout cannot be reached, and retries on request", async () => {
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: "tok_guest" });
    vi.mocked(commerce.checkoutSessions.get).mockRejectedValueOnce(
      new Error("offline"),
    );

    renderConfirmation("?session=cs_1");

    expect(
      await screen.findByRole("heading", {
        name: "We could not check your order",
      }),
    ).toBeVisible();
    expect(loadCart()).toHaveLength(1);

    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue(paidSession);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("heading", { name: "Order confirmed" }),
    ).toBeVisible();
  });

  it("verifies a checkout the buyer returned to without the id in the URL", async () => {
    // A buyer who reloads a bare confirmation URL still has the handle this browser wrote
    // down before it left, and that is enough to ask the server what happened.
    saveCheckoutRecord({ session_id: "cs_1", attempt_token: "tok_guest" });
    vi.mocked(commerce.checkoutSessions.get).mockResolvedValue(paidSession);

    renderConfirmation();

    expect(
      await screen.findByRole("heading", { name: "Order confirmed" }),
    ).toBeVisible();
    expect(commerce.checkoutSessions.get).toHaveBeenCalledWith("cs_1", {
      checkout_attempt_token: "tok_guest",
    });
  });
  for (const http_status of [404, 403]) {
    it(`does not call a ${http_status} checkout refusal a network outage`, async () => {
      vi.mocked(commerce.checkoutSessions.get).mockRejectedValue({ http_status });
      renderConfirmation("?session=cs_1");
      expect(await screen.findByText("This checkout is missing or is not available to you. Check your receipt or contact the store for help.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
      expect(loadCart()).toHaveLength(1);
    });
  }

});
