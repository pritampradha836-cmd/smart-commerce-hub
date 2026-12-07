// Refilling the cart from a checkout reminder email. The email links to
// `/cart?restore=price:qty,...` with the regular prices of what the shopper left; the SDK's
// `cartRestoreLines` reads that link. Everything is priced and stock-checked from today's catalog:
// the link says only what was in the cart, never what it costs now.

import { addLine, MAX_CART_LINES, type CartLine } from "@/lib/cart";
import { cartLineFor, sellablePrices, type ResolvedPrice } from "@/lib/catalog";
import type { CatalogItem } from "@/lib/catalogClient";
import { personalizationFields } from "@/lib/personalization";

export type RestoreLine = { price_id: string; quantity?: number };

/**
 * The cart with the reminder's lines added the way the product page adds them: at today's price,
 * capped by today's stock. A price the store no longer sells, one with nothing left, one in another
 * currency than the cart, or one past a full cart is left out quietly, because the shopper can see
 * the cart and there is nothing for them to fix. So is a product that asks for personalization: the
 * link carries no engraving or gift tag, so the shopper adds it again from its product page rather
 * than meet a line the checkout refuses, or one bought without what they typed. A price already in
 * the cart is left as the shopper has it, so following the link twice never doubles a line.
 */
export function restoreCart(cart: CartLine[], wanted: RestoreLine[], catalog: CatalogItem[]): CartLine[] {
  const offers = new Map<string, { item: CatalogItem; price: ResolvedPrice }>();
  for (const item of catalog) {
    for (const price of sellablePrices(item.prices)) offers.set(price.id, { item, price });
  }
  let next = cart;
  // Bounded by the link's own lines (the SDK reads at most an order's worth); a full cart ends it early.
  for (let i = 0; i < wanted.length && next.length < MAX_CART_LINES; i++) {
    const line = wanted[i];
    const offer = offers.get(line.price_id);
    if (offer === undefined || offer.price.available === 0) continue;
    if (personalizationFields(offer.item.product).length > 0) continue;
    if (next.some((item) => item.price_id === line.price_id)) continue;
    const result = addLine(next, cartLineFor(offer.item.product, offer.price, line.quantity ?? 1));
    if (result.ok) next = result.cart;
  }
  return next;
}
