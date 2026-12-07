import type { ReactNode } from "react";

/**
 * The title block every route gets, so no page starts with an unheralded table.
 *
 * `description` is one sentence of orientation, not marketing. `actions` is the page's
 * primary control — a single button, not a toolbar.
 */
export default function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
}) {
  // items-CENTER against the title block, not items-baseline. The block can carry an eyebrow and
  // a description as well as the title, so its first baseline is whatever happens to be on top —
  // a baseline row hung the page's action off the EYEBROW on any page that has one and off the
  // title everywhere else, so the same component placed its button differently page to page.
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 pb-6">
      <div className="min-w-0">
        {eyebrow != null && (
          <p className="text-xs text-muted-foreground">{eyebrow}</p>
        )}
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {title}
        </h1>
        {description != null && (
          <div className="mt-2 max-w-prose text-sm text-muted-foreground">
            {description}
          </div>
        )}
      </div>
      {actions != null && (
        <div className="flex shrink-0 items-center gap-3">{actions}</div>
      )}
    </div>
  );
}
