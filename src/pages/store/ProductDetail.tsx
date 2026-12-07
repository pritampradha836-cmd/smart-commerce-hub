import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { ImageOff, Minus, Plus } from "lucide-react";

import ErrorState from "@/components/feedback/ErrorState";
import LoadingState from "@/components/feedback/LoadingState";
import PageContainer from "@/components/layout/PageContainer";
import BackInStockForm from "@/components/store/BackInStockForm";
import PhotoCredits from "@/components/store/PhotoCredits";
import { AspectRatio } from "@/components/ui/aspect-ratio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import {
  adoptCurrentStock,
  addableQuantity,
  addLine,
  clampQuantity,
  loadCart,
} from "@/lib/cart";
import { cartLineFor, optionPrices, preorderShipsOn, productImages, shipsAroundLabel } from "@/lib/catalog";
import {
  fixedImage,
  HERO_SIZES,
  HERO_WIDTHS,
  imageAt,
  imageSrcSet,
} from "@/lib/productImage";
import {
  getProductWithPrices,
  listCatalog,
  stockByPrice,
  type CatalogItem,
} from "@/lib/catalogClient";
import { Markdown } from "@/lib/markdown";
import {
  checkPersonalization,
  keyedRecord,
  overLimitMessage,
  ownText,
  personalizationFields,
  withoutKey,
  withText,
} from "@/lib/personalization";
import { useCart } from "@/lib/useCart";
import { commerce } from "@/lib/shared/kliv-commerce.js";
import StorePrice from "@/components/store/StorePrice";
import { hasSale, saleEndLabel } from "@/lib/salePrice";
import { useSaleTime } from "@/lib/useSaleTime";

// A page session is this document's lifetime, including client navigation away and back.
// Product IDs only: no visitor identity, cookie or browser storage.
const viewedProducts = new Set<string>();

export default function ProductDetail() {
  const { id } = useParams();
  const { lines, write } = useCart();

  const [item, setItem] = useState<CatalogItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPriceId, setSelectedPriceId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [imageIndex, setImageIndex] = useState(0);
  const [added, setAdded] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  // Keyed by field key, so null-prototype records: see lib/personalization.
  const [typed, setTyped] = useState<Record<string, string>>(keyedRecord);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>(keyedRecord);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setItem(null);
    setImageIndex(0);
    setAdded(false);
    setTyped(keyedRecord());
    setFieldErrors(keyedRecord());

    if (!id) {
      setError("No product was requested.");
      setLoading(false);
      return;
    }

    getProductWithPrices(id)
      .then((found) => {
        if (!active) return;
        setItem(found);
        // The cheapest option, which is also what the store card advertised as "From ...".
        // Preselecting anything else contradicts the card the shopper just clicked.
        const lead = optionPrices(found?.prices)[0];
        setSelectedPriceId(lead ? lead.id : null);
        // The listing was just read fresh, so the memo holds the current counts. Bring the cart's
        // own snapshots up to them before this page works out how many more it can offer.
        void listCatalog()
          .then((catalog) => {
            if (!active) return;
            const adopted = adoptCurrentStock(loadCart(), stockByPrice(catalog));
            if (adopted !== null) write(adopted);
          })
          .catch(() => undefined);
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Unable to load this product",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, write]);

  useEffect(() => {
    if (loading || error !== null || item === null || viewedProducts.has(item.product.id)) return;
    viewedProducts.add(item.product.id);
    commerce.trackProductView(item.product.id);
  }, [item, loading, error]);

  // Set the document title to the product name when loaded
  useDocumentTitle(item?.product.name);

  const now = useSaleTime(item?.prices ?? []);
  const prices = useMemo(() => optionPrices(item?.prices, now), [item, now]);
  const images = useMemo(
    () => (item ? productImages(item.product) : []),
    [item],
  );
  const fields = useMemo(
    () => (item ? personalizationFields(item.product) : []),
    [item],
  );
  const selected =
    prices.find((price) => price.id === selectedPriceId) ?? prices[0] ?? null;
  // The chosen option's stock, as the cart records it: several options can sell from one stock.
  const stock =
    selected === null || selected.available === null
      ? { price_id: selected?.id ?? "", max_quantity: undefined, stock_product_id: undefined }
      : {
          price_id: selected.id,
          max_quantity: selected.available,
          stock_product_id: selected.product_id ?? item?.product.id,
        };
  // What the shopper can still add: what the store has left, less what the cart already holds of
  // that stock. The checkout refuses more than this.
  const cap = addableQuantity(lines, stock);
  const selectedSoldOut = selected?.available === 0;
  const allInCart = !selectedSoldOut && cap === 0;

  // Switching options, or the cart filling, can lower the cap below the number on the stepper.
  // Bring the number down with it, so the page never shows a quantity it would not add.
  useEffect(() => {
    setQuantity((value) => Math.max(1, clampQuantity(value, Math.max(1, cap))));
  }, [cap]);

  function handleAdd() {
    if (!item || selected === null || cap === 0) return;

    // Checked the way the checkout checks it, so a missing engraving is said here, by its input.
    const personalization = checkPersonalization(fields, typed);
    if (!personalization.ok) {
      setFieldErrors(personalization.errors);
      setAdded(false);
      return;
    }
    setFieldErrors(keyedRecord());

    // Priced, named and stock-capped the way every cart line built from the catalog is; the
    // server's own `ships` answer rides along so the cart and the checkout bill the same postage.
    const line = cartLineFor(item.product, selected, clampQuantity(quantity, cap));
    if (personalization.values.length > 0) line.personalization = personalization.values;

    const result = addLine(lines, line);
    if (!result.ok) {
      setAddError(
        result.reason === "mixed_currency"
          ? "This item is priced in a different currency than your cart. Remove the other items first."
          : "Your cart is full. Remove an item before adding another.",
      );
      return;
    }

    write(result.cart);
    commerce.trackAddToCart(item.product.id);
    setAddError(null);
    setAdded(true);
    // The next one starts blank, so a second item never carries the first one's engraving.
    setTyped(keyedRecord());
  }

  if (loading) {
    return (
      <PageContainer width="wide">
        <LoadingState label="Loading this product" />
      </PageContainer>
    );
  }

  if (error) {
    return (
      <PageContainer width="wide">
        <ErrorState message={error} title="This product could not be loaded" />
      </PageContainer>
    );
  }

  if (!item) {
    return (
      <PageContainer width="wide">
        <h1 className="text-[22px] font-semibold leading-[1.25] text-foreground">
          Product not found
        </h1>
        <p className="mt-3 text-[15px] leading-[1.6] text-muted-foreground">
          It may have been removed from the store, or the link is out of date.
        </p>
        <Button asChild className="mt-5" variant="outline">
          <Link to="/store">Back to store</Link>
        </Button>
      </PageContainer>
    );
  }

  const features = item.product.marketing_features ?? [];
  const shipsOn = preorderShipsOn(item.product);
  const bundleContents = item.product.kliv?.bundle?.components ?? [];

  return (
    <PageContainer width="wide">
      <div className="grid gap-10 lg:grid-cols-2">
        <section aria-label="Product images">
          {/* Flush to the edge and cropped, not letterboxed inside a padded well: a product
              must not change shape between the tile that was clicked and the page that opens.
              `bg-paper` stays behind it for a product with no photograph. */}
          <div className="overflow-hidden rounded-lg bg-paper">
            <AspectRatio ratio={1}>
              {images.length > 0 ? (
                <img
                  alt={item.product.name}
                  className="h-full w-full object-cover"
                  sizes={HERO_SIZES}
                  src={imageAt(
                    images[Math.min(imageIndex, images.length - 1)],
                    800,
                  )}
                  srcSet={
                    imageSrcSet(
                      images[Math.min(imageIndex, images.length - 1)],
                      HERO_WIDTHS,
                    ) ?? undefined
                  }
                />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-muted-foreground">
                  <ImageOff aria-hidden size={20} />
                </span>
              )}
            </AspectRatio>
          </div>

          {images.length > 1 && (
            <div className="mt-4 flex flex-wrap gap-3">
              {images.map((url, index) => (
                <button
                  aria-label={`Show image ${index + 1} of ${images.length}`}
                  aria-pressed={index === imageIndex}
                  className={
                    index === imageIndex
                      ? "h-16 w-16 overflow-hidden rounded-lg bg-paper ring-2 ring-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                      : "h-16 w-16 overflow-hidden rounded-lg bg-paper hover:ring-2 hover:ring-primary/40 active:ring-primary/60 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  }
                  key={url}
                  onClick={() => setImageIndex(index)}
                  type="button"
                >
                  {/* A chip has ONE size, so it takes a single 2x URL rather than a srcset:
                      a set exists to let the browser choose, and here there is nothing to
                      choose between. */}
                  <img
                    alt=""
                    className="h-full w-full object-cover"
                    loading="lazy"
                    src={fixedImage(url, 64)}
                  />
                </button>
              ))}
            </div>
          )}
        </section>

        <section>
          <nav
            aria-label="Breadcrumb"
            className="text-[12px] font-medium uppercase tracking-[0.08em] text-muted-foreground"
          >
            <Link
              className="rounded-sm underline-offset-4 hover:underline active:text-primary/80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              to="/store"
            >
              Store
            </Link>{" "}
            / {item.product.name}
          </nav>

          <h1 className="mt-4 text-[34px] font-semibold leading-[1.1] tracking-[-0.025em] text-foreground">
            {item.product.name}
          </h1>

          {selected && (
            <p className="mt-3 text-[22px] leading-[1.3] tabular-nums text-foreground">
              <StorePrice price={selected} currency={selected.currency} now={now} />
              {item.product.unit_label && (
                <span className="text-[15px] text-muted-foreground">
                  {" "}
                  / {item.product.unit_label}
                </span>
              )}
            </p>
          )}

          {selected && hasSale(selected, now) && selected.sale_ends_at != null && (
            <p className="mt-2 text-sm text-muted-foreground">
              Sale ends <time dateTime={new Date(selected.sale_ends_at * 1000).toISOString()}>{saleEndLabel(selected.sale_ends_at)}</time>
            </p>
          )}

          {shipsOn !== null && (
            <p className="mt-3 text-[15px] font-medium text-foreground" data-testid="preorder-note">
              Pre-order · ships around {shipsAroundLabel(shipsOn)}
            </p>
          )}

          {item.product.description && (
            <p className="mt-4 max-w-prose text-[15px] leading-[1.6] text-muted-foreground">
              {item.product.description}
            </p>
          )}

          {bundleContents.length > 0 && (
            <section aria-label="In this set" className="mt-6">
              <h2 className="text-[12px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                In this set
              </h2>
              <ul className="mt-2 space-y-1 text-[15px] text-foreground">
                {bundleContents.map((component) => (
                  <li key={component.product}>
                    {component.quantity} × {component.name}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {prices.length > 1 && (
            <fieldset className="mt-6">
              <legend className="text-[12px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                Options
              </legend>
              {/* Native radios on purpose. The bundled RadioGroup is a Radix roving-focus
                  widget whose items are buttons, so a wrapping <label> stops naming them —
                  and the option picker is the one control on this page a two-price product
                  depends on. Correct HTML beats a component here. */}
              <div className="mt-2 space-y-2">
                {prices.map((price) => (
                  <label
                    className={`flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-[15px] hover:bg-secondary active:bg-secondary/80 ${
                      selected?.id === price.id
                        ? "border-primary bg-secondary font-medium"
                        : "border-input"
                    }`}
                    key={price.id}
                  >
                    <input
                      checked={selected?.id === price.id}
                      name="price"
                      onChange={() => setSelectedPriceId(price.id)}
                      type="radio"
                      value={price.id}
                      className="focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    />
                    <span className="tabular-nums text-foreground">
                      {price.nickname ?? <StorePrice price={price} currency={price.currency} now={now} />}
                    </span>
                    {price.nickname && (
                      <span className="ml-auto tabular-nums text-muted-foreground">
                        <StorePrice price={price} currency={price.currency} now={now} />
                      </span>
                    )}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {prices.length === 0 && (
            <p className="mt-6 rounded-lg border border-border bg-card p-6 text-[15px] leading-[1.6] text-muted-foreground shadow-xs">
              This product is not currently for sale.
            </p>
          )}

          {prices.length > 0 && fields.length > 0 && (
            <fieldset className="mt-6 space-y-4">
              <legend className="text-[12px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                Personalize
              </legend>
              {fields.map((field) => {
                const inputId = `personalization-${field.key}`;
                const text = ownText(typed, field.key) ?? "";
                // Limits are code points, as the checkout counts them. No native maxLength: it
                // counts UTF-16 units and would stop a buyer typing an answer that fits.
                const fieldError =
                  overLimitMessage(field, text) ?? ownText(fieldErrors, field.key);
                return (
                  <div key={field.key}>
                    <Label className="block text-[15px]" htmlFor={inputId}>
                      {field.label}
                      {field.required ? (
                        <span aria-hidden className="text-destructive">
                          {" "}*
                        </span>
                      ) : (
                        <span className="text-muted-foreground"> (optional)</span>
                      )}
                    </Label>
                    <Input
                      aria-describedby={fieldError ? `${inputId}-error` : undefined}
                      aria-invalid={fieldError ? true : undefined}
                      className="mt-2 block w-full max-w-md focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                      id={inputId}
                      onChange={(event: ChangeEvent<HTMLInputElement>) => {
                        const value = event.target.value;
                        setTyped((current) => withText(current, field.key, value));
                        // What Add to cart said about this field no longer describes it.
                        setFieldErrors((current) => withoutKey(current, field.key));
                        setAdded(false);
                      }}
                      required={field.required}
                      value={text}
                    />
                    {fieldError && (
                      <p
                        className="mt-1 text-sm text-destructive"
                        id={`${inputId}-error`}
                        role="alert"
                      >
                        {fieldError}
                      </p>
                    )}
                  </div>
                );
              })}
            </fieldset>
          )}

          {/* The buy row is items-END, not items-baseline. The quantity block is a label stacked
              over a stepper, so its first baseline is the word "Quantity" — a baseline row
              therefore aligned "Add to cart" with the LABEL and left the button floating 40px
              above the control it sits beside (measured: button 356→400, stepper 396→440).
              Aligning the bottoms puts the two on the one line a shopper reads them as. */}
          {prices.length > 0 && (
            <div className="mt-6 flex flex-wrap items-end gap-4">
              <div>
                <Label
                  className="block text-[12px] font-medium uppercase tracking-[0.08em] text-muted-foreground"
                  id="quantity-label"
                >
                  Quantity
                </Label>
                {/* The stepper's own children are two icon buttons and a number. An icon has no
                    text baseline, so a baseline row here aligned nothing in particular; the
                    controls belong centred in the 44px well. */}
                <div
                  aria-labelledby="quantity-label"
                  className="mt-2 flex h-11 w-fit items-center rounded-md border border-input bg-background"
                  role="group"
                >
                  <Button
                    aria-label="Decrease quantity"
                    className="h-10 w-10 rounded-r-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    disabled={quantity <= 1}
                    onClick={() =>
                      setQuantity((value) => clampQuantity(value - 1))
                    }
                    size="icon"
                    type="button"
                    variant="ghost"
                  >
                    <Minus size={16} />
                  </Button>
                  <span
                    className="min-w-10 text-center text-[15px] tabular-nums"
                    id="quantity"
                  >
                    {quantity}
                  </span>
                  <Button
                    aria-label="Increase quantity"
                    className="h-10 w-10 rounded-l-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    disabled={quantity >= cap}
                    onClick={() =>
                      setQuantity((value) => clampQuantity(value + 1, cap))
                    }
                    size="icon"
                    type="button"
                    variant="ghost"
                  >
                    <Plus size={16} />
                  </Button>
                </div>
              </div>
              <Button
                className="h-11 min-w-[220px] focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                disabled={cap === 0}
                onClick={handleAdd}
                type="button"
              >
                {selectedSoldOut ? "Sold out" : allInCart ? "All left are in your cart" : "Add to cart"}
              </Button>
              {added && (
                <span className="text-[15px] text-muted-foreground" role="status">
                  Added ·{" "}
                  <Link
                    className="font-medium text-primary underline underline-offset-4 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    to="/cart"
                  >
                    View cart
                  </Link>
                </span>
              )}
            </div>
          )}

          {/* Only a product whose stock the store counts reports 0 left, which is exactly what the
              signup endpoint accepts. Keyed by the option, so switching options clears the form. */}
          {selectedSoldOut && selected !== null && (
            <BackInStockForm
              key={selected.id}
              productId={selected.product_id ?? item.product.id}
            />
          )}

          {addError && (
            <p className="mt-4 text-[15px] text-destructive" role="alert">
              {addError}
            </p>
          )}

          {features.length > 0 && (
            <section aria-labelledby="features-heading" className="mt-10">
              <h2
                className="text-[22px] font-semibold leading-[1.25] tracking-[-0.01em] text-foreground"
                id="features-heading"
              >
                What you get
              </h2>
              <ul className="mt-3 list-disc space-y-1 pl-5 text-[15px] leading-[1.6] text-muted-foreground">
                {features.map((feature) => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>
            </section>
          )}
        </section>
      </div>

      {item.product.description_markdown && (
        <section aria-labelledby="details-heading" className="mt-12 max-w-3xl">
          <h2
            className="text-[22px] font-semibold leading-[1.25] tracking-[-0.01em] text-foreground"
            id="details-heading"
          >
            Details
          </h2>
          <div className="mt-4">
            <Markdown source={item.product.description_markdown} />
          </div>
        </section>
      )}

      {/* This page shows every one of the product's photographs, and each one may be by a
          different photographer, so the credit line is built from the whole gallery rather
          than from the cover alone. */}
      <PhotoCredits products={[item.product]} />
    </PageContainer>
  );
}
