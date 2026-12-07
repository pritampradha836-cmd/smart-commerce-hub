import { Link } from "react-router-dom";

import type { StoreCollection } from "@/lib/catalogClient";
import { cn } from "@/lib/utils";

/**
 * Browse by collection — the shop's primary structure, as a flat row of text links.
 *
 * FLAT ON PURPOSE. `adm_collections` has no parent and no tree, and none is coming, so a nav
 * that implied a hierarchy would be inventing one. A merchant who wants departments gets them by
 * naming their collections, exactly as Shopify does it.
 *
 * TEXT LINKS, NOT PILLS. A pill-shaped control is banned across this design; the active
 * collection is marked by ink and an underline instead, which is also what makes it read as
 * navigation rather than as a filter chip a shopper has to dismiss.
 *
 * THE LINKS ARE REAL LINKS. `?collection=<name>` is shareable, bookmarkable and something a
 * merchant can put in their own marketing. Nothing here holds selection in component state.
 *
 * A SHOP WITH NO COLLECTIONS RENDERS NOTHING HERE — not an empty row, not a lone "All". A
 * collection is a merchandising label, not a gate: a shop that has never made one still sells
 * everything it lists, so a nav offering one choice would be furniture pretending to be a
 * decision.
 */
export default function CollectionNav({
  collections,
  active,
}: {
  collections: StoreCollection[];
  /** The `?collection=` in the URL, or null for the unfiltered shelf. */
  active: string | null;
}) {
  if (collections.length === 0) return null;

  const entries = [
    { name: null as string | null, label: "All" },
    ...collections.map((entry) => ({
      name: entry.name as string | null,
      label: entry.label,
    })),
  ];

  return (
    <nav aria-label="Collections">
      <ul className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
        {entries.map((entry) => {
          const isActive = entry.name === active;
          return (
            <li key={entry.name ?? "all"}>
              <Link
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "inline-block rounded-sm pb-1 text-[15px] leading-[1.4] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
                  isActive
                    ? "border-b-2 border-foreground font-medium text-foreground"
                    : "border-b-2 border-transparent text-muted-foreground hover:text-foreground",
                )}
                to={
                  entry.name === null
                    ? "/store/browse"
                    : `/store/browse?collection=${encodeURIComponent(entry.name)}`
                }
              >
                {entry.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
