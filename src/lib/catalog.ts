// Pure helpers over the shapes the commerce catalog returns.
//
// These take deliberately LOOSE structural types rather than the SDK DTOs. Everything
// the catalog hands back is optional-heavy (`images?`, `kliv?.gallery?`, `unit_amount`
// nullable), and a helper that demands the exact DTO forces every call site to narrow
// first. Loose in, narrow out: each function returns something the UI can render.
//
// No IO here, so every branch is unit-testable with no mocks and no network.

import type { CartLine } from "@/lib/cart";
import { saleFields, saleUnitAmount } from "@/lib/salePrice";

export const MAX_GALLERY_IMAGES = 8;

export type CatalogImage = {
  url?: string;
  name?: string;
  display_order?: number;
  /** The photographer to credit for THIS photograph — see lib/photoCredits. */
  photo_credit?: string | null;
};

export type CatalogProductLike = {
  id?: string;
  name?: string;
  description?: string | null;
  description_markdown?: string | null;
  images?: string[];
  marketing_features?: string[];
  unit_label?: string | null;
  kliv?: {
    uuid?: string | null;
    gallery?: CatalogImage[];
    metadata?: Record<string, string>;
    search_relevance?: number;
    /** Whether the server resolved this product as delivered rather than unlocked. */
    ships?: boolean;
    /** Grams per unit, as the owner set it; the variant's family's weight when it has none. */
    weight_grams?: number | null;
    /** Present while the product (or a product in a bundle) sells before it is in stock. */
    preorder?: { ships_on: string } | null;
    /** Present for a bundle: what one contains. Buying it takes its products' stock. */
    bundle?: { components: Array<{ product: string; name: string; quantity: number }> } | null;
    /** What the buyer types for this product at checkout; read through lib/personalization. */
    personalization_fields?: unknown;
  };
};

/** The ISO date a pre-order ships around, or null for a product in stock. */
export function preorderShipsOn(product: CatalogProductLike): string | null {
  const shipsOn = product.kliv?.preorder?.ships_on;
  return typeof shipsOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(shipsOn) ? shipsOn : null;
}

/** "Mar 3" (and the year when it isn't this year's), for a pre-order's ships-around date. */
export function shipsAroundLabel(isoDate: string, today: Date = new Date()): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", timeZone: "UTC" };
  if (year !== today.getUTCFullYear()) options.year = "numeric";
  return date.toLocaleDateString("en-US", options);
}

/** The latest ships-around date among cart lines, or null when nothing in the cart is a pre-order. */
export function latestShipsAround(lines: Array<{ ships_around?: string }>): string | null {
  let latest: string | null = null;
  for (const line of lines) {
    if (line.ships_around && (latest === null || line.ships_around > latest)) latest = line.ships_around;
  }
  return latest;
}

/**
 * The route to a product's detail page. Prefers the Kliv uuid (`kliv.uuid`) so a URL a
 * shopper reads and shares does not name the payment provider or an object the merchant
 * never created; falls back to the provider id for a product that has no uuid yet. The
 * product page accepts both forms, so a link already out in the wild keeps working. The
 * one place this choice is made — every product link routes through it.
 */
export function productPath(id: string, uuid?: string | null): string {
  return `/store/product/${uuid ?? id}`;
}

export type CatalogPriceLike = {
  id?: string;
  active?: boolean;
  currency?: string;
  unit_amount?: number | null;
  sale_amount?: number | null;
  sale_ends_at?: number | null;
  nickname?: string | null;
  recurring?: { interval?: string } | null;
  /** The product this price sells: for a variant's price, the variant, which owns the stock. */
  product_id?: string;
  kliv?: { available_quantity?: number | null };
};

export type ResolvedPrice = {
  id: string;
  currency: string;
  unit_amount: number;
  sale_amount?: number | null;
  sale_ends_at?: number | null;
  nickname: string | null;
  /** Units a shopper can buy now; null when the store sets no limit. Zero is sold out. */
  available: number | null;
  /** The product whose stock `available` counts; prices with the same one share it. */
  product_id: string | null;
};

/**
 * The product's images, gallery first (in `display_order`, then declaration order),
 * then any plain `images[]` URLs not already present. Capped at MAX_GALLERY_IMAGES so
 * a pathological product cannot make the detail page unbounded.
 */
export function productImages(product: CatalogProductLike): string[] {
  const gallery = (product.kliv?.gallery ?? [])
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => {
      const ao = a.entry.display_order;
      const bo = b.entry.display_order;
      if (typeof ao === "number" && typeof bo === "number" && ao !== bo) return ao - bo;
      if (typeof ao === "number" && typeof bo !== "number") return -1;
      if (typeof ao !== "number" && typeof bo === "number") return 1;
      return a.index - b.index;
    })
    .map(({ entry }) => entry.url);

  const urls: string[] = [];
  const seen = new Set<string>();
  for (const url of [...gallery, ...(product.images ?? [])]) {
    if (typeof url !== "string" || url.length === 0) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    urls.push(url);
    if (urls.length >= MAX_GALLERY_IMAGES) break;
  }
  return urls;
}

export function primaryImage(product: CatalogProductLike): string | null {
  const images = productImages(product);
  return images.length > 0 ? images[0] : null;
}

/**
 * The prices this storefront can actually sell: active, one-time (no `recurring`),
 * with a resolved id, currency and fixed unit amount.
 *
 * A recurring price is dropped rather than rendered, because `mode: 'payment'` cannot
 * check it out — showing it would offer the shopper a button that always fails. A
 * subscription catalog belongs in the `saas_subscription` spine.
 */
export function sellablePrices(prices: CatalogPriceLike[] | undefined, now: number = new Date().getTime()): ResolvedPrice[] {
  const resolved: ResolvedPrice[] = [];
  for (const price of prices ?? []) {
    if (price.active === false) continue;
    if (price.recurring != null) continue;
    if (typeof price.id !== "string" || price.id.length === 0) continue;
    if (typeof price.currency !== "string" || price.currency.length === 0) continue;
    if (typeof price.unit_amount !== "number" || !Number.isFinite(price.unit_amount)) continue;
    resolved.push({
      id: price.id,
      currency: price.currency,
      unit_amount: price.unit_amount,
      ...saleFields({ ...price, unit_amount: price.unit_amount }, now),
      nickname: price.nickname ?? null,
      available: price.kliv?.available_quantity ?? null,
      product_id: typeof price.product_id === "string" && price.product_id.length > 0 ? price.product_id : null,
    });
  }
  return resolved;
}

/** True when the product has something to sell and none of it is left. */
export function soldOut(prices: CatalogPriceLike[] | undefined): boolean {
  const sellable = sellablePrices(prices);
  return sellable.length > 0 && sellable.every((price) => price.available === 0);
}

/**
 * The options a product page offers, cheapest first.
 *
 * The catalog returns prices in whatever order it stored them, which put the three-pack above
 * the single pair on the seeded socks: the card advertised "From $24.00" and the product page
 * then opened on $63.00 preselected. Ordering here is what makes the card's lead price and the
 * page's first option the same price by construction rather than by coincidence. Ties keep
 * catalog order, so a merchant's own ordering still decides between two prices that cost the
 * same.
 */
export function optionPrices(prices: CatalogPriceLike[] | undefined, now: number = new Date().getTime()): ResolvedPrice[] {
  return sellablePrices(prices, now)
    .map((price, index) => ({ price, index }))
    .sort((a, b) => saleUnitAmount(a.price, now) - saleUnitAmount(b.price, now) || a.index - b.index)
    .map(({ price }) => price);
}

/**
 * The price a product card leads with: the cheapest sellable one.
 *
 * Defined as the first option so that "the price we advertise" and "the option we preselect"
 * cannot drift apart — they are the same sentence read twice.
 */
export function leadPrice(prices: CatalogPriceLike[] | undefined, now: number = new Date().getTime()): ResolvedPrice | null {
  const options = optionPrices(prices, now);
  return options.length > 0 ? options[0] : null;
}

export type SortKey = "featured" | "price_asc" | "price_desc" | "name";

export type SortableItem = {
  display_order?: number;
  product?: CatalogProductLike;
  prices?: CatalogPriceLike[];
};

/**
 * Sort a collection's items for display. `featured` keeps the merchant's own
 * `display_order`. Items with no sellable price sort last under the price keys —
 * they have no price to compare, and pretending they cost 0 would put them first.
 */
export function sortItems<T extends SortableItem>(items: T[], key: SortKey, now: number = new Date().getTime()): T[] {
  const decorated = items.map((item, index) => ({
    item,
    index,
    lead: leadPrice(item.prices, now),
    name: item.product?.name ?? "",
    order: item.display_order,
  }));

  decorated.sort((a, b) => {
    if (key === "name") {
      const byName = a.name.localeCompare(b.name);
      if (byName !== 0) return byName;
      return a.index - b.index;
    }
    if (key === "price_asc" || key === "price_desc") {
      if (a.lead === null && b.lead === null) return a.index - b.index;
      if (a.lead === null) return 1;
      if (b.lead === null) return -1;
      const diff = key === "price_asc"
        ? saleUnitAmount(a.lead, now) - saleUnitAmount(b.lead, now)
        : saleUnitAmount(b.lead, now) - saleUnitAmount(a.lead, now);
      if (diff !== 0) return diff;
      return a.index - b.index;
    }
    const ao = typeof a.order === "number" ? a.order : Number.MAX_SAFE_INTEGER;
    const bo = typeof b.order === "number" ? b.order : Number.MAX_SAFE_INTEGER;
    if (ao !== bo) return ao - bo;
    return a.index - b.index;
  });

  return decorated.map(({ item }) => item);
}

/**
 * The cart line for `quantity` of one sellable price of a product, priced at what the catalog
 * offers now. The one place a cart line is built from the catalog, so the product page and "Buy
 * again" record the same facts: the option's name only when the price is named (see CartLine),
 * the stock snapshot only when the store sets a limit, and the server's own `ships` answer.
 */
export function cartLineFor(
  product: CatalogProductLike & { id: string; name: string },
  price: ResolvedPrice,
  quantity: number,
): CartLine {
  const line: CartLine = {
    price_id: price.id,
    product_id: product.id,
    product_name: product.name,
    unit_amount: price.unit_amount,
    ...saleFields(price),
    currency: price.currency,
    quantity,
  };
  if (price.available !== null) {
    line.max_quantity = price.available;
    line.stock_product_id = price.product_id ?? product.id;
  }
  if (price.nickname) line.option_label = price.nickname;
  const image = primaryImage(product);
  if (image !== null) line.image_url = image;
  if (product.kliv?.uuid) line.product_uuid = product.kliv.uuid;
  // The server's own answer to "is this posted", so the cart and the checkout draw their
  // delivery line from the fact the checkout bills postage on. Never re-derived from a SKU or a
  // photograph: a second opinion drifts into a charge the buyer did not expect, or a promise of
  // free delivery the store breaks.
  if (product.kliv?.ships === true) line.ships = true;
  const shipsOn = preorderShipsOn(product);
  if (shipsOn !== null) line.ships_around = shipsOn;
  return line;
}
