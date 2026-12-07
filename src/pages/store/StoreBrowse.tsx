import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { PackageSearch } from "lucide-react";

import EmptyState from "@/components/feedback/EmptyState";
import ErrorState from "@/components/feedback/ErrorState";
import PageContainer from "@/components/layout/PageContainer";
import CollectionNav from "@/components/store/CollectionNav";
import PhotoCredits from "@/components/store/PhotoCredits";
import SortMenu from "@/components/store/SortMenu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { sortItems, type SortKey } from "@/lib/catalog";
import { useSaleTime } from "@/lib/useSaleTime";
import {
  listCatalog,
  listCollectionItems,
  listCollections,
  searchCatalog,
  type CatalogItem,
  type StoreCollection,
} from "@/lib/catalogClient";

import { ProductGrid, ProductGridSkeleton } from "./ProductGrid";

/**
 * The catalog: collection nav, search, sort, the full shelf.
 *
 * This is where a shopper who wants to look through the shop ends up, and it is the one
 * storefront page where opening on a search-and-sort toolbar is right — a person here is
 * browsing. The shop's front page is `/store`; it sends people here.
 *
 * BROWSE BY COLLECTION IS THE STORE. The catalog API has supported it since it existed, and the
 * nav is built from `collections.list()` and from nothing else. There is no default collection,
 * no hardcoded name and no fallback to the first one — a fallback like that once rescued a name
 * that had been wrong for hours, on every tenant holding exactly one collection, which is what a
 * fresh install is.
 *
 * A COLLECTION THAT DOES NOT RESOLVE IS AN ERROR, NAMED. The server answers `not_found` rather
 * than an empty list on purpose. A shop whose shelf is genuinely empty and a shop whose shelf
 * does not exist look identical if both render "Nothing here yet", and the second is a broken
 * link somebody can fix.
 *
 * A PRODUCT NEEDS NO COLLECTION TO BE LISTED OR SOLD. The unfiltered shelf is `catalog.list()`
 * with no collection at all, so a product in no collection appears here and is buyable. The
 * seeded catalog ships one deliberately, and this is the page that proves it on every install.
 */

/** One page of shelf. The shop that outgrows it is the shop that needs paging, not this one. */
const PAGE_LIMIT = 100;
const SEARCH_DEBOUNCE_MS = 300;
const MIN_SEARCH_LENGTH = 2;

export default function StoreBrowse() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [collections, setCollections] = useState<StoreCollection[]>([]);
  const [scope, setScope] = useState<CatalogItem[] | null>(null);
  const [found, setFound] = useState<CatalogItem[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("featured");

  const collection = searchParams.get("collection");
  const query = searchParams.get("q") ?? "";
  const [queryDraft, setQueryDraft] = useState(query);
  const isSearch = query.trim().length >= MIN_SEARCH_LENGTH;

  useEffect(() => {
    setQueryDraft(query);
  }, [query]);

  useEffect(() => {
    if (queryDraft === query) return;
    const handle = window.setTimeout(() => {
      const next = new URLSearchParams(searchParams);
      if (queryDraft.length === 0) next.delete("q");
      else next.set("q", queryDraft);
      setSearchParams(next, { replace: true });
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [queryDraft, query, searchParams, setSearchParams]);

  // The nav. Memoized in the client, so arriving here from the splash costs nothing.
  useEffect(() => {
    let active = true;
    listCollections()
      .then((entries) => {
        if (active) setCollections(entries);
      })
      .catch(() => {
        // A shop whose collections cannot be read still sells everything it lists. Losing the
        // nav is a degraded page; refusing to render the shelf would be a broken one.
        if (active) setCollections([]);
      });
    return () => {
      active = false;
    };
  }, []);

  // The shelf this page is scoped to — one collection, or everything on sale.
  useEffect(() => {
    let active = true;
    setError(null);
    setScope(null);

    const loading =
      collection === null
        ? listCatalog()
        : listCollectionItems(collection, PAGE_LIMIT);

    loading
      .then((items) => {
        if (active) setScope(items);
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
  }, [collection]);

  useEffect(() => {
    if (!isSearch) {
      setFound(null);
      setSearching(false);
      return;
    }

    let active = true;
    setSearching(true);
    searchCatalog(query.trim())
      .then((result) => {
        if (active) setFound(result.items);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setError(
          reason instanceof Error ? reason.message : "Search is unavailable",
        );
        setFound([]);
      })
      .finally(() => {
        if (active) setSearching(false);
      });

    return () => {
      active = false;
    };
  }, [isSearch, query]);

  /**
   * What the grid shows.
   *
   * Search is semantic and shop-wide, so inside a collection it is INTERSECTED with that shelf
   * rather than replacing it: a shopper who picked a collection and then typed has narrowed
   * their view twice, and silently dropping the first narrowing would move them somewhere they
   * did not ask to go.
   */
  const items = useMemo(() => {
    if (scope === null) return null;
    if (!isSearch) return scope;
    if (found === null) return null;
    if (collection === null) return found;
    const inScope = new Set(scope.map((item) => item.product.id));
    return found.filter((item) => inScope.has(item.product.id));
  }, [scope, found, isSearch, collection]);

  const now = useSaleTime((items ?? []).flatMap((item) => item.prices));
  const sorted = useMemo(
    () => (items === null ? null : sortItems(items, sort, now)),
    [items, sort, now],
  );

  const activeLabel =
    collections.find((entry) => entry.name === collection)?.label ?? collection;

  // Set the document title based on what we're viewing
  useDocumentTitle(
    isSearch
      ? `Search: ${query}`
      : collection === null
      ? "Browse"
      : activeLabel ?? undefined
  );

  if (error !== null) {
    return (
      <PageContainer width="wide">
        <ErrorState
          message={
            collection === null
              ? error
              : `The collection “${activeLabel}” could not be loaded. ${error}`
          }
          title={
            collection === null
              ? "The store could not be loaded"
              : "That collection is not available"
          }
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer width="wide">
      <h1 className="sr-only">
        {collection === null ? "All products" : activeLabel}
      </h1>

      <CollectionNav active={collection} collections={collections} />

      <div
        className={`flex flex-wrap items-center justify-between gap-4 ${
          collections.length > 0 ? "mt-8" : ""
        }`}
      >
        {/* The count is the shelf's heading as well as its label — it names what the grid
            below holds, so the tiles under it are h3 rather than a level with nothing above. */}
        <h2 className="text-[12px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          {sorted === null
            ? "Loading"
            : `${sorted.length} ${sorted.length === 1 ? "product" : "products"}`}
        </h2>

        {/* `justify-end` so that when the toolbar DOES wrap on a narrow viewport, both controls
            stay flush to the same right edge instead of each finding its own. */}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
          {/* The placeholder already names this field, so a visible label beside it says the
              same word twice and wraps to two lines in the space a toolbar has. */}
          <Label className="sr-only" htmlFor="store-search">
            Search products
          </Label>
          {/* A fixed width, NOT `w-full max-w-[240px]`. `w-full` on a flex item in a wrapping
              row claims the whole line, which pushed the sort control onto a row of its own —
              where, being narrower, its right edge sat short of the search field's and the
              toolbar read as two things that had failed to line up. */}
          <Input
            className="h-9 w-[240px] max-w-full text-[15px] focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            id="store-search"
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              setQueryDraft(event.target.value)
            }
            placeholder="Search products"
            type="search"
            value={queryDraft}
          />
          <SortMenu onChange={setSort} value={sort} />
        </div>
      </div>

      {isSearch && (
        <p className="mt-4 text-[12px] leading-[1.6] text-muted-foreground">
          {searching ? "Searching…" : `Results for “${query.trim()}”`}{" "}
          <Button
            className="h-auto p-0 text-[12px] text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            onClick={() => setQueryDraft("")}
            type="button"
            variant="link"
          >
            Clear search
          </Button>
        </p>
      )}

      {sorted === null && <ProductGridSkeleton className="mt-12" />}

      {sorted !== null && sorted.length === 0 && (
        <div className="mt-12">
          <EmptyState
            icon={PackageSearch}
            title={
              isSearch ? "No products matched that search" : "Nothing here yet"
            }
          />
        </div>
      )}

      {sorted !== null && sorted.length > 0 && (
        <ProductGrid className="mt-12" items={sorted} />
      )}

      <PhotoCredits products={(sorted ?? []).map((item) => item.product)} />
    </PageContainer>
  );
}
