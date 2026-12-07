import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  addableQuantity,
  addLine,
  cartCurrency,
  CART_VERSION,
  clampQuantity,
  clearCart,
  hasMixedCurrencies,
  itemCount,
  lineCap,
  lineKey,
  loadCart,
  MAX_CART_LINES,
  MAX_QUANTITY,
  parseCartLine,
  parseStoredCart,
  adoptCurrentStock,
  refreshAvailability,
  removeLine,
  saveCart,
  setQuantity,
  subtotal,
  toLineItems,
  type CartLine,
} from "./cart";

const line: CartLine = {
  price_id: "price_1",
  product_id: "product_1",
  product_name: "Canvas bag",
  unit_amount: 2500,
  currency: "usd",
  quantity: 1,
};

const otherLine: CartLine = {
  price_id: "price_2",
  product_id: "product_2",
  product_name: "Enamel mug",
  unit_amount: 1200,
  currency: "usd",
  quantity: 2,
};

// These tests run inside the live preview, so they must never touch the real cart
// key a shopper is using — storage tests use an isolated key.
const TEST_STORAGE_KEY = "cart.test";

function ok(result: ReturnType<typeof addLine>): CartLine[] {
  if (!result.ok) throw new Error(`expected ok, got ${result.reason}`);
  return result.cart;
}

describe("clampQuantity", () => {
  it("floors, drops non-positive values, and caps at the ceiling", () => {
    expect(clampQuantity(3)).toBe(3);
    expect(clampQuantity(2.9)).toBe(2);
    expect(clampQuantity(0)).toBe(0);
    expect(clampQuantity(-5)).toBe(0);
    expect(clampQuantity(MAX_QUANTITY + 10)).toBe(MAX_QUANTITY);
    expect(clampQuantity(Number.NaN)).toBe(0);
    expect(clampQuantity(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("parseCartLine", () => {
  it("accepts a well-formed line and normalizes it", () => {
    expect(parseCartLine({ ...line, quantity: 2.7 })).toEqual({ ...line, quantity: 2 });
  });

  it("keeps an image url when present and drops unknown keys", () => {
    const parsed = parseCartLine({ ...line, image_url: "https://img/1.png", junk: true });
    expect(parsed).toEqual({ ...line, image_url: "https://img/1.png" });
  });

  it.each([
    ["null", null],
    ["an array", []],
    ["a string", "price_1"],
    ["a missing price id", { ...line, price_id: "" }],
    ["a missing product id", { ...line, product_id: undefined }],
    ["a missing name", { ...line, product_name: "" }],
    ["a non-ISO currency", { ...line, currency: "US Dollars" }],
    ["a negative amount", { ...line, unit_amount: -1 }],
    ["a non-numeric amount", { ...line, unit_amount: "2500" }],
    ["a zero quantity", { ...line, quantity: 0 }],
    ["a non-numeric quantity", { ...line, quantity: "2" }],
  ])("rejects %s", (_label: string, value: unknown) => {
    expect(parseCartLine(value)).toBeNull();
  });
});

describe("parseStoredCart", () => {
  it("reads the current envelope", () => {
    expect(parseStoredCart({ version: CART_VERSION, lines: [line] })).toEqual([line]);
  });

  it("reads a bare array written before the cart was versioned", () => {
    expect(parseStoredCart([line, otherLine])).toEqual([line, otherLine]);
  });

  it("discards an envelope from a future version rather than guessing", () => {
    expect(parseStoredCart({ version: CART_VERSION + 1, lines: [line] })).toEqual([]);
  });

  it("drops invalid lines instead of failing the whole cart", () => {
    expect(parseStoredCart([line, { price_id: "" }, null, otherLine])).toEqual([line, otherLine]);
  });

  it("keeps only the first entry for a duplicated price", () => {
    const parsed = parseStoredCart([line, { ...line, quantity: 9 }]);
    expect(parsed).toEqual([line]);
  });

  it("bounds a pathologically long stored cart", () => {
    const many = Array.from({ length: MAX_CART_LINES + 25 }, (_value, index) => ({
      ...line,
      price_id: `price_${index}`,
    }));
    expect(parseStoredCart(many)).toHaveLength(MAX_CART_LINES);
  });

  it.each([
    ["a string", "not a cart"],
    ["a number", 7],
    ["null", null],
    ["an envelope with no lines array", { version: CART_VERSION }],
    ["an envelope with no version", { lines: [line] }],
  ])("returns an empty cart for %s", (_label: string, value: unknown) => {
    expect(parseStoredCart(value)).toEqual([]);
  });
});

describe("addLine", () => {
  it("adds to an empty cart", () => {
    expect(ok(addLine([], line))).toEqual([line]);
  });

  it("increments an existing line rather than duplicating it", () => {
    const cart = ok(addLine([line], { ...line, quantity: 2 }));
    expect(cart).toEqual([{ ...line, quantity: 3 }]);
  });

  it("clamps a merge that would exceed the quantity ceiling", () => {
    const cart = ok(addLine([{ ...line, quantity: MAX_QUANTITY }], line));
    expect(cart[0].quantity).toBe(MAX_QUANTITY);
  });

  it("rejects a different currency", () => {
    const result = addLine([line], { ...otherLine, currency: "eur" });
    expect(result).toEqual({ ok: false, reason: "mixed_currency" });
  });

  it("rejects a new line once the cart is full", () => {
    const full = Array.from({ length: MAX_CART_LINES }, (_value, index) => ({
      ...line,
      price_id: `price_${index}`,
    }));
    expect(addLine(full, { ...otherLine, price_id: "price_unseen" })).toEqual({
      ok: false,
      reason: "cart_full",
    });
  });

  it("still increments an existing line in a full cart", () => {
    const full = Array.from({ length: MAX_CART_LINES }, (_value, index) => ({
      ...line,
      price_id: `price_${index}`,
    }));
    const cart = ok(addLine(full, { ...full[0], quantity: 1 }));
    expect(cart[0].quantity).toBe(2);
  });

  it("ignores an add of zero quantity", () => {
    expect(ok(addLine([], { ...line, quantity: 0 }))).toEqual([]);
  });

  it("does not mutate the input cart", () => {
    const original = [line];
    ok(addLine(original, otherLine));
    expect(original).toEqual([line]);
  });
});

describe("removeLine and setQuantity", () => {
  it("removes a line by price id", () => {
    expect(removeLine([line, otherLine], "price_1")).toEqual([otherLine]);
  });

  it("is a no-op for a price that is not in the cart", () => {
    expect(removeLine([line], "price_missing")).toEqual([line]);
  });

  it("sets a quantity", () => {
    expect(setQuantity([line], "price_1", 4)).toEqual([{ ...line, quantity: 4 }]);
  });

  it("caps a quantity at the ceiling", () => {
    expect(setQuantity([line], "price_1", 500)[0].quantity).toBe(MAX_QUANTITY);
  });

  it.each([0, -3, 0.4])("removes the line when the quantity clamps to zero (%s)", (qty: number) => {
    expect(setQuantity([line, otherLine], "price_1", qty)).toEqual([otherLine]);
  });
});

describe("totals", () => {
  it("returns zero for an empty cart", () => {
    expect(subtotal([])).toBe(0);
    expect(itemCount([])).toBe(0);
    expect(cartCurrency([])).toBeNull();
  });

  it("sums unit amount times quantity", () => {
    expect(subtotal([line, otherLine])).toBe(2500 + 1200 * 2);
    expect(itemCount([line, otherLine])).toBe(3);
    expect(cartCurrency([line, otherLine])).toBe("usd");
  });

  it("refuses a single total for a mixed-currency cart", () => {
    const mixed = [line, { ...otherLine, currency: "eur" }];
    expect(hasMixedCurrencies(mixed)).toBe(true);
    expect(subtotal(mixed)).toBeNull();
    expect(cartCurrency(mixed)).toBeNull();
  });

  it("maps to checkout line items", () => {
    expect(toLineItems([line, otherLine])).toEqual([
      { price_id: "price_1", quantity: 1 },
      { price_id: "price_2", quantity: 2 },
    ]);
  });

  // `checkoutSessions.create` types line_items as a non-empty tuple, so an empty cart has no
  // valid mapping. Null says that; `[]` would have been a request built to be refused.
  it("has no line items for an empty cart", () => {
    expect(toLineItems([])).toBeNull();
  });
});

describe("storage", () => {
  beforeEach(() => {
    localStorage.removeItem(TEST_STORAGE_KEY);
  });

  afterEach(() => {
    localStorage.removeItem(TEST_STORAGE_KEY);
  });

  it("round-trips through the versioned envelope", () => {
    saveCart([line], TEST_STORAGE_KEY);
    const raw = localStorage.getItem(TEST_STORAGE_KEY);
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw as string)).toEqual({ version: CART_VERSION, lines: [line] });
    expect(loadCart(TEST_STORAGE_KEY)).toEqual([line]);
  });

  it("returns an empty cart when nothing is stored", () => {
    expect(loadCart(TEST_STORAGE_KEY)).toEqual([]);
  });

  it("returns an empty cart for unparseable storage rather than throwing", () => {
    localStorage.setItem(TEST_STORAGE_KEY, "{not json");
    expect(loadCart(TEST_STORAGE_KEY)).toEqual([]);
  });

  it("validates what it loads", () => {
    localStorage.setItem(
      TEST_STORAGE_KEY,
      JSON.stringify({ version: CART_VERSION, lines: [line, { price_id: 42 }] }),
    );
    expect(loadCart(TEST_STORAGE_KEY)).toEqual([line]);
  });

  it("clears the cart", () => {
    saveCart([line], TEST_STORAGE_KEY);
    clearCart(TEST_STORAGE_KEY);
    expect(localStorage.getItem(TEST_STORAGE_KEY)).toBeNull();
    expect(loadCart(TEST_STORAGE_KEY)).toEqual([]);
  });
});

describe("stock limits", () => {
  // Two prices of one product (a single and a three-pack) sell from the same stock.
  const single: CartLine = {
    ...line,
    price_id: "price_single",
    quantity: 1,
    max_quantity: 1,
    stock_product_id: "product_1",
  };
  const pack: CartLine = { ...single, price_id: "price_pack" };

  it("caps prices that share one stock by their sum", () => {
    const cart = ok(addLine([], single));
    expect(lineCap(cart, pack)).toBe(0);
    expect(addableQuantity(cart, pack)).toBe(0);
    expect(ok(addLine(cart, pack))).toEqual(cart);
    expect(setQuantity(ok(addLine([], { ...single, max_quantity: 3 })), "price_single", 5)[0]
      .quantity).toBe(3);
  });

  it("keeps separate stocks separate", () => {
    const other: CartLine = { ...pack, stock_product_id: "product_variant_2" };
    const cart = ok(addLine(ok(addLine([], single)), other));
    expect(cart.map((item) => item.quantity)).toEqual([1, 1]);
  });

  it("replaces a stored cap with the incoming snapshot, including no cap at all", () => {
    const capped = ok(addLine([], { ...single, max_quantity: 2, quantity: 2 }));
    const unlimited: CartLine = { ...line, price_id: "price_single", quantity: 2 };
    const merged = ok(addLine(capped, unlimited));
    expect(merged[0].quantity).toBe(4);
    expect(merged[0].max_quantity).toBeUndefined();
    expect(merged[0].stock_product_id).toBeUndefined();
    expect(setQuantity(merged, "price_single", 5)[0].quantity).toBe(5);
  });

  it("carries the stock fields through storage", () => {
    expect(parseCartLine(single)).toEqual(single);
  });

  it("keeps a sold-out count through storage rather than reading it as no limit", () => {
    const soldOutLine: CartLine = { ...single, max_quantity: 0 };
    expect(parseCartLine(soldOutLine)?.max_quantity).toBe(0);
    expect(lineCap([soldOutLine], soldOutLine)).toBe(0);
    expect(parseCartLine({ ...single, max_quantity: -1 })?.max_quantity).toBeUndefined();
  });

  it("refreshes caps from the catalog, serving earlier lines first", () => {
    const cart: CartLine[] = [
      { ...single, quantity: 2, max_quantity: 5 },
      { ...pack, quantity: 2, max_quantity: 5 },
      { ...otherLine },
    ];
    const refreshed = refreshAvailability(
      cart,
      new Map([
        ["price_single", { available: 3, product_id: "product_1" }],
        ["price_pack", { available: 3, product_id: "product_1" }],
      ]),
    );
    expect(refreshed.changed).toBe(true);
    expect(refreshed.soldOut).toEqual([]);
    expect(refreshed.cart.map((item) => [item.price_id, item.quantity, item.max_quantity])).toEqual([
      ["price_single", 2, 3],
      ["price_pack", 1, 3],
      ["price_2", 2, undefined],
    ]);
  });

  it("drops and names a line with nothing left, and clears a lifted limit", () => {
    const cart: CartLine[] = [{ ...single, quantity: 1 }, { ...otherLine, max_quantity: 2 }];
    const refreshed = refreshAvailability(
      cart,
      new Map([
        ["price_single", { available: 0, product_id: "product_1" }],
        ["price_2", { available: null, product_id: "product_2" }],
      ]),
    );
    expect(refreshed.soldOut).toEqual(["Canvas bag"]);
    expect(refreshed.cart).toEqual([otherLine]);
  });

  it("lets a decrease through even when a stale cap is below what the line holds", () => {
    const cart: CartLine[] = [
      { ...single, quantity: 2, max_quantity: 2 },
      { ...pack, quantity: 3, max_quantity: 5 },
    ];
    expect(setQuantity(cart, "price_single", 1).map((item) => item.quantity)).toEqual([1, 3]);
  });

  it("gives every line of one stock the newest count when one of them is added", () => {
    const cart = ok(addLine([], { ...single, quantity: 2, max_quantity: 2 }));
    const next = ok(addLine(cart, { ...pack, quantity: 3, max_quantity: 5 }));
    expect(next.map((item) => [item.price_id, item.quantity, item.max_quantity])).toEqual([
      ["price_single", 2, 5],
      ["price_pack", 3, 5],
    ]);
  });

  it("adopts the catalog's stock onto lines stored without it, leaving quantities alone", () => {
    const stored: CartLine = { ...line, price_id: "price_single", quantity: 1 };
    const adopted = adoptCurrentStock(
      [stored],
      new Map([["price_single", { available: 1, product_id: "product_1" }]]),
    );
    expect(adopted).toEqual([{ ...stored, max_quantity: 1, stock_product_id: "product_1" }]);
    expect(lineCap(adopted ?? [], pack)).toBe(0);
    expect(
      adoptCurrentStock(adopted ?? [], new Map([["price_single", { available: 1, product_id: "product_1" }]])),
    ).toBeNull();
  });

  it("reports no change when the catalog agrees with the cart", () => {
    const refreshed = refreshAvailability(
      [single],
      new Map([["price_single", { available: 1, product_id: "product_1" }]]),
    );
    expect(refreshed).toEqual({ cart: [single], soldOut: [], changed: false });
  });
});

describe("pre-order lines", () => {
  it("keeps a ships-around date through a reload and drops a malformed one", async () => {
    const { parseStoredCart } = await import("@/lib/cart");
    const base = { price_id: "price_a", product_id: "prod_a", product_name: "A", unit_amount: 100, currency: "usd", quantity: 1 };
    const [kept] = parseStoredCart([{ ...base, ships_around: "2027-03-03" }]);
    expect(kept.ships_around).toBe("2027-03-03");
    const [dropped] = parseStoredCart([{ ...base, ships_around: "next week" }]);
    expect(dropped.ships_around).toBeUndefined();
  });
});

describe("personalized lines", () => {
  const mia: CartLine = {
    ...line,
    personalization: [{ key: "engraving", label: "Engraving", value: "Mia" }],
  };
  const leo: CartLine = {
    ...line,
    personalization: [{ key: "engraving", label: "Engraving", value: "Leo" }],
  };

  it("keys a line by its price and what the buyer typed, in any key order", () => {
    expect(lineKey(line)).toBe("price_1");
    expect(lineKey({ ...line, personalization: [] })).toBe("price_1");
    expect(lineKey(mia)).not.toBe(lineKey(leo));
    const ab = { ...line, personalization: [
      { key: "a", label: "A", value: "1" },
      { key: "b", label: "B", value: "2" },
    ] };
    const ba = { ...line, personalization: [
      { key: "b", label: "B", value: "2" },
      { key: "a", label: "A", value: "1" },
    ] };
    expect(lineKey(ab)).toBe(lineKey(ba));
  });

  it("keeps the same price with different values as separate lines", () => {
    const cart = ok(addLine(ok(addLine(ok(addLine([], mia)), leo)), line));
    expect(cart).toHaveLength(3);
    expect(cart.map((item) => item.personalization?.[0]?.value ?? null)).toEqual(["Mia", "Leo", null]);
  });

  it("merges a line with the same values", () => {
    const cart = ok(addLine(ok(addLine([], mia)), { ...mia, quantity: 2 }));
    expect(cart).toHaveLength(1);
    expect(cart[0].quantity).toBe(3);
  });

  it("changes and removes only the line it is given", () => {
    const cart = [mia, leo];
    expect(setQuantity(cart, lineKey(leo), 4).map((item) => item.quantity)).toEqual([1, 4]);
    expect(removeLine(cart, lineKey(mia))).toEqual([leo]);
    expect(removeLine(cart, "price_1")).toEqual(cart);
  });

  it("counts the other personalized lines of a price against its stock", () => {
    const limited = (item: CartLine, quantity: number): CartLine => ({
      ...item,
      quantity,
      max_quantity: 3,
      stock_product_id: "product_1",
    });
    const cart = [limited(mia, 2), limited(leo, 1)];
    expect(lineCap(cart, cart[0])).toBe(2);
    expect(addableQuantity(cart, limited(line, 1))).toBe(0);
    expect(ok(addLine(cart, limited(leo, 5)))[1].quantity).toBe(1);
  });

  it("sends each line's values to the checkout as { key: text }", () => {
    expect(toLineItems([mia, line])).toEqual([
      { price_id: "price_1", quantity: 1, personalization: { engraving: "Mia" } },
      { price_id: "price_1", quantity: 1 },
    ]);
  });

  it("sends values under keys an ordinary object would swallow", () => {
    const special: CartLine = {
      ...line,
      personalization: [
        { key: "__proto__", label: "Proto", value: "Mia" },
        { key: "constructor", label: "Maker", value: "Leo" },
      ],
    };
    const items = toLineItems([special]);
    expect(JSON.parse(JSON.stringify(items))).toEqual([
      { price_id: "price_1", quantity: 1, personalization: JSON.parse('{"__proto__":"Mia","constructor":"Leo"}') },
    ]);
    expect(JSON.stringify(items)).toContain('"personalization":{"__proto__":"Mia","constructor":"Leo"}');
  });

  it("survives storage, and two lines of one price stay two", () => {
    expect(parseStoredCart({ version: CART_VERSION, lines: [mia, leo, mia] })).toEqual([mia, leo]);
  });

  it("drops a stored line whose personalization doesn't parse, rather than send it without", () => {
    expect(parseCartLine({ ...line, personalization: { engraving: "Mia" } })).toBeNull();
    expect(parseCartLine({ ...line, personalization: [{ key: "engraving", value: "Mia" }] })).toBeNull();
    expect(parseCartLine(mia)).toEqual(mia);
  });
});
