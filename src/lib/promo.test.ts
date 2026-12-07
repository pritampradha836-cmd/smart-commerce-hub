import { afterEach, describe, expect, it } from "vitest";

import {
  clearPromoCode,
  estimateDiscount,
  interpretPromo,
  loadPromoCode,
  savePromoCode,
  type PromoValidation,
} from "./promo";

const TEST_KEY = "promo.test";

describe("estimateDiscount", () => {
  it("prices a percentage coupon", () => {
    expect(estimateDiscount({ percent_off: 10 }, 5000, "usd")).toBe(500);
  });

  it("rounds a percentage to whole minor units", () => {
    expect(estimateDiscount({ percent_off: 33 }, 1001, "usd")).toBe(330);
  });

  it("prices a fixed-amount coupon", () => {
    expect(estimateDiscount({ amount_off: 750, currency: "usd" }, 5000, "usd")).toBe(750);
  });

  it("never discounts more than the subtotal", () => {
    expect(estimateDiscount({ amount_off: 9000, currency: "usd" }, 5000, "usd")).toBe(5000);
    expect(estimateDiscount({ percent_off: 200 }, 5000, "usd")).toBe(5000);
  });

  it("declines to price a fixed amount in another currency", () => {
    expect(estimateDiscount({ amount_off: 500, currency: "eur" }, 5000, "usd")).toBeNull();
  });

  it("declines to price a coupon it does not understand", () => {
    expect(estimateDiscount(undefined, 5000, "usd")).toBeNull();
    expect(estimateDiscount({}, 5000, "usd")).toBeNull();
    expect(estimateDiscount({ percent_off: 0 }, 5000, "usd")).toBeNull();
  });
});

describe("interpretPromo", () => {
  const usable: PromoValidation = { active: true, coupon: { percent_off: 10, valid: true } };

  it("accepts a usable code and estimates its discount", () => {
    const outcome = interpretPromo("WELCOME", usable, 5000, "usd");
    expect(outcome).toEqual({
      usable: true,
      code: "WELCOME",
      estimatedDiscount: 500,
      label: "WELCOME",
    });
  });

  it("uses the coupon name as the label when it has one", () => {
    const outcome = interpretPromo("W", { ...usable, coupon: { percent_off: 5, name: "Spring" } }, 100, "usd");
    expect(outcome.usable && outcome.label).toBe("Spring");
  });

  it("rejects an inactive code", () => {
    const outcome = interpretPromo("OLD", { active: false }, 5000, "usd");
    expect(outcome.usable).toBe(false);
  });

  it("rejects an expired coupon", () => {
    const outcome = interpretPromo("X", { active: true, coupon: { valid: false } }, 5000, "usd");
    expect(outcome.usable === false && outcome.reason).toContain("expired");
  });

  it("surfaces the server's reason when the code does not apply to this customer", () => {
    const outcome = interpretPromo("X", {
      active: true,
      kliv: { applies_to_resolved_customer: false, inapplicable_reason: "First order only." },
    }, 5000, "usd");
    expect(outcome.usable === false && outcome.reason).toBe("First order only.");
  });

  it("rejects a code restricted to another currency", () => {
    const outcome = interpretPromo("X", {
      ...usable,
      restrictions: { eligible_currencies: ["eur"] },
    }, 5000, "usd");
    expect(outcome.usable === false && outcome.reason).toContain("currency");
  });

  it("rejects a cart below the code's minimum", () => {
    const outcome = interpretPromo("X", {
      ...usable,
      restrictions: { minimum_amount: 10000 },
    }, 5000, "usd");
    expect(outcome.usable === false && outcome.reason).toContain("minimum");
  });

  it("accepts a cart exactly at the minimum", () => {
    const outcome = interpretPromo("X", {
      ...usable,
      restrictions: { minimum_amount: 5000 },
    }, 5000, "usd");
    expect(outcome.usable).toBe(true);
  });

  it("reports usable with no estimate when the coupon cannot be priced here", () => {
    const outcome = interpretPromo("X", { active: true, coupon: {} }, 5000, "usd");
    expect(outcome).toEqual({ usable: true, code: "X", estimatedDiscount: null, label: "X" });
  });
});

describe("promo code storage", () => {
  afterEach(() => {
    sessionStorage.removeItem(TEST_KEY);
  });

  it("round-trips a code", () => {
    savePromoCode("WELCOME", TEST_KEY);
    expect(loadPromoCode(TEST_KEY)).toBe("WELCOME");
  });

  it("returns null when nothing is stored", () => {
    expect(loadPromoCode(TEST_KEY)).toBeNull();
  });

  it("clears a code", () => {
    savePromoCode("WELCOME", TEST_KEY);
    clearPromoCode(TEST_KEY);
    expect(loadPromoCode(TEST_KEY)).toBeNull();
  });
});
