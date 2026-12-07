/**
 * Everything about this app that is a matter of taste, in one file.
 *
 * The rest of the commerce surface is opinion-free on purpose: the shell, the routes, the
 * flows and the checkout contract are the same for a ceramicist and a coach. The palette
 * lives in `src/index.css`; operational identity lives here.
 *
 * Nothing here may assert a fact the platform cannot back. No review counts, no star
 * ratings, no "only 3 left", no testimonials from people who do not exist.
 */
export interface SiteLink {
  to: string;
  label: string;
}

export const brand = {
  /** Shown in the header, the footer and the browser tab. */
  name: "Smart Commerce Hub",
  /** Shown at the bottom of the footer beside the year. */
  legalName: "Smart Commerce Hub",
};

/**
 * Cross-section links for the header, for an app that sells goods AND subscriptions.
 *
 * Each commerce spine contributes its own section's links to its own shell — the storefront
 * adds Store, the subscription spine adds Pricing. This list is for links that belong in
 * every section's header regardless, and is empty by default because an app with one section
 * needs none.
 */
export const siteNav: SiteLink[] = [];

/**
 * Footer links, rendered only when the route actually exists in this app.
 *
 * Empty by default, and it must stay empty until the pages are real: a Terms link that
 * lands on Not Found is worse than no Terms link.
 */
export const footerLinks: SiteLink[] = [];
