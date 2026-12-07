export interface AddressLike {
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  /** ISO-3166 alpha-2, as the platform stores it. */
  country?: string;
}

/**
 * How a country writes the town, region and postcode of an address.
 *
 * - `city_region_postal`: "Raleigh, NC 27601" (US). Canada and Australia write the same line
 *   without the comma.
 * - `city_then_postal`: the town on one line, the postcode on the next (UK, Ireland).
 * - `city_postal`: "Auckland 1010" (New Zealand).
 * - `postal_city`: "114 55 Stockholm", with a region, when there is one, on its own line. Most of
 *   Europe, and the fallback for a country not listed here.
 *
 * A short table on purpose: these three cover every country this storefront ships to by default,
 * and an address in an unlisted country still prints every part it has, in a readable order.
 */
type LocalityLayout = "city_region_postal" | "city_then_postal" | "city_postal" | "postal_city";

const LAYOUTS: Record<string, LocalityLayout> = {
  US: "city_region_postal",
  CA: "city_region_postal",
  AU: "city_region_postal",
  JP: "city_region_postal",
  GB: "city_then_postal",
  IE: "city_then_postal",
  NZ: "city_postal",
};

const COMMA_AFTER_CITY = new Set(["US", "JP"]);

function present(part: string | undefined): string | undefined {
  if (part === undefined) return undefined;
  const trimmed = part.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function joined(parts: (string | undefined)[], separator: string): string | undefined {
  const kept = parts.filter((part): part is string => part !== undefined);
  return kept.length > 0 ? kept.join(separator) : undefined;
}

function localityLines(address: AddressLike, country: string | undefined): (string | undefined)[] {
  const city = present(address.city);
  const state = present(address.state);
  const postal = present(address.postal_code);
  const layout = (country !== undefined ? LAYOUTS[country] : undefined) ?? "postal_city";

  if (layout === "city_region_postal") {
    // The comma belongs between the town and the region: "Raleigh, NC 27601", "Raleigh 27601".
    const separator = country !== undefined && COMMA_AFTER_CITY.has(country) ? ", " : " ";
    return [joined([joined([city, state], separator), postal], " ")];
  }
  if (layout === "city_then_postal") return [city, state, postal];
  if (layout === "city_postal") return [joined([city, postal], " "), state];
  return [joined([postal, city], " "), state];
}

/**
 * The shop's language: the page's declared `<html lang>`, else the browser's. The same order
 * `formatMoney` in kliv-commerce uses, so an address and the amounts beside it read in one
 * language. Undefined outside a browser.
 */
export function pageLocale(): string | undefined {
  const declared = typeof document === "undefined" ? "" : document.documentElement.lang;
  if (declared !== "" && localeCountry(declared) !== undefined) return declared;
  return typeof navigator === "undefined" ? undefined : navigator.language;
}

/**
 * The country a locale implies: `en-US` is the US, and a bare `sv` is Sweden. Undefined when the
 * locale names no region and implies none.
 */
export function localeCountry(locale: string | undefined): string | undefined {
  if (locale === undefined) return undefined;
  try {
    return new Intl.Locale(locale).maximize().region;
  } catch {
    return undefined;
  }
}

/** The country's name in the shop's language — "United States", not "US". */
function countryName(code: string, locale: string | undefined): string {
  try {
    const names = new Intl.DisplayNames(locale === undefined ? undefined : [locale], {
      type: "region",
    });
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}

export interface AddressFormat {
  /** The country whose addresses print without a country line. Defaults to the locale's. */
  homeCountry?: string;
  /** The language country names are printed in. Defaults to `pageLocale()`. */
  locale?: string;
}

/**
 * A postal address, printed the way its own country writes it.
 *
 * The country line is left off when the address is in `homeCountry`, the way a letter posted at
 * home carries none. The default home is the country the shop's language implies: `lang="en-US"`
 * (or a bare `en`) on the page is the US, `sv` is Sweden. A shop selling from elsewhere declares
 * its own language on `<html lang>`, which also sets how its prices are formatted.
 *
 * Every part is optional, and a missing part collapses rather than leaving a blank line —
 * an address with a hole in it reads as a bug in the shop rather than as a short address.
 * Returns nothing at all when there is nothing to print, so a caller can render it
 * unconditionally.
 */
export function addressLines(address: AddressLike, format: AddressFormat = {}): string[] {
  const locale = format.locale ?? pageLocale();
  const home = (format.homeCountry ?? localeCountry(locale))?.toUpperCase();
  const country = present(address.country)?.toUpperCase();
  const lines = [
    present(address.line1),
    present(address.line2),
    ...localityLines(address, country ?? home),
    country === undefined || country === home ? undefined : countryName(country, locale),
  ];
  return lines.filter((line): line is string => line !== undefined);
}

export default function AddressBlock({
  address,
  name,
  format,
}: {
  address: AddressLike | undefined;
  name?: string;
  format?: AddressFormat;
}) {
  const lines = address == null ? [] : addressLines(address, format);
  if (lines.length === 0 && (name == null || name.length === 0)) return null;

  return (
    <address className="not-italic text-sm text-foreground">
      {name != null && name.length > 0 && (
        <div className="text-sm font-medium">{name}</div>
      )}
      {lines.map((line) => (
        <div className="text-muted-foreground" key={line}>
          {line}
        </div>
      ))}
    </address>
  );
}
