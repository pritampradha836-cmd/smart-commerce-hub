import { describe, expect, it } from "vitest";

import { creditedPhotographers, type CreditedProductLike } from "./photoCredits";

function product(credit?: string): CreditedProductLike {
  return credit === undefined
    ? {}
    : { kliv: { metadata: { photo_credit: credit } } };
}

/** A product whose cover and gallery photos are by the people named, in order. */
function photographedBy(...credits: (string | null)[]): CreditedProductLike {
  const cover = credits[0];
  return {
    kliv: {
      metadata: cover ? { photo_credit: cover } : {},
      gallery: credits.map((credit) => ({ photo_credit: credit })),
    },
  };
}

describe("creditedPhotographers", () => {
  it("names the photographer recorded on a product", () => {
    expect(creditedPhotographers([product("Stephanie Ho")])).toEqual([
      "Stephanie Ho",
    ]);
  });

  it("dedupes a photographer credited on more than one product", () => {
    expect(
      creditedPhotographers([product("Stephanie Ho"), product("Stephanie Ho")]),
    ).toEqual(["Stephanie Ho"]);
  });

  it("preserves first-seen order across different photographers", () => {
    expect(
      creditedPhotographers([product("Fuadi Afif"), product("Stephanie Ho")]),
    ).toEqual(["Fuadi Afif", "Stephanie Ho"]);
  });

  it("skips a product with no credit, such as one a merchant has re-photographed", () => {
    expect(creditedPhotographers([product(), product("Ron Lach")])).toEqual([
      "Ron Lach",
    ]);
  });

  it("returns nothing when no product carries a credit", () => {
    expect(creditedPhotographers([product(), product()])).toEqual([]);
  });

  it("preserves accented characters in a photographer's name", () => {
    expect(creditedPhotographers([product("Hande K. Uyanık")])).toEqual([
      "Hande K. Uyanık",
    ]);
  });

  it("names every photographer of a gallery, not only the cover's", () => {
    expect(
      creditedPhotographers([photographedBy("Jeff Denlea", "Dayvison Tadeu")]),
    ).toEqual(["Jeff Denlea", "Dayvison Tadeu"]);
  });

  it("leads with the cover's photographer, then the rest in gallery order", () => {
    expect(
      creditedPhotographers([
        photographedBy("Ron Lach", "Marek Ruczaj", "Adrian Regeci"),
      ]),
    ).toEqual(["Ron Lach", "Marek Ruczaj", "Adrian Regeci"]);
  });

  it("credits one photographer once when they shot two of the product's photos", () => {
    expect(
      creditedPhotographers([photographedBy("John Bastian", "John Bastian")]),
    ).toEqual(["John Bastian"]);
  });

  // Negative control. A gallery photo with no credit must not inherit the cover's
  // photographer: crediting the wrong person is worse than crediting nobody.
  it("does not lend the cover's credit to an uncredited gallery photo", () => {
    expect(
      creditedPhotographers([photographedBy("Stephanie Ho", null)]),
    ).toEqual(["Stephanie Ho"]);
  });
});
