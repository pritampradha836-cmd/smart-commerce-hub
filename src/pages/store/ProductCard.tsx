import { useId } from "react";
import { ImageOff } from "lucide-react";
import { Link } from "react-router-dom";

import { leadPrice, primaryImage, productPath, sellablePrices, soldOut } from "@/lib/catalog";
import {
  imageAt,
  imageSrcSet,
  TILE_SIZES,
  TILE_WIDTHS,
} from "@/lib/productImage";
import type { CatalogItem } from "@/lib/catalogClient";
import StorePrice from "@/components/store/StorePrice";
import { useSaleTime } from "@/lib/useSaleTime";

export type ProductCardProps = {
  item: CatalogItem;
};

/**
 * One linked product tile: photograph, name and available lead price.
 *
 * A TILE IS A PHOTOGRAPH WITH A CAPTION, NOT A CARD. No border, no shadow, no description, no
 * add-to-cart — a shopper configures a purchase on the product page, and one click of distance
 * buys the configured purchase every time.
 *
 * THE PHOTOGRAPH IS FLUSH TO THE TILE EDGE. The well used to carry `p-6` and the image
 * `object-contain`, so every photograph sat inset 24px inside a well whose caption began at the
 * true column edge — a tile that never lined up with its own name. `object-cover` on a square
 * well crops instead of letterboxing, which is what makes a row of photographs from different
 * sources read as one shelf. `bg-paper` stays behind it: it is what shows when a product has no
 * photograph, and behind a transparent one.
 */
export default function ProductCard({ item }: ProductCardProps) {
  const now = useSaleTime(item.prices);
  const priceDescription = useId();
  const image = primaryImage(item.product);
  const prices = sellablePrices(item.prices, now);
  const lead = leadPrice(item.prices, now);

  return (
    <article data-testid="product-card">
      <Link
        aria-label={item.product.name}
        aria-describedby={lead ? priceDescription : undefined}
        className="group block rounded-lg focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        to={productPath(item.product.id, item.product.kliv?.uuid)}
      >
        <div className="aspect-square overflow-hidden rounded-lg bg-paper">
          {image ? (
            /* Sized to the tile, not to whatever the merchant uploaded. `src` names a tile-sized
               variant so a browser ignoring srcset still gets one; the set lets it pick for the
               column width and pixel density it actually has. */
            <img
              alt=""
              className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-200 group-hover:scale-[1.03] group-active:scale-[1.01]"
              loading="lazy"
              sizes={TILE_SIZES}
              src={imageAt(image, 480)}
              srcSet={imageSrcSet(image, TILE_WIDTHS) ?? undefined}
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-muted-foreground">
              <ImageOff aria-hidden size={20} />
            </span>
          )}
        </div>

        {/* Name and price are different type steps on purpose. Both were `text-sm` and competed;
            on a tile the price is a label, not a decision, so it sits at the body step in muted
            ink while the name carries the weight. The 22px price step belongs to the buy box. */}
        {/* h3: a tile sits under a shelf heading on the front page and under the shelf's own
            count on browse, so h2 would put it level with the section that contains it. */}
        <h3 className="mt-3 text-[15px] font-medium leading-[1.4] text-foreground underline-offset-4 group-hover:underline">
          {item.product.name}
        </h3>

        {lead && (
          <p id={priceDescription} className="mt-1 text-[15px] leading-[1.6] tabular-nums text-muted-foreground">
            {prices.length > 1 && <span>From </span>}
            <StorePrice price={lead} currency={lead.currency} now={now} />
            {item.product.unit_label && <span> / {item.product.unit_label}</span>}
            {soldOut(item.prices) && <span> · Sold out</span>}
          </p>
        )}
      </Link>
    </article>
  );
}
