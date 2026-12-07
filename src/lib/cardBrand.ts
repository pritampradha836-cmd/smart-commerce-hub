/**
 * What a card brand is called, and which badge art it has.
 *
 * The brand arrives as the provider's own lowercase slug — `visa`, `amex`, `unionpay` — and both
 * questions are answered from one place so a card's name and its badge can never disagree.
 *
 * The two are deliberately NOT the same lookup. More brands have a name than have art: `link` and
 * `cartes_bancaires` are named properly and still draw the generic badge, because inventing a mark
 * for a brand is worse than showing a plain card.
 */

/** Slugs the provider has been seen to send for a brand it also sends under another name. */
const ALIASES: Record<string, string> = {
  american_express: "amex",
  diners_club: "diners",
  union_pay: "unionpay",
  "union-pay": "unionpay",
};

/**
 * How each brand writes its own name. Capitalizing the slug is not enough — it would give
 * "Amex", "Jcb" and "Unionpay", none of which is how those brands are written.
 */
const NAMES: Record<string, string> = {
  amex: "American Express",
  cartes_bancaires: "Cartes Bancaires",
  diners: "Diners Club",
  discover: "Discover",
  eftpos_au: "Eftpos Australia",
  jcb: "JCB",
  link: "Link",
  mastercard: "Mastercard",
  unionpay: "UnionPay",
  visa: "Visa",
};

/** The brands with their own badge. Everything else draws the generic card. */
export type CardBrand =
  | "visa"
  | "mastercard"
  | "amex"
  | "discover"
  | "diners"
  | "jcb"
  | "unionpay"
  | "unknown";

const WITH_ART = new Set<string>([
  "visa",
  "mastercard",
  "amex",
  "discover",
  "diners",
  "jcb",
  "unionpay",
]);

function canonical(brand: string | null | undefined): string {
  const raw = (brand ?? "").toLowerCase().trim();
  return ALIASES[raw] ?? raw;
}

/** Which badge to draw. Anything unrecognized draws the generic card, never a guessed mark. */
export function normalizeCardBrand(
  brand: string | null | undefined,
): CardBrand {
  const slug = canonical(brand);
  return WITH_ART.has(slug) ? (slug as CardBrand) : "unknown";
}

/**
 * What to call the brand in text.
 *
 * A slug this app has never seen still has to read as something, so the fallback title-cases the
 * words it was given rather than claiming a brand name nobody sent. The provider's own `unknown`
 * is not a brand and must never reach a customer as one.
 */
export function cardBrandName(brand: string | null | undefined): string {
  const slug = canonical(brand);
  if (slug.length === 0 || slug === "unknown") return "Card";
  const known = NAMES[slug];
  if (known) return known;
  return slug
    .split(/[\s_-]+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}
