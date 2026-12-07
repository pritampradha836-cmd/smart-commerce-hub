/** Catalog sale amounts are minor units; sale end times are Unix seconds. */
export type SalePrice = {
  unit_amount: number;
  sale_amount?: number | null;
  sale_ends_at?: number | null;
};

export function hasSale(price: SalePrice, now: number = new Date().getTime()): price is SalePrice & { sale_amount: number } {
  const amount = price.sale_amount;
  if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount < 0 || amount >= price.unit_amount) return false;
  const end = price.sale_ends_at;
  return end == null || (Number.isFinite(end) && end * 1000 > now && end * 1000 <= 8.64e15);
}

/** The amount to display and total, without changing the base price sent to checkout. */
export function saleUnitAmount(price: SalePrice, now: number = new Date().getTime()): number {
  return hasSale(price, now) ? price.sale_amount : price.unit_amount;
}

/** Copies only valid, active sale facts, also clearing an older snapshot when a sale ends. */
export function saleFields(price: SalePrice, now: number = new Date().getTime()): Pick<SalePrice, "sale_amount" | "sale_ends_at"> {
  if (!hasSale(price, now)) return {};
  return {
    sale_amount: price.sale_amount,
    ...(price.sale_ends_at == null ? {} : { sale_ends_at: price.sale_ends_at }),
  };
}

/** An explicit date and time in the buyer's timezone, including the timezone itself. */
export function saleEndLabel(end: number): string {
  return new Date(end * 1000).toLocaleString("en-US", {
    year: "numeric", month: "short", day: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short",
  });
}
