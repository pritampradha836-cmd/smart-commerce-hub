import { Link } from "react-router-dom";

import { brand, footerLinks, type SiteLink } from "@/lib/brand";

/**
 * The bottom of every page.
 *
 * Links come from `lib/brand.ts` and the list is empty until the pages exist. A footer
 * offering "Refund policy" that lands on Not Found is a worse footer than one that offers
 * nothing, and a starter must never assert a page it did not install.
 */
export default function SiteFooter({
  links = footerLinks,
}: {
  links?: SiteLink[];
}) {
  if (links.length === 0) {
    return (
      <footer className="mt-16 border-t border-border bg-background">
        <p className="mx-auto w-full max-w-6xl px-4 py-10 text-xs tabular-nums text-muted-foreground sm:px-6">
          © {new Date().getFullYear()} {brand.legalName}
        </p>
      </footer>
    );
  }

  return (
    <footer className="mt-16 border-t border-border bg-background">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-10 sm:px-6 md:flex-row md:items-baseline md:justify-between">
        <p className="text-sm font-semibold text-foreground">{brand.name}</p>

        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
          {links.map((link) => (
            <Link
              className="rounded-sm text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline active:text-primary/80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              key={link.to}
              to={link.to}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>

      <div className="border-t border-border">
        <p className="mx-auto w-full max-w-6xl px-4 py-4 text-xs tabular-nums text-muted-foreground sm:px-6">
          © {new Date().getFullYear()} {brand.legalName}
        </p>
      </div>
    </footer>
  );
}
