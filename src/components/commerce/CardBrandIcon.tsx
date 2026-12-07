import { normalizeCardBrand, cardBrandName } from "@/lib/cardBrand";

/**
 * A card brand as its badge rather than its name.
 *
 * Inline SVG at 32×20, no asset requests: a published app fetches nothing to draw these, so they
 * survive an offline preview and cost no round trip in a list of saved cards.
 *
 * The badge carries the brand's NAME as its accessible label, so a row can drop the brand from its
 * visible text and still read the same to a screen reader. It is a `role="img"`, not decoration —
 * on a saved-card row the brand is content, and hiding it would leave "•••• 4242" naming nothing.
 *
 * Ported from the Kliv console's own `card-brand-icon`, deliberately down to the geometry, so a
 * customer's billing page and the console show the same card the same way.
 */
export default function CardBrandIcon({
  brand,
  className,
}: {
  brand: string | null | undefined;
  className?: string;
}) {
  const normalized = normalizeCardBrand(brand);

  return (
    <span
      aria-label={cardBrandName(brand)}
      className={`inline-flex shrink-0 [&>svg]:block [&>svg]:h-5 [&>svg]:w-8 ${className ?? ""}`}
      data-brand={normalized}
      role="img"
    >
      {brandArt(normalized)}
    </span>
  );
}

/**
 * Each badge is its own literal rather than a table of colors and letters. The marks do not share
 * a shape — Mastercard is two circles, JCB three bars, Discover a band — so a parameterized
 * version would be a switch wearing a data structure.
 */
function brandArt(brand: ReturnType<typeof normalizeCardBrand>) {
  const box = {
    viewBox: "0 0 32 20",
    xmlns: "http://www.w3.org/2000/svg",
    focusable: "false" as const,
  };
  const label = {
    fontFamily: "Helvetica, Arial, sans-serif",
    fontWeight: 700,
    textAnchor: "middle" as const,
  };

  switch (brand) {
    case "visa":
      return (
        <svg {...box}>
          <rect fill="#1A1F71" height="20" rx="3" width="32" />
          <text
            {...label}
            fill="#fff"
            fontSize="9"
            letterSpacing="0.5"
            x="16"
            y="14"
          >
            VISA
          </text>
        </svg>
      );
    case "mastercard":
      return (
        <svg {...box}>
          <rect fill="#fff" height="20" rx="3" stroke="#d0d5dd" width="32" />
          <circle cx="13" cy="10" fill="#EB001B" r="5" />
          <circle cx="19" cy="10" fill="#F79E1B" r="5" />
          <path
            d="M16 6.2 a5 5 0 0 0 0 7.6 a5 5 0 0 0 0 -7.6z"
            fill="#FF5F00"
          />
        </svg>
      );
    case "amex":
      return (
        <svg {...box}>
          <rect fill="#2E77BB" height="20" rx="3" width="32" />
          <text
            {...label}
            fill="#fff"
            fontSize="7"
            letterSpacing="0.5"
            x="16"
            y="14"
          >
            AMEX
          </text>
        </svg>
      );
    case "discover":
      return (
        <svg {...box}>
          <rect fill="#fff" height="20" rx="3" stroke="#d0d5dd" width="32" />
          <rect fill="#FF6F00" height="10" width="32" x="0" y="10" />
          <text {...label} fill="#111" fontSize="6" x="16" y="9">
            DISCOVER
          </text>
        </svg>
      );
    case "diners":
      return (
        <svg {...box}>
          <rect fill="#fff" height="20" rx="3" stroke="#d0d5dd" width="32" />
          <circle cx="16" cy="10" fill="#0079BE" r="6" />
          <path d="M14 6 a4 4 0 0 0 0 8 V6 z" fill="#fff" />
          <path d="M18 6 a4 4 0 0 1 0 8 V6 z" fill="#fff" />
        </svg>
      );
    case "jcb":
      return (
        <svg {...box}>
          <rect fill="#fff" height="20" rx="3" stroke="#d0d5dd" width="32" />
          <rect fill="#0E4C96" height="14" rx="1" width="8" x="2" y="3" />
          <rect fill="#BE0028" height="14" rx="1" width="8" x="12" y="3" />
          <rect fill="#0E8C40" height="14" rx="1" width="8" x="22" y="3" />
        </svg>
      );
    case "unionpay":
      return (
        <svg {...box}>
          <rect fill="#fff" height="20" rx="3" stroke="#d0d5dd" width="32" />
          <text {...label} fill="#005BAC" fontSize="6" x="16" y="14">
            UnionPay
          </text>
        </svg>
      );
    default:
      // A plain card: a magnetic stripe and a signature panel, no mark. Nothing here claims a
      // brand, which is the point — an unrecognized slug must not be dressed as one.
      return (
        <svg {...box}>
          <rect fill="#fff" height="20" rx="3" stroke="#d0d5dd" width="32" />
          <rect fill="#d0d5dd" height="3" width="32" x="0" y="5" />
          <rect fill="#d0d5dd" height="2" rx="0.5" width="8" x="3" y="12" />
        </svg>
      );
  }
}
