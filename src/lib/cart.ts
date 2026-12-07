// The shopper's cart. Client-side only, and deliberately so: commerce owns money,
// orders and prices; this is a scratchpad of what the shopper intends to buy.
//
// Everything here treats the persisted cart as UNTRUSTED input. It is written by a
// previous version of this app, in a browser the app does not control, and it may be
// stale, hand-edited, or written by an older schema. `loadCart` therefore validates
// every line and drops what does not parse, rather than casting and hoping.
//
// The money in a cart line is a DISPLAY ESTIMATE captured when the shopper added the
// item. It is not what they will be charged. The checkout session is priced server-side
// from `line_items`, and the payment page shows the shopper the amount that is charged.

import { saleFields, saleUnitAmount } from "@/lib/salePrice";

import {
  parsePersonalization,
  personalizationInput,
  type PersonalizationValue,
} from "@/lib/personalization";

export const CART_STORAGE_KEY = "storefront.cart";

/** Bumped whenever CartLine's shape changes incompatibly. */
export const CART_VERSION = 2;

/** Per-line quantity ceiling. A cart is a shop window, not a purchase order. */
export const MAX_QUANTITY = 99;

/** Distinct-line ceiling. Bounds every loop over a persisted cart. */
export const MAX_CART_LINES = 50;

export type CartLine = {
  price_id: string;
  product_id: string;
  /** The product's Kliv uuid, when it has one. Prefer this over `product_id` for a link. */
  product_uuid?: string;
  product_name: string;
  /**
   * Which option of the product this is — the price's nickname, when it has one.
   *
   * Absent on a single-price product, and absent on a multi-price product whose prices are
   * unnamed: a shopper who picked one of two unnamed prices chose an AMOUNT, and the line
   * already carries the amount. Never synthesised, because a made-up option name on a
   * receipt is worse than none.
   */
  option_label?: string;
  /** Regular amount in minor units, captured when the item was added. See the file note. */
  unit_amount: number;
  /** Sale snapshot; unit_amount remains the regular price. Checkout resolves the price again. */
  sale_amount?: number | null;
  sale_ends_at?: number | null;
  currency: string;
  quantity: number;
  image_url?: string;
  /**
   * Whether this product is delivered rather than unlocked, as the SERVER resolved it
   * (`kliv.ships` on the product). Recorded when the line is added so the cart and the checkout
   * can draw a delivery line without asking again — and, more to the point, so they cannot reach
   * a different answer than the checkout that actually bills the postage.
   *
   * Optional because a cart persisted before this field existed does not carry it. Absent reads
   * as "does not ship", the same default the server takes for a product it cannot resolve, so an
   * old cart under-draws a delivery line rather than inventing one.
   */
  ships?: boolean;
  /**
   * Most units the store would sell of this price when the line was added
   * (`kliv.available_quantity` on the price). Absent when the store sets no limit. A snapshot,
   * not a reservation: the checkout re-checks stock and refuses a cart that asks for more than
   * is left, so this only keeps the cart from offering a quantity the checkout will refuse.
   */
  max_quantity?: number;
  /**
   * The product whose stock this price sells from: the price's own `product_id`, which for a
   * variant is the variant, not the family the page shows. Lines with the same value share one
   * stock pool, so `max_quantity` caps their SUM, the way the checkout counts it. Absent when the
   * store sets no limit.
   */
  stock_product_id?: string;
  /**
   * The ISO date a pre-order ships around, as the product said when the line was added. The whole
   * order ships together then, and the cart says so. Absent for a product in stock.
   */
  ships_around?: string;
  /**
   * What the buyer typed for the product's personalization fields, with each field's label.
   * The values apply to every unit of the line, so the same price with different values is a
   * different line: two mugs engraved "Mia" and "Leo" are two lines, never one of quantity 2.
   */
  personalization?: PersonalizationValue[];
};

export type StoredCart = {
  version: number;
  lines: CartLine[];
};

export type AddLineResult =
  | { ok: true; cart: CartLine[] }
  | { ok: false; reason: "mixed_currency" | "cart_full" };

/**
 * What makes a line this line: its price, and what the buyer typed for it. A line without
 * personalization is keyed by its price alone. Pass it to `removeLine` and `setQuantity`.
 */
export function lineKey(line: Pick<CartLine, "price_id" | "personalization">): string {
  if (line.personalization === undefined || line.personalization.length === 0) return line.price_id;
  const typed = line.personalization.map(({ key, value }) => [key, value]);
  typed.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `${line.price_id}\u0000${JSON.stringify(typed)}`;
}

type StockLine = Pick<CartLine, "price_id" | "personalization" | "max_quantity" | "stock_product_id">;

/** Clamp a shopper-supplied quantity into `[0, MAX_QUANTITY]` as a whole number. */
export function clampQuantity(qty: number, cap: number = MAX_QUANTITY): number {
  if (!Number.isFinite(qty)) return 0;
  const whole = Math.floor(qty);
  if (whole <= 0) return 0;
  return Math.min(whole, MAX_QUANTITY, cap);
}

/** Units of the line's stock pool that OTHER lines of the cart already hold. */
function heldByOtherLines(cart: CartLine[], line: StockLine): number {
  if (line.stock_product_id === undefined) return 0;
  const key = lineKey(line);
  const bound = Math.min(cart.length, MAX_CART_LINES);
  let held = 0;
  for (let i = 0; i < bound; i++) {
    const item = cart[i];
    if (lineKey(item) !== key && item.stock_product_id === line.stock_product_id) {
      held += item.quantity;
    }
  }
  return held;
}

/**
 * The most units this line may hold in this cart: the cart's own cap, or what the store has left
 * of the line's stock less what the cart's other lines of the same stock already hold.
 */
export function lineCap(cart: CartLine[], line: StockLine): number {
  if (line.max_quantity === undefined) return MAX_QUANTITY;
  return Math.max(0, Math.min(MAX_QUANTITY, line.max_quantity - heldByOtherLines(cart, line)));
}

/** How many more units of this line the cart can take: its cap less what the cart holds of it. */
export function addableQuantity(cart: CartLine[], line: StockLine): number {
  const key = lineKey(line);
  const inCart = cart.find((item) => lineKey(item) === key)?.quantity ?? 0;
  return Math.max(0, lineCap(cart, line) - inCart);
}

/**
 * The line carrying the stock snapshot of `snapshot`, replacing the one it had. A snapshot with
 * no limit clears the old limit: keeping it would cap the line at a number the store no longer sets.
 */
function withStock(
  item: CartLine,
  snapshot: Pick<CartLine, "max_quantity" | "stock_product_id">,
): CartLine {
  const next: CartLine = { ...item };
  delete next.max_quantity;
  delete next.stock_product_id;
  if (snapshot.max_quantity !== undefined) next.max_quantity = snapshot.max_quantity;
  if (snapshot.stock_product_id !== undefined) next.stock_product_id = snapshot.stock_product_id;
  return next;
}

/**
 * Validate one persisted entry. Returns a normalized line, or null when the entry is
 * not a usable cart line. Unknown extra keys are dropped rather than carried forward.
 */
export function parseCartLine(value: unknown): CartLine | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;

  const priceId = raw.price_id;
  const productId = raw.product_id;
  const productName = raw.product_name;
  const currency = raw.currency;
  const unitAmount = raw.unit_amount;
  const quantity = raw.quantity;

  if (typeof priceId !== "string" || priceId.length === 0) return null;
  if (typeof productId !== "string" || productId.length === 0) return null;
  if (typeof productName !== "string" || productName.length === 0) return null;
  if (typeof currency !== "string" || !/^[a-z]{3}$/.test(currency)) return null;
  if (typeof unitAmount !== "number" || !Number.isFinite(unitAmount) || unitAmount < 0) return null;
  if (typeof quantity !== "number") return null;

  const clamped = clampQuantity(quantity);
  if (clamped === 0) return null;

  const line: CartLine = {
    price_id: priceId,
    product_id: productId,
    product_name: productName,
    unit_amount: Math.floor(unitAmount),
    currency,
    quantity: clamped,
  };
  if (raw.sale_ends_at == null || typeof raw.sale_ends_at === "number") {
    Object.assign(line, saleFields({
      unit_amount: line.unit_amount,
      sale_amount: typeof raw.sale_amount === "number" ? raw.sale_amount : undefined,
      sale_ends_at: raw.sale_ends_at,
    }));
  }
  if (typeof raw.option_label === "string" && raw.option_label.length > 0) {
    line.option_label = raw.option_label;
  }
  if (typeof raw.image_url === "string" && raw.image_url.length > 0) {
    line.image_url = raw.image_url;
  }
  if (typeof raw.product_uuid === "string" && raw.product_uuid.length > 0) {
    line.product_uuid = raw.product_uuid;
  }
  // Carried explicitly, like every other optional field: this parser drops unknown keys, so a
  // line written with `ships` would silently lose it on the next load and the cart would stop
  // drawing a delivery line the checkout still charges.
  if (typeof raw.ships === "boolean") {
    line.ships = raw.ships;
  }
  // Zero is kept: it means sold out, and dropping it would read as "no limit".
  if (typeof raw.max_quantity === "number" && Number.isInteger(raw.max_quantity) && raw.max_quantity >= 0) {
    line.max_quantity = raw.max_quantity;
  }
  if (typeof raw.stock_product_id === "string" && raw.stock_product_id.length > 0) {
    line.stock_product_id = raw.stock_product_id;
  }
  if (typeof raw.ships_around === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.ships_around)) {
    line.ships_around = raw.ships_around;
  }
  // A line whose personalization doesn't parse is dropped, not sent without it: the buyer
  // asked for an engraving, and an order without one is the wrong order.
  if (raw.personalization !== undefined) {
    const personalization = parsePersonalization(raw.personalization);
    if (personalization === null) return null;
    line.personalization = personalization;
  }
  return line;
}

/**
 * Parse whatever was persisted into a usable cart.
 *
 * Accepts two shapes: the current `{ version, lines }` envelope, and a bare array
 * (the unversioned original). A bare array is read as version 1 and validated line by
 * line — a shopper who already had a cart keeps it instead of silently losing it.
 * An envelope from a FUTURE version is discarded: this code cannot know what it means.
 */
export function parseStoredCart(value: unknown): CartLine[] {
  let rawLines: unknown[];

  if (Array.isArray(value)) {
    rawLines = value;
  } else if (value !== null && typeof value === "object") {
    const envelope = value as Record<string, unknown>;
    const version = envelope.version;
    if (typeof version !== "number" || version > CART_VERSION) return [];
    if (!Array.isArray(envelope.lines)) return [];
    rawLines = envelope.lines;
  } else {
    return [];
  }

  const lines: CartLine[] = [];
  const seen = new Set<string>();
  const bound = Math.min(rawLines.length, MAX_CART_LINES);
  for (let i = 0; i < bound; i++) {
    const line = parseCartLine(rawLines[i]);
    if (line === null) continue;
    const key = lineKey(line);
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(line);
  }
  return lines;
}

/**
 * Add (or increment) a line. Rejects a currency that differs from the cart's — a
 * mixed-currency cart has no meaningful subtotal and cannot be checked out — and
 * rejects a new line once the cart is full. Merging into an existing line clamps
 * rather than failing: the shopper gets the ceiling, not an error.
 */
export function addLine(cart: CartLine[], line: CartLine): AddLineResult {
  if (cart.length > 0 && line.currency !== cart[0].currency) {
    return { ok: false, reason: "mixed_currency" };
  }

  const key = lineKey(line);
  const existing = cart.find((item) => lineKey(item) === key);

  // The incoming line is the newest stock snapshot. It replaces the stored one on this price and
  // on every other line selling from the same stock, so no sibling keeps capping by an older count.
  const current = withPoolSnapshot(cart, line);

  if (!existing) {
    if (cart.length >= MAX_CART_LINES) {
      return { ok: false, reason: "cart_full" };
    }
    const added = { ...line, quantity: clampQuantity(line.quantity, lineCap(current, line)) };
    if (added.quantity === 0) return { ok: true, cart };
    return { ok: true, cart: [...current, added] };
  }

  const merged = withStock(existing, line);
  merged.unit_amount = line.unit_amount;
  delete merged.sale_amount;
  delete merged.sale_ends_at;
  Object.assign(merged, saleFields(line));
  merged.quantity = clampQuantity(existing.quantity + line.quantity, lineCap(current, merged));
  if (merged.quantity === 0) return { ok: true, cart: removeLine(current, key) };
  return {
    ok: true,
    cart: current.map((item) => (lineKey(item) === key ? merged : item)),
  };
}

/** The cart with `snapshot`'s stock count on every other line of the same stock. */
function withPoolSnapshot(cart: CartLine[], snapshot: CartLine): CartLine[] {
  const pool = snapshot.stock_product_id;
  if (pool === undefined || snapshot.max_quantity === undefined) return cart;
  const key = lineKey(snapshot);
  return cart.map((item) =>
    lineKey(item) !== key && item.stock_product_id === pool
      ? { ...item, max_quantity: snapshot.max_quantity }
      : item,
  );
}

/** The cart without the line whose {@link lineKey} is `key`. */
export function removeLine(cart: CartLine[], key: string): CartLine[] {
  return cart.filter((item) => lineKey(item) !== key);
}

/** Set the quantity of the line whose {@link lineKey} is `key`. Zero removes the line. */
export function setQuantity(cart: CartLine[], key: string, qty: number): CartLine[] {
  const existing = cart.find((item) => lineKey(item) === key);
  if (existing === undefined) return cart;
  // Only an increase is held to the stock cap. A decrease is the shopper's own number: capping it
  // by a stale snapshot could empty a line they only meant to shorten.
  const quantity =
    qty < existing.quantity ? clampQuantity(qty) : clampQuantity(qty, lineCap(cart, existing));
  if (quantity === 0) {
    return removeLine(cart, key);
  }

  return cart.map((item) => (lineKey(item) === key ? { ...item, quantity } : item));
}

/** The line with the catalog's current stock snapshot, or the line itself when the catalog lacks its price. */
function currentStock(item: CartLine, stock: ReadonlyMap<string, PriceStock>): CartLine {
  const now = stock.get(item.price_id);
  if (now === undefined) return item;
  return withStock(item, {
    max_quantity: now.available ?? undefined,
    stock_product_id: now.available === null ? undefined : now.product_id ?? item.product_id,
  });
}

/**
 * The cart with every line's stock snapshot replaced by the catalog's, quantities untouched. For a
 * page that offers more of a product: a line stored before it knew its stock, or with an older
 * count, would otherwise let the page offer units another line already holds. Null when nothing
 * changed, so the caller writes only when there is something to write.
 */
export function adoptCurrentStock(
  cart: CartLine[],
  stock: ReadonlyMap<string, PriceStock>,
): CartLine[] | null {
  let changed = false;
  const next = cart.map((item) => {
    const refreshed = currentStock(item, stock);
    if (
      refreshed.max_quantity !== item.max_quantity ||
      refreshed.stock_product_id !== item.stock_product_id
    ) {
      changed = true;
    }
    return refreshed;
  });
  return changed ? next : null;
}

/** What the catalog says now about one price's stock. */
export type PriceStock = { available: number | null; product_id: string | null };

export type RefreshedCart = {
  cart: CartLine[];
  /** Names of the lines dropped because nothing of them is left, for the cart to say so. */
  soldOut: string[];
  changed: boolean;
};

/**
 * The cart with every line's stock snapshot replaced by what the catalog says now, and each
 * quantity cut to what is left. Lines earlier in the cart are served first when several share
 * one stock pool. A line with nothing left is dropped and named in `soldOut`, because the
 * checkout would refuse it. A price the catalog no longer lists is left as it is: the checkout
 * is the one to say why it cannot be bought.
 */
export function refreshAvailability(
  cart: CartLine[],
  stock: ReadonlyMap<string, PriceStock>,
): RefreshedCart {
  const bound = Math.min(cart.length, MAX_CART_LINES);
  const next: CartLine[] = [];
  const soldOut: string[] = [];
  let changed = cart.length !== bound;
  for (let i = 0; i < bound; i++) {
    const item = cart[i];
    const refreshed = currentStock(item, stock);
    if (refreshed === item) {
      next.push(item);
      continue;
    }
    refreshed.quantity = clampQuantity(item.quantity, lineCap(next, refreshed));
    if (refreshed.quantity === 0) {
      soldOut.push(item.product_name);
      changed = true;
      continue;
    }
    if (
      refreshed.quantity !== item.quantity ||
      refreshed.max_quantity !== item.max_quantity ||
      refreshed.stock_product_id !== item.stock_product_id
    ) {
      changed = true;
    }
    next.push(refreshed);
  }
  return { cart: next, soldOut, changed };
}

export function hasMixedCurrencies(cart: CartLine[]): boolean {
  return new Set(cart.map((item) => item.currency)).size > 1;
}

/**
 * Estimated subtotal in minor units, or null for a mixed-currency cart (where a single
 * total is meaningless). Estimated, not authoritative: the amount charged is priced
 * server-side on the checkout session and shown on the payment page.
 */
export function subtotal(cart: CartLine[], now: number = new Date().getTime()): number | null {
  if (hasMixedCurrencies(cart)) {
    return null;
  }

  return cart.reduce((total, item) => total + saleUnitAmount(item, now) * item.quantity, 0);
}

export function cartCurrency(cart: CartLine[]): string | null {
  if (cart.length === 0 || hasMixedCurrencies(cart)) return null;
  return cart[0].currency;
}

export function itemCount(cart: CartLine[]): number {
  return cart.reduce((count, item) => count + item.quantity, 0);
}

export type CheckoutLineItem = {
  price_id: string;
  quantity: number;
  personalization?: Record<string, string>;
};

function toLineItem(line: CartLine): CheckoutLineItem {
  const item: CheckoutLineItem = { price_id: line.price_id, quantity: line.quantity };
  if (line.personalization !== undefined && line.personalization.length > 0) {
    item.personalization = personalizationInput(line.personalization);
  }
  return item;
}

/**
 * The cart as checkout line items, or null when the cart is empty.
 *
 * Null rather than `[]` because `checkoutSessions.create` types `line_items` as a NON-EMPTY
 * tuple: a checkout session with nothing in it is not a thing the API accepts, and an empty
 * array would be a request built to be refused.
 */
export function toLineItems(
  cart: CartLine[],
): [CheckoutLineItem, ...CheckoutLineItem[]] | null {
  if (cart.length === 0) return null;
  const [first, ...rest] = cart;
  return [toLineItem(first), ...rest.map(toLineItem)];
}

export function loadCart(storageKey: string = CART_STORAGE_KEY): CartLine[] {
  const stored = localStorage.getItem(storageKey);
  if (!stored) return [];

  try {
    return parseStoredCart(JSON.parse(stored) as unknown);
  } catch {
    return [];
  }
}

export function saveCart(cart: CartLine[], storageKey: string = CART_STORAGE_KEY): void {
  const envelope: StoredCart = { version: CART_VERSION, lines: cart };
  localStorage.setItem(storageKey, JSON.stringify(envelope));
}

export function clearCart(storageKey: string = CART_STORAGE_KEY): void {
  localStorage.removeItem(storageKey);
}
