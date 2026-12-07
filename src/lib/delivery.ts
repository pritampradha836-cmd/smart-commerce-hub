/**
 * What this store charges to deliver an order, and where the buyer wants it — the merchant's own
 * settings, not a guess.
 *
 * PRICES, NOT A CHARGE. What a given cart owes is decided server-side when the checkout session
 * is created, from the same settings. Everything here exists to DRAW a delivery line before the
 * buyer reaches the payment page, from `commerce.delivery.quote`, which asks the server and so
 * prices the cart by the checkout's own code, promotion code included. A page that edits these
 * numbers changes what it draws, not what the buyer is charged.
 *
 * COUNTRY FIRST. A store with a rate card prices delivery by country, and the hosted payment page
 * can't reprice after the buyer types an address. So the cart asks where the order goes, and the
 * checkout is created for that one country (or for pickup): the payment page then accepts only
 * that country and offers its methods, cheapest first.
 */

import {
  commerce,
  type CheckoutDelivery,
  type CommerceDelivery,
  type DeliveryOption,
  type DeliveryQuote,
} from "@/lib/shared/kliv-commerce.js";

import type { CartLine } from "@/lib/cart";

/** A store that charges nothing to deliver. The answer whenever the settings cannot be read. */
export const NO_DELIVERY: CommerceDelivery = { enabled: false, pickup_available: false };

/** The destination value that means "the buyer collects it". */
export const PICKUP = "pickup";

export const DESTINATION_STORAGE_KEY = "storefront.deliver_to";

/**
 * Where the payment page collects a delivery address on a store WITHOUT a rate card, which has
 * one flat price and no list of countries of its own. A store with a rate card never reads this:
 * it delivers where its card says (`delivery.countries`), and the cart asks which.
 */
export const FLAT_RATE_SHIP_TO: [string, ...string[]] = [
  "US", "CA", "GB", "IE", "AU", "NZ", "DE", "FR", "NL", "SE", "JP",
];

/**
 * This store's delivery settings. Any failure answers {@link NO_DELIVERY}: a missing delivery line
 * is a number the buyer sees added on the payment page, where a spurious one is a charge the store
 * appears to make and then does not.
 */
export async function readDelivery(): Promise<CommerceDelivery> {
  try {
    return (await commerce.config()).delivery ?? NO_DELIVERY;
  } catch {
    return NO_DELIVERY;
  }
}

/** True when the store prices by country, so the buyer must say where the order goes. */
export function hasRateCard(delivery: CommerceDelivery): boolean {
  return delivery.enabled && delivery.countries !== undefined;
}

/**
 * Whether a cart line is delivered rather than unlocked, read from `kliv.ships`, which the server
 * resolved — the SAME answer the checkout bills postage on.
 */
export function lineShips(line: CartLine): boolean {
  return line.ships === true;
}

/** The destinations a buyer may pick: the card's countries, then pickup when it is offered. */
export function destinationChoices(delivery: CommerceDelivery): string[] {
  if (!hasRateCard(delivery)) return [];
  const choices = [...(delivery.countries ?? [])];
  if (delivery.pickup_available) choices.push(PICKUP);
  return choices;
}

/** The region of the buyer's preferred language ("de-AT" is AT, "de" is DE), or null. */
export function localeRegion(languages: readonly string[]): string | null {
  for (const tag of languages.slice(0, 10)) {
    try {
      const region = new Intl.Locale(tag).maximize().region;
      if (region) return region.toUpperCase();
    } catch {
      // Not a language tag; try the next.
    }
  }
  return null;
}

/**
 * Where to deliver before the buyer says: what they chose earlier in this visit, else their saved
 * address's country, else their browser's region. Only a country the store delivers to; null
 * when none of them is, so the buyer is asked rather than shown another country's price.
 */
export function defaultDestination(
  delivery: CommerceDelivery,
  candidates: ReadonlyArray<string | null>,
): string | null {
  const choices = destinationChoices(delivery);
  for (const candidate of candidates) {
    if (candidate !== null && choices.includes(candidate)) return candidate;
  }
  return null;
}

export function loadDestination(): string | null {
  try {
    return sessionStorage.getItem(DESTINATION_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveDestination(destination: string): void {
  try {
    sessionStorage.setItem(DESTINATION_STORAGE_KEY, destination);
  } catch {
    // Private mode: the cart asks again on the next page.
  }
}

/** A country's name in the reader's language ("Germany"), or its code when the browser has none. */
export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(undefined, { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** What the cart and checkout draw for delivery. */
export type CartDelivery = {
  /** The option the payment page preselects (the cheapest), or null for no delivery line. */
  line: DeliveryOption | null;
  goodsDiscount?: number;
  discountLabel?: string;
  codes?: NonNullable<DeliveryQuote["codes"]>;
  quoteState?: "pending" | "ready" | "failed";
  quoteError?: string;
  /** How many more options the payment page offers beside `line`. */
  more: number;
  /** Why checkout will refuse delivery for this cart, in the buyer's words, or null. */
  refusal: string | null;
  /** True when the buyer must pick where the order goes before checkout. */
  needsDestination: boolean;
  /** Delivered-items spend still needed for `line` to become free, or null. */
  shortfall: number | null;
  /** True when `line` is free because the cart reached its threshold. */
  free: boolean;
};

export const NO_LINE: CartDelivery = {
  line: null, more: 0, refusal: null, needsDestination: false, shortfall: null, free: false,
};

/** What a rate-card store's cart shows before the buyer says where the order goes. */
export const ASK_DESTINATION: CartDelivery = {
  ...NO_LINE, refusal: "Choose where to deliver this order.", needsDestination: true,
};

/** Whether this cart needs delivery options: delivery is on and something in it ships. */
export function quotesDelivery(lines: CartLine[], delivery: CommerceDelivery): boolean {
  return delivery.enabled && lines.some(lineShips);
}

/**
 * What the cart draws for the server's quote. The threshold is measured on `delivered_subtotal`,
 * the delivered lines after the promotion code, which is what the checkout measures it on.
 */
export function toCartDelivery(quote: DeliveryQuote): CartDelivery {
  const discounts = { quoteState: "ready" as const, codes: quote.codes, goodsDiscount: quote.goods_discount, discountLabel: quote.discount_label };
  if (quote.outcome === "none") return { ...NO_LINE, ...discounts };
  if (quote.outcome === "refused") {
    return {
      ...NO_LINE,
      ...discounts,
      refusal: quote.message,
      needsDestination: quote.code === "delivery_country_required",
    };
  }
  const [line, ...rest] = quote.options;
  if (line === undefined) return NO_LINE;
  const threshold = line.free_above;
  const delivered = quote.delivered_subtotal;
  const measured = threshold !== undefined && delivered !== null;
  const free = line.amount === 0 && line.kind === "ship";
  return {
    ...NO_LINE,
    line,
    more: rest.length,
    ...discounts,
    free,
    shortfall: measured && !free ? threshold - delivered : null,
  };
}

/**
 * What the hosted checkout is told about delivery, and the `delivery` the cart's quote sends, so
 * both ask about the same destination. A store with a rate card gets the chosen destination, and
 * the server sets the payment page's countries from it; a store without one keeps collecting an
 * address for {@link FLAT_RATE_SHIP_TO}.
 */
export function checkoutDelivery(
  delivery: CommerceDelivery,
  destination: string | null,
): {
  delivery?: CheckoutDelivery;
  shipping_address_collection?: { allowed_countries: [string, ...string[]] };
} {
  if (!hasRateCard(delivery)) {
    return { shipping_address_collection: { allowed_countries: FLAT_RATE_SHIP_TO } };
  }
  if (destination === null) return {};
  return { delivery: destination === PICKUP ? { method: "pickup" } : { country: destination } };
}
