import { beforeEach, describe, expect, it, vi } from "vitest";

import { commerce } from "@/lib/shared/kliv-commerce.js";

import {
  CURRENCY_STORAGE_KEY,
  chooseCurrency,
  currentChoice,
  loadRememberedCurrency,
  localeRegion,
  regionCurrency,
  resetCurrencyChoice,
  setStoreCurrency,
  storeCurrenciesOf,
  storeCurrency,
  storeCurrencyChoice,
  subscribeCurrency,
} from "./currency";

vi.mock("@/lib/shared/kliv-commerce.js", () => ({
  commerce: { config: vi.fn() },
}));

const usdEur = { offered: ["usd", "eur"], primary: "usd" };

function inputs(overrides: Partial<Parameters<typeof chooseCurrency>[0]> = {}) {
  return { currencies: usdEur, fromUrl: null, remembered: null, languages: [], ...overrides };
}

describe("localeRegion", () => {
  it("reads the region of the first tag that names one", () => {
    expect(localeRegion(["de-DE"])).toBe("DE");
    expect(localeRegion(["ja", "en-GB"])).toBe("GB");
    expect(localeRegion(["zh-Hant-TW"])).toBe("TW");
    expect(localeRegion(["es-419"])).toBe("419");
    expect(localeRegion(["sv-se"])).toBe("SE");
  });

  it("is null when no tag names a region", () => {
    expect(localeRegion([])).toBeNull();
    expect(localeRegion(["ja", "en"])).toBeNull();
    expect(localeRegion(["not a tag"])).toBeNull();
  });

  it("reads at most ten tags", () => {
    const tags = [...Array.from({ length: 10 }, () => "en"), "de-DE"];
    expect(localeRegion(tags)).toBeNull();
  });
});

describe("regionCurrency", () => {
  it("names a region's everyday currency", () => {
    expect(regionCurrency("DE")).toBe("eur");
    expect(regionCurrency("gb")).toBe("gbp");
    expect(regionCurrency("US")).toBe("usd");
    expect(regionCurrency("JP")).toBe("jpy");
  });

  it("is null for an unknown or missing region", () => {
    expect(regionCurrency("419")).toBeNull();
    expect(regionCurrency("ZZ")).toBeNull();
    expect(regionCurrency(null)).toBeNull();
  });
});

describe("chooseCurrency", () => {
  it("chooses nothing on a store that offers fewer than two", () => {
    const one = { offered: ["usd"], primary: "usd" };
    expect(chooseCurrency(inputs({ currencies: one, fromUrl: "usd" }))).toBeNull();
    expect(chooseCurrency(inputs({ currencies: { offered: [], primary: null } }))).toBeNull();
  });

  it("takes the URL first, then the remembered pick, then the locale, then the primary", () => {
    expect(chooseCurrency(inputs({ fromUrl: "EUR", remembered: "usd", languages: ["en-US"] }))).toBe("eur");
    expect(chooseCurrency(inputs({ remembered: "eur", languages: ["en-US"] }))).toBe("eur");
    expect(chooseCurrency(inputs({ languages: ["de-AT"] }))).toBe("eur");
    expect(chooseCurrency(inputs({ languages: ["ja-JP"] }))).toBe("usd");
    expect(chooseCurrency(inputs())).toBe("usd");
  });

  it("skips a code the store doesn't offer at every step", () => {
    expect(chooseCurrency(inputs({ fromUrl: "gbp", remembered: "jpy", languages: ["de-DE"] }))).toBe("eur");
    expect(chooseCurrency(inputs({ fromUrl: "euro", remembered: "<x>" }))).toBe("usd");
  });

  it("falls back to the first offered when the primary isn't offered", () => {
    expect(chooseCurrency(inputs({ currencies: { offered: ["eur", "sek"], primary: "usd" } }))).toBe("eur");
  });

  it("is always one of the offered currencies", () => {
    const codes = ["usd", "eur", "gbp", "jpy", null, "XX", " Eur "];
    const tags = [[], ["de-DE"], ["en-GB"], ["ja"]];
    for (const fromUrl of codes)
      for (const remembered of codes)
        for (const languages of tags) {
          const chosen = chooseCurrency(inputs({ fromUrl, remembered, languages }));
          expect(usdEur.offered).toContain(chosen);
        }
  });
});

describe("storeCurrenciesOf", () => {
  it("reads the offered list lowercase, without duplicates or junk", () => {
    expect(storeCurrenciesOf({ currencies: { offered: ["USD", "eur", "eur", 3, "euro"], primary: "USD" } }))
      .toEqual({ offered: ["usd", "eur"], primary: "usd" });
  });

  it("is empty when the config states no currencies", () => {
    expect(storeCurrenciesOf({})).toEqual({ offered: [], primary: null });
    expect(storeCurrenciesOf(null)).toEqual({ offered: [], primary: null });
  });
});

describe("the visit's choice", () => {
  beforeEach(() => {
    resetCurrencyChoice();
    localStorage.clear();
    vi.mocked(commerce.config).mockReset();
  });

  it("reads the config once and chooses from it", async () => {
    vi.mocked(commerce.config).mockResolvedValue({ currencies: usdEur } as never);
    const [first, second] = await Promise.all([storeCurrency(), storeCurrency()]);
    expect(first).toBe(second);
    expect(usdEur.offered).toContain(first);
    expect(commerce.config).toHaveBeenCalledTimes(1);
  });

  it("chooses nothing when the config can't be read", async () => {
    vi.mocked(commerce.config).mockRejectedValue(new Error("offline"));
    expect(await storeCurrency()).toBeNull();
  });

  it("switches only to an offered currency, remembers it and tells subscribers", async () => {
    vi.mocked(commerce.config).mockResolvedValue({ currencies: usdEur } as never);
    await storeCurrencyChoice();
    const heard = vi.fn();
    const unsubscribe = subscribeCurrency(heard);
    const before = currentChoice()?.switches ?? 0;

    expect(setStoreCurrency("gbp")).toBe(false);
    expect(heard).not.toHaveBeenCalled();

    const target = currentChoice()?.currency === "eur" ? "usd" : "eur";
    expect(setStoreCurrency(target)).toBe(true);
    expect(currentChoice()?.currency).toBe(target);
    expect(currentChoice()?.switches).toBe(before + 1);
    expect(localStorage.getItem(CURRENCY_STORAGE_KEY)).toBe(target);
    expect(loadRememberedCurrency()).toBe(target);
    expect(heard).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it("refuses a switch before the config has been read", () => {
    expect(setStoreCurrency("eur")).toBe(false);
  });

  it("survives storage that throws", async () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.mocked(commerce.config).mockResolvedValue({ currencies: usdEur } as never);
    expect(loadRememberedCurrency()).toBeNull();
    await storeCurrencyChoice();
    const target = currentChoice()?.currency === "eur" ? "usd" : "eur";
    expect(setStoreCurrency(target)).toBe(true);
    getItem.mockRestore();
    setItem.mockRestore();
  });
});
