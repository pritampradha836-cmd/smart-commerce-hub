import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * The stable outer frame for a section's pages.
 *
 * Routes in the same journey use one width so navigation never shifts their left edge.
 * Reading-width content is constrained inside this frame instead of centering a narrower frame.
 *
 * THE LEFT EDGE IS AN INVARIANT, AND IT HOLDS BY CONVENTION. `SiteHeader` and `SiteFooter` both
 * lay out at `max-w-6xl px-4 sm:px-6`; only the `wide` variant here matches them. A route that
 * forgets `width="wide"` indents 128px relative to the header at 1440px, which is exactly the
 * misalignment the checkout page shipped with once. Every storefront and billing route passes it.
 */
export default function PageContainer({
  children,
  width = "default",
  className,
}: {
  children: ReactNode;
  width?: "default" | "wide" | "narrow";
  className?: string;
}) {
  const widths = {
    narrow: "max-w-2xl",
    default: "max-w-4xl",
    wide: "max-w-6xl",
  } as const;

  return (
    <div
      className={cn(
        "mx-auto w-full px-4 py-14 sm:px-6",
        widths[width],
        className,
      )}
    >
      {children}
    </div>
  );
}
