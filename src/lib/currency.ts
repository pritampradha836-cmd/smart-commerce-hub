// The currency this visitor shops in.
//
// Kliv never converts money. The store's config lists the currencies every product on sale, and
// delivery, has the owner's own price in (`currencies.offered`). With two or more, the storefront
// shows only one of them at a time: the catalog is read in it, the cart holds it, and the delivery
// quote and the checkout are told it. With fewer, nothing is chosen (`null`) and every price shows
// in its own currency, exactly as a single-currency store always has.
//
// The choice, in order: `?currency=` in the URL (a shared link or a product feed's), the buyer's
// own earlier pick, the currency of the region in the browser's language tags (`de-DE` -> eur),
// and the store's primary currency. A code the store doesn't offer is skipped at every step, so a
// hand-edited URL or a stale remembered pick can never select one.

import { commerce } from "@/lib/shared/kliv-commerce.js";

export const CURRENCY_STORAGE_KEY = "storefront.currency";

/** At most this many language tags are read; a browser lists a handful. */
const MAX_LANGUAGE_TAGS = 10;

/**
 * Each region's everyday currency, for the regions whose stores most often sell in a second
 * currency. A region missing here falls through to the store's primary currency, which the buyer
 * can change in the header.
 */
const REGION_CURRENCY: Record<string, string> = {
  US: "usd", PR: "usd", EC: "usd", SV: "usd", PA: "usd",
  CA: "cad", MX: "mxn", BR: "brl", AR: "ars", CL: "clp", CO: "cop", PE: "pen",
  GB: "gbp", IE: "eur", DE: "eur", AT: "eur", FR: "eur", BE: "eur", NL: "eur", LU: "eur",
  IT: "eur", ES: "eur", PT: "eur", FI: "eur", GR: "eur", SK: "eur", SI: "eur", EE: "eur",
  LV: "eur", LT: "eur", MT: "eur", CY: "eur", HR: "eur", MC: "eur", SM: "eur", VA: "eur",
  AD: "eur", ME: "eur", XK: "eur",
  SE: "sek", NO: "nok", DK: "dkk", IS: "isk", CH: "chf", LI: "chf", PL: "pln", CZ: "czk",
  HU: "huf", RO: "ron", BG: "bgn", TR: "try", UA: "uah", IL: "ils", AE: "aed", SA: "sar",
  ZA: "zar", NG: "ngn", KE: "kes", EG: "egp", MA: "mad",
  JP: "jpy", CN: "cny", HK: "hkd", TW: "twd", KR: "krw", SG: "sgd", MY: "myr", TH: "thb",
  ID: "idr", PH: "php", VN: "vnd", IN: "inr", PK: "pkr", BD: "bdt",
  AU: "aud", NZ: "nzd",
};

/** The store's currencies as the config states them, lowercase; `offered` is primary first. */
export type StoreCurrencies = { offered: string[]; primary: string | null };

export type CurrencyInputs = {
  currencies: StoreCurrencies;
  /** The `currency` search parameter, as typed. */
  fromUrl: string | null;
  /** The buyer's earlier pick, as stored. */
  remembered: string | null;
  /** The browser's language tags, most preferred first (`navigator.languages`). */
  languages: readonly string[];
};

function normalized(code: string | null | undefined): string | null {
  if (typeof code !== "string") return null;
  const lower = code.trim().toLowerCase();
  return /^[a-z]{3}$/.test(lower) ? lower : null;
}

/**
 * The uppercase region of the first language tag that names one (`en-GB` -> GB), or null. A tag
 * without a region (`ja`) says nothing about where the buyer is, so it is passed over.
 */
export function localeRegion(languages: readonly string[]): string | null {
  const bound = Math.min(languages.length, MAX_LANGUAGE_TAGS);
  for (let i = 0; i < bound; i++) {
    const tag = languages[i];
    if (typeof tag !== "string") continue;
    // The region is a 2-letter or 3-digit subtag after the language (and an optional script).
    const match = /^[a-z]{2,3}(?:-[a-z]{4})?-([a-z]{2}|\d{3})(?:-|$)/i.exec(tag.trim());
    if (match !== null) return match[1].toUpperCase();
  }
  return null;
}

/** The everyday currency of a region, or null when this storefront doesn't know it. */
export function regionCurrency(region: string | null): string | null {
  if (region === null) return null;
  return REGION_CURRENCY[region.toUpperCase()] ?? null;
}

/**
 * The currency to shop in, or null when the store offers fewer than two (prices then show in
 * their own currencies). Always one of `offered` otherwise.
 */
export function chooseCurrency(inputs: CurrencyInputs): string | null {
  const offered = inputs.currencies.offered;
  if (offered.length < 2) return null;
  const candidates = [
    normalized(inputs.fromUrl),
    normalized(inputs.remembered),
    regionCurrency(localeRegion(inputs.languages)),
    normalized(inputs.currencies.primary),
  ];
  for (const candidate of candidates) {
    if (candidate !== null && offered.includes(candidate)) return candidate;
  }
  return offered[0];
}

/** The store's currencies from a config, or none when the config doesn't state them. */
export function storeCurrenciesOf(config: unknown): StoreCurrencies {
  const block = (config as { currencies?: { offered?: unknown; primary?: unknown } } | null)?.currencies;
  const offered: string[] = [];
  if (Array.isArray(block?.offered)) {
    for (const code of block.offered) {
      const lower = normalized(typeof code === "string" ? code : null);
      if (lower !== null && !offered.includes(lower)) offered.push(lower);
    }
  }
  return { offered, primary: normalized(typeof block?.primary === "string" ? block.primary : null) };
}

export function loadRememberedCurrency(): string | null {
  try {
    return normalized(localStorage.getItem(CURRENCY_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function rememberCurrency(currency: string): void {
  try {
    localStorage.setItem(CURRENCY_STORAGE_KEY, currency);
  } catch {
    // Private mode or blocked storage: the pick lasts for this page session only.
  }
}

// ---- The visit's choice, shared by every page ----

/** `switches` counts the buyer's own changes this visit, for the pages to remount on one. */
export type Choice = { currency: string | null; currencies: StoreCurrencies; switches: number };

type Listener = () => void;
const listeners = new Set<Listener>();
let resolved: Choice | null = null;
let resolving: Promise<Choice> | null = null;

function browserInputs(currencies: StoreCurrencies): CurrencyInputs {
  let fromUrl: string | null = null;
  try {
    fromUrl = new URLSearchParams(window.location.search).get("currency");
  } catch {
    fromUrl = null;
  }
  const languages = typeof navigator !== "undefined" && Array.isArray(navigator.languages)
    ? navigator.languages
    : typeof navigator !== "undefined" && typeof navigator.language === "string"
      ? [navigator.language]
      : [];
  return { currencies, fromUrl, remembered: loadRememberedCurrency(), languages };
}

/**
 * The visit's choice, read once from the store's config. A config that can't be read chooses
 * nothing, which shows every price in its own currency: the storefront as it was before
 * currencies, never a page that can't load.
 */
export function storeCurrencyChoice(): Promise<Choice> {
  if (resolved !== null) return Promise.resolve(resolved);
  if (resolving !== null) return resolving;
  resolving = Promise.resolve()
    .then(() => commerce.config())
    .then((config) => storeCurrenciesOf(config))
    .catch((): StoreCurrencies => ({ offered: [], primary: null }))
    .then((currencies) => {
      resolved = { currency: chooseCurrency(browserInputs(currencies)), currencies, switches: 0 };
      resolving = null;
      notify();
      return resolved;
    });
  return resolving;
}

/** The currency the catalog, quote and checkout are read in; null shows each price in its own. */
export async function storeCurrency(): Promise<string | null> {
  return (await storeCurrencyChoice()).currency;
}

/** The choice as far as it is known now, without waiting; null until the config has been read. */
export function currentChoice(): Choice | null {
  return resolved;
}

/** Make `currency` the visit's currency and remember it. Refuses a code the store doesn't offer. */
export function setStoreCurrency(currency: string): boolean {
  if (resolved === null || !resolved.currencies.offered.includes(currency)) return false;
  if (resolved.currency === currency) return true;
  resolved = { ...resolved, currency, switches: resolved.switches + 1 };
  rememberCurrency(currency);
  notify();
  return true;
}

export function subscribeCurrency(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  for (const listener of listeners) listener();
}

/** Forgets the visit's choice. For tests. */
export function resetCurrencyChoice(): void {
  resolved = null;
  resolving = null;
}
