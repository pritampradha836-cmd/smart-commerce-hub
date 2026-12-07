import { useEffect, useState, type ChangeEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ImageOff, Minus, Plus, ShoppingBag } from "lucide-react";

import StorePrice from "@/components/store/StorePrice";
import { refreshCartPrices } from "@/lib/cartPrices";
import MoneyRow from "@/components/commerce/MoneyRow";
import EmptyState from "@/components/feedback/EmptyState";
import ErrorState from "@/components/feedback/ErrorState";
import PageContainer from "@/components/layout/PageContainer";
import PageHeader from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { brand } from "@/lib/brand";
import {
  cartCurrency,
  hasMixedCurrencies,
  lineCap,
  lineKey,
  loadCart,
  refreshAvailability,
  removeLine,
  setQuantity,
  subtotal,
} from "@/lib/cart";
import { latestShipsAround, productPath, shipsAroundLabel } from "@/lib/catalog";
import { restoreCart, type RestoreLine } from "@/lib/cartRestore";
import { listCatalog, refreshCatalog, stockByPrice, type CatalogItem } from "@/lib/catalogClient";
import { currentChoice, storeCurrency } from "@/lib/currency";
import { fixedImage } from "@/lib/productImage";
import { BUY_AGAIN_STATE_KEY } from "@/components/store/BuyAgainButton";
import DeliverTo from "@/components/store/DeliverTo";
import PersonalizationList from "@/components/store/PersonalizationList";
import { MAX_NOTE_LENGTH, loadNote, noteFits, noteLength, saveNote } from "@/lib/note";
import { isNotAddedList, notAddedSentence } from "@/lib/buyAgain";
import { hasRateCard, lineShips } from "@/lib/delivery";
import { useCartDelivery } from "@/lib/useCartDelivery";
import { useDelivery } from "@/lib/useDelivery";
import { loadPromoCode } from "@/lib/promo";
import { useCartPromo } from "@/lib/useCartPromo";
import {
  clearMarketingConsent,
  loadMarketingConsent,
  marketingConsentText,
  saveMarketingConsent,
} from "@/lib/marketingConsent";
import { useCart } from "@/lib/useCart";
import { checkoutCurrency, restoreLinesIn } from "@/lib/cartCurrency";
import {
  cartInCurrency,
  clearCurrencyChange,
  lastCurrencyChange,
  useStoreCurrency,
} from "@/lib/useStoreCurrency";
import { cartRestoreLines, formatMoney } from "@/lib/shared/kliv-commerce.js";

export default function CartPage() {
  const navigate = useNavigate();
  const { lines, write } = useCart();
  // What "Buy again" could not add, handed over by the order page that opened this cart.
  const location = useLocation();
  const handedOver: unknown = (location.state as Record<string, unknown> | null)?.[BUY_AGAIN_STATE_KEY];
  const notAdded = isNotAddedList(handedOver) ? handedOver : [];

  // Set the document title for the cart page
  useDocumentTitle("Cart");

  const { delivery: deliverySettings, ready: deliveryReady, destination, chooseDestination } = useDelivery();

  const mixed = hasMixedCurrencies(lines);
  const estimated = subtotal(lines);
  const shipsAround = latestShipsAround(lines);
  const currency = cartCurrency(lines);
  const { currency: chosenCurrency } = useStoreCurrency();
  // What the last currency switch did to the cart, said once: leaving the cart forgets it. Kept from
  // the first render too, because a switch remounts this page and the old one's cleanup runs after
  // the new one has rendered.
  const [changeOnArrival] = useState(lastCurrencyChange);
  const currencyChange = changeOnArrival ?? lastCurrencyChange();
  useEffect(() => clearCurrencyChange, []);

  const asksDestination = hasRateCard(deliverySettings) && lines.some(lineShips);

  // Stock moves while the cart sits in a browser: on every visit, cut each line to what the
  // store has left now, and say which lines ran out, rather than let the checkout refuse them.
  const [soldOutNames, setSoldOutNames] = useState<string[]>([]);
  // A checkout reminder email links here with `?restore=price:qty,...`: read once, on arrival.
  const [restoring] = useState(() => cartRestoreLines(location.search));
  useEffect(() => {
    let active = true;
    // Never allowed to fail the page: without a fresh count the checkout still checks stock.
    // A reminder's link names the prices the buyer left, in the currency they shopped in then; on a
    // store that sells in several, each is moved to the same item in the visit's currency first,
    // and the stored cart is moved into that currency right before they are added: the cart refuses
    // a line in another currency than its own. Null when the stored cart couldn't be moved, so
    // nothing is added.
    const restoringIn = async (catalog: CatalogItem[]): Promise<RestoreLine[] | null> => {
      const currency = await storeCurrency();
      if (currency === null || restoring.length === 0) return restoring;
      const wanted = restoreLinesIn(restoring, await listCatalog(null), catalog, currency);
      // A page left, or a visit switched while the catalog loaded, moves nothing: the cart is the
      // current page's, in the current currency.
      if (!active || currentChoice()?.currency !== currency) return null;
      return (await cartInCurrency(currency)) ? wanted : null;
    };
    refreshCatalog()
      .then(async (catalog) => ({ catalog, wanted: await restoringIn(catalog) }))
      .then(({ catalog, wanted }) => {
        if (!active) return;
        const stored = loadCart();
        const restored = wanted === null ? stored : restoreCart(stored, wanted, catalog);
        const priced = refreshCartPrices(restored, catalog);
        const refreshed = refreshAvailability(priced, stockByPrice(catalog));
        if (refreshed.changed || priced !== stored) write(refreshed.cart);
        setSoldOutNames(refreshed.soldOut);
        // The cart now holds the link's lines; drop the query so a reload doesn't read it again.
        // A restore that couldn't run keeps it, for a reload to try again.
        if (restoring.length > 0 && wanted !== null) {
          navigate({ search: "" }, { replace: true, state: location.state });
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [write, restoring, navigate, location.state]);

  // The buyer's note to the store, sent with the checkout. Kept for the tab as it is typed.
  const [note, setNote] = useState(() => loadNote());
  const [noteOpen, setNoteOpen] = useState(() => note.length > 0);
  // Counted in code points, as the checkout counts it. The box has no native maxLength: that
  // counts UTF-16 units and would stop a buyer at 250 emoji. Too long a note holds the checkout.
  const noteTooLong = !noteFits(note);

  // The store's own opt-in. Unchecked unless the buyer checked it in this tab, beside these words.
  const consentText = marketingConsentText(brand.name);
  const [marketingOptIn, setMarketingOptIn] = useState(
    () => loadMarketingConsent(consentText) !== null,
  );

  function chooseMarketing(checked: boolean) {
    setMarketingOptIn(checked);
    if (checked) saveMarketingConsent(consentText);
    else clearMarketingConsent();
  }

  const [promoDraft, setPromoDraft] = useState(() => loadPromoCode() ?? "");
  const { promo, deliveryPromo, failure: promoFailure, checking: promoChecking, apply, remove, reject } = useCartPromo(lines, estimated, currency);

  // Priced by the server with the checkout's own code, after the applied promotion code.
  const delivery = useCartDelivery(
    lines,
    deliverySettings,
    destination,
    promo?.usable === true ? promo.code : null,
    checkoutCurrency(lines, chosenCurrency),
    deliveryPromo?.usable === true ? deliveryPromo.code : null,
    deliveryReady,
  );
  function codeApplied(code: string): boolean {
    return !delivery.codes?.some((result) => result.code.toUpperCase() === code.toUpperCase() && result.status !== "applied");
  }

  useEffect(() => {
    for (const result of delivery.codes ?? []) {
      if (result.status === "refused") reject(result.code, result.message ?? "This code doesn't apply to this cart.");
    }
  }, [delivery.codes, reject]);

  function applyPromo() {
    const code = promoDraft.trim();
    if (code.length === 0 || currency === null || estimated === null) return;
    apply(code);
  }

  function removePromo() {
    remove();
    setPromoDraft("");
  }

  const soldOutNotice = soldOutNames.length > 0 && (
    <p className="mb-6 text-[15px] text-muted-foreground" role="status">
      Sold out, so removed from your cart: {soldOutNames.join(", ")}.
    </p>
  );

  // After the buyer switched currency: the same items, now at the owner's prices in the new one.
  const currencyNotice = currencyChange !== null && currencyChange.currency === (currency ?? chosenCurrency) && (
    <div className="mb-6 text-[15px] text-muted-foreground" role="status">
      <p>Prices changed to {currencyChange.currency.toUpperCase()}.</p>
      {currencyChange.notSold.length > 0 && (
        <p className="mt-1">
          Not sold in {currencyChange.currency.toUpperCase()}, so removed from your cart:{" "}
          {currencyChange.notSold.join(", ")}.
        </p>
      )}
    </div>
  );

  const notAddedNotice = notAdded.length > 0 && (
    <div className="mb-6 text-[15px] text-muted-foreground" role="status">
      <p>Some items from your order could not be added to your cart:</p>
      <ul className="mt-1 list-disc pl-5">
        {notAdded.map((entry) => (
          <li key={`${entry.name}:${entry.reason}`}>{notAddedSentence(entry)}</li>
        ))}
      </ul>
    </div>
  );

  if (lines.length === 0) {
    return (
      <PageContainer width="wide">
        <PageHeader title="Cart" />
        {currencyNotice}
        {notAddedNotice}
        {soldOutNotice}
        <EmptyState
          action={
            <Button asChild>
              <Link to="/store">Return to store</Link>
            </Button>
          }
          icon={ShoppingBag}
          title="Your cart is empty"
        />
      </PageContainer>
    );
  }

  const cartDiscount = delivery.goodsDiscount ?? (
    promo?.usable === true && promo.estimatedDiscount !== null
      ? promo.estimatedDiscount
      : null);
  
  const itemsTotal =
    estimated !== null && cartDiscount !== null
      ? Math.max(0, estimated - cartDiscount)
      : estimated;

  const cartTotal =
    itemsTotal !== null && delivery.line !== null
      ? itemsTotal + delivery.line.amount
      : itemsTotal;

  return (
    <PageContainer width="wide">
      <PageHeader title="Cart" />
      {currencyNotice}
      {notAddedNotice}
      {soldOutNotice}

      {mixed && (
        <div className="mb-6">
          <ErrorState
            message="These items are priced in more than one currency and can't be bought together. Remove items until they all share one currency."
            title="These items cannot be checked out together"
          />
        </div>
      )}

      <div className="grid items-start gap-10 lg:grid-cols-[1fr_360px]">
        <ul
          className="divide-y divide-border border-y border-border"
          aria-label="Cart items"
        >
          {lines.map((item) => {
            const key = lineKey(item);
            const quantityLabel = `Quantity for ${item.product_name}${
              item.option_label ? `, ${item.option_label}` : ""
            }${(item.personalization ?? []).map((entry) => `, ${entry.value}`).join("")}`;
            return (
              <li
                className="grid grid-cols-[5rem_1fr] items-center gap-4 py-6 sm:grid-cols-[5rem_1fr_auto_auto] sm:gap-6"
                data-testid="cart-line"
                key={key}
              >
                <div className="size-20 overflow-hidden rounded-lg bg-paper">
                  {item.image_url ? (
                    <img
                      alt=""
                      className="h-full w-full object-cover"
                      loading="lazy"
                      src={fixedImage(item.image_url, 80)}
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-muted-foreground">
                      <ImageOff aria-hidden size={20} />
                    </span>
                  )}
                </div>

                {/* A column, not a block: Button renders inline-flex, so in normal flow "Remove"
                    shares a line box with the product name and only appears to be nudged by its
                    top margin. Stacking is what puts it on its own line. */}
                <div className="flex min-w-0 flex-col items-start">
                  <Link
                    className="rounded-sm text-sm font-medium text-foreground underline-offset-4 hover:underline active:text-primary/80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    to={productPath(item.product_id, item.product_uuid)}
                  >
                    {item.product_name}
                  </Link>
                  {item.option_label && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {item.option_label}
                    </p>
                  )}
                  <PersonalizationList values={item.personalization} />
                  <Button
                    className="mt-2 h-auto p-0 text-xs font-normal text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    onClick={() => write(removeLine(lines, key))}
                    type="button"
                    variant="link"
                  >
                    Remove
                  </Button>
                </div>

                <div
                  aria-label={quantityLabel}
                  className="col-start-2 inline-flex h-9 w-fit items-center rounded-md border border-input bg-background sm:col-start-auto"
                  role="group"
                >
                  <Button
                    aria-label={`Decrease ${quantityLabel.toLowerCase()}`}
                    className="h-8 w-8 rounded-r-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    disabled={item.quantity <= 1}
                    onClick={() =>
                      write(
                        setQuantity(
                          lines,
                          key,
                          Math.max(1, item.quantity - 1),
                        ),
                      )
                    }
                    size="icon"
                    type="button"
                    variant="ghost"
                  >
                    <Minus size={14} />
                  </Button>
                  <span className="min-w-8 text-center text-sm tabular-nums">
                    {item.quantity}
                  </span>
                  <Button
                    aria-label={`Increase ${quantityLabel.toLowerCase()}`}
                    className="h-8 w-8 rounded-l-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    disabled={item.quantity >= lineCap(lines, item)}
                    onClick={() =>
                      write(
                        setQuantity(
                          lines,
                          key,
                          Math.min(lineCap(lines, item), item.quantity + 1),
                        ),
                      )
                    }
                    size="icon"
                    type="button"
                    variant="ghost"
                  >
                    <Plus size={14} />
                  </Button>
                </div>

                <p className="col-start-2 text-right text-sm tabular-nums text-foreground sm:col-start-auto">
                  <StorePrice price={item} currency={item.currency} quantity={item.quantity} />
                </p>
              </li>
            );
          })}
        </ul>

        <aside className="h-fit rounded-lg border border-border bg-card p-6 shadow-xs lg:sticky lg:top-20">
          <h2 className="text-base font-semibold text-foreground">Summary</h2>

          {asksDestination && (
            <DeliverTo
              delivery={deliverySettings}
              destination={destination}
              onChoose={chooseDestination}
            />
          )}
          {/* The checkout's own refusal, worded for the buyer. A refusal from data this cart
              recorded earlier can be stale, so only a missing destination holds the button;
              the checkout decides the rest. */}
          {!mixed && delivery.refusal !== null && (
            <p className="mt-4 text-sm text-destructive" role="alert">
              {delivery.refusal}
            </p>
          )}

          {/* Measured on the delivered items alone, because that is what the checkout measures.
              A basket with nothing posted in it says nothing about delivery at all. */}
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


          {shipsAround !== null && (
            <p className="mt-4 text-sm text-foreground" data-testid="ships-together">
              {lines.length > 1
                ? `Ships together around ${shipsAroundLabel(shipsAround)}, when the pre-order is ready.`
                : `Pre-order · ships around ${shipsAroundLabel(shipsAround)}.`}
            </p>
          )}

          <div aria-label="Totals" role="group">
            {estimated !== null && currency !== null && (
              <dl aria-label="Subtotal" className="mt-6">
                <MoneyRow
                  amount={estimated}
                  currency={currency}
                  label="Subtotal"
                />
              </dl>
            )}

            <details className="mt-6">
              {/* Ink, not accent. The one accent action on this page is Checkout; a second
                  accent-colored control beside it is a second answer to "what do I do here". */}
              <summary className="cursor-pointer rounded-sm text-[15px] text-foreground underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
                Add promotion code
              </summary>
              <div className="mt-3">
                <Label
                  className="text-xs text-muted-foreground"
                  htmlFor="promo-code"
                >
                  Promotion code
                </Label>
                <div className="mt-2 flex items-center gap-2">
                  <Input
                    className="block w-full focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    disabled={mixed}
                    id="promo-code"
                    onChange={(event: ChangeEvent<HTMLInputElement>) =>
                      setPromoDraft(event.target.value)
                    }
                    value={promoDraft}
                  />
                  <Button
                    className="focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    disabled={
                      promoChecking || mixed || promoDraft.trim().length === 0
                    }
                    onClick={applyPromo}
                    type="button"
                    variant="outline"
                  >
                    {promoChecking ? "Checking…" : "Apply"}
                  </Button>
                </div>

                {promo?.usable === true && (
                  <p
                    className="mt-3 text-xs text-muted-foreground"
                    role="status"
                  >
                    {codeApplied(promo.code) ? `${promo.label} applied.` : promo.code}{" "}
                    <Button
                      className="h-auto p-0 text-xs focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                      onClick={removePromo}
                      type="button"
                      variant="link"
                    >
                      Remove
                    </Button>
                  </p>
                )}
                {deliveryPromo?.usable === true && (
                  <p className="mt-3 text-xs text-muted-foreground" role="status">
                    {codeApplied(deliveryPromo.code) ? `${deliveryPromo.label} applied.` : deliveryPromo.code}{" "}
                    <Button className="h-auto p-0 text-xs" onClick={() => remove("delivery")} type="button" variant="link">
                      Remove delivery code
                    </Button>
                  </p>
                )}
                {delivery.codes?.filter((result) => result.message).map((result) => (
                  <p key={result.code} className="mt-3 text-sm text-muted-foreground" role="status">{result.message}</p>
                ))}
                {promoFailure !== null && <p className="mt-3 text-sm text-destructive" role="alert">{promoFailure}</p>}

              </div>
            </details>

            <details
              className="mt-4"
              onToggle={(event) => setNoteOpen(event.currentTarget.open)}
              open={noteOpen}
            >
              <summary className="cursor-pointer rounded-sm text-[15px] text-foreground underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
                Add a note
              </summary>
              <div className="mt-3">
                <Label className="text-xs text-muted-foreground" htmlFor="order-note">
                  Note for the store
                </Label>
                <Textarea
                  aria-describedby="order-note-count"
                  aria-invalid={noteTooLong ? true : undefined}
                  className="mt-2 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  id="order-note"
                  onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
                    setNote(event.target.value);
                    saveNote(event.target.value);
                  }}
                  placeholder="A gift message, or anything the store should know"
                  rows={3}
                  value={note}
                />
                <p
                  className={`mt-1 text-right text-xs tabular-nums ${noteTooLong ? "text-destructive" : "text-muted-foreground"}`}
                  id="order-note-count"
                >
                  {noteLength(note)} / {MAX_NOTE_LENGTH}
                </p>
                {noteTooLong && (
                  <p className="mt-1 text-sm text-destructive" role="alert">
                    Your note can be at most {MAX_NOTE_LENGTH} characters. Shorten it to check out.
                  </p>
                )}
              </div>
            </details>

            {cartTotal !== null && currency !== null && (
              <dl aria-label="Total" className="mt-6 space-y-2">
                {cartDiscount !== null && cartDiscount > 0 && (
                  <MoneyRow
                    amount={cartDiscount}
                    currency={currency}
                    label={delivery.discountLabel ?? "Discount"}
                    negative
                  />
                )}
                {delivery.line !== null && (
                  <MoneyRow
                    amount={delivery.line.amount}
                    currency={currency}
                    label={delivery.line.label}
                  />
                )}
                <MoneyRow
                  amount={cartTotal}
                  currency={currency}
                  emphasis
                  label="Total"
                />
              </dl>
            )}

            {delivery.more > 0 && (
              <p className="mt-4 text-xs text-muted-foreground">
                More delivery options are offered on the payment page.
              </p>
            )}
            {cartDiscount !== null && cartDiscount > 0 && (
              <p className="mt-4 text-xs text-muted-foreground">
                Final total is confirmed at payment.
              </p>
            )}
          </div>

          {/* Optional and unchecked by default: the words beside the box are sent with the
              checkout as the record of what the buyer agreed to, so the label is the text. */}
          <div className="mt-6 flex items-start gap-3">
            <Checkbox
              aria-labelledby="marketing-consent-label"
              checked={marketingOptIn}
              className="mt-0.5"
              id="marketing-consent"
              onCheckedChange={(checked) => chooseMarketing(checked === true)}
            />
            <Label
              className="text-sm font-normal leading-snug text-muted-foreground"
              htmlFor="marketing-consent"
              id="marketing-consent-label"
            >
              {consentText}
            </Label>
          </div>

          <Button
            className="mt-6 h-11 w-full focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            disabled={mixed || !deliveryReady || delivery.needsDestination || noteTooLong || promoChecking}
            onClick={() => navigate("/checkout")}
            type="button"
          >
            Proceed to checkout
          </Button>
          <p className="mt-4 text-center">
            <Link
              className="rounded-sm text-sm text-primary underline-offset-4 hover:underline active:text-primary/80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              to="/store"
            >
              Continue shopping
            </Link>
          </p>
        </aside>
      </div>
    </PageContainer>
  );
}
