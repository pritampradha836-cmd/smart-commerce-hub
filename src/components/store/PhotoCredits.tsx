import {
  SHOW_PHOTO_CREDITS,
  creditedPhotographers,
  type CreditedProductLike,
} from "@/lib/photoCredits";

/**
 * The photographers behind the pictures on this page, at the foot of it — when the shop has
 * switched credits on with `SHOW_PHOTO_CREDITS` in `@/lib/photoCredits`. Off, it renders nothing.
 *
 * THE CREDIT MOVES WITH THE PHOTOGRAPHS. The line is built from the products the page actually
 * rendered rather than from the whole catalog — a page crediting someone whose picture it never
 * showed is as wrong as one crediting nobody.
 *
 * Kept to the smallest type step and to muted ink: an attribution is an obligation, not a
 * feature. It is not shouted in capitals either — these are people's names.
 */
export default function PhotoCredits({
  products,
  show = SHOW_PHOTO_CREDITS,
}: {
  products: CreditedProductLike[];
  /** Overrides the shop-wide switch for one page. */
  show?: boolean;
}) {
  if (!show) return null;
  const names = creditedPhotographers(products);
  if (names.length === 0) return null;

  return (
    <p className="mt-14 text-[12px] leading-[1.6] text-muted-foreground">
      Product photography: {names.join(", ")} (Pexels).
    </p>
  );
}
