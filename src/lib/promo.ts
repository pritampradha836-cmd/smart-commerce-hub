// Promotion codes: validated on the cart, redeemed at checkout.
//
// Two different things happen to a promotion code and it matters which is which.
// `commerce.promotionCodes.validate` is a PREVIEW — it says whether the code exists,
// is active, applies to this customer, and clears any minimum. Redemption happens
// server-side on the checkout session, which is handed the human code as
// `promotion_code` and does the real money math. Nothing here ever computes what the
// shopper is charged; `estimateDiscount` produces a display estimate and is labelled
// as one in the UI.

export const PROMO_STORAGE_KEY = "storefront.promo";
export const DELIVERY_CODE_STORAGE_KEY = "storefront.delivery-code";

export type PromoCoupon = {
  percent_off?: number | null;
  amount_off?: number | null;
  currency?: string | null;
  name?: string;
  valid?: boolean;
};

export type PromoValidation = {
  kind?: "goods" | "delivery";
  active?: boolean;
  code?: string;
  coupon?: PromoCoupon;
  kliv?: {
    applies_to_resolved_customer?: boolean;
    inapplicable_reason?: string;
  };
  restrictions?: {
    minimum_amount?: number | null;
    minimum_amount_currency?: string | null;
    eligible_currencies?: string[] | null;
  };
};

export type PromoOutcome =
  | { usable: true; code: string; estimatedDiscount: number | null; label: string }
  | { usable: false; reason: string };

/**
 * Estimated discount in minor units for a subtotal, or null when the coupon's shape
 * is not something this preview can price (e.g. amount_off in another currency).
 */
export function estimateDiscount(
  coupon: PromoCoupon | undefined,
  subtotalAmount: number,
  currency: string,
): number | null {
  if (!coupon) return null;

  if (typeof coupon.percent_off === "number" && coupon.percent_off > 0) {
    return Math.min(subtotalAmount, Math.round((subtotalAmount * coupon.percent_off) / 100));
  }
  if (typeof coupon.amount_off === "number" && coupon.amount_off > 0) {
    if (coupon.currency && coupon.currency !== currency) return null;
    return Math.min(subtotalAmount, coupon.amount_off);
  }
  return null;
}

/** Turn a validation response into a usable/not-usable answer with a reason a shopper can act on. */
export function interpretPromo(
  code: string,
  validation: PromoValidation,
  subtotalAmount: number,
  currency: string,
): PromoOutcome {
  if (validation.active === false) {
    return { usable: false, reason: "That promotion code is no longer active." };
  }
  if (validation.coupon && validation.coupon.valid === false) {
    return { usable: false, reason: "That promotion code has expired." };
  }
  if (validation.kliv?.applies_to_resolved_customer === false) {
    return {
      usable: false,
      reason: validation.kliv.inapplicable_reason ?? "That promotion code does not apply to this order.",
    };
  }

  const eligible = validation.restrictions?.eligible_currencies;
  if (Array.isArray(eligible) && eligible.length > 0 && !eligible.includes(currency)) {
    return { usable: false, reason: "That promotion code cannot be used in this currency." };
  }

  const minimum = validation.restrictions?.minimum_amount;
  if (typeof minimum === "number" && subtotalAmount < minimum) {
    return { usable: false, reason: "Your order does not meet this code's minimum." };
  }

  return {
    usable: true,
    code,
    estimatedDiscount: estimateDiscount(validation.coupon, subtotalAmount, currency),
    label: validation.coupon?.name ?? code,
  };
}

export function loadPromoCode(storageKey: string = PROMO_STORAGE_KEY): string | null {
  const stored = sessionStorage.getItem(storageKey);
  return stored !== null && stored.length > 0 ? stored : null;
}

export function savePromoCode(code: string, storageKey: string = PROMO_STORAGE_KEY): void {
  sessionStorage.setItem(storageKey, code);
}

export function clearPromoCode(storageKey: string = PROMO_STORAGE_KEY): void {
  sessionStorage.removeItem(storageKey);
}
