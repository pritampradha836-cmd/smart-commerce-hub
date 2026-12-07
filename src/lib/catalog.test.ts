import { describe, expect, it } from "vitest";

import {
  cartLineFor,
  leadPrice,
  MAX_GALLERY_IMAGES,
  primaryImage,
  productImages,
  sellablePrices,
  soldOut,
  sortItems,
  type CatalogPriceLike,
  type CatalogProductLike,
} from "./catalog";

const price = (over: Partial<CatalogPriceLike> = {}): CatalogPriceLike => ({
  id: "price_1",
  active: true,
  currency: "usd",
  unit_amount: 1000,
  ...over,
});

describe("productImages", () => {
  it("orders the gallery by display_order", () => {
    const product: CatalogProductLike = {
      kliv: {
        gallery: [
          { url: "b.png", display_order: 2 },
          { url: "a.png", display_order: 1 },
        ],
      },
    };
    expect(productImages(product)).toEqual(["a.png", "b.png"]);
  });

  it("keeps declaration order for gallery entries with no display_order", () => {
    const product: CatalogProductLike = {
      kliv: { gallery: [{ url: "first.png" }, { url: "second.png" }] },
    };
    expect(productImages(product)).toEqual(["first.png", "second.png"]);
  });

  it("sorts ordered entries ahead of unordered ones", () => {
    const product: CatalogProductLike = {
      kliv: { gallery: [{ url: "loose.png" }, { url: "ordered.png", display_order: 5 }] },
    };
    expect(productImages(product)).toEqual(["ordered.png", "loose.png"]);
  });

  it("appends plain images after the gallery and de-duplicates", () => {
    const product: CatalogProductLike = {
      images: ["a.png", "c.png"],
      kliv: { gallery: [{ url: "a.png" }] },
    };
    expect(productImages(product)).toEqual(["a.png", "c.png"]);
  });

  it("skips empty and non-string urls", () => {
    const product = {
      images: ["", "good.png"],
      kliv: { gallery: [{ url: undefined }] },
    } as CatalogProductLike;
    expect(productImages(product)).toEqual(["good.png"]);
  });

  it("caps the number of images", () => {
    const product: CatalogProductLike = {
      images: Array.from({ length: MAX_GALLERY_IMAGES + 5 }, (_v, i) => `i${i}.png`),
    };
    expect(productImages(product)).toHaveLength(MAX_GALLERY_IMAGES);
  });

  it("returns no primary image for a product with none", () => {
    expect(primaryImage({})).toBeNull();
    expect(primaryImage({ images: ["only.png"] })).toBe("only.png");
  });
});

describe("sellablePrices", () => {
  it("returns nothing for an undefined price list", () => {
    expect(sellablePrices(undefined)).toEqual([]);
  });

  it("drops inactive prices", () => {
    expect(sellablePrices([price({ active: false })])).toEqual([]);
  });

  it("drops recurring prices, which mode=payment cannot check out", () => {
    expect(sellablePrices([price({ recurring: { interval: "month" } })])).toEqual([]);
  });

  it("drops prices with no fixed unit amount", () => {
    expect(sellablePrices([price({ unit_amount: null })])).toEqual([]);
  });

  it("drops prices with no id or currency", () => {
    expect(sellablePrices([price({ id: "" }), price({ currency: undefined })])).toEqual([]);
  });

  it("keeps an active one-time price and carries its nickname", () => {
    expect(sellablePrices([price({ nickname: "Large" })])).toEqual([
      {
        id: "price_1",
        currency: "usd",
        unit_amount: 1000,
        nickname: "Large",
        available: null,
        product_id: null,
      },
    ]);
  });

  it("treats a price with no explicit active flag as sellable", () => {
    expect(sellablePrices([price({ active: undefined })])).toHaveLength(1);
  });
});

describe("leadPrice", () => {
  it("picks the cheapest sellable price", () => {
    const lead = leadPrice([
      price({ id: "a", unit_amount: 3000 }),
      price({ id: "b", unit_amount: 1500 }),
    ]);
    expect(lead?.id).toBe("b");
  });

  it("is null when nothing is sellable", () => {
    expect(leadPrice([price({ active: false })])).toBeNull();
    expect(leadPrice([])).toBeNull();
  });

  it("handles a free (zero-amount) price", () => {
    expect(leadPrice([price({ unit_amount: 0 })])?.unit_amount).toBe(0);
  });
});

describe("sortItems", () => {
  const items = [
    { display_order: 2, product: { name: "Bag" }, prices: [price({ unit_amount: 3000 })] },
    { display_order: 1, product: { name: "Cup" }, prices: [price({ unit_amount: 1000 })] },
    { display_order: 3, product: { name: "Art" }, prices: [] },
  ];

  it("respects the merchant's display order under 'featured'", () => {
    expect(sortItems(items, "featured").map((i) => i.product.name)).toEqual(["Cup", "Bag", "Art"]);
  });

  it("sorts by price ascending, with unpriced items last", () => {
    expect(sortItems(items, "price_asc").map((i) => i.product.name)).toEqual(["Cup", "Bag", "Art"]);
  });

  it("sorts by price descending, with unpriced items still last", () => {
    expect(sortItems(items, "price_desc").map((i) => i.product.name)).toEqual(["Bag", "Cup", "Art"]);
  });

  it("sorts by name", () => {
    expect(sortItems(items, "name").map((i) => i.product.name)).toEqual(["Art", "Bag", "Cup"]);
  });

  it("puts items with no display_order after those that have one", () => {
    const mixed = [{ product: { name: "Loose" } }, { display_order: 9, product: { name: "Set" } }];
    expect(sortItems(mixed, "featured").map((i) => i.product.name)).toEqual(["Set", "Loose"]);
  });

  it("does not mutate the input array", () => {
    const original = [...items];
    sortItems(items, "name");
    expect(items).toEqual(original);
  });
});

describe("stock on sellable prices", () => {
  it("reads the limit and the product that owns the stock", () => {
    const [resolved] = sellablePrices([
      price({ product_id: "prod_variant", kliv: { available_quantity: 2 } }),
    ]);
    expect(resolved.available).toBe(2);
    expect(resolved.product_id).toBe("prod_variant");
  });

  it("reads no limit when the price carries none", () => {
    const [resolved] = sellablePrices([price()]);
    expect(resolved.available).toBeNull();
    expect(resolved.product_id).toBeNull();
  });

  it("is sold out only when every sellable price is at zero", () => {
    const zero = price({ kliv: { available_quantity: 0 } });
    expect(soldOut([zero])).toBe(true);
    expect(soldOut([zero, price({ id: "price_2" })])).toBe(false);
    expect(soldOut([])).toBe(false);
  });
});

describe("cartLineFor", () => {
  const product = {
    id: "prod_socks",
    name: "Wool socks",
    images: ["https://img.example/socks.jpg"],
    kliv: { uuid: "pl_socks", ships: true },
  };

  it("records the option, the stock pool, the image, the uuid and shipping", () => {
    const [named] = sellablePrices([
      price({ id: "price_pack", nickname: "Three-pack", product_id: "prod_socks_v", kliv: { available_quantity: 4 } }),
    ]);
    expect(cartLineFor(product, named, 2)).toEqual({
      price_id: "price_pack",
      product_id: "prod_socks",
      product_name: "Wool socks",
      unit_amount: 1000,
      currency: "usd",
      quantity: 2,
      option_label: "Three-pack",
      max_quantity: 4,
      stock_product_id: "prod_socks_v",
      image_url: "https://img.example/socks.jpg",
      product_uuid: "pl_socks",
      ships: true,
    });
  });

  it("records no limit, no option and no shipping a product does not have", () => {
    const [plain] = sellablePrices([price()]);
    expect(cartLineFor({ id: "prod_card", name: "Gift card" }, plain, 1)).toEqual({
      price_id: "price_1",
      product_id: "prod_card",
      product_name: "Gift card",
      unit_amount: 1000,
      currency: "usd",
      quantity: 1,
    });
  });

  it("counts a limited price without its own product against the product's stock", () => {
    const [limited] = sellablePrices([price({ kliv: { available_quantity: 0 } })]);
    expect(cartLineFor({ id: "prod_card", name: "Gift card" }, limited, 1)).toMatchObject({
      max_quantity: 0,
      stock_product_id: "prod_card",
    });
  });
});

describe("pre-orders", () => {
  it("reads the ships-around date and ignores anything that isn't one", async () => {
    const { preorderShipsOn } = await import("@/lib/catalog");
    expect(preorderShipsOn({ kliv: { preorder: { ships_on: "2027-03-03" } } })).toBe("2027-03-03");
    expect(preorderShipsOn({ kliv: { preorder: null } })).toBeNull();
    expect(preorderShipsOn({ kliv: { preorder: { ships_on: "soon" } } })).toBeNull();
    expect(preorderShipsOn({})).toBeNull();
  });

  it("labels the date short, with the year only when it isn't this year", async () => {
    const { shipsAroundLabel } = await import("@/lib/catalog");
    expect(shipsAroundLabel("2027-03-03", new Date(Date.UTC(2027, 0, 1)))).toBe("Mar 3");
    expect(shipsAroundLabel("2028-03-03", new Date(Date.UTC(2027, 0, 1)))).toBe("Mar 3, 2028");
  });

  it("a cart ships together at its latest pre-order date", async () => {
    const { latestShipsAround } = await import("@/lib/catalog");
    expect(latestShipsAround([{}, { ships_around: "2027-03-03" }, { ships_around: "2027-04-01" }])).toBe("2027-04-01");
    expect(latestShipsAround([{}, {}])).toBeNull();
  });

  it("a pre-order's cart line carries its date", async () => {
    const { cartLineFor } = await import("@/lib/catalog");
    const line = cartLineFor(
      { id: "prod_spring", name: "Spring tea", kliv: { preorder: { ships_on: "2027-03-03" } } },
      { id: "price_spring", currency: "usd", unit_amount: 1900, nickname: null, available: null, product_id: null },
      1,
    );
    expect(line.ships_around).toBe("2027-03-03");
  });
});
