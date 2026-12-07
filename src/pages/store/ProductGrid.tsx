import type { CatalogItem } from "@/lib/catalogClient";
import { cn } from "@/lib/utils";

import ProductCard from "./ProductCard";

/**
 * The shelf, and the one place its rhythm is written down.
 *
 * 28px between columns and 48px between rows — wider than the stock Tailwind steps, because a
 * photograph needs air around it before a grid of them reads as a shop rather than as a table of
 * results. Both pages that show products use this, so they cannot drift apart.
 *
 * Three columns is the browse shelf; four is a full splash row, which shows one page of four and
 * sends the rest to browse. A splash row sizes its count to what the collection actually holds
 * (`columnsFor` in StorePage), so two and three exist for the short shelves — a three-product
 * collection reads as a shelf that fills the width, not as a four-column grid with a
 * tile-shaped hole in it.
 */
const COLUMNS = {
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-2 lg:grid-cols-3",
  4: "sm:grid-cols-2 lg:grid-cols-4",
} as const;

export type ShelfColumns = keyof typeof COLUMNS;

export function ProductGrid({
  items,
  columns = 3,
  className,
}: {
  items: CatalogItem[];
  columns?: ShelfColumns;
  className?: string;
}) {
  return (
    <div className={cn("grid gap-x-7 gap-y-12", COLUMNS[columns], className)}>
      {items.map((item) => (
        <ProductCard item={item} key={item.product.id} />
      ))}
    </div>
  );
}

/**
 * Tiles in the shape of what is loading, so the page has its full layout before anything
 * resolves and nothing moves when it does.
 */
export function ProductGridSkeleton({
  count = 6,
  columns = 3,
  label = "Loading products",
  className,
}: {
  count?: number;
  columns?: ShelfColumns;
  label?: string;
  className?: string;
}) {
  return (
    <div
      aria-label={label}
      className={cn(
        "grid animate-pulse gap-x-7 gap-y-12",
        COLUMNS[columns],
        className,
      )}
      role="status"
    >
      {Array.from({ length: count }, (_, index) => (
        <div key={index}>
          <div className="aspect-square rounded-lg bg-paper" />
          <div className="mt-3 h-5 w-2/3 rounded-md bg-secondary" />
          <div className="mt-1 h-5 w-1/3 rounded-md bg-secondary" />
        </div>
      ))}
    </div>
  );
}
