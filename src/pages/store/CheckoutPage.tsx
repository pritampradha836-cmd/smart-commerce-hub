import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Link } from "react-router-dom";
import { ImageOff, Loader2, ShoppingBag } from "lucide-react";

import { refreshCatalog } from "@/lib/catalogClient";
import { refreshCartPrices } from "@/lib/cartPrices";
import { loadCart } from "@/lib/cart";
import StorePrice from "@/components/store/StorePrice";
import MoneyRow from "@/components/commerce/MoneyRow";
import EmptyState from "@/components/feedback/EmptyState";
import ErrorState from "@/components/feedback/ErrorState";
import PageContainer from "@/components/layout/PageContainer";
import PageHeader from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import auth from "@/lib/shared/kliv-auth.js";
import { brand } from "@/lib/brand";
import {
  cartCurrency,
  hasMixedCurrencies,
  lineKey,
  subtotal,
  toLineItems,
} from "@/lib/cart";
import PersonalizationList from "@/components/store/PersonalizationList";
import { loadNote, noteToSend } from "@/lib/note";
import { goToHostedCheckout } from "@/lib/hostedCheckout";
import { fixedImage } from "@/lib/productImage";
import { loadMarketingConsent, marketingConsentText } from "@/lib/marketingConsent";
import { clearPromoCode, DELIVERY_CODE_STORAGE_KEY, loadPromoCode } from "@/lib/promo";
import { useCart } from "@/lib/useCart";
import { commerce, formatMoney } from "@/lib/shared/kliv-commerce.js";
import {
  PICKUP,
  checkoutDelivery,
  countryName,
} from "@/lib/delivery";
import { useCartDelivery } from "@/lib/useCartDelivery";
import { checkoutCurrency } from "@/lib/cartCurrency";
import { useStoreCurrency } from "@/lib/useStoreCurrency";
import { useDelivery } from "@/lib/useDelivery";

/**
 * The payment page stamps the checkout's own id into the success URL in place of this
 * marker, so the confirmation page is told which checkout sent the buyer back.
 */
const SESSION_ID_MARKER = "{CHECKOUT_SESSION_ID}";

type Buyer =
  | { state: "loading" }
  | { state: "guest" }
  | { state: "signed_in"; email: string };

/**
 * A fresh key per checkout ATTEMPT.
 *
 * The key must not be a function of the cart. A key derived from cart contents is the same
 * key the next time the shopper buys the same thing, and the server correctly replays the
 * FIRST attempt instead of opening a second checkout — the shopper is sent back to a
 * checkout they already paid. A key identifies "this attempt", not "this basket".
 *
 * Held constant while the attempt's inputs are unchanged, so pressing again after a failure
 * resumes the same checkout rather than stranding an open one behind it.
 */
function newAttemptKey(): string {
  const globalCrypto = globalThis.crypto;
  if (globalCrypto && typeof globalCrypto.randomUUID === "function") {
    return globalCrypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export default function CheckoutPage() {
  const { lines, write } = useCart();
  const [prices, setPrices] = useState<"loading" | "ready" | "failed">("loading");
  const [priceAttempt, setPriceAttempt] = useState(0);
  const hasLines = lines.length > 0;
  useEffect(() => {
    let active = true;
    if (!hasLines) {
      setPrices("loading");
      return;
    }
    void refreshCatalog().then((catalog) => {
      if (!active) return;
      const stored = loadCart();
      const priced = refreshCartPrices(stored, catalog);
      if (priced !== stored) write(priced);
      setPrices("ready");
    }).catch(() => {
      if (active) setPrices("failed");
    });
    return () => { active = false; };
  }, [write, priceAttempt, hasLines]);

  // Set the document title for the checkout page
  useDocumentTitle("Checkout");

  // Where the buyer chose in the cart. The checkout is created for that one destination.
  const { delivery: deliverySettings, ready: deliveryReady, destination } = useDelivery();

  const [buyer, setBuyer] = useState<Buyer>({ state: "loading" });
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [promoCode, setPromoCode] = useState<string | null>(() => loadPromoCode());
  const [deliveryCode, setDeliveryCode] = useState<string | null>(() => loadPromoCode(DELIVERY_CODE_STORAGE_KEY));
  // Written in the cart; sent as it stands when the buyer arrived here.
  const [note] = useState<string | null>(() => noteToSend(loadNote()));
  // Present only when the buyer checked the cart's box beside the label this page would show.
  const [marketingConsent] = useState(() =>
    loadMarketingConsent(marketingConsentText(brand.name)),
  );

  const mixed = hasMixedCurrencies(lines);
  const currency = cartCurrency(lines);
  const itemsTotal = subtotal(lines);

  // Which lines are posted, what that costs, and how far off free delivery this basket is,
  // priced by the server with the checkout's own code and the code this checkout sends.
  // The cart's currency on a store that sells in several, so the payment page charges what the
  // cart shows, delivery included. Absent on a single-currency store.
  const { currency: chosenCurrency, ready: currencyKnown } = useStoreCurrency();
  const payIn = checkoutCurrency(lines, chosenCurrency);
  // Not before the store's currencies are known, nor while a cart is still being moved into the
  // chosen one: a payment opened then would be priced in a currency the buyer isn't shown.
  const currencySettled =
    currencyKnown && (chosenCurrency === null || (currency !== null && currency === chosenCurrency));
  // A switch of currency replaces this page. A payment the old page asked for must not take the
  // buyer away from the new one when its answer arrives.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const delivery = useCartDelivery(lines, deliverySettings, destination, promoCode, payIn, deliveryCode, deliveryReady);

  const refusedCodes = delivery.codes?.filter((result) => result.status === "refused") ?? [];
  const quoteBlocked = delivery.quoteState === "pending" || refusedCodes.length > 0;
  function removeCode(code: string) {
    if (code.toUpperCase() === promoCode?.toUpperCase()) { clearPromoCode(); setPromoCode(null); }
    if (code.toUpperCase() === deliveryCode?.toUpperCase()) { clearPromoCode(DELIVERY_CODE_STORAGE_KEY); setDeliveryCode(null); }
  }
  const goodsDiscount = delivery.goodsDiscount;
  const goodsNet = itemsTotal === null || goodsDiscount === undefined ? null : Math.max(0, itemsTotal - goodsDiscount);

  // Identifies the attempt's inputs. While they are unchanged the same key is reused, so a
  // second press resumes the checkout the first one opened; change the cart, the code or
  // the email and the next press is a different attempt and gets its own key.
  const inputFingerprint = useMemo(
    () =>
      JSON.stringify({
        items: toLineItems(lines) ?? [],
        promo: promoCode,
        deliveryCode,
        note,
        email: buyer.state === "guest" ? email.trim() : "",
        destination,
        marketing: marketingConsent?.text ?? null,
        // A price with amounts in several currencies keeps its id, so the items alone can't tell.
        currency: payIn ?? null,
      }),
    [lines, promoCode, deliveryCode, note, buyer.state, email, destination, marketingConsent, payIn],
  );
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);

  useEffect(() => {
    let active = true;
    auth
      .getUser()
      .then((user) => {
        if (!active) return;
        setBuyer(
          user
            ? { state: "signed_in", email: user.email ?? "" }
            : { state: "guest" },
        );
      })
      .catch(() => {
        // Treat an unreadable session as no session: guest checkout is the safe fallback
        // (it asks for an email) where assuming a session is not.
        if (active) setBuyer({ state: "guest" });
      });
    return () => {
      active = false;
    };
  }, []);

  function attemptKey(): string {
    if (attempt.current?.fingerprint !== inputFingerprint) {
      attempt.current = { fingerprint: inputFingerprint, key: newAttemptKey() };
    }
    return attempt.current.key;
  }

  async function startCheckout() {
    if (quoteBlocked || mixed || delivery.needsDestination || !currencySettled || prices !== "ready") return;
    const lineItems = toLineItems(lines);
    if (lineItems === null) return;
    if (buyer.state === "guest" && email.trim().length === 0) {
      setError("Enter an email so we can send your receipt.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const origin = window.location.origin;
      const session = await commerce.checkoutSessions.create(
        {
          mode: "payment",
          line_items: lineItems,
          // Guest-only. A signed-in session already identifies the customer, and sending an
          // email alongside it is not what the contract asks for.
          ...(buyer.state === "guest" ? { email: email.trim() } : {}),
          ...(promoCode ? { promotion_code: promoCode } : {}),
          ...(deliveryCode ? { delivery_code: deliveryCode } : {}),
          ...(payIn === undefined ? {} : { currency: payIn }),
          // The buyer's note from the cart, recorded on the order as `buyer_note`.
          ...(note !== null ? { note } : {}),
          // The chosen country or pickup on a store with a rate card: the payment page then
          // accepts only that country and offers its methods. Otherwise the address countries.
          ...checkoutDelivery(deliverySettings, destination),
          // Sent only for a checked box, with the exact words beside it and the page language.
          ...(marketingConsent ? { marketing_consent: marketingConsent } : {}),
          success_url: `${origin}/checkout/confirmation?session=${SESSION_ID_MARKER}`,
          cancel_url: `${origin}/cart`,
        },
        { idempotency_key: attemptKey() },
      );

      if (!mounted.current) return;
      if (!session.url) {
        setError("We could not open the payment page. Try again in a moment.");
        return;
      }
      goToHostedCheckout({
        id: session.id,
        url: session.url,
        checkout_attempt_token: session.checkout_attempt_token,
      });
    } catch (reason: unknown) {
      setError(
        reason instanceof Error ? reason.message : "Unable to start checkout.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (lines.length === 0) {
    return (
      <PageContainer width="wide">
        <PageHeader title="Checkout" />
        <EmptyState
          action={
            <Button asChild>
              <Link to="/store">Return to store</Link>
            </Button>
          }
          icon={ShoppingBag}
          title="There is nothing in your cart to check out."
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer width="wide">
      <PageHeader title="Checkout" />

      <div className="grid items-start gap-10 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <section
            aria-labelledby="contact-heading"
            className="rounded-lg border border-border bg-card p-6 shadow-xs"
          >
            <h2
              className="text-base font-semibold text-foreground"
              id="contact-heading"
            >
              Contact
            </h2>
            {buyer.state === "guest" && (
              <div className="mt-6">
                <Label className="block" htmlFor="email">
                  Email{" "}
                  <span aria-hidden className="text-destructive">
                    *
                  </span>
                </Label>
                <Input
                  className="mt-2 block w-full focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  id="email"
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    setEmail(event.target.value)
                  }
                  placeholder="name@example.com"
                  required
                  type="email"
                  value={email}
                />
                <p className="mt-2 text-sm text-muted-foreground">
                  You are checking out as a guest. Your receipt goes to this
                  address.
                </p>
              </div>
            )}

            {buyer.state === "signed_in" && (
              <p className="mt-6 text-sm text-muted-foreground">
                Signed in as {buyer.email}. Your order will appear in{" "}
                <Link
                  className="rounded-sm text-primary underline-offset-4 hover:underline active:text-primary/80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  to="/account/orders"
                >
                  your order history
                </Link>
                .
              </p>
            )}

            {marketingConsent !== null && buyer.state !== "loading" && (
              <p className="mt-3 text-sm text-muted-foreground">
                {buyer.state === "guest"
                  ? "You asked for news and offers by email. We'll send one email to confirm first."
                  : "You asked for news and offers by email."}{" "}
                <Link
                  className="rounded-sm text-primary underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  to="/cart"
                >
                  Change in your cart
                </Link>
              </p>
            )}

            {buyer.state === "loading" && (
              <p className="mt-6 text-sm text-muted-foreground" role="status">
                Checking your account…
              </p>
            )}
          </section>

          <section
            aria-labelledby="payment-heading"
            className="rounded-lg border border-border bg-card p-6 shadow-xs"
          >
            <h2
              className="text-base font-semibold text-foreground"
              id="payment-heading"
            >
              Payment
            </h2>
            <p className="mt-3 text-sm text-muted-foreground">
              {destination === PICKUP
                ? "Card details are entered on the hosted payment page."
                : "Card details and your delivery address are entered on the hosted payment page."}
            </p>
            {delivery.needsDestination && (
              <p className="mt-3 text-sm text-destructive" role="alert">
                {delivery.refusal}{" "}
                <Link
                  className="rounded-sm text-primary underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  to="/cart"
                >
                  Choose in your cart
                </Link>
              </p>
            )}
            {!mixed && delivery.refusal !== null && !delivery.needsDestination && (
              <p className="mt-3 text-sm text-destructive" role="alert">
                {delivery.refusal}
              </p>
            )}
            {prices === "loading" && (
              <p className="mt-3 text-sm text-muted-foreground" role="status">Updating your cart prices…</p>
            )}
            {prices === "failed" && (
              <div className="mt-3">
                <p className="text-sm text-destructive" role="alert">
                  Your cart estimate may be out of date. Refresh prices before continuing to payment.
                </p>
                <Button type="button" variant="outline" onClick={() => {
                  setPrices("loading");
                  setPriceAttempt((value) => value + 1);
                }}>Refresh prices</Button>
              </div>
            )}
            <Button
              className="mt-6 h-11 w-full focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              disabled={quoteBlocked || busy || !deliveryReady || mixed || delivery.needsDestination || buyer.state === "loading" || !currencySettled || prices !== "ready"}
              onClick={() => void startCheckout()}
              type="button"
            >
              {busy && (
                <Loader2 aria-hidden className="animate-spin" size={16} />
              )}
              {busy ? "Opening payment page…" : "Continue to payment"}
            </Button>
          </section>

          {error && (
            <ErrorState message={error} title="Checkout could not start" />
          )}
        </div>

        <aside
          aria-labelledby="summary-heading"
          className="h-fit rounded-lg border border-border bg-card p-6 shadow-xs lg:sticky lg:top-20"
        >
          <h2
            className="text-base font-semibold text-foreground"
            id="summary-heading"
          >
            Order summary
          </h2>

          {/* What the merchant's threshold means for THIS basket, in the two states worth
              saying out loud. Both are measured on the delivered items alone, because that is
              what the checkout measures. A basket with nothing posted says nothing at all. */}
          {delivery.free && (
            <p className="mt-4 text-sm text-success" role="status">
              This order qualifies for free delivery.
            </p>
          )}
          {!delivery.free &&
            delivery.shortfall !== null &&
            delivery.shortfall > 0 &&
            currency !== null && (
              <p className="mt-4 text-sm text-muted-foreground">
                Add {formatMoney(delivery.shortfall, currency)} more of delivered
                items for free delivery.
              </p>
            )}

          <ul className="mt-6 divide-y divide-border border-y border-border">
            {lines.map((line) => (
              <li className="flex items-start gap-3 py-3" key={lineKey(line)}>
                <div className="size-12 shrink-0 overflow-hidden rounded-lg bg-paper">
                  {line.image_url ? (
                    <img
                      alt=""
                      className="h-full w-full object-cover"
                      src={fixedImage(line.image_url, 48)}
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-muted-foreground">
                      <ImageOff aria-hidden size={16} />
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-sm font-medium text-foreground">
                      {line.product_name} × {line.quantity}
                    </span>
                    <span className="text-sm tabular-nums text-foreground">
                      <StorePrice price={line} currency={line.currency} quantity={line.quantity} />
                    </span>
                  </div>
                  {line.option_label && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {line.option_label}
                    </p>
                  )}
                  <PersonalizationList values={line.personalization} />
                </div>
              </li>
            ))}
          </ul>
          {note !== null && (
            <div className="mt-4 text-sm">
              <p className="text-muted-foreground">Your note</p>
              <p className="mt-1 whitespace-pre-line break-words text-foreground">{note}</p>
            </div>
          )}
          {currency !== null && itemsTotal !== null && (
            <dl aria-label="Totals" className="mt-6 space-y-2">
              <MoneyRow
                amount={itemsTotal}
                currency={currency}
                label="Items total"
              />
              {goodsDiscount !== undefined && goodsDiscount > 0 && (
                <MoneyRow amount={goodsDiscount} currency={currency} label={delivery.discountLabel ?? "Discount"} negative />
              )}
              {delivery.line !== null && (
                <MoneyRow
                  amount={delivery.line.amount}
                  currency={currency}
                  label={delivery.line.label}
                  note={
                    destination === PICKUP
                      ? delivery.line.address
                      : destination !== null && delivery.line.method !== null
                        ? `To ${countryName(destination)}`
                        : undefined
                  }
                />
              )}
              {goodsNet !== null && (delivery.line !== null || (goodsDiscount ?? 0) > 0) && (
                <MoneyRow
                  amount={goodsNet + (delivery.line?.amount ?? 0)}
                  currency={currency}
                  emphasis
                  label="Total"
                />
              )}
              {delivery.quoteState === "failed" ? (
                <p className="text-sm text-destructive" role="alert">{delivery.quoteError}</p>
              ) : goodsNet === null && (
                <p className="text-sm text-muted-foreground">Discounts and delivery have not been confirmed yet.</p>
              )}
              {refusedCodes.map((result) => <p key={result.code} className="flex flex-wrap items-baseline gap-x-3 gap-y-2 text-sm text-destructive" role="alert">
                {result.message}
                <Button className="h-auto p-0 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" type="button" variant="link" onClick={() => removeCode(result.code)}>Remove {result.code}</Button>
              </p>)}
              {(delivery.quoteState === "failed" || refusedCodes.length > 0) && (
                <Link className="inline-block rounded-sm text-sm text-primary underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" to="/cart">Back to cart</Link>
              )}
              {promoCode !== null && (
                <div className="flex items-baseline justify-between gap-8 text-sm text-muted-foreground">
                  <dt>Promotion code</dt>
                  <dd className="text-foreground">{promoCode}</dd>
                </div>
              )}
              {deliveryCode !== null && (
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Delivery code</dt>
                  <dd className="text-foreground">{deliveryCode}</dd>
                </div>
              )}
            </dl>
          )}
          {!mixed && (
            <p className="mt-2 text-sm text-muted-foreground">
              The payment page confirms the amount you pay, including any
              discount and delivery.
            </p>
          )}
          {mixed && (
            <div className="mt-4">
              <ErrorState message="These items are priced in different currencies and can't be bought together. Remove one of them in your cart to continue." />
            </div>
          )}
        </aside>
      </div>
    </PageContainer>
  );
}
