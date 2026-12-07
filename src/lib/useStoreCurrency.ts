// The visit's currency for components, and the one way to change it.
//
// Changing it moves the cart first (lib/cartCurrency) and only then flips the currency, so no page
// ever renders a cart in one currency beside a catalog in another. The storefront shell remounts
// its pages on the flip, which makes every page read the catalog again in the new currency.

import { useEffect, useSyncExternalStore } from "react";

import { loadCart } from "@/lib/cart";
import { otherCurrencies, remapCart } from "@/lib/cartCurrency";
import { listCatalog, type CatalogItem } from "@/lib/catalogClient";
import {
  currentChoice,
  setStoreCurrency,
  storeCurrencyChoice,
  subscribeCurrency,
} from "@/lib/currency";
import { writeCart } from "@/lib/useCart";

/** What the last currency change did to the cart, for the cart to say. */
export type CurrencyChange = { currency: string; notSold: string[] };

let lastChange: CurrencyChange | null = null;

/** The last change that moved the cart, or null. The cart shows it while its lines are in that currency. */
export function lastCurrencyChange(): CurrencyChange | null {
  return lastChange;
}

/** Forgets the last change, once the cart has said it. */
export function clearCurrencyChange(): void {
  lastChange = null;
}

/**
 * The current cart transition. Every move (the visit's first alignment and each switch) takes the
 * next number, and a move writes only while its number is still the current one, so an older move
 * whose catalogs arrive late can never overwrite a newer one.
 */
let transition = 0;

/** The transition of the buyer's switch while it runs, which a page's {@link cartInCurrency} never takes over. */
let switching: number | null = null;

/** Most catalog rounds one move reads: another tab may add a currency to the cart while one loads. */
const MAX_MOVE_ROUNDS = 3;

/**
 * Move the cart into `currency`. Reads the catalog in the new currency and in each currency the
 * cart is in (each read once and memoized), and writes the cart only when a line moved. Returns
 * false when a newer transition superseded this one, or the cart kept changing under it.
 */
async function moveCart(currency: string, token: number): Promise<boolean> {
  const catalogs = new Map<string, CatalogItem[]>();
  for (let round = 0; round < MAX_MOVE_ROUNDS; round++) {
    const before = otherCurrencies(loadCart(), currency);
    if (before.length === 0) return true;
    const needed = [currency, ...before].filter((code) => !catalogs.has(code));
    const read = await Promise.all(needed.map((code) => listCatalog(code)));
    if (token !== transition) return false;
    needed.forEach((code, index) => catalogs.set(code, read[index] ?? []));
    // The cart as it is now: it may have changed while the catalogs loaded. A currency it gained
    // meanwhile is read in the next round, never taken to mean its lines aren't sold.
    const cart = loadCart();
    const others = otherCurrencies(cart, currency);
    if (others.length === 0) return true;
    if (others.some((code) => !catalogs.has(code))) continue;
    const result = remapCart(cart, catalogs, catalogs.get(currency) ?? [], currency);
    if (result.changed) {
      lastChange = { currency, notSold: result.notSold };
      writeCart(result.cart);
    }
    return true;
  }
  return false;
}

/**
 * Switch the visit to `currency`: the cart moves, then every page re-reads in it. A code the store
 * doesn't offer is refused. A catalog that can't be read leaves both the cart and the currency as
 * they were, so the buyer is never left with a cart in a currency the page no longer shows.
 */
export async function switchCurrency(currency: string): Promise<boolean> {
  const choice = await storeCurrencyChoice();
  if (!choice.currencies.offered.includes(currency)) return false;
  const token = ++transition;
  switching = token;
  try {
    if (!(await moveCart(currency, token))) return false;
    if (token !== transition) return false;
    return setStoreCurrency(currency);
  } finally {
    if (switching === token) switching = null;
  }
}

/**
 * The visit's currency (null while unknown, and on a store that offers fewer than two) and the
 * currencies the buyer may pick from. `switches` counts the buyer's changes this visit.
 */
export function useStoreCurrency(): {
  currency: string | null;
  offered: string[];
  ready: boolean;
  switches: number;
} {
  const choice = useSyncExternalStore(subscribeCurrency, currentChoice, currentChoice);
  useEffect(() => {
    // Reads the config once per visit; the subscription above re-renders with the answer.
    void storeCurrencyChoice();
  }, []);
  return {
    currency: choice?.currency ?? null,
    offered: choice?.currencies.offered ?? [],
    ready: choice !== null,
    switches: choice?.switches ?? 0,
  };
}

/**
 * Brings a stored cart into the visit's currency once it is known, for a buyer who comes back
 * through a link in another one. The storefront shell calls it, once per page.
 */
export function useCartInStoreCurrency(currency: string | null): void {
  useEffect(() => (currency === null ? undefined : alignCart(currency)), [currency]);
}

/** The move into a currency that is still running, for a second caller to wait on rather than race. */
let running: { currency: string; token: number; done: Promise<boolean> } | null = null;

/**
 * The current transition's move into `currency`: the running one when it is still current and in
 * that currency, else a new one. Settles true once the stored cart holds no line in another currency.
 */
function moveAsCurrent(currency: string): { token: number; done: Promise<boolean> } {
  if (running !== null && running.token === transition && running.currency === currency) return running;
  const token = ++transition;
  const done = moveCart(currency, token).catch(() => false);
  const move = { currency, token, done };
  running = move;
  void done.then(() => {
    if (running === move) running = null;
  });
  return move;
}

/**
 * Start moving the cart into `currency` as the current transition. Returns the cancel: after it, or
 * once a newer transition starts, this move writes nothing.
 */
export function alignCart(currency: string): () => void {
  const { token } = moveAsCurrent(currency);
  return () => {
    if (transition === token) transition++;
  };
}

/**
 * The stored cart moved into `currency`, joining the visit's alignment when one is running, so a
 * page that adds lines in `currency` (a reminder's restore) adds them to a cart already in it.
 * False when the buyer's switch is running (the pages remount in its currency once it lands), when
 * a newer transition took over, or when the catalog couldn't be read: the cart may then still hold
 * another currency's lines.
 */
export function cartInCurrency(currency: string): Promise<boolean> {
  if (switching !== null && switching === transition) return Promise.resolve(false);
  return moveAsCurrent(currency).done;
}
