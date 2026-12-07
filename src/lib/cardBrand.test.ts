import { describe, expect, it } from "vitest";

import { cardBrandName, normalizeCardBrand } from "./cardBrand";

describe("normalizeCardBrand", () => {
  it("keeps a brand that has its own badge", () => {
    expect(normalizeCardBrand("visa")).toBe("visa");
    expect(normalizeCardBrand("mastercard")).toBe("mastercard");
  });

  it("folds the alternate slugs the provider also sends", () => {
    expect(normalizeCardBrand("american_express")).toBe("amex");
    expect(normalizeCardBrand("diners_club")).toBe("diners");
    expect(normalizeCardBrand("union_pay")).toBe("unionpay");
    expect(normalizeCardBrand("union-pay")).toBe("unionpay");
  });

  // A brand with no mark of its own must draw the plain card rather than borrow one.
  it("sends a brand with no badge to the generic card", () => {
    expect(normalizeCardBrand("link")).toBe("unknown");
    expect(normalizeCardBrand("cartes_bancaires")).toBe("unknown");
    expect(normalizeCardBrand("a_brand_nobody_has_shipped")).toBe("unknown");
    expect(normalizeCardBrand(null)).toBe("unknown");
    expect(normalizeCardBrand("")).toBe("unknown");
  });
});

describe("cardBrandName", () => {
  it("spells a brand the way the brand does", () => {
    expect(cardBrandName("visa")).toBe("Visa");
    expect(cardBrandName("amex")).toBe("American Express");
    expect(cardBrandName("jcb")).toBe("JCB");
    expect(cardBrandName("unionpay")).toBe("UnionPay");
    expect(cardBrandName("diners")).toBe("Diners Club");
  });

  // Naming and badge art are separate questions: these have a proper name and no mark.
  it("names a brand that has no badge of its own", () => {
    expect(cardBrandName("link")).toBe("Link");
    expect(cardBrandName("cartes_bancaires")).toBe("Cartes Bancaires");
    expect(normalizeCardBrand("link")).toBe("unknown");
  });

  it("title-cases a slug it has never seen rather than claiming a name", () => {
    expect(cardBrandName("new_bank_card")).toBe("New Bank Card");
  });

  it("never shows the provider's own `unknown` to a customer", () => {
    expect(cardBrandName("unknown")).toBe("Card");
    expect(cardBrandName(null)).toBe("Card");
    expect(cardBrandName("")).toBe("Card");
  });
});
