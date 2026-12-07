// Moving a cart into another currency when the buyer switches.
//
// Kliv never converts: each line becomes the owner's own price for THE SAME THING in the new
// currency. The same thing is the same product (the cart line's product), the same variant (the
// price's own `product_id`) and the same option (the price's name). A price with amounts in several
// currencies keeps its id, so it is found as itself. Nothing here ever picks a different product or
// option: a line with no exact counterpart, or with two candidates, leaves the cart and is named,
// because guessing would put something in the cart the buyer didn't choose.

import { MAX_CART_LINES, lineKey, type CartLine } from "@/lib/cart";
import { sellablePrices, type ResolvedPrice } from "@/lib/catalog";
import type { CatalogItem } from "@/lib/catalogClient";
import { saleFields } from "@/lib/salePrice";
import type { RestoreLine } from "@/lib/cartRestore";

export type RemappedCart = {
  cart: CartLine[];
  /** Names of the lines the new currency has no price for, taken out of the cart. */
  notSold: string[];
  /** Whether any line changed, so the caller writes only when there is something to write. */
  changed: boolean;
};

function itemOf(catalog: CatalogItem[], productId: string): CatalogItem | undefined {
  return catalog.find((item) => item.product.id === productId);
}

/** The option a price sells: its variant and its name. */
function sameOption(a: ResolvedPrice, b: ResolvedPrice): boolean {
  return a.product_id === b.product_id && (a.nickname ?? null) === (b.nickname ?? null);
}

/**
 * The price in `currency` that sells what `line` sells, or null when there is not exactly one.
 *
 * @param from the catalog read in the line's own currency, which says what option its price is.
 * @param to   the catalog read in `currency`.
 */
export function counterpart(
  line: CartLine,
  from: CatalogItem[],
  to: CatalogItem[],
  currency: string,
): ResolvedPrice | null {
  const target = itemOf(to, line.product_id);
  if (target === undefined) return null;
  const candidates = sellablePrices(target.prices).filter((price) => price.currency === currency);
  const itself = candidates.find((price) => price.id === line.price_id);
  if (itself !== undefined) return itself;

  const source = itemOf(from, line.product_id);
  if (source === undefined) return null;
  // Only the line's own currency: a catalog read with no currency chosen holds every currency's prices.
  const own = sellablePrices(source.prices).filter((price) => price.currency === line.currency);
  const bought = own.find((price) => price.id === line.price_id);
  if (bought === undefined) return null;
  // Two prices of one option (two unnamed amounts, say) can't say which one the buyer meant.
  if (own.filter((price) => sameOption(price, bought)).length !== 1) return null;
  const matches = candidates.filter((price) => sameOption(price, bought));
  return matches.length === 1 ? matches[0] : null;
}

/** The line at `price`: same product, option, quantity and personalization, today's stock snapshot. */
function movedLine(line: CartLine, price: ResolvedPrice): CartLine {
  const next: CartLine = { ...line, price_id: price.id, unit_amount: price.unit_amount, currency: price.currency };
  delete next.sale_amount;
  delete next.sale_ends_at;
  Object.assign(next, saleFields(price));
  delete next.max_quantity;
  delete next.stock_product_id;
  if (price.available !== null) {
    next.max_quantity = price.available;
    next.stock_product_id = price.product_id ?? line.product_id;
  }
  return next;
}

/**
 * The cart in `currency`. Lines already in it are kept as they are. Every other line is moved to
 * its {@link counterpart}, or taken out and named in `notSold`.
 *
 * @param from the catalog in each currency the cart's lines are in, keyed by that currency.
 */
export function remapCart(
  cart: CartLine[],
  from: ReadonlyMap<string, CatalogItem[]>,
  to: CatalogItem[],
  currency: string,
): RemappedCart {
  const bound = Math.min(cart.length, MAX_CART_LINES);
  const next: CartLine[] = [];
  const notSold: string[] = [];
  const keys = new Set<string>();
  let changed = cart.length !== bound;
  for (let i = 0; i < bound; i++) {
    const line = cart[i];
    let moved: CartLine | null = line;
    if (line.currency !== currency) {
      const price = counterpart(line, from.get(line.currency) ?? [], to, currency);
      moved = price === null ? null : movedLine(line, price);
      changed = true;
    }
    // Two lines that land on one price and personalization would be one line of the sum, which is
    // not what either line was; the second is named instead.
    if (moved === null || keys.has(lineKey(moved))) {
      notSold.push(line.product_name);
      continue;
    }
    keys.add(lineKey(moved));
    next.push(moved);
  }
  return { cart: next, notSold, changed };
}

/** The distinct currencies of the cart's lines other than `currency`, at most one per line. */
export function otherCurrencies(cart: CartLine[], currency: string): string[] {
  const found: string[] = [];
  const bound = Math.min(cart.length, MAX_CART_LINES);
  for (let i = 0; i < bound; i++) {
    const code = cart[i].currency;
    if (code !== currency && !found.includes(code)) found.push(code);
  }
  return found;
}

/**
 * The `currency` the delivery quote and the checkout send: the cart's own, on a store where the
 * buyer chooses one (`chosen` non-null); nothing otherwise, so a single-currency store's requests
 * are what they always were. The cart's rather than the chosen one, so the checkout charges what
 * the cart shows even in the moment before a switched cart has been written.
 */
export function checkoutCurrency(cart: CartLine[], chosen: string | null): string | undefined {
  if (chosen === null || cart.length === 0) return undefined;
  const first = cart[0].currency;
  return cart.every((line) => line.currency === first) ? first : undefined;
}

/**
 * A checkout reminder's lines, as the same products' prices in `currency`. The link names the
 * prices the buyer left, in whatever currency they shopped in then; each is found in `source` (the
 * catalog read with no currency chosen, which holds every price) and moved to its counterpart. A
 * price with no counterpart in `currency` is left out, as the restore leaves out anything it can't
 * sell.
 */
export function restoreLinesIn(
  wanted: RestoreLine[],
  source: CatalogItem[],
  target: CatalogItem[],
  currency: string,
): RestoreLine[] {
  const out: RestoreLine[] = [];
  const bound = Math.min(wanted.length, MAX_CART_LINES);
  for (let i = 0; i < bound; i++) {
    const want = wanted[i];
    const found = findPrice(source, want.price_id);
    if (found === null) continue;
    if (found.price.currency === currency) {
      out.push(want);
      continue;
    }
    const probe: CartLine = {
      price_id: found.price.id,
      product_id: found.item.product.id,
      product_name: found.item.product.name,
      unit_amount: found.price.unit_amount,
      currency: found.price.currency,
      quantity: 1,
    };
    const moved = counterpart(probe, source, target, currency);
    if (moved !== null) out.push({ ...want, price_id: moved.id });
  }
  return out;
}

function findPrice(catalog: CatalogItem[], priceId: string): { item: CatalogItem; price: ResolvedPrice } | null {
  for (const item of catalog) {
    const price = sellablePrices(item.prices).find((candidate) => candidate.id === priceId);
    if (price !== undefined) return { item, price };
  }
  return null;
}
