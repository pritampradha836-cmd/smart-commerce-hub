import { describe, expect, it } from "vitest";

import {
  buyAgain,
  currentOffer,
  isNotAddedList,
  notAddedSentence,
  orderLineName,
  type OrderLineLike,
} from "./buyAgain";
import type { CartLine } from "./cart";
import type { CatalogItem } from "./catalogClient";

/** Tea in two sizes. The 100 g's price was archived and replaced by price_tea_100_now. */
const tea: CatalogItem = {
  product: { id: "prod_tea", name: "Green tea", kliv: { uuid: "pl_tea" } },
  prices: [
    { id: "price_tea_100_old", active: false, currency: "usd", unit_amount: 900, nickname: "100 g" },
    { id: "price_tea_100_now", active: true, currency: "usd", unit_amount: 1100, nickname: "100 g" },
    { id: "price_tea_250", active: true, currency: "usd", unit_amount: 2400, nickname: "250 g" },
  ],
};

const bag: CatalogItem = {
  product: { id: "prod_bag", name: "Canvas bag", kliv: { ships: true } },
  prices: [{ id: "price_bag", active: true, currency: "usd", unit_amount: 2500 }],
};

/** A family whose sizes are variants: each price sells its own variant's stock. */
const socks: CatalogItem = {
  product: { id: "prod_socks", name: "Wool socks" },
  prices: [
    { id: "price_socks_s", currency: "usd", unit_amount: 1400, nickname: "Pair", product_id: "prod_socks_s" },
    {
      id: "price_socks_m",
      currency: "usd",
      unit_amount: 1500,
      nickname: "Pair",
      product_id: "prod_socks_m",
      kliv: { available_quantity: 0 },
    },
  ],
};

/**
 * A shirt family whose variants are size and color combinations. The XL / Black variant was
 * repriced: its old price is archived and the current one carries no nickname, as a variant's
 * price usually does. An order line records the variant's combination as its option.
 */
const shirt: CatalogItem = {
  product: { id: "prod_shirt", name: "Shirt" },
  prices: [
    { id: "price_xl_black_old", active: false, currency: "usd", unit_amount: 3000, product_id: "prod_shirt_xl_black" },
    { id: "price_xl_black_now", active: true, currency: "usd", unit_amount: 3200, product_id: "prod_shirt_xl_black" },
    { id: "price_m_white", active: true, currency: "usd", unit_amount: 3200, product_id: "prod_shirt_m_white" },
  ],
};

const catalog = [tea, bag, socks, shirt];

const bagLine: OrderLineLike = {
  description: "Canvas bag",
  price_id: "price_bag",
  product_id: "prod_bag",
  quantity: 2,
};
const teaLine: OrderLineLike = {
  description: "Green tea",
  option_label: "100 g",
  price_id: "price_tea_100_old",
  product_id: "prod_tea",
  quantity: 1,
};
const gone: OrderLineLike = {
  description: "Matcha whisk",
  price_id: "price_whisk",
  product_id: "prod_whisk",
  quantity: 1,
};

describe("orderLineName", () => {
  it("names the product and the option that was bought", () => {
    expect(orderLineName(teaLine)).toBe("Green tea, 100 g");
    expect(orderLineName(bagLine)).toBe("Canvas bag");
  });

  it("never names a line with an empty string", () => {
    expect(orderLineName({ description: "  " })).toBe("An item from this order");
    expect(orderLineName({})).toBe("An item from this order");
  });
});

describe("notAddedSentence", () => {
  it("says plainly why each line was left out", () => {
    expect(notAddedSentence({ name: "Green tea, 100 g", reason: "no_longer_sold" })).toBe(
      "Green tea, 100 g is no longer sold.",
    );
    expect(notAddedSentence({ name: "Socks", reason: "sold_out" })).toBe("Socks is sold out.");
    expect(notAddedSentence({ name: "Socks", reason: "other_currency" })).toBe(
      "Socks is priced in a different currency than your cart.",
    );
    expect(notAddedSentence({ name: "Socks", reason: "cart_full" })).toBe(
      "Socks did not fit: your cart is full.",
    );
  });
});

describe("isNotAddedList", () => {
  it("accepts what buyAgain reports and nothing else", () => {
    expect(isNotAddedList([{ name: "Socks", reason: "sold_out" }])).toBe(true);
    expect(isNotAddedList([])).toBe(true);
    expect(isNotAddedList(undefined)).toBe(false);
    expect(isNotAddedList("Socks")).toBe(false);
    expect(isNotAddedList([{ name: "Socks", reason: "because" }])).toBe(false);
    expect(isNotAddedList([{ name: 3, reason: "sold_out" }])).toBe(false);
    expect(isNotAddedList([null])).toBe(false);
  });
});

describe("currentOffer", () => {
  it("keeps the line's own price while the catalog still sells it", () => {
    expect(currentOffer(bagLine, catalog)?.price.id).toBe("price_bag");
  });

  it("maps an archived price to the product's current price for the same option", () => {
    const offer = currentOffer(teaLine, catalog);
    expect(offer?.price.id).toBe("price_tea_100_now");
    expect(offer?.price.unit_amount).toBe(1100);
  });

  it("finds the product by price id alone when the line names no product", () => {
    expect(currentOffer({ price_id: "price_tea_250" }, catalog)?.price.id).toBe("price_tea_250");
  });

  it("maps a variant's line to the price that sells that variant", () => {
    const line = { description: "Wool socks", option_label: "Pair", price_id: "price_old", product_id: "prod_socks_s" };
    expect(currentOffer(line, catalog)?.price.id).toBe("price_socks_s");
  });

  it("maps a repriced variant, recorded by its combination, to the variant's current price", () => {
    const line: OrderLineLike = {
      description: "Shirt",
      option_label: "XL / Black",
      price_id: "price_xl_black_old",
      product_id: "prod_shirt_xl_black",
      quantity: 1,
    };
    expect(currentOffer(line, catalog)?.price.id).toBe("price_xl_black_now");
    const outcome = buyAgain([line], catalog, []);
    expect(outcome.added).toBe(1);
    expect(outcome.notAdded).toEqual([]);
    expect(outcome.cart.map((cartLine) => cartLine.price_id)).toEqual(["price_xl_black_now"]);
  });

  it("refuses to guess between a variant's prices when none is named like the recorded option", () => {
    const twoPrices: CatalogItem = {
      product: { id: "prod_shirt", name: "Shirt" },
      prices: [
        { id: "price_xl_single", currency: "usd", unit_amount: 3200, nickname: "Single", product_id: "prod_shirt_xl_black" },
        { id: "price_xl_pack", currency: "usd", unit_amount: 8000, nickname: "Three-pack", product_id: "prod_shirt_xl_black" },
      ],
    };
    const line = { option_label: "XL / Black", price_id: "price_xl_black_old", product_id: "prod_shirt_xl_black" };
    expect(currentOffer(line, [twoPrices])).toBeNull();
    expect(currentOffer({ ...line, option_label: "Three-pack" }, [twoPrices])?.price.id).toBe("price_xl_pack");
  });

  it("takes a product's only price for a line that recorded no option", () => {
    expect(currentOffer({ price_id: "price_bag_old", product_id: "prod_bag" }, catalog)?.price.id).toBe(
      "price_bag",
    );
  });

  it("refuses to guess between options", () => {
    // No option recorded, two options on sale: which one the buyer meant is unknown.
    expect(currentOffer({ price_id: "price_tea_old", product_id: "prod_tea" }, catalog)).toBeNull();
    // Two prices answer to the same name on the family.
    expect(currentOffer({ option_label: "Pair", price_id: "price_old", product_id: "prod_socks" }, catalog)).toBeNull();
  });

  it("finds nothing for an option or a product the store no longer sells", () => {
    expect(currentOffer({ ...teaLine, option_label: "1 kg" }, catalog)).toBeNull();
    expect(currentOffer(gone, catalog)).toBeNull();
    expect(currentOffer({ description: "Mystery" }, catalog)).toBeNull();
  });
});

describe("buyAgain", () => {
  it("adds what is still sold and names the discontinued item", () => {
    const outcome = buyAgain([bagLine, gone, teaLine], catalog, []);

    expect(outcome.added).toBe(2);
    expect(outcome.cart.map((line) => [line.price_id, line.quantity])).toEqual([
      ["price_bag", 2],
      ["price_tea_100_now", 1],
    ]);
    expect(outcome.notAdded).toEqual([{ name: "Matcha whisk", reason: "no_longer_sold" }]);
  });

  it("never adds a price the catalog does not offer now, at the price it offers now", () => {
    const outcome = buyAgain([teaLine], catalog, []);
    const [line] = outcome.cart;
    expect(line.price_id).not.toBe("price_tea_100_old");
    expect(line).toMatchObject({
      price_id: "price_tea_100_now",
      product_id: "prod_tea",
      product_name: "Green tea",
      option_label: "100 g",
      unit_amount: 1100,
      currency: "usd",
      product_uuid: "pl_tea",
    });
  });

  it("carries what the product page records: shipping, and stock with its pool", () => {
    const limited: CatalogItem = {
      product: { id: "prod_cap", name: "Cap" },
      prices: [{ id: "price_cap", currency: "usd", unit_amount: 1800, kliv: { available_quantity: 1 } }],
    };
    const outcome = buyAgain(
      [bagLine, { description: "Cap", price_id: "price_cap", product_id: "prod_cap", quantity: 3 }],
      [bag, limited],
      [],
    );
    expect(outcome.cart[0].ships).toBe(true);
    // Three were bought, one is left: the cart takes the one, as the product page would.
    expect(outcome.cart[1]).toMatchObject({ quantity: 1, max_quantity: 1, stock_product_id: "prod_cap" });
  });

  it("merges into a line the cart already holds", () => {
    const inCart: CartLine = {
      price_id: "price_bag",
      product_id: "prod_bag",
      product_name: "Canvas bag",
      unit_amount: 2500,
      currency: "usd",
      quantity: 1,
    };
    const outcome = buyAgain([bagLine], catalog, [inCart]);
    expect(outcome.cart).toHaveLength(1);
    expect(outcome.cart[0].quantity).toBe(3);
  });

  it("names a sold-out option rather than adding it", () => {
    const line = { description: "Wool socks", option_label: "Pair", price_id: "price_socks_m", product_id: "prod_socks_m" };
    const outcome = buyAgain([line, bagLine], catalog, []);
    expect(outcome.added).toBe(1);
    expect(outcome.notAdded).toEqual([{ name: "Wool socks, Pair", reason: "sold_out" }]);
  });

  it("names a line in another currency than the cart's", () => {
    const euroCart: CartLine[] = [
      { price_id: "price_eu", product_id: "prod_eu", product_name: "Mug", unit_amount: 900, currency: "eur", quantity: 1 },
    ];
    const outcome = buyAgain([bagLine], catalog, euroCart);
    expect(outcome.added).toBe(0);
    expect(outcome.cart).toBe(euroCart);
    expect(outcome.notAdded).toEqual([{ name: "Canvas bag", reason: "other_currency" }]);
  });

  it("leaves the cart as it was when nothing can be added", () => {
    const cart: CartLine[] = [];
    const outcome = buyAgain([gone, { ...teaLine, option_label: "1 kg" }], catalog, cart);
    expect(outcome.added).toBe(0);
    expect(outcome.cart).toBe(cart);
    expect(outcome.notAdded.map((entry) => entry.name)).toEqual(["Matcha whisk", "Green tea, 1 kg"]);
  });

  it("reports every line past a full cart instead of skipping it", () => {
    const many: CatalogItem[] = [];
    const lines: OrderLineLike[] = [];
    for (let i = 0; i < 52; i++) {
      many.push({ product: { id: `prod_${i}`, name: `Item ${i}` }, prices: [{ id: `price_${i}`, currency: "usd", unit_amount: 100 }] });
      lines.push({ description: `Item ${i}`, price_id: `price_${i}`, product_id: `prod_${i}`, quantity: 1 });
    }
    const outcome = buyAgain(lines, many, []);
    expect(outcome.added).toBe(50);
    expect(outcome.notAdded).toEqual([
      { name: "Item 50", reason: "cart_full" },
      { name: "Item 51", reason: "cart_full" },
    ]);
  });
});
