import type { CartLine } from "@/lib/cart";
import { sellablePrices } from "@/lib/catalog";
import type { CatalogItem } from "@/lib/catalogClient";
import { saleFields } from "@/lib/salePrice";

/** Refresh estimates from the catalog, preserving identity, quantity and personalization. */
export function refreshCartPrices(cart: CartLine[], catalog: CatalogItem[]): CartLine[] {
  const prices = new Map(catalog.flatMap((item) => sellablePrices(item.prices).map((price) =>
    [price.id, { price, product: item.product.id }] as const)));
  let changed = false;
  const refreshed = cart.map((line) => {
    const found = prices.get(line.price_id);
    if (found === undefined || found.product !== line.product_id || found.price.currency !== line.currency) return line;
    const next = { ...line, unit_amount: found.price.unit_amount };
    delete next.sale_amount;
    delete next.sale_ends_at;
    Object.assign(next, saleFields(found.price));
    if (next.unit_amount === line.unit_amount && next.sale_amount === line.sale_amount && next.sale_ends_at === line.sale_ends_at) return line;
    changed = true;
    return next;
  });
  return changed ? refreshed : cart;
}
