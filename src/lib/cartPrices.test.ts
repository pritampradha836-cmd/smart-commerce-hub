import { describe, expect, it } from "vitest";
import { addLine, loadCart, saveCart, subtotal, toLineItems, type CartLine } from "./cart";
import { cartLineFor, leadPrice, sellablePrices, sortItems } from "./catalog";
import { refreshCartPrices } from "./cartPrices";
import { remapCart } from "./cartCurrency";

const line: CartLine = { price_id: "regular", product_id: "fern", product_name: "Fern", unit_amount: 2400, currency: "usd", quantity: 2 };
const price = { id: "regular", unit_amount: 2400, currency: "usd", sale_amount: 1800, sale_ends_at: 4_102_444_800 };
const product = { id: "fern", name: "Fern" };
const catalog = [{ product, prices: [price] }];

describe("cart sale prices", () => {
  it("refreshes existing carts at the catalog boundary, then preserves the base checkout id", () => {
    const cart = refreshCartPrices([line], catalog);
    expect(cart[0]).toMatchObject({ unit_amount: 2400, sale_amount: 1800 });
    expect(subtotal(cart)).toBe(3600);
    expect(toLineItems(cart)).toEqual([{ price_id: "regular", quantity: 2 }]);
    expect(refreshCartPrices(cart, catalog)).toBe(cart);
  });

  it("carries sale facts through add, persistence and merge, including clearing a canceled sale", () => {
    const key = "storefront.test.sale";
    const saved = localStorage.getItem(key);
    try {
      const added = cartLineFor(product, sellablePrices([price])[0], 2);
      saveCart([added], key);
      expect(loadCart(key)[0]).toMatchObject({ unit_amount: 2400, sale_amount: 1800, sale_ends_at: price.sale_ends_at });
      expect(subtotal(loadCart(key))).toBe(3600);
      const merged = addLine([added], { ...line, quantity: 1 });
      expect(merged.ok).toBe(true);
      if (!merged.ok) throw new Error("same currency must merge");
      expect(subtotal(merged.cart)).toBe(7200);
      expect(merged.cart[0].sale_amount).toBeUndefined();
    } finally {
      if (saved === null) localStorage.removeItem(key);
      else localStorage.setItem(key, saved);
    }
  });

  it("clears ended and canceled sales and leaves missing or other-currency prices untouched", () => {
    const saleLine = { ...line, sale_amount: 1800, sale_ends_at: price.sale_ends_at };
    for (const prices of [[{ ...price, sale_ends_at: 1 }], [{ id: price.id, unit_amount: 2400, currency: "usd" }]]) {
      const refreshed = refreshCartPrices([saleLine], [{ product, prices }]);
      expect(subtotal(refreshed)).toBe(4800);
      expect(refreshed[0].sale_amount).toBeUndefined();
    }
    const cart = [saleLine];
    expect(refreshCartPrices(cart, [])).toBe(cart);
    expect(refreshCartPrices(cart, [{ product, prices: [{ ...price, currency: "eur" }] }])).toBe(cart);
    expect(refreshCartPrices(cart, [{ product: { id: "wrong", name: "Other" }, prices: [price] }])).toBe(cart);
    expect(subtotal([{ ...saleLine, sale_ends_at: 1 }])).toBe(4800);
  });

  it("moves sale snapshots to the target currency's own offer", () => {
    const target = [{ product, prices: [{ ...price, currency: "eur", unit_amount: 2000, sale_amount: 1500 }] }];
    const moved = remapCart([line], new Map([["usd", catalog]]), target, "eur");
    expect(moved.changed).toBe(true);
    expect(moved.cart[0]).toMatchObject({ currency: "eur", unit_amount: 2000, sale_amount: 1500 });
    expect(subtotal(moved.cart)).toBe(3000);
    const cleared = remapCart(moved.cart, new Map([["eur", target]]), [{ product, prices: [{ ...price, sale_amount: null }] }], "usd");
    expect(cleared.cart[0].sale_amount).toBeUndefined();
    expect(subtotal(cleared.cart)).toBe(4800);
  });

  it("uses charged amounts for lead options and price sorting", () => {
    const other = { id: "other", unit_amount: 2000, currency: "usd" };
    expect(leadPrice([other, price])?.id).toBe(price.id);
    const items = [ { product: { id: "other", name: "Other" }, prices: [other] }, ...catalog ];
    expect(sortItems(items, "price_asc")[0].product.id).toBe("fern");
    expect(sortItems(items, "price_desc")[0].product.id).toBe("other");
  });
  it("uses a single supplied instant for option ordering and the subtotal", () => {
    const end = 1_900_000_000;
    const timed = { ...price, sale_ends_at: end };
    const other = { id: "other", unit_amount: 2000, currency: "usd" };
    expect(leadPrice([timed, other], end * 1000 - 1)?.id).toBe(price.id);
    expect(leadPrice([timed, other], end * 1000)?.id).toBe("other");
    expect(subtotal([{ ...line, sale_amount: 1800, sale_ends_at: end }], end * 1000 - 1)).toBe(3600);
    expect(subtotal([{ ...line, sale_amount: 1800, sale_ends_at: end }], end * 1000)).toBe(4800);
  });

});
