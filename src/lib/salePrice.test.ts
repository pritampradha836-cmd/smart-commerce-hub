import { describe, expect, it } from "vitest";
import { hasSale, saleEndLabel, saleFields, saleUnitAmount } from "./salePrice";

const now = 1_900_000_000_000;
const regular = { unit_amount: 2400 };

describe("sale prices", () => {
  it("uses minor-unit sale amounts through the last millisecond before the end", () => {
    const price = { ...regular, sale_amount: 1800, sale_ends_at: now / 1000 + 1 };
    expect(saleUnitAmount(price, now)).toBe(1800);
    expect(hasSale(price, now + 999)).toBe(true);
    expect(saleUnitAmount(price, now + 1000)).toBe(2400);
    expect(saleFields(price, now + 1001)).toEqual({});
  });

  it("supports an open-ended sale and zero without treating null as free", () => {
    expect(saleUnitAmount({ ...regular, sale_amount: 0 }, now)).toBe(0);
    expect(saleFields({ ...regular, sale_amount: 1800, sale_ends_at: null }, now)).toEqual({ sale_amount: 1800 });
    expect(saleUnitAmount({ ...regular, sale_amount: null }, now)).toBe(2400);
    expect(saleUnitAmount(regular, now)).toBe(2400);
  });

  it.each([-1, 0.5, 2400, 2500, NaN, Infinity])("ignores an invalid sale amount %s", (sale_amount: number) => {
    const price = { ...regular, sale_amount };
    expect(hasSale(price, now)).toBe(false);
    expect(saleFields(price, now)).toEqual({});
  });

  it.each([0, NaN, Infinity, 9e15])("ignores an ended or invalid sale end %s", (sale_ends_at: number) => {
    expect(hasSale({ ...regular, sale_amount: 1800, sale_ends_at }, now)).toBe(false);
  });

  it("formats the Unix-seconds end as a date and time with a timezone", () => {
    const label = saleEndLabel(4_102_444_800);
    expect(label).toMatch(/2100/);
    expect(label).toMatch(/Jan|Dec/);
    expect(label).toMatch(/\d:\d{2}/);
  });
});
