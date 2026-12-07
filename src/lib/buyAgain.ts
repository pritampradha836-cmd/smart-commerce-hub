// "Buy again": a past order's lines, put back in the cart at what the store sells them for NOW.
//
// An order records the price it was bought at. That price may since have been archived, repriced
// into a new one, or belong to a product the store no longer sells. So an order line is never
// added by its own price id on trust: it is looked up in the catalog the storefront reads, and
// only a price the catalog offers today goes into the cart. A line with no such price is named
// back to the buyer instead of being added. The checkout prices and stock-checks the cart again
// on the server, so nothing here is relied on for money; it only keeps the cart honest.
//
// No IO here: the caller reads the catalog fresh and hands it in.

import { addableQuantity, addLine, clampQuantity, type CartLine } from "@/lib/cart";
import { cartLineFor, sellablePrices, type ResolvedPrice } from "@/lib/catalog";
import type { CatalogItem } from "@/lib/catalogClient";

/** The parts of an order line "Buy again" reads. */
export type OrderLineLike = {
  description?: string;
  option_label?: string;
  price_id?: string;
  product_id?: string;
  quantity?: number;
};

export type NotAddedReason = "no_longer_sold" | "sold_out" | "other_currency" | "cart_full";

/** One order line that did not go into the cart, and why, for the cart to say so. */
export type NotAdded = { name: string; reason: NotAddedReason };

export type BuyAgainOutcome = {
  cart: CartLine[];
  /** How many order lines went into the cart. Zero means the cart is unchanged. */
  added: number;
  notAdded: NotAdded[];
};

/** What a buyer reads for an order line: the product and, when it was named, the option. */
export function orderLineName(line: OrderLineLike): string {
  const product = line.description?.trim() || "An item from this order";
  const option = line.option_label?.trim();
  return option ? `${product}, ${option}` : product;
}

/** The plain sentence the cart shows for a line it could not add. */
export function notAddedSentence({ name, reason }: NotAdded): string {
  switch (reason) {
    case "no_longer_sold":
      return `${name} is no longer sold.`;
    case "sold_out":
      return `${name} is sold out.`;
    case "other_currency":
      return `${name} is priced in a different currency than your cart.`;
    case "cart_full":
      return `${name} did not fit: your cart is full.`;
  }
}

/** True for a value router state carried back as a list of lines not added. */
export function isNotAddedList(value: unknown): value is NotAdded[] {
  if (!Array.isArray(value)) return false;
  return value.every(
    (entry: unknown) =>
      typeof entry === "object" &&
      entry !== null &&
      typeof (entry as NotAdded).name === "string" &&
      ["no_longer_sold", "sold_out", "other_currency", "cart_full"].includes(
        (entry as NotAdded).reason,
      ),
  );
}

type Offer = { item: CatalogItem; price: ResolvedPrice };

/** The catalog entry that sells `productId`, as the family itself or as one of its variants. */
function productSelling(catalog: CatalogItem[], productId: string): CatalogItem | null {
  for (const item of catalog) {
    if (item.product.id === productId) return item;
    if (sellablePrices(item.prices).some((price) => price.product_id === productId)) return item;
  }
  return null;
}

/**
 * The price the catalog offers now for the same thing the order line bought, or null.
 *
 * The line's own price, when the catalog still sells it. Otherwise the same thing's current
 * price:
 * - for a variant (a line whose product is one of a family's variants), the variant's only
 *   sellable price. The order records a variant's combination, "XL / Black", as its option, not
 *   a price name, so the variant itself is the option; when it has several prices, the one named
 *   like the recorded option.
 * - otherwise, the one sellable price whose name is the option the line records, or, for a line
 *   that recorded no option, the product's only sellable price.
 * Anything ambiguous (two prices with the same name, or several unnamed ones) is null: guessing
 * an option would put something in the cart the buyer did not choose.
 */
export function currentOffer(line: OrderLineLike, catalog: CatalogItem[]): Offer | null {
  if (line.price_id) {
    for (const item of catalog) {
      const price = sellablePrices(item.prices).find((candidate) => candidate.id === line.price_id);
      if (price !== undefined) return { item, price };
    }
  }
  if (!line.product_id) return null;
  const item = productSelling(catalog, line.product_id);
  if (item === null) return null;

  const sellable = sellablePrices(item.prices);
  const option = line.option_label?.trim();
  const named = (prices: ResolvedPrice[]) =>
    option ? prices.filter((price) => price.nickname?.trim() === option) : prices;
  if (item.product.id !== line.product_id) {
    // A variant's line names the variant; its prices are the ones that sell that variant's stock.
    const ofVariant = sellable.filter((price) => price.product_id === line.product_id);
    const matching = ofVariant.length === 1 ? ofVariant : named(ofVariant);
    return matching.length === 1 ? { item, price: matching[0] } : null;
  }
  const matching = named(sellable);
  return matching.length === 1 ? { item, price: matching[0] } : null;
}

/**
 * The cart with every order line the catalog still sells added at today's price, in order, and
 * the lines that could not be added named with the reason. Quantities are the order's, cut to the
 * stock left, the way adding from the product page cuts them.
 */
export function buyAgain(
  lines: OrderLineLike[],
  catalog: CatalogItem[],
  cart: CartLine[],
): BuyAgainOutcome {
  let next = cart;
  let added = 0;
  const notAdded: NotAdded[] = [];
  // Bounded by the order's own lines, every one of them: a line past what the cart holds is
  // reported as not fitting, never skipped.
  for (const line of lines) {
    const name = orderLineName(line);
    const offer = currentOffer(line, catalog);
    if (offer === null) {
      notAdded.push({ name, reason: "no_longer_sold" });
      continue;
    }
    const quantity = clampQuantity(line.quantity ?? 1);
    const candidate = cartLineFor(offer.item.product, offer.price, Math.max(1, quantity));
    if (addableQuantity(next, candidate) === 0) {
      notAdded.push({ name, reason: "sold_out" });
      continue;
    }
    const result = addLine(next, candidate);
    if (!result.ok) {
      notAdded.push({ name, reason: result.reason === "mixed_currency" ? "other_currency" : "cart_full" });
      continue;
    }
    next = result.cart;
    added += 1;
  }
  return { cart: added > 0 ? next : cart, added, notAdded };
}
