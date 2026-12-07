import { beforeEach, describe, expect, it, vi } from "vitest";

import { commerce } from "@/lib/shared/kliv-commerce.js";

import { loadCart, saveCart, type CartLine } from "@/lib/cart";
import { resetCatalogCache } from "@/lib/catalogClient";
import { currentChoice, resetCurrencyChoice, setStoreCurrency, storeCurrencyChoice } from "@/lib/currency";

import {
  clearCurrencyChange,
  lastCurrencyChange,
  alignCart,
  cartInCurrency,
  switchCurrency,
} from "./useStoreCurrency";

vi.mock("@/lib/shared/kliv-commerce.js", () => ({
  commerce: { config: vi.fn(), catalog: { list: vi.fn() } },
}));

type ListArgs = { currency?: string };

const mugIn: Record<string, { id: string; amount: number }> = {
  usd: { id: "mug_usd", amount: 1500 },
  eur: { id: "mug_eur", amount: 1400 },
};

function page(currency: string) {
  const mug = mugIn[currency];
  return {
    data: [
      {
        product: { id: "mug", name: "Mug" },
        prices: [{ id: mug.id, active: true, currency, unit_amount: mug.amount, product_id: "mug" }],
      },
    ],
    has_more: false,
  };
}

const usdLine: CartLine = {
  price_id: "mug_usd",
  product_id: "mug",
  product_name: "Mug",
  unit_amount: 1500,
  currency: "usd",
  quantity: 2,
};

describe("switchCurrency", () => {
  beforeEach(async () => {
    resetCatalogCache();
    resetCurrencyChoice();
    clearCurrencyChange();
    localStorage.clear();
    vi.mocked(commerce.config).mockResolvedValue({
      currencies: { offered: ["usd", "eur"], primary: "usd" },
    } as Awaited<ReturnType<typeof commerce.config>>);
    vi.mocked(commerce.catalog.list).mockReset();
    vi.mocked(commerce.catalog.list).mockImplementation(
      (async (args: ListArgs) => page(args.currency ?? "usd")) as unknown as typeof commerce.catalog.list,
    );
    await storeCurrencyChoice();
    setStoreCurrency("usd");
    saveCart([usdLine]);
  });

  it("moves the cart to the same items in the new currency, then switches", async () => {
    expect(await switchCurrency("eur")).toBe(true);
    expect(currentChoice()?.currency).toBe("eur");
    expect(loadCart()).toEqual([{ ...usdLine, price_id: "mug_eur", unit_amount: 1400, currency: "eur" }]);
    expect(lastCurrencyChange()).toEqual({ currency: "eur", notSold: [] });
  });

  it("refuses a currency the store doesn't offer and leaves the cart", async () => {
    expect(await switchCurrency("gbp")).toBe(false);
    expect(currentChoice()?.currency).toBe("usd");
    expect(loadCart()).toEqual([usdLine]);
    expect(lastCurrencyChange()).toBeNull();
  });

  it("leaves the cart and the currency as they were when the catalog can't be read", async () => {
    vi.mocked(commerce.catalog.list).mockRejectedValue(new Error("offline"));
    await expect(switchCurrency("eur")).rejects.toThrow("offline");
    expect(currentChoice()?.currency).toBe("usd");
    expect(loadCart()).toEqual([usdLine]);
  });

  it("switches an empty cart without reading the catalog", async () => {
    saveCart([]);
    expect(await switchCurrency("eur")).toBe(true);
    expect(commerce.catalog.list).not.toHaveBeenCalled();
    expect(lastCurrencyChange()).toBeNull();
  });

  it("never lets an older move overwrite a newer switch", async () => {
    // The visit starts aligning a euro cart into dollars, and the dollar catalog is slow.
    const eurLine: CartLine = { ...usdLine, price_id: "mug_eur", unit_amount: 1400, currency: "eur" };
    saveCart([eurLine]);
    let releaseUsd: () => void = () => undefined;
    const usdHeld = new Promise<void>((resolve) => { releaseUsd = resolve; });
    vi.mocked(commerce.catalog.list).mockImplementation(
      (async (args: ListArgs) => {
        if (args.currency === "usd") await usdHeld;
        return page(args.currency ?? "usd");
      }) as unknown as typeof commerce.catalog.list,
    );
    const cancel = alignCart("usd");
    // The buyer picks euros meanwhile: the cart is already in euros, so the switch completes.
    expect(await switchCurrency("eur")).toBe(true);
    releaseUsd();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(currentChoice()?.currency).toBe("eur");
    expect(loadCart()).toEqual([eurLine]);
    cancel();
  });

  it("reads a currency the cart gained while its catalogs loaded, rather than dropping the line", async () => {
    let releaseEur: () => void = () => undefined;
    const eurHeld = new Promise<void>((resolve) => { releaseEur = resolve; });
    const gbpPage = {
      data: [{ product: { id: "mug", name: "Mug" }, prices: [{ id: "mug_gbp", active: true, currency: "gbp", unit_amount: 1300, product_id: "mug" }] }],
      has_more: false,
    };
    vi.mocked(commerce.catalog.list).mockImplementation(
      (async (args: ListArgs) => {
        if (args.currency === "eur") await eurHeld;
        return args.currency === "gbp" ? gbpPage : page(args.currency ?? "usd");
      }) as unknown as typeof commerce.catalog.list,
    );
    const switching = switchCurrency("eur");
    await new Promise((resolve) => setTimeout(resolve, 0));
    // Another tab puts a pound-priced mug in the cart meanwhile.
    saveCart([usdLine, { ...usdLine, price_id: "mug_gbp", unit_amount: 1300, currency: "gbp", product_name: "Pound mug" }]);
    releaseEur();
    expect(await switching).toBe(true);
    // Both lines land on the one euro mug; the second is named rather than merged.
    expect(loadCart().map((line) => line.price_id)).toEqual(["mug_eur"]);
    expect(lastCurrencyChange()?.notSold).toEqual(["Pound mug"]);
    expect(commerce.catalog.list).toHaveBeenCalledWith(expect.objectContaining({ currency: "gbp" }));
  });

  it("writes nothing once cancelled", async () => {
    let releaseEur: () => void = () => undefined;
    const eurHeld = new Promise<void>((resolve) => { releaseEur = resolve; });
    vi.mocked(commerce.catalog.list).mockImplementation(
      (async (args: ListArgs) => {
        if (args.currency === "eur") await eurHeld;
        return page(args.currency ?? "usd");
      }) as unknown as typeof commerce.catalog.list,
    );
    const cancel = alignCart("eur");
    cancel();
    releaseEur();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loadCart()).toEqual([usdLine]);
  });
  it("waits on the visit's running alignment rather than racing it", async () => {
    let releaseEur: () => void = () => undefined;
    const eurHeld = new Promise<void>((resolve) => { releaseEur = resolve; });
    vi.mocked(commerce.catalog.list).mockImplementation(
      (async (args: ListArgs) => {
        if (args.currency === "eur") await eurHeld;
        return page(args.currency ?? "usd");
      }) as unknown as typeof commerce.catalog.list,
    );
    const cancel = alignCart("eur");
    const moved = cartInCurrency("eur");
    releaseEur();
    expect(await moved).toBe(true);
    expect(loadCart()).toEqual([{ ...usdLine, price_id: "mug_eur", unit_amount: 1400, currency: "eur" }]);
    // One move: each currency's catalog read once.
    expect(vi.mocked(commerce.catalog.list).mock.calls.map((call: unknown[]) => (call[0] as ListArgs).currency).sort())
      .toEqual(["eur", "usd"]);
    cancel();
  });

  it("says the cart wasn't moved when the alignment it waits on is cancelled", async () => {
    let releaseEur: () => void = () => undefined;
    const eurHeld = new Promise<void>((resolve) => { releaseEur = resolve; });
    vi.mocked(commerce.catalog.list).mockImplementation(
      (async (args: ListArgs) => {
        if (args.currency === "eur") await eurHeld;
        return page(args.currency ?? "usd");
      }) as unknown as typeof commerce.catalog.list,
    );
    const cancel = alignCart("eur");
    const moved = cartInCurrency("eur");
    cancel();
    releaseEur();
    expect(await moved).toBe(false);
    expect(loadCart()).toEqual([usdLine]);
  });
  it("never takes over the buyer's running switch", async () => {
    // A euro cart, and the buyer switches to dollars while the dollar catalog loads.
    saveCart([{ ...usdLine, price_id: "mug_eur", unit_amount: 1400, currency: "eur" }]);
    setStoreCurrency("eur");
    let releaseUsd: () => void = () => undefined;
    const usdHeld = new Promise<void>((resolve) => { releaseUsd = resolve; });
    vi.mocked(commerce.catalog.list).mockImplementation(
      (async (args: ListArgs) => {
        if (args.currency === "usd") await usdHeld;
        return page(args.currency ?? "usd");
      }) as unknown as typeof commerce.catalog.list,
    );
    const switching = switchCurrency("usd");
    await new Promise((resolve) => setTimeout(resolve, 0));
    // The cart page's reminder restore asks for the cart in euros meanwhile, and waits instead.
    expect(await cartInCurrency("eur")).toBe(false);
    releaseUsd();
    expect(await switching).toBe(true);
    expect(currentChoice()?.currency).toBe("usd");
    expect(loadCart()).toEqual([usdLine]);
  });
});
