import { beforeEach, describe, expect, it, vi } from "vitest";

import { commerce } from "@/lib/shared/kliv-commerce.js";

import { resetCurrencyChoice, setStoreCurrency, storeCurrencyChoice } from "@/lib/currency";

import {
  collectionLabel,
  getProductWithPrices,
  listCatalog,
  listCollectionItems,
  listCollections,
  refreshCatalog,
  resetCatalogCache,
  searchCatalog,
} from "./catalogClient";

vi.mock("@/lib/shared/kliv-commerce.js", () => ({
  commerce: {
    config: vi.fn(),
    catalog: { list: vi.fn() },
    collections: { list: vi.fn() },
    products: { search: vi.fn(), get: vi.fn() },
  },
}));

const bagPrice = {
  id: "price_bag",
  active: true,
  currency: "usd",
  unit_amount: 2500,
};

const catalogPage = {
  data: [
    {
      display_order: 1,
      product: {
        id: "prod_bag",
        name: "Canvas bag",
        kliv: { uuid: "pl_bag" },
      },
      prices: [bagPrice],
    },
    { display_order: 2, prices: [bagPrice] },
  ],
  has_more: false,
  next_cursor: null,
};

describe("catalogClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetCatalogCache();
    vi.mocked(commerce.catalog.list).mockResolvedValue(
      catalogPage as unknown as Awaited<
        ReturnType<typeof commerce.catalog.list>
      >,
    );
  });

  it("lists published one-time products and drops malformed entries", async () => {
    const items = await listCatalog();

    expect(commerce.catalog.list).toHaveBeenCalledWith({
      type: "one_time",
      limit: 100,
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      product: { name: "Canvas bag" },
      prices: [bagPrice],
    });
  });

  it("follows every catalog page without repeating a cursor", async () => {
    vi.mocked(commerce.catalog.list)
      .mockResolvedValueOnce({
        data: [
          {
            product: { id: "prod_bag", name: "Canvas bag" },
            prices: [bagPrice],
          },
        ],
        has_more: true,
        next_cursor: "next",
      } as unknown as Awaited<ReturnType<typeof commerce.catalog.list>>)
      .mockResolvedValueOnce({
        data: [{ product: { id: "prod_mug", name: "Mug" }, prices: [] }],
        has_more: false,
        next_cursor: null,
      } as unknown as Awaited<ReturnType<typeof commerce.catalog.list>>);

    expect((await listCatalog()).map((item) => item.product.id)).toEqual([
      "prod_bag",
      "prod_mug",
    ]);
    expect(commerce.catalog.list).toHaveBeenLastCalledWith({
      type: "one_time",
      limit: 100,
      starting_after: "next",
    });
  });

  it("shares one catalog request and retries after a failed request", async () => {
    vi.mocked(commerce.catalog.list).mockRejectedValueOnce(new Error("boom"));
    await expect(listCatalog()).rejects.toThrow("boom");

    vi.mocked(commerce.catalog.list).mockResolvedValue(
      catalogPage as unknown as Awaited<
        ReturnType<typeof commerce.catalog.list>
      >,
    );
    const [first, second] = await Promise.all([listCatalog(), listCatalog()]);
    expect(first).toBe(second);
    expect(commerce.catalog.list).toHaveBeenCalledTimes(2);
  });

  it("resolves a search hit's prices from the catalog", async () => {
    vi.mocked(commerce.products.search).mockResolvedValue({
      data: [{ id: "prod_bag", name: "Canvas bag" }],
      has_more: false,
      next_cursor: null,
    } as unknown as Awaited<ReturnType<typeof commerce.products.search>>);

    const result = await searchCatalog("bag");
    expect(commerce.products.search).toHaveBeenCalledWith({
      q: "bag",
      limit: 24,
      starting_after: undefined,
    });
    expect(result.items[0].prices).toEqual([bagPrice]);
  });

  it("keeps a listed search hit that has no sellable price", async () => {
    vi.mocked(commerce.catalog.list).mockResolvedValue({
      data: [
        {
          product: { id: "prod_x", name: "Mystery" },
          prices: [],
        },
      ],
      has_more: false,
      next_cursor: null,
    } as unknown as Awaited<ReturnType<typeof commerce.catalog.list>>);
    vi.mocked(commerce.products.search).mockResolvedValue({
      data: [{ id: "prod_x", name: "Mystery" }],
      has_more: true,
      next_cursor: "cur_2",
    } as unknown as Awaited<ReturnType<typeof commerce.products.search>>);

    const result = await searchCatalog("mystery", { startingAfter: "cur_1" });
    expect(result.items[0].prices).toEqual([]);
    expect(result.nextCursor).toBe("cur_2");
    expect(commerce.products.search).toHaveBeenCalledWith({
      q: "mystery",
      limit: 24,
      starting_after: "cur_1",
    });
  });

  it("drops search hits that are not in the published catalog", async () => {
    vi.mocked(commerce.products.search).mockResolvedValue({
      data: [{ id: "prod_archived", name: "Archived product" }],
      has_more: false,
      next_cursor: null,
    } as unknown as Awaited<ReturnType<typeof commerce.products.search>>);

    expect((await searchCatalog("archived")).items).toEqual([]);
  });

  it("answers a shelved product from the listing without a second request", async () => {
    const item = await getProductWithPrices("prod_bag");

    expect(item?.product.name).toBe("Canvas bag");
    expect(item?.prices).toEqual([bagPrice]);
    expect(commerce.products.get).not.toHaveBeenCalled();
  });

  it("resolves a product addressed by its Kliv uuid", async () => {
    const item = await getProductWithPrices("pl_bag");

    expect(item?.product.id).toBe("prod_bag");
    expect(item?.prices).toEqual([bagPrice]);
    expect(commerce.products.get).not.toHaveBeenCalled();
  });

  it("returns a product with no prices when it is absent from the listing", async () => {
    vi.mocked(commerce.products.get).mockResolvedValue({
      id: "prod_x",
      name: "Archive print",
    } as unknown as Awaited<ReturnType<typeof commerce.products.get>>);

    expect((await getProductWithPrices("prod_x"))?.prices).toEqual([]);
  });

  it("returns null for a product payload with no id or name", async () => {
    vi.mocked(commerce.products.get).mockResolvedValue(
      {} as unknown as Awaited<ReturnType<typeof commerce.products.get>>,
    );
    expect(await getProductWithPrices("prod_missing")).toBeNull();
  });
});

describe("collections", () => {
  const page = {
    data: [
      {
        name: "storefront_onetime.wear",
        description: "Wear",
        total_items: 3,
      },
      {
        name: "storefront_onetime.carry",
        description: null,
        total_items: 4,
      },
      { description: "Nameless", total_items: 1 },
    ],
    has_more: false,
    next_cursor: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resetCatalogCache();
    vi.mocked(commerce.collections.list).mockResolvedValue(
      page as unknown as Awaited<ReturnType<typeof commerce.collections.list>>,
    );
  });

  it("reads the shopper-facing label from description, never from the lookup key", () => {
    // A seeded collection's `title` is stored as its description. The name is a key the
    // installer namespaced and no shopper should ever read.
    expect(
      collectionLabel({ name: "storefront_onetime.wear", description: "Wear" }),
    ).toBe("Wear");
  });

  it("falls back to the key rather than rendering a nav entry with no words", () => {
    expect(collectionLabel({ name: "seasonal", description: null })).toBe(
      "seasonal",
    );
    expect(collectionLabel({ name: "seasonal", description: "" })).toBe(
      "seasonal",
    );
  });

  it("lists published collections and drops an entry with no key to filter by", async () => {
    const found = await listCollections();

    expect(found).toEqual([
      { name: "storefront_onetime.wear", label: "Wear", totalItems: 3 },
      {
        name: "storefront_onetime.carry",
        label: "storefront_onetime.carry",
        totalItems: 4,
      },
    ]);
  });

  it("asks once however many pages ask for it", async () => {
    await Promise.all([listCollections(), listCollections()]);
    await listCollections();

    // The shop's front page is allowed exactly one collections call, and browse arriving from
    // it must cost nothing.
    expect(commerce.collections.list).toHaveBeenCalledTimes(1);
    expect(commerce.collections.list).toHaveBeenCalledWith({ limit: 50 });
  });

  it("drops the memo on failure so the next page can try again", async () => {
    vi.mocked(commerce.collections.list).mockRejectedValueOnce(
      new Error("collections unavailable"),
    );

    await expect(listCollections()).rejects.toThrow("collections unavailable");
    expect(await listCollections()).toHaveLength(2);
    expect(commerce.collections.list).toHaveBeenCalledTimes(2);
  });

  it("asks the catalog for one shelf, in the merchant's order, capped at the limit", async () => {
    vi.mocked(commerce.catalog.list).mockResolvedValue(
      catalogPage as unknown as Awaited<
        ReturnType<typeof commerce.catalog.list>
      >,
    );

    const items = await listCollectionItems("storefront_onetime.wear", 4);

    expect(commerce.catalog.list).toHaveBeenCalledWith({
      collection: "storefront_onetime.wear",
      type: "one_time",
      limit: 4,
    });
    // The malformed second entry of the fixture is dropped here exactly as it is in the
    // unfiltered listing — one mapper, one set of rules.
    expect(items.map((item) => item.product.id)).toEqual(["prod_bag"]);
  });

  it("rejects rather than reporting an empty shelf when the collection does not resolve", async () => {
    vi.mocked(commerce.catalog.list).mockRejectedValue(
      new Error("collection not found"),
    );

    // The server answers not_found on purpose: a mistyped name must be visible instead of
    // looking like a shop with nothing in it.
    await expect(listCollectionItems("nope", 4)).rejects.toThrow(
      "collection not found",
    );
  });
});

describe("in the buyer's currency", () => {
  beforeEach(() => {
    resetCatalogCache();
    resetCurrencyChoice();
    localStorage.clear();
    vi.mocked(commerce.catalog.list).mockReset();
    vi.mocked(commerce.catalog.list).mockResolvedValue(
      catalogPage as unknown as Awaited<ReturnType<typeof commerce.catalog.list>>,
    );
    vi.mocked(commerce.config).mockResolvedValue({
      currencies: { offered: ["usd", "eur"], primary: "usd" },
    } as unknown as Awaited<ReturnType<typeof commerce.config>>);
  });

  it("asks for no currency on a store that offers one", async () => {
    vi.mocked(commerce.config).mockResolvedValue({
      currencies: { offered: ["usd"], primary: "usd" },
    } as unknown as Awaited<ReturnType<typeof commerce.config>>);
    await listCatalog();
    expect(commerce.catalog.list).toHaveBeenCalledWith({ type: "one_time", limit: 100 });
  });

  it("reads every listing in the visit's currency", async () => {
    const chosen = (await storeCurrencyChoice()).currency;
    expect(chosen).not.toBeNull();
    await listCatalog();
    await listCollectionItems("wear", 4);
    expect(commerce.catalog.list).toHaveBeenNthCalledWith(1, { type: "one_time", limit: 100, currency: chosen });
    expect(commerce.catalog.list).toHaveBeenNthCalledWith(2, {
      collection: "wear",
      type: "one_time",
      limit: 4,
      currency: chosen,
    });
  });

  it("keeps one memo per currency and never serves one currency's listing as another's", async () => {
    await storeCurrencyChoice();
    setStoreCurrency("usd");
    await listCatalog();
    await listCatalog();
    expect(commerce.catalog.list).toHaveBeenCalledTimes(1);

    setStoreCurrency("eur");
    await listCatalog();
    expect(commerce.catalog.list).toHaveBeenCalledTimes(2);
    expect(commerce.catalog.list).toHaveBeenLastCalledWith({ type: "one_time", limit: 100, currency: "eur" });

    setStoreCurrency("usd");
    await listCatalog();
    expect(commerce.catalog.list).toHaveBeenCalledTimes(2);
  });

  it("reads a named currency without changing the visit's", async () => {
    await storeCurrencyChoice();
    setStoreCurrency("usd");
    await listCatalog("eur");
    expect(commerce.catalog.list).toHaveBeenLastCalledWith({ type: "one_time", limit: 100, currency: "eur" });
    await listCatalog(null);
    expect(commerce.catalog.list).toHaveBeenLastCalledWith({ type: "one_time", limit: 100 });
  });

  it("refreshes only the visit's currency", async () => {
    await storeCurrencyChoice();
    setStoreCurrency("eur");
    await listCatalog();
    await listCatalog("usd");
    await refreshCatalog();
    expect(commerce.catalog.list).toHaveBeenCalledTimes(3);
    expect(commerce.catalog.list).toHaveBeenLastCalledWith({ type: "one_time", limit: 100, currency: "eur" });
    await listCatalog("usd");
    expect(commerce.catalog.list).toHaveBeenCalledTimes(3);
  });
});
