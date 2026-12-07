import { afterEach, describe, expect, it } from "vitest";

import type { CommerceDelivery, DeliveryOption } from "@/lib/shared/kliv-commerce.js";

import type { CartLine } from "./cart";
import {
  DESTINATION_STORAGE_KEY,
  FLAT_RATE_SHIP_TO,
  NO_DELIVERY,
  PICKUP,
  checkoutDelivery,
  defaultDestination,
  destinationChoices,
  hasRateCard,
  loadDestination,
  localeRegion,
  quotesDelivery,
  saveDestination,
  toCartDelivery,
} from "./delivery";

const mug: CartLine = {
  price_id: "price_mug", product_id: "prod_mug", product_name: "Enamel mug",
  unit_amount: 1200, currency: "usd", quantity: 1, ships: true,
};
const ebook: CartLine = {
  price_id: "price_ebook", product_id: "prod_ebook", product_name: "Field guide",
  unit_amount: 900, currency: "usd", quantity: 1,
};

/** "$5 at home, $20 to Europe, pickup at the studio", with Express at home. */
const CARD_STORE: CommerceDelivery = {
  enabled: true,
  pickup_available: true,
  countries: ["DE", "FR", "US"],
  pickup: { label: "Pick up at the studio", address: "12 Main St, Portland" },
};

const FLAT_STORE: CommerceDelivery = {
  enabled: true, pickup_available: false, currency: "usd", flat_amount: 599, label: "Delivery",
  amounts: { usd: { flat_amount: 599, free_above_amount: 5000 } },
};

afterEach(() => sessionStorage.removeItem(DESTINATION_STORAGE_KEY));

describe("destinations", () => {
  it("offers the card's countries, then pickup when the store offers it", () => {
    expect(destinationChoices(CARD_STORE)).toEqual(["DE", "FR", "US", PICKUP]);
    expect(destinationChoices({ ...CARD_STORE, pickup_available: false })).toEqual(["DE", "FR", "US"]);
    expect(destinationChoices(FLAT_STORE)).toEqual([]);
    expect(destinationChoices(NO_DELIVERY)).toEqual([]);
  });

  it("is a rate-card store only with delivery on and a card", () => {
    expect(hasRateCard(CARD_STORE)).toBe(true);
    expect(hasRateCard({ ...CARD_STORE, enabled: false })).toBe(false);
    expect(hasRateCard(FLAT_STORE)).toBe(false);
  });

  it("reads the region of the first language that names one", () => {
    expect(localeRegion(["de-AT", "en-US"])).toBe("AT");
    expect(localeRegion(["fr"])).toBe("FR");
    expect(localeRegion(["not a tag", "sv-SE"])).toBe("SE");
    expect(localeRegion([])).toBeNull();
  });

  it("defaults to the first candidate the store delivers to, else asks", () => {
    expect(defaultDestination(CARD_STORE, [null, "DE", "US"])).toBe("DE");
    expect(defaultDestination(CARD_STORE, ["JP", "US"])).toBe("US");
    expect(defaultDestination(CARD_STORE, [PICKUP])).toBe(PICKUP);
    expect(defaultDestination({ ...CARD_STORE, pickup_available: false }, [PICKUP])).toBeNull();
    expect(defaultDestination(CARD_STORE, ["JP", null])).toBeNull();
  });

  it("remembers the choice for the visit", () => {
    expect(loadDestination()).toBeNull();
    saveDestination("FR");
    expect(loadDestination()).toBe("FR");
  });
});

const STANDARD: DeliveryOption = {
  method: "standard", label: "Standard", kind: "ship", amount: 500, currency: "usd", days: "3-5", free_above: 7500,
};
const EXPRESS: DeliveryOption = { method: "express", label: "Express", kind: "ship", amount: 1500, currency: "usd" };

describe("toCartDelivery", () => {
  it("draws the cheapest option and says the payment page offers more", () => {
    const us = toCartDelivery({ outcome: "options", options: [STANDARD, EXPRESS], delivered_subtotal: 1200 });
    expect(us.line).toEqual(STANDARD);
    expect(us).toMatchObject({ more: 1, refusal: null, needsDestination: false, free: false, shortfall: 7500 - 1200 });
  });

  it("measures the threshold on the server's delivered subtotal, after the promotion code", () => {
    const free = { ...STANDARD, amount: 0 };
    expect(toCartDelivery({ outcome: "options", options: [free], delivered_subtotal: 7500 }))
      .toMatchObject({ free: true, shortfall: null });
    expect(toCartDelivery({ outcome: "options", options: [STANDARD], delivered_subtotal: 5000 }))
      .toMatchObject({ free: false, shortfall: 2500 });
  });

  it("names no shortfall when the subtotal can't be measured or there is no threshold", () => {
    expect(toCartDelivery({ outcome: "options", options: [STANDARD], delivered_subtotal: null }))
      .toMatchObject({ line: STANDARD, free: false, shortfall: null });
    expect(toCartDelivery({ outcome: "options", options: [EXPRESS], delivered_subtotal: 100 }))
      .toMatchObject({ line: EXPRESS, free: false, shortfall: null });
  });

  it("asks for a destination on the checkout's refusal for one, and shows other refusals in their words", () => {
    expect(toCartDelivery({ outcome: "refused", code: "delivery_country_required", message: "Choose where to deliver this order." }))
      .toMatchObject({ line: null, needsDestination: true, refusal: "Choose where to deliver this order." });
    expect(toCartDelivery({ outcome: "refused", code: "delivery_not_priced", message: "This store doesn't deliver in EUR yet." }))
      .toMatchObject({ line: null, needsDestination: false, refusal: "This store doesn't deliver in EUR yet." });
  });

  it("draws nothing when the cart owes no delivery", () => {
    expect(toCartDelivery({ outcome: "none" })).toMatchObject({ line: null, refusal: null, needsDestination: false });
  });
});

describe("quotesDelivery", () => {
  it("needs delivery options only when delivery is on and something ships", () => {
    expect(quotesDelivery([mug], CARD_STORE)).toBe(true);
    expect(quotesDelivery([ebook], CARD_STORE)).toBe(false);
    expect(quotesDelivery([mug], NO_DELIVERY)).toBe(false);
    expect(quotesDelivery([mug, ebook], FLAT_STORE)).toBe(true);
  });
});

describe("checkoutDelivery", () => {
  it("sends the chosen country or pickup on a rate-card store, and no address countries", () => {
    expect(checkoutDelivery(CARD_STORE, "DE")).toEqual({ delivery: { country: "DE" } });
    expect(checkoutDelivery(CARD_STORE, PICKUP)).toEqual({ delivery: { method: "pickup" } });
    expect(checkoutDelivery(CARD_STORE, null)).toEqual({});
  });

  it("keeps collecting an address on a store without a card", () => {
    for (const settings of [FLAT_STORE, NO_DELIVERY]) {
      expect(checkoutDelivery(settings, "DE")).toEqual({
        shipping_address_collection: { allowed_countries: FLAT_RATE_SHIP_TO },
      });
    }
  });
});
