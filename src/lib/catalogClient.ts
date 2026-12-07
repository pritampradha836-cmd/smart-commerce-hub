// The storefront's read path into the commerce catalog.
//
// `catalog.list` is the canonical enumeration: it returns every published product with its
// sellable prices, whether or not the merchant uses collections. Product search returns products
// without prices, so search results are joined to that canonical listing before they are rendered.
//
// A COLLECTION IS A FILTER ON THAT SAME CALL, not a different endpoint: the response shape is
// identical either way, so one card renderer serves both. What a collection adds is the
// merchant's own shelf order — `display_order` inside a collection is the position the merchant
// dragged the product to, while the unfiltered listing carries the product's own position, set
// independently of any shelf. That is why a collection row asks for its collection rather than
// filtering the full listing client-side: filtering would silently substitute one order for the
// other.
//
// EVERY READ IS IN THE VISIT'S CURRENCY (lib/currency). On a store that sells in two or more, each
// product carries only its prices in the chosen one, so a card never shows a dollar and a euro price
// as two options. The memo is kept per currency: switching back is free, and a list read in one
// currency can never be served as another's.
//
// A collection a shopper names that does not resolve is an ERROR, not an empty list. The server
// answers `not_found` on purpose, so a mistyped name is visible instead of looking like an empty
// shop, and the pages here surface it rather than swallowing it.

import { commerce } from "@/lib/shared/kliv-commerce.js";

import type { PriceStock } from "@/lib/cart";
import { sellablePrices, type CatalogPriceLike, type CatalogProductLike } from "@/lib/catalog";
import { storeCurrency } from "@/lib/currency";

/** One page of collections is all the storefront asks for. See `listCollections`. */
const MAX_COLLECTIONS = 50;

export type CatalogItem = {
  display_order?: number;
  product: CatalogProductLike & { id: string; name: string };
  prices: CatalogPriceLike[];
};

export type StoreCollection = {
  /** The lookup key the catalog is filtered by. Namespaced by the installer, never hardcoded. */
  name: string;
  /** What a shopper reads. A seeded collection's `title` arrives here as `description`. */
  label: string;
  totalItems: number;
};

/** The canonical listing per currency; the key `""` is the listing with no currency chosen. */
const catalogCache = new Map<string, Promise<CatalogItem[]>>();
let collectionsCache: Promise<StoreCollection[]> | null = null;

function toCatalogItem(entry: {
  display_order?: number;
  product?: unknown;
  prices?: unknown;
}): CatalogItem | null {
  const product = entry.product as
    | (CatalogProductLike & { id?: string; name?: string })
    | undefined;
  if (
    !product ||
    typeof product.id !== "string" ||
    typeof product.name !== "string"
  )
    return null;
  return {
    display_order: entry.display_order,
    product: product as CatalogItem["product"],
    prices: Array.isArray(entry.prices)
      ? (entry.prices as CatalogPriceLike[])
      : [],
  };
}

/** `currency` for a catalog read: absent when none is chosen, so the request is what it always was. */
function inCurrency(currency: string | null): { currency?: string } {
  return currency === null ? {} : { currency };
}

/**
 * The currency a read is made in: the one the caller names (null for none), else the visit's. The
 * cart's remap names both currencies explicitly; every page read takes the visit's.
 */
async function readCurrency(currency: string | null | undefined): Promise<string | null> {
  return currency === undefined ? storeCurrency() : currency;
}

async function loadCatalog(currency: string | null): Promise<CatalogItem[]> {
  const items: CatalogItem[] = [];
  const seenCursors = new Set<string>();
  let startingAfter: string | undefined;

  while (true) {
    const page = await commerce.catalog.list({
      type: "one_time",
      limit: 100,
      ...inCurrency(currency),
      ...(startingAfter ? { starting_after: startingAfter } : {}),
    });
    for (const entry of page.data ?? []) {
      const item = toCatalogItem(entry);
      if (item !== null) items.push(item);
    }

    const next = page.has_more === true ? page.next_cursor : null;
    if (typeof next !== "string" || next.length === 0 || seenCursors.has(next))
      break;
    seenCursors.add(next);
    startingAfter = next;
  }

  return items;
}

/** Drops the catalog and collection caches. Call between tests, or after a catalog edit. */
export function resetCatalogCache(): void {
  catalogCache.clear();
  collectionsCache = null;
}

/**
 * The label a shopper reads for a collection.
 *
 * `name` is a lookup key the installer namespaces — `storefront_onetime.wear` — and no shopper
 * should ever see it. A seeded collection's `title` is stored as the collection's `description`,
 * so that is the label; the key is the fallback for a merchant-made collection with no title,
 * because a nav entry with no words is worse than an ugly one.
 */
export function collectionLabel(entry: {
  name: string;
  description?: string | null;
}): string {
  const described = entry.description ?? "";
  return described.length > 0 ? described : entry.name;
}

/**
 * The merchant's published collections, in the order the API returns them.
 *
 * ONE request, memoized. Nothing here pages: the shop's front page is allowed exactly one
 * collections call, and a merchant with more shelves than one page holds sees the remainder in
 * the browse nav rather than on the splash. Raising the limit is the change to make if that ever
 * stops being true — adding a pagination loop is not.
 */
export function listCollections(): Promise<StoreCollection[]> {
  if (collectionsCache !== null) return collectionsCache;
  collectionsCache = commerce.collections
    .list({ limit: MAX_COLLECTIONS })
    .then((page) => {
      const found: StoreCollection[] = [];
      for (const entry of page.data ?? []) {
        if (typeof entry.name !== "string" || entry.name.length === 0) continue;
        found.push({
          name: entry.name,
          label: collectionLabel(entry),
          totalItems:
            typeof entry.total_items === "number" ? entry.total_items : 0,
        });
      }
      return found;
    })
    .catch((reason: unknown) => {
      collectionsCache = null;
      throw reason;
    });
  return collectionsCache;
}

/**
 * One shelf, in the merchant's own order, capped at `limit`.
 *
 * Not memoized and not paged: a caller wants either a short strip for a splash row or one
 * browse page, and both are a single request. A collection that does not resolve rejects, which
 * is the contract — see the header.
 */
export async function listCollectionItems(
  collection: string,
  limit: number,
): Promise<CatalogItem[]> {
  const currency = await readCurrency(undefined);
  const page = await commerce.catalog.list({
    collection,
    type: "one_time",
    limit,
    ...inCurrency(currency),
  });
  const items: CatalogItem[] = [];
  for (const entry of page.data ?? []) {
    const item = toCatalogItem(entry);
    if (item !== null) items.push(item);
  }
  return items;
}

/**
 * The canonical listing read again now, replacing the memo. For the pages that act on stock (the
 * product page and the cart): stock moves while a shopper browses, and the memo would keep a
 * sold-out item buyable, or a restocked one sold out, until a full page load.
 */
export async function refreshCatalog(currency?: string | null): Promise<CatalogItem[]> {
  const chosen = await readCurrency(currency);
  catalogCache.delete(chosen ?? "");
  return listCatalog(chosen);
}

/** What the catalog says now about each sellable price's stock, keyed by price id. */
export function stockByPrice(catalog: CatalogItem[]): Map<string, PriceStock> {
  const stock = new Map<string, PriceStock>();
  for (const item of catalog) {
    for (const price of sellablePrices(item.prices)) {
      stock.set(price.id, { available: price.available, product_id: price.product_id });
    }
  }
  return stock;
}

/**
 * Every published one-time product and its sellable prices, in `currency` (null: each price in its
 * own), or in the visit's currency when none is named.
 */
export async function listCatalog(currency?: string | null): Promise<CatalogItem[]> {
  const chosen = await readCurrency(currency);
  const key = chosen ?? "";
  const cached = catalogCache.get(key);
  if (cached !== undefined) return cached;
  const loading: Promise<CatalogItem[]> = loadCatalog(chosen).catch((reason: unknown) => {
    // Only this read's own entry: a refresh may already have replaced it.
    if (catalogCache.get(key) === loading) catalogCache.delete(key);
    throw reason;
  });
  catalogCache.set(key, loading);
  return loading;
}

/** Semantic search, with each hit's prices resolved from the canonical catalog. */
export async function searchCatalog(
  query: string,
  opts?: { limit?: number; startingAfter?: string },
): Promise<{ items: CatalogItem[]; nextCursor: string | null }> {
  const [page, catalog] = await Promise.all([
    commerce.products.search({
      q: query,
      limit: opts?.limit ?? 24,
      starting_after: opts?.startingAfter,
    }),
    listCatalog(),
  ]);
  const catalogIndex = new Map(catalog.map((item) => [item.product.id, item]));

  const items: CatalogItem[] = [];
  for (const product of page.data ?? []) {
    if (typeof product.id !== "string" || typeof product.name !== "string")
      continue;
    const listed = catalogIndex.get(product.id);
    if (listed === undefined) continue;
    items.push({
      display_order: listed.display_order,
      product: product as CatalogItem["product"],
      prices: listed.prices,
    });
  }

  return { items, nextCursor: page.next_cursor ?? null };
}

/**
 * One published product plus the prices the one-time storefront can sell.
 *
 * `id` is whatever `productPath` put in the URL — the Kliv uuid for a product that has one,
 * the provider id otherwise — so this resolves on both. The canonical listing is the answer
 * for either form and carries the whole product, which is why it is consulted first rather
 * than alongside a retrieve: a shelved product needs no second request at all.
 *
 * The retrieve is the fallback for an id the listing does not hold — a variant id handed out
 * by search, which the server resolves to its family.
 *
 * Reads the listing fresh (see `refreshCatalog`): this page offers the buy button, so it must not
 * sell from a stock count read earlier in the visit.
 */
export async function getProductWithPrices(
  id: string,
): Promise<CatalogItem | null> {
  const catalog = await refreshCatalog();
  const listed = catalog.find(
    (item) => item.product.id === id || item.product.kliv?.uuid === id,
  );
  if (listed !== undefined) return listed;

  const product = await commerce.products.get(id);
  if (typeof product.id !== "string" || typeof product.name !== "string")
    return null;
  const family = catalog.find((item) => item.product.id === product.id);
  return {
    product: product as CatalogItem["product"],
    prices: family?.prices ?? [],
  };
}
