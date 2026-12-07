import { describe, expect, it } from "vitest";

import type { CartLine } from "./cart";
import { restoreCart } from "./cartRestore";
import type { CatalogItem } from "./catalogClient";

const tea: CatalogItem = {
  product: { id: "prod_tea", name: "Green tea" },
  prices: [
    { id: "price_tea_100", active: true, currency: "usd", unit_amount: 1100, nickname: "100 g" },
    { id: "price_tea_old", active: false, currency: "usd", unit_amount: 900 },
  ],
};
const mug: CatalogItem = {
  product: { id: "prod_mug", name: "Blue mug" },
  prices: [{ id: "price_mug", active: true, currency: "usd", unit_amount: 1900, kliv: { available_quantity: 2 } }],
};
const vase: CatalogItem = {
  product: { id: "prod_vase", name: "Vase" },
  prices: [{ id: "price_vase", active: true, currency: "usd", unit_amount: 4000, kliv: { available_quantity: 0 } }],
};
const print: CatalogItem = {
  product: { id: "prod_print", name: "Print" },
  prices: [{ id: "price_print_eur", active: true, currency: "eur", unit_amount: 3000 }],
};
const engraved: CatalogItem = {
  product: {
    id: "prod_engraved", name: "Engraved mug",
    kliv: { personalization_fields: [{ key: "engraving", label: "Engraving", required: true, max_length: 40 }] },
  },
  prices: [{ id: "price_engraved", active: true, currency: "usd", unit_amount: 2500 }],
};
const tagged: CatalogItem = {
  product: {
    id: "prod_tagged", name: "Gift box",
    kliv: { personalization_fields: [{ key: "gift_tag", label: "Gift tag", required: false, max_length: 60 }] },
  },
  prices: [{ id: "price_tagged", active: true, currency: "usd", unit_amount: 3500 }],
};
const catalog = [tea, mug, vase, print, engraved, tagged];

describe("restoreCart", () => {
  it("adds each line at today's price, capped by today's stock", () => {
    const cart = restoreCart([], [{ price_id: "price_tea_100", quantity: 3 }, { price_id: "price_mug", quantity: 5 }], catalog);
    expect(cart.map(({ price_id, quantity, unit_amount }) => ({ price_id, quantity, unit_amount }))).toEqual([
      { price_id: "price_tea_100", quantity: 3, unit_amount: 1100 },
      { price_id: "price_mug", quantity: 2, unit_amount: 1900 },
    ]);
    expect(cart[0].option_label).toBe("100 g");
  });

  it("drops unknown, archived, sold-out and other-currency prices quietly", () => {
    const cart = restoreCart([], [
      { price_id: "price_gone", quantity: 1 },
      { price_id: "price_tea_old", quantity: 1 },
      { price_id: "price_vase", quantity: 1 },
      { price_id: "price_mug", quantity: 1 },
      { price_id: "price_print_eur", quantity: 1 },
    ], catalog);
    expect(cart.map((line) => line.price_id)).toEqual(["price_mug"]);
  });

  it("leaves out a product that asks for personalization, required or optional", () => {
    const cart = restoreCart([], [
      { price_id: "price_engraved", quantity: 2 },
      { price_id: "price_tagged", quantity: 1 },
      { price_id: "price_mug", quantity: 1 },
    ], catalog);
    expect(cart.map((line) => line.price_id)).toEqual(["price_mug"]);
  });

  it("leaves a line already in the cart as the shopper has it", () => {
    const inCart: CartLine = {
      price_id: "price_tea_100", product_id: "prod_tea", product_name: "Green tea",
      unit_amount: 1100, currency: "usd", quantity: 1,
    };
    const cart = restoreCart([inCart], [{ price_id: "price_tea_100", quantity: 4 }], catalog);
    expect(cart).toEqual([inCart]);
  });

  it("looks past lines it can't add, as long as the cart has room", () => {
    const gone = Array.from({ length: 60 }, (_, i) => ({ price_id: `price_gone_${i}`, quantity: 1 }));
    const cart = restoreCart([], [...gone, { price_id: "price_mug", quantity: 1 }], catalog);
    expect(cart.map((line) => line.price_id)).toEqual(["price_mug"]);
  });
});
