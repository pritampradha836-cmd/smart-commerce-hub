import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PackageSearch } from "lucide-react";

import EmptyState from "@/components/feedback/EmptyState";
import ErrorState from "@/components/feedback/ErrorState";
import PageContainer from "@/components/layout/PageContainer";
import PhotoCredits from "@/components/store/PhotoCredits";
import { Button } from "@/components/ui/button";
import { brand } from "@/lib/brand";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { sortItems } from "@/lib/catalog";
import {
  listCatalog,
  listCollectionItems,
  listCollections,
  type CatalogItem,
  type StoreCollection,
} from "@/lib/catalogClient";

import {
  ProductGrid,
  ProductGridSkeleton,
  type ShelfColumns,
} from "./ProductGrid";

/**
 * The shop's front page.
 *
 * WHY IT IS AT /store AND NOT AT "/". A spine cannot own "/" — the starter's own Index route is
 * there and both ways around it are refused. `/store` is already what every header link, every
 * breadcrumb and every "Continue shopping" points at, and the front-door mount forwards "/" here,
 * so this is the shop's front page under whichever door a visitor came through. When an app
 * outgrows the front door and writes its own landing page, this one survives; a splash that
 * existed only as a redirect target would not.
 *
 * WHY THE MODULE PATH IS LOAD-BEARING. The route integrator matches an installed route by PATH:
 * a `/store` route already anchored in App.tsx pointing at a different module is a
 * `path_conflict`, and the upgrade is refused rather than rewritten. So this file stays where it
 * is, whatever it comes to render. What is at /store changes; where /store is imported from
 * cannot.
 *
 * WHAT IT SHOWS. Up to three collection rows, then the way into the catalog. Products,
 * collection names and photographs — all merchant data. There is no headline, no subline and no
 * seeded prose, because copy that exists to be replaced is worse than no copy, and a spine cannot
 * know what business this is.
 *
 * WHY THERE IS NO "FEATURED" BAND ABOVE THE ROWS. There was one, and it was built from the union
 * of the rows rendered underneath it — so every tile in it was a second copy of a tile further
 * down the same page. A seven-product shop drew eleven tiles and looked broken, because it was:
 * the band asserted a curation nobody had performed. A merchant who wants a featured shelf makes
 * a collection and orders it first, which is the same mechanism the rows already use and is
 * actually curated. The band survives only where it cannot duplicate anything — a shop with no
 * collections at all, where it is the entire page.
 *
 * THE DATA BUDGET IS PART OF THE DESIGN, not an implementation detail to optimize away later:
 *
 *   - exactly ONE `collections.list()`;
 *   - at most THREE `catalog.list({ collection })`, one per rendered row, all issued together;
 *   - at most FOUR requests in total when any row has products, and never one per product or
 *     per tile.
 *
 * The featured band exists only where there are no rows to duplicate: a shop with no collections,
 * or none holding a product. It is the canonical listing sorted by the merchant's own order — one
 * request per hundred products, memoized for the browse and product pages that read the same
 * listing next. A shop whose collections are all empty spends the row budget finding that out
 * first.
 */

/** Rows are capped so the front page cannot become a request per shelf. */
const MAX_ROWS = 3;
/** One short strip per row. "See all N" is what a longer shelf is for. */
const ROW_LIMIT = 4;

type Row = { collection: StoreCollection; items: CatalogItem[] };

/**
 * `featured` is populated ONLY for a shop with no collection that holds a product, where it is the
 * whole page. Otherwise it is empty, because anything drawn from the rows would be drawn twice.
 */
type Shelves = { rows: Row[]; featured: CatalogItem[] };

/**
 * The rows, fetched together.
 *
 * `allSettled` rather than `all` so one collection unpublished between the two requests costs
 * its own row and not the whole page. A run in which EVERY row fails is a real failure and is
 * thrown for the caller to report. A run in which the rows load but every one is empty is not:
 * the merchant has emptied or archived what the collections held, and that shop is shown the
 * way a shop with no collections is.
 */
async function loadRows(collections: StoreCollection[]): Promise<Row[]> {
  const settled = await Promise.allSettled(
    collections.map((collection) =>
      listCollectionItems(collection.name, ROW_LIMIT),
    ),
  );
  const rows: Row[] = [];
  let loaded = 0;
  for (let index = 0; index < settled.length; index += 1) {
    const outcome = settled[index];
    const collection = collections[index];
    if (outcome === undefined || collection === undefined) continue;
    if (outcome.status !== "fulfilled") continue;
    loaded += 1;
    if (outcome.value.length === 0) continue;
    rows.push({ collection, items: outcome.value });
  }
  if (loaded === 0 && collections.length > 0) {
    throw new Error("No collection could be loaded.");
  }
  return rows;
}

async function loadFeatured(): Promise<Shelves> {
  const catalog = await listCatalog();
  return { rows: [], featured: sortItems(catalog, "featured").slice(0, ROW_LIMIT) };
}

/**
 * No collection with a product in it reads the canonical listing instead, whether the shop has
 * no collections or only empty ones. An emptied collection is ordinary merchant data — a first
 * build that archives the sample products leaves the sample collections in place — and must not
 * turn the front page into an error.
 */
async function loadShelves(collections: StoreCollection[]): Promise<Shelves> {
  if (collections.length === 0) return loadFeatured();
  const rows = await loadRows(collections);
  if (rows.length === 0) return loadFeatured();
  return { rows, featured: [] };
}

/**
 * Columns for a shelf of this many products.
 *
 * Sized to what the row actually holds, so a three-product collection fills the width instead of
 * sitting in three quarters of a four-column grid with a tile-shaped hole beside it. Clamped at
 * both ends: never more than the splash row's cap, and never so few that a one-product shelf
 * renders a single tile the width of the page.
 */
function columnsFor(count: number): ShelfColumns {
  return Math.min(Math.max(count, 2), ROW_LIMIT) as ShelfColumns;
}

function ShelfSkeleton({ heading }: { heading?: string }) {
  return (
    <section>
      {heading === undefined ? (
        <div className="h-8 w-40 animate-pulse rounded-md bg-secondary" />
      ) : (
        <h2 className="text-2xl font-semibold leading-[1.25] tracking-tight text-foreground">
          {heading}
        </h2>
      )}
      <ProductGridSkeleton
        className="mt-6"
        columns={4}
        count={ROW_LIMIT}
        label={`Loading ${heading ?? "products"}`}
      />
    </section>
  );
}

function Shelf({
  heading,
  items,
  seeAll,
}: {
  heading: string;
  items: CatalogItem[];
  seeAll?: { to: string; label: string };
}) {
  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h2 className="text-2xl font-semibold leading-[1.25] tracking-tight text-foreground">
          {heading}
        </h2>
        {/* A way out of the shelf, not a peer of its name. At the body step in full ink it read
            as a second heading on the row; muted and a step down, the shelf name is alone at the
            top of this page's hierarchy. */}
        {seeAll && (
          <Link
            className="rounded-sm text-sm leading-[1.4] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            to={seeAll.to}
          >
            {seeAll.label}
          </Link>
        )}
      </div>
      <ProductGrid
        className="mt-6"
        columns={columnsFor(items.length)}
        items={items}
      />
    </section>
  );
}

export default function StorePage() {
  const [collections, setCollections] = useState<StoreCollection[] | null>(null);
  const [shelves, setShelves] = useState<Shelves | null>(null);
  const [error, setError] = useState<string | null>(null);

  // This page does not supply a meta description because `brand.ts` is seeded once and then
  // merchant-owned, so a field this page requires from it is a field a merchant can delete.
  useDocumentTitle("Store");

  useEffect(() => {
    let active = true;
    setError(null);

    listCollections()
      .then((found) => {
        if (!active) return null;
        const chosen = found.slice(0, MAX_ROWS);
        setCollections(chosen);
        return loadShelves(chosen);
      })
      .then((loaded) => {
        if (active && loaded !== null) setShelves(loaded);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setError(
          reason instanceof Error ? reason.message : "Unable to load the store",
        );
      });

    return () => {
      active = false;
    };
  }, []);

  if (error !== null) {
    return (
      <PageContainer width="wide">
        <ErrorState message={error} title="The store could not be loaded" />
      </PageContainer>
    );
  }

  if (shelves === null) {
    return (
      <PageContainer width="wide">
        <h1 className="sr-only">{brand.name}</h1>
        <div className="space-y-12">
          {collections === null || collections.length === 0 ? (
            <ShelfSkeleton />
          ) : (
            collections.map((collection) => (
              <ShelfSkeleton heading={collection.label} key={collection.name} />
            ))
          )}
        </div>
      </PageContainer>
    );
  }

  const shown = [
    ...shelves.featured,
    ...shelves.rows.flatMap((row) => row.items),
  ];

  return (
    <PageContainer width="wide">
      {/* The header already carries the merchant's name; repeating it in ink would be the same
          word twice on one screen. It is here so the page has a heading in the document
          outline, which is the one thing a screen reader misses without it. */}
      <h1 className="sr-only">{brand.name}</h1>

      {shelves.featured.length === 0 && shelves.rows.length === 0 ? (
        <EmptyState icon={PackageSearch} title="Nothing here yet" />
      ) : (
        <>
          {/* The shelves are spaced BY THE CONTAINER. They used to carry `mt-12 first:mt-0`, and
              the sr-only <h1> above holds the first-child slot — so `first:` never matched the
              first shelf and every front page opened on 48px of nothing above its first heading.
              The gap between siblings is the container's business, not each sibling's. */}
          <div className="space-y-12">
            {/* Only ever reached by a shop with no collection holding a product, where this IS the page. Its order
                is the merchant's own catalog order — a fact about the shop, not a claim about
                what sells. Nothing here asserts popularity. */}
            {shelves.featured.length > 0 && (
              <Shelf heading="Featured" items={shelves.featured} />
            )}

            {shelves.rows.map((row) => (
              <Shelf
                heading={row.collection.label}
                items={row.items}
                key={row.collection.name}
                seeAll={{
                  to: `/store/browse?collection=${encodeURIComponent(row.collection.name)}`,
                  label: `See all ${row.collection.totalItems}`,
                }}
              />
            ))}
          </div>

          <div className="mt-14">
            <Button asChild variant="outline">
              <Link to="/store/browse">Browse all products</Link>
            </Button>
          </div>
        </>
      )}

      <PhotoCredits products={shown.map((item) => item.product)} />
    </PageContainer>
  );
}
