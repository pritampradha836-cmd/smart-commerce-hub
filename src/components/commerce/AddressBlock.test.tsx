import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import AddressBlock, { addressLines, localeCountry, pageLocale } from "./AddressBlock";

const raleigh = {
  line1: "400 Fayetteville St",
  city: "Raleigh",
  state: "NC",
  postal_code: "27601",
  country: "US",
};

const inUs = { homeCountry: "US", locale: "en-US" };

describe("addressLines", () => {
  it("writes a US address the US way and leaves off the home country", () => {
    expect(addressLines(raleigh, inUs)).toEqual(["400 Fayetteville St", "Raleigh, NC 27601"]);
  });

  it("names the country, in words, when the address is abroad", () => {
    expect(addressLines(raleigh, { homeCountry: "SE", locale: "en-US" })).toEqual([
      "400 Fayetteville St",
      "Raleigh, NC 27601",
      "United States",
    ]);
  });

  it("puts the postcode before the town for most of Europe", () => {
    expect(
      addressLines(
        { line1: "Drottninggatan 1", postal_code: "111 51", city: "Stockholm", country: "SE" },
        { homeCountry: "SE", locale: "sv-SE" },
      ),
    ).toEqual(["Drottninggatan 1", "111 51 Stockholm"]);
  });

  it("puts a UK postcode on its own line after the town", () => {
    expect(
      addressLines(
        { line1: "12 Kiln Road", postal_code: "SW1A 1AA", city: "London", country: "GB" },
        inUs,
      ),
    ).toEqual(["12 Kiln Road", "London", "SW1A 1AA", "United Kingdom"]);
  });

  it("writes a Canadian locality without the comma", () => {
    expect(
      addressLines(
        { line1: "1 Front St W", city: "Toronto", state: "ON", postal_code: "M5J 2X5", country: "CA" },
        { homeCountry: "CA", locale: "en-CA" },
      ),
    ).toEqual(["1 Front St W", "Toronto ON M5J 2X5"]);
  });

  it("puts the comma only between the town and the region", () => {
    expect(addressLines({ city: "Raleigh", postal_code: "27601", country: "US" }, inUs)).toEqual([
      "Raleigh 27601",
    ]);
    expect(addressLines({ state: "NC", postal_code: "27601", country: "US" }, inUs)).toEqual([
      "NC 27601",
    ]);
  });

  it("writes a New Zealand town and postcode on one line", () => {
    expect(
      addressLines(
        { line1: "1 Queen St", city: "Auckland", postal_code: "1010", country: "NZ" },
        { homeCountry: "NZ", locale: "en-NZ" },
      ),
    ).toEqual(["1 Queen St", "Auckland 1010"]);
  });

  it("falls back to postcode-then-town for a country it has no layout for", () => {
    expect(
      addressLines(
        { line1: "Rua Augusta 10", postal_code: "1100-053", city: "Lisboa", country: "PT" },
        { homeCountry: "PT", locale: "pt-PT" },
      ),
    ).toEqual(["Rua Augusta 10", "1100-053 Lisboa"]);
  });

  it("reads the country code case-insensitively", () => {
    expect(addressLines({ ...raleigh, country: "us" }, inUs)).toEqual([
      "400 Fayetteville St",
      "Raleigh, NC 27601",
    ]);
  });

  it("lays out an address with no country the home country's way", () => {
    const noCountry = { line1: raleigh.line1, city: raleigh.city, state: raleigh.state, postal_code: raleigh.postal_code };
    expect(addressLines(noCountry, inUs)).toEqual(["400 Fayetteville St", "Raleigh, NC 27601"]);
  });

  it("takes the home country from the locale when none is given", () => {
    expect(addressLines(raleigh, { locale: "en-US" })).toEqual([
      "400 Fayetteville St",
      "Raleigh, NC 27601",
    ]);
    expect(addressLines(raleigh, { locale: "en-GB" })).toContain("United States");
  });

  it("collapses missing parts instead of leaving a blank line", () => {
    expect(addressLines({ line1: "12 Kiln Road", line2: "", city: "Raleigh", country: "US" }, inUs)).toEqual([
      "12 Kiln Road",
      "Raleigh",
    ]);
  });

  it("treats a whitespace-only part as missing", () => {
    expect(addressLines({ line1: "   ", city: "Raleigh", country: "US" }, inUs)).toEqual(["Raleigh"]);
  });

  it("returns nothing for an address with nothing in it", () => {
    expect(addressLines({}, inUs)).toEqual([]);
  });
});

describe("localeCountry", () => {
  it("reads the region a locale names", () => {
    expect(localeCountry("en-US")).toBe("US");
    expect(localeCountry("en-GB")).toBe("GB");
  });

  it("infers the region a bare language implies", () => {
    expect(localeCountry("sv")).toBe("SE");
    expect(localeCountry("ja")).toBe("JP");
  });

  it("returns nothing for no locale or a malformed one", () => {
    expect(localeCountry(undefined)).toBeUndefined();
    expect(localeCountry("not a locale")).toBeUndefined();
  });
});

describe("pageLocale", () => {
  const original = document.documentElement.lang;
  afterEach(() => {
    document.documentElement.lang = original;
  });

  it("is the shop's declared language when the page declares one", () => {
    document.documentElement.lang = "sv-SE";
    expect(pageLocale()).toBe("sv-SE");
  });

  it("decides the home country when no format is given", () => {
    document.documentElement.lang = "sv";
    expect(
      addressLines({ line1: "Drottninggatan 1", postal_code: "111 51", city: "Stockholm", country: "SE" }),
    ).toEqual(["Drottninggatan 1", "111 51 Stockholm"]);
    expect(addressLines(raleigh)).toHaveLength(3);
  });

  it("ignores a declared language it cannot read", () => {
    document.documentElement.lang = "not a locale";
    expect(pageLocale()).not.toBe("not a locale");
  });
});

describe("AddressBlock", () => {
  it("renders the name above the address", () => {
    render(<AddressBlock address={raleigh} format={inUs} name="Ada Lovelace" />);
    expect(screen.getByText("Ada Lovelace")).toBeVisible();
    expect(screen.getByText("Raleigh, NC 27601")).toBeVisible();
    expect(screen.queryByText("US")).not.toBeInTheDocument();
  });

  it("renders nothing at all when there is no address and no name", () => {
    const { container } = render(<AddressBlock address={undefined} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("still renders when only a name is known", () => {
    render(<AddressBlock address={undefined} name="Ada Lovelace" />);
    expect(screen.getByText("Ada Lovelace")).toBeVisible();
  });
});
