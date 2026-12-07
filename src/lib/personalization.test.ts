import { describe, expect, it } from "vitest";

import {
  characterCount,
  checkPersonalization,
  overLimitMessage,
  withText,
  MAX_PERSONALIZATION_FIELDS,
  parsePersonalization,
  personalizationFields,
  personalizationInput,
  type PersonalizationField,
} from "@/lib/personalization";

const ENGRAVING: PersonalizationField = { key: "engraving", label: "Engraving", required: true, max_length: 12 };
const GIFT_TAG: PersonalizationField = { key: "gift_tag", label: "Gift tag", required: false, max_length: 30 };

describe("characterCount", () => {
  it("counts code points, as the checkout does", () => {
    expect(characterCount("Mia")).toBe(3);
    expect(characterCount("美咲")).toBe(2);
    expect(characterCount("🎁🎁")).toBe(2);
    expect(characterCount("")).toBe(0);
  });
});

describe("personalizationFields", () => {
  it("reads the owner's fields in order", () => {
    expect(
      personalizationFields({ kliv: { personalization_fields: [ENGRAVING, GIFT_TAG] } }),
    ).toEqual([ENGRAVING, GIFT_TAG]);
  });

  it("is empty for a product that asks for nothing", () => {
    expect(personalizationFields({})).toEqual([]);
    expect(personalizationFields({ kliv: {} })).toEqual([]);
    expect(personalizationFields({ kliv: { personalization_fields: null } })).toEqual([]);
    expect(personalizationFields({ kliv: { personalization_fields: "engraving" } })).toEqual([]);
  });

  it("skips a malformed or repeated field rather than drawing an input the checkout refuses", () => {
    expect(
      personalizationFields({
        kliv: {
          personalization_fields: [
            { key: "Engraving", label: "Bad key", required: true, max_length: 10 },
            { key: "blank", label: "  ", required: false, max_length: 10 },
            ENGRAVING,
          ],
        },
      }),
    ).toEqual([ENGRAVING]);
    expect(
      personalizationFields({
        kliv: {
          personalization_fields: [
            { key: "zero", label: "Zero", required: false, max_length: 0 },
            { key: "huge", label: "Huge", required: false, max_length: 256 },
            { key: "frac", label: "Fraction", required: false, max_length: 2.5 },
          ],
        },
      }),
    ).toEqual([]);
    expect(
      personalizationFields({
        kliv: { personalization_fields: [ENGRAVING, { ...ENGRAVING, label: "Again" }, null, GIFT_TAG] },
      }),
    ).toEqual([ENGRAVING]);
  });

  it("reads at most the platform's three fields", () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ ...GIFT_TAG, key: `line_${i}` }));
    expect(personalizationFields({ kliv: { personalization_fields: many } })).toHaveLength(
      MAX_PERSONALIZATION_FIELDS,
    );
  });

  it("treats a missing required flag as optional and trims the label", () => {
    expect(
      personalizationFields({ kliv: { personalization_fields: [{ key: "name", label: " Name ", max_length: 5 }] } }),
    ).toEqual([{ key: "name", label: "Name", required: false, max_length: 5 }]);
  });
});

describe("checkPersonalization", () => {
  it("returns the trimmed values with their labels", () => {
    expect(checkPersonalization([ENGRAVING, GIFT_TAG], { engraving: "  Mia ", gift_tag: "For Leo" })).toEqual({
      ok: true,
      values: [
        { key: "engraving", label: "Engraving", value: "Mia" },
        { key: "gift_tag", label: "Gift tag", value: "For Leo" },
      ],
    });
  });

  it("leaves a blank optional field out", () => {
    expect(checkPersonalization([ENGRAVING, GIFT_TAG], { engraving: "Mia", gift_tag: "   " })).toEqual({
      ok: true,
      values: [{ key: "engraving", label: "Engraving", value: "Mia" }],
    });
  });

  it("names a missing required field", () => {
    expect(checkPersonalization([ENGRAVING], { engraving: "  " })).toEqual({
      ok: false,
      errors: { engraving: "Enter the engraving." },
    });
    expect(checkPersonalization([ENGRAVING], {})).toEqual({
      ok: false,
      errors: { engraving: "Enter the engraving." },
    });
  });

  it("refuses a value past the limit in code points, and allows one exactly at it", () => {
    const tight = { ...ENGRAVING, max_length: 2 };
    expect(checkPersonalization([tight], { engraving: "🎁🎁" })).toEqual({
      ok: true,
      values: [{ key: "engraving", label: "Engraving", value: "🎁🎁" }],
    });
    expect(checkPersonalization([tight], { engraving: "美咲子" })).toEqual({
      ok: false,
      errors: { engraving: "Engraving can be at most 2 characters." },
    });
  });

  it("counts emoji and other supplementary characters as one each at the boundary", () => {
    const three = { ...ENGRAVING, max_length: 3 };
    // Three emoji are six UTF-16 units; the checkout counts three characters.
    expect(checkPersonalization([three], { engraving: "🎁🐱🌸" })).toEqual({
      ok: true,
      values: [{ key: "engraving", label: "Engraving", value: "🎁🐱🌸" }],
    });
    expect(overLimitMessage(three, "🎁🐱🌸")).toBeNull();
    expect(overLimitMessage(three, " 🎁🐱🌸 ")).toBeNull();
    expect(overLimitMessage(three, "🎁🐱🌸🎁")).toBe("Engraving can be at most 3 characters.");
    expect(checkPersonalization([three], { engraving: "🎁🐱🌸🎁" })).toEqual({
      ok: false,
      errors: { engraving: "Engraving can be at most 3 characters." },
    });
  });

  it("reads keys named like Object members as ordinary fields", () => {
    const proto: PersonalizationField = { key: "__proto__", label: "Proto", required: true, max_length: 10 };
    const maker: PersonalizationField = { key: "constructor", label: "Maker", required: true, max_length: 10 };

    // Nothing typed: a missing value, not an inherited member.
    const missing = checkPersonalization([proto, maker], {});
    expect(missing.ok).toBe(false);
    expect(missing.ok ? [] : Object.keys(missing.errors)).toEqual(["__proto__", "constructor"]);

    let typed = withText({}, "__proto__", " Mia ");
    typed = withText(typed, "constructor", "Leo");
    expect(Object.keys(typed)).toEqual(["__proto__", "constructor"]);
    const filled = checkPersonalization([proto, maker], typed);
    expect(filled).toEqual({
      ok: true,
      values: [
        { key: "__proto__", label: "Proto", value: "Mia" },
        { key: "constructor", label: "Maker", value: "Leo" },
      ],
    });
    const values = filled.ok ? filled.values : [];
    expect(JSON.stringify(personalizationInput(values))).toBe('{"__proto__":"Mia","constructor":"Leo"}');
  });

  it("is ok with nothing for a product with no fields", () => {
    expect(checkPersonalization([], { engraving: "ignored" })).toEqual({ ok: true, values: [] });
  });
});

describe("parsePersonalization", () => {
  it("reads back what the cart stored", () => {
    const stored = [{ key: "engraving", label: "Engraving", value: "Mia" }];
    expect(parsePersonalization(stored)).toEqual(stored);
  });

  it("refuses what it can't trust", () => {
    expect(parsePersonalization(null)).toBeNull();
    expect(parsePersonalization([])).toBeNull();
    expect(parsePersonalization({ engraving: "Mia" })).toBeNull();
    expect(parsePersonalization([{ key: "engraving", label: "Engraving" }])).toBeNull();
    expect(parsePersonalization([{ key: "engraving", label: "Engraving", value: "" }])).toBeNull();
    expect(parsePersonalization([{ key: "Bad Key", label: "x", value: "y" }])).toBeNull();
    expect(parsePersonalization([{ key: "a", label: "A", value: "x".repeat(256) }])).toBeNull();
    expect(
      parsePersonalization([
        { key: "a", label: "A", value: "1" },
        { key: "a", label: "A", value: "2" },
      ]),
    ).toBeNull();
    expect(
      parsePersonalization(Array.from({ length: 4 }, (_, i) => ({ key: `k${i}`, label: "L", value: "v" }))),
    ).toBeNull();
  });
});

describe("personalizationInput", () => {
  it("is the checkout's { key: text }", () => {
    expect(
      personalizationInput([
        { key: "engraving", label: "Engraving", value: "Mia" },
        { key: "gift_tag", label: "Gift tag", value: "For Leo" },
      ]),
    ).toEqual({ engraving: "Mia", gift_tag: "For Leo" });
    expect(personalizationInput([])).toEqual({});
    expect(JSON.stringify(personalizationInput([]))).toBe("{}");
  });
});
