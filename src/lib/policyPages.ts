// The store's information pages — shipping, returns, terms, privacy — and how the footer
// decides which of them to offer.
//
// THE WORDS LIVE IN THE KNOWLEDGE BASE, NOT IN THIS BUNDLE. A policy is the one thing on a
// storefront that is entirely the merchant's: their carrier, their window, their jurisdiction.
// Hardcoding prose here would ship four pages of confident lies. Each page instead renders the
// knowledgebase article whose key it names, so the merchant edits words — in Site Settings or
// with `manage_agent_knowledgebase` — and never edits code. The support assistant answers out of
// the same articles, so writing the returns policy once improves both.
//
// WHY A KEY AND NOT A UUID. `help_center` addresses articles as `/help/:uuid`, which is right for
// a list you click into and useless for a footer: a uuid is not known when the footer is written.
// `GET /v2/commerce/../knowledgebase/by-key/:key` resolves the stable application key instead, so
// `/shipping` is a real URL a merchant can put in an email and a shopper can bookmark.
//
// THE FOOTER LINKS ONLY WHAT EXISTS. `policyLinks` reads the account's readable articles once and
// returns only the pages whose article is actually there. An unwritten policy is therefore an
// absent link rather than a dead one — the existing rule ("a Terms link that lands on Not Found is
// worse than no Terms link") stated the way round that lets the links appear as they are written.
//
// ACCESS POLICY IS THE TRAP. The web read path is fail-closed on a missing access policy: an
// article without one is served to the support assistant and never to a page. Nothing is seeded:
// a fresh store's footer has no policy links, and a merchant adding an article has to set Public
// on it or it will not appear here. Stores installed before seeds were dropped still hold the
// namespaced seed articles, which is why the namespaced key is still tried.

import knowledge, { type Article } from "@/lib/shared/kliv-knowledge.js";

/**
 * The bundle name provisioning prefixes onto every seeded article key.
 *
 * Provisioning namespaces a seed's local key as `<bundle>.<key>` so two spines installed into
 * one account cannot collide on a generic key like `terms`. It is NOT `spine.<bundle>.<key>` —
 * that prefix was dropped, and a bundle that hardcoded the old shape shipped a page that
 * resolved nothing. The bare key is tried as well, below, so an article a merchant authors
 * themselves under the plain key is found too.
 */
export const ARTICLE_NAMESPACE = "storefront_onetime";

/** Most articles one list read will walk; the endpoint's own ceiling is 100. */
export const MAX_ARTICLES = 100;

export interface PolicyPage {
  /** The route this page is served at. Must match `config/routes.toml`. */
  path: string;
  /** The article key, unnamespaced. */
  key: string;
  /** What the footer link and the page heading read. */
  label: string;
}

/**
 * The four information pages a store needs, in footer order.
 *
 * Adding a fifth means a `[[route]]` and an entry here: a page with no route is unreachable,
 * and its link is offered once the merchant writes the article.
 */
export const POLICY_PAGES: PolicyPage[] = [
  { path: "/shipping", key: "shipping_policy", label: "Shipping" },
  { path: "/returns", key: "returns_policy", label: "Returns" },
  { path: "/terms", key: "terms", label: "Terms" },
  { path: "/privacy", key: "privacy", label: "Privacy" },
];

/**
 * The keys one page answers to, most specific first.
 *
 * Stores installed before BI-5458 hold namespaced seed articles, so that key is tried first. The
 * bare key is what a merchant writes by hand today; it still gets rendered.
 */
export function articleKeys(page: PolicyPage): [string, string] {
  return [`${ARTICLE_NAMESPACE}.${page.key}`, page.key];
}

/** The page served at a path, or null when the path is not one of ours. */
export function policyPageFor(pathname: string): PolicyPage | null {
  return POLICY_PAGES.find((page) => page.path === pathname) ?? null;
}

export type PolicyState =
  | { status: "loading" }
  | { status: "ready"; article: Article }
  | { status: "unwritten" }
  | { status: "failed" };

/**
 * Read one policy page's article.
 *
 * "Unwritten" is its own state and not a failure. It is the ordinary state of a store whose
 * owner has not written that policy yet, and — just as often — of an article that exists but
 * carries no public access policy, which this path is never served. Saying so plainly is honest
 * for both; an error would be honest for neither.
 */
export async function loadPolicyArticle(page: PolicyPage): Promise<PolicyState> {
  try {
    for (const key of articleKeys(page)) {
      const article = await knowledge.getByKey(key);
      if (article) return { status: "ready", article };
    }
    return { status: "unwritten" };
  } catch {
    return { status: "failed" };
  }
}

let linksCache: Promise<PolicyPage[]> | null = null;

/** Drops the memoized footer link set. Call between tests, or after writing an article. */
export function resetPolicyLinks(): void {
  linksCache = null;
}

async function readableKeys(): Promise<Set<string>> {
  const response = await knowledge.list({ limit: MAX_ARTICLES });
  const keys = new Set<string>();
  for (const summary of response?.data ?? []) {
    if (typeof summary.key === "string" && summary.key.length > 0) {
      keys.add(summary.key);
    }
  }
  return keys;
}

/**
 * The policy pages whose article this visitor can actually read, in footer order.
 *
 * ONE request, memoized for the life of the page load and shared by every route's footer, so
 * the chrome costs the same whether a shopper opens one page or ten. It is deliberately not a
 * request per page: four `by-key` reads in a footer would be four requests on every navigation
 * to answer a question one list read answers.
 *
 * A store with more than `MAX_ARTICLES` readable articles may have a policy article past the end
 * of that page and lose its footer link. That failure direction is the safe one — the route still
 * serves the page, so the link is absent rather than dead — and it is the reason this is bounded
 * rather than paginated.
 *
 * A failed read yields no links. A footer is not worth an error state, and a store whose
 * knowledgebase is briefly unreachable should look like a store with no policies rather than
 * like a broken page.
 */
export function policyLinks(): Promise<PolicyPage[]> {
  if (linksCache === null) {
    linksCache = readableKeys()
      .then((keys) =>
        POLICY_PAGES.filter((page) =>
          articleKeys(page).some((key) => keys.has(key)),
        ),
      )
      .catch(() => []);
  }
  return linksCache;
}
