import { describe, expect, it } from "vitest";

import type { CartLine } from "@/lib/cart";
import type { CatalogPriceLike } from "@/lib/catalog";
import type { CatalogItem } from "@/lib/catalogClient";

import { checkoutCurrency, counterpart, otherCurrencies, remapCart, restoreLinesIn } from "./cartCurrency";

function price(id: string, currency: string, amount: number, extra: Partial<CatalogPriceLike> = {}): CatalogPriceLike {
  return { id, active: true, currency, unit_amount: amount, ...extra };
}

function item(id: string, prices: CatalogPriceLike[]): CatalogItem {
  return { product: { id, name: `Product ${id}` }, prices };
}

function line(priceId: string, productId: string, currency: string, extra: Partial<CartLine> = {}): CartLine {
  return {
    price_id: priceId,
    product_id: productId,
    product_name: `Product ${productId}`,
    unit_amount: 1000,
    currency,
    quantity: 2,
    ...extra,
  };
}

// A mug sold as separate prices per currency, a shirt family whose variants each sell in both,
// and a poster with one price carrying a euro amount (Stripe currency_options).
const usd = [
  item("mug", [price("mug_usd", "usd", 1500)]),
  item("shirt", [
    price("shirt_s_usd", "usd", 2000, { product_id: "shirt_s", nickname: "Small" }),
    price("shirt_l_usd", "usd", 2200, { product_id: "shirt_l", nickname: "Large" }),
  ]),
  item("poster", [price("poster_multi", "usd", 900)]),
];
const eur = [
  item("mug", [price("mug_eur", "eur", 1400)]),
  item("shirt", [
    price("shirt_l_eur", "eur", 2100, { product_id: "shirt_l", nickname: "Large" }),
    price("shirt_s_eur", "eur", 1900, { product_id: "shirt_s", nickname: "Small", kliv: { available_quantity: 3 } }),
  ]),
  item("poster", [price("poster_multi", "eur", 850)]),
];
const fromUsd = new Map([["usd", usd]]);

describe("counterpart", () => {
  it("finds the same product's price in the new currency", () => {
    expect(counterpart(line("mug_usd", "mug", "usd"), usd, eur, "eur")?.id).toBe("mug_eur");
  });

  it("keeps the variant and the option, never a sibling", () => {
    expect(counterpart(line("shirt_s_usd", "shirt", "usd"), usd, eur, "eur")?.id).toBe("shirt_s_eur");
    expect(counterpart(line("shirt_l_usd", "shirt", "usd"), usd, eur, "eur")?.id).toBe("shirt_l_eur");
  });

  it("finds a price with several currencies as itself", () => {
    const found = counterpart(line("poster_multi", "poster", "usd"), [], eur, "eur");
    expect(found).toMatchObject({ id: "poster_multi", currency: "eur", unit_amount: 850 });
  });

  it("is null when the product or the option has no price in the new currency", () => {
    expect(counterpart(line("mug_usd", "mug", "usd"), usd, [], "eur")).toBeNull();
    const noLarge = [item("shirt", [price("shirt_s_eur", "eur", 1900, { product_id: "shirt_s", nickname: "Small" })])];
    expect(counterpart(line("shirt_l_usd", "shirt", "usd"), usd, noLarge, "eur")).toBeNull();
  });

  it("is null when the line's own price isn't in its catalog any more", () => {
    expect(counterpart(line("mug_old", "mug", "usd"), usd, eur, "eur")).toBeNull();
  });

  it("is null when two prices sell one option, on either side", () => {
    const twoUnnamedUsd = [item("tip", [price("tip_5", "usd", 500), price("tip_10", "usd", 1000)])];
    const oneUnnamedEur = [item("tip", [price("tip_eur", "eur", 500)])];
    expect(counterpart(line("tip_5", "tip", "usd"), twoUnnamedUsd, oneUnnamedEur, "eur")).toBeNull();
    const oneUnnamedUsd = [item("tip", [price("tip_5", "usd", 500)])];
    const twoUnnamedEur = [item("tip", [price("tip_e5", "eur", 500), price("tip_e10", "eur", 1000)])];
    expect(counterpart(line("tip_5", "tip", "usd"), oneUnnamedUsd, twoUnnamedEur, "eur")).toBeNull();
  });

  it("ignores prices in other currencies and ones that can't be sold", () => {
    const mixed = [
      item("mug", [
        price("mug_gbp", "gbp", 1200),
        price("mug_eur_old", "eur", 1300, { active: false }),
        price("mug_eur", "eur", 1400),
      ]),
    ];
    expect(counterpart(line("mug_usd", "mug", "usd"), usd, mixed, "eur")?.id).toBe("mug_eur");
  });
});

describe("remapCart", () => {
  it("moves every line to the same item in the new currency, quantities and personalization kept", () => {
    const engraved = [{ key: "name", label: "Name", value: "Mia" }];
    const cart = [
      line("mug_usd", "mug", "usd", { personalization: engraved, quantity: 3 }),
      line("shirt_s_usd", "shirt", "usd", { option_label: "Small", max_quantity: 9, stock_product_id: "shirt_s" }),
      line("poster_multi", "poster", "usd"),
    ];
    const result = remapCart(cart, fromUsd, eur, "eur");
    expect(result.changed).toBe(true);
    expect(result.notSold).toEqual([]);
    expect(result.cart).toEqual([
      { ...cart[0], price_id: "mug_eur", unit_amount: 1400, currency: "eur" },
      { ...cart[1], price_id: "shirt_s_eur", unit_amount: 1900, currency: "eur", max_quantity: 3, stock_product_id: "shirt_s" },
      { ...cart[2], unit_amount: 850, currency: "eur" },
    ]);
  });

  it("drops a stock limit the new price doesn't have", () => {
    const cart = [line("shirt_l_usd", "shirt", "usd", { max_quantity: 2, stock_product_id: "shirt_l" })];
    const [moved] = remapCart(cart, fromUsd, eur, "eur").cart;
    expect(moved.max_quantity).toBeUndefined();
    expect(moved.stock_product_id).toBeUndefined();
  });

  it("takes out and names a line with no counterpart", () => {
    const cart = [line("mug_usd", "mug", "usd"), line("hat_usd", "hat", "usd", { product_name: "Hat" })];
    const result = remapCart(cart, fromUsd, eur, "eur");
    expect(result.cart.map((entry) => entry.price_id)).toEqual(["mug_eur"]);
    expect(result.notSold).toEqual(["Hat"]);
  });

  it("leaves a cart already in the currency unchanged", () => {
    const cart = [line("mug_eur", "mug", "eur")];
    const result = remapCart(cart, new Map(), eur, "eur");
    expect(result).toEqual({ cart, notSold: [], changed: false });
  });

  it("never merges two lines into one", () => {
    // Two US prices of one option would both map to the single euro one; the second is named.
    const usdTwo = [item("mug", [price("mug_usd", "usd", 1500, { nickname: "Blue" })])];
    const cart = [
      line("mug_usd", "mug", "usd", { option_label: "Blue" }),
      line("mug_eur", "mug", "eur", { option_label: "Blue", product_name: "Blue mug" }),
    ];
    const eurBlue = [item("mug", [price("mug_eur", "eur", 1400, { nickname: "Blue" })])];
    const result = remapCart(cart, new Map([["usd", usdTwo]]), eurBlue, "eur");
    expect(result.cart).toHaveLength(1);
    expect(result.notSold).toEqual(["Blue mug"]);
  });

  it("keeps the product, the option and the quantity of every line it moves (random stores)", () => {
    // A seeded generator: the same carts every run.
    let seed = 7;
    const next = (bound: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % bound;
    };
    for (let run = 0; run < 200; run++) {
      const products = 1 + next(4);
      const from: CatalogItem[] = [];
      const to: CatalogItem[] = [];
      const cart: CartLine[] = [];
      for (let p = 0; p < products; p++) {
        const fromPrices: CatalogPriceLike[] = [];
        const toPrices: CatalogPriceLike[] = [];
        const options = 1 + next(3);
        for (let o = 0; o < options; o++) {
          const variant = next(2) === 0 ? `p${p}` : `p${p}v${o}`;
          const nickname = next(3) === 0 ? null : `opt${next(2)}`;
          const shared = next(4) === 0;
          const id = `p${p}o${o}`;
          fromPrices.push(price(shared ? id : `${id}_usd`, "usd", 100 + o, { product_id: variant, nickname }));
          if (next(5) !== 0) {
            // The euro side sometimes renames, re-variants or drops an option. One Stripe price with
            // several currencies is one product and one name, so only a separate price can differ.
            const twisted = !shared && next(6) === 0;
            toPrices.push(price(shared ? id : `${id}_eur`, "eur", 90 + o, {
              product_id: twisted ? `${variant}x` : variant,
              nickname: twisted ? "other" : nickname,
            }));
          }
        }
        from.push(item(`p${p}`, fromPrices));
        to.push(item(`p${p}`, toPrices));
        const bought = fromPrices[next(fromPrices.length)];
        cart.push(line(bought.id as string, `p${p}`, "usd", { quantity: 1 + next(5), product_name: `p${p}` }));
      }
      const result = remapCart(cart, new Map([["usd", from]]), to, "eur");
      expect(result.cart.length + result.notSold.length).toBe(cart.length);
      for (const moved of result.cart) {
        const original = cart.find((entry) => entry.product_id === moved.product_id);
        expect(original).toBeDefined();
        if (original === undefined) continue;
        const was = from.find((entry) => entry.product.id === original.product_id)?.prices
          .find((entry) => entry.id === original.price_id);
        const now = to.find((entry) => entry.product.id === moved.product_id)?.prices
          .find((entry) => entry.id === moved.price_id);
        expect(moved.currency).toBe("eur");
        expect(moved.quantity).toBe(original.quantity);
        expect(now?.product_id).toBe(was?.product_id);
        expect(now?.nickname ?? null).toBe(was?.nickname ?? null);
      }
    }
  });
});

describe("otherCurrencies", () => {
  it("lists each other currency once", () => {
    const cart = [line("a", "a", "usd"), line("b", "b", "gbp"), line("c", "c", "usd"), line("d", "d", "eur")];
    expect(otherCurrencies(cart, "eur")).toEqual(["usd", "gbp"]);
    expect(otherCurrencies([], "eur")).toEqual([]);
  });
});

describe("checkoutCurrency", () => {
  it("is the cart's currency on a store where the buyer chooses one", () => {
    expect(checkoutCurrency([line("a", "a", "eur")], "eur")).toBe("eur");
    expect(checkoutCurrency([line("a", "a", "usd")], "eur")).toBe("usd");
  });

  it("is absent on a single-currency store, for an empty cart and for a mixed one", () => {
    expect(checkoutCurrency([line("a", "a", "usd")], null)).toBeUndefined();
    expect(checkoutCurrency([], "eur")).toBeUndefined();
    expect(checkoutCurrency([line("a", "a", "usd"), line("b", "b", "eur")], "eur")).toBeUndefined();
  });
});

describe("restoreLinesIn", () => {
  // The catalog read with no currency chosen: every price, each in its own currency.
  const everything = [
    item("mug", [...(usd[0].prices), ...(eur[0].prices)]),
    item("shirt", [...(usd[1].prices), ...(eur[1].prices)]),
    item("poster", [price("poster_multi", "usd", 900)]),
  ];

  it("moves a reminder's prices to the same items in the visit's currency", () => {
    const wanted = [{ price_id: "mug_usd", quantity: 2 }, { price_id: "shirt_l_usd", quantity: 1 }, { price_id: "poster_multi" }];
    expect(restoreLinesIn(wanted, everything, eur, "eur")).toEqual([
      { price_id: "mug_eur", quantity: 2 },
      { price_id: "shirt_l_eur", quantity: 1 },
      { price_id: "poster_multi" },
    ]);
  });

  it("keeps a price already in the visit's currency and leaves out one it can't find", () => {
    expect(restoreLinesIn([{ price_id: "mug_eur", quantity: 1 }, { price_id: "gone" }], everything, eur, "eur"))
      .toEqual([{ price_id: "mug_eur", quantity: 1 }]);
  });

  it("reads the source in the line's own currency, so the other currency's price isn't a rival option", () => {
    // Unfiltered, the mug holds a dollar and a euro price of the same (unnamed) option.
    expect(counterpart(line("mug_usd", "mug", "usd"), everything, eur, "eur")?.id).toBe("mug_eur");
  });
});
