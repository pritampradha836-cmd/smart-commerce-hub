import { Fragment, type ReactNode } from "react";
import { useLocation } from "react-router-dom";

import AppShell from "@/components/layout/AppShell";
import CartLink from "@/components/store/CartLink";
import CurrencyPicker from "@/components/store/CurrencyPicker";
import NewsletterSignup from "@/components/store/NewsletterSignup";
import type { SiteLink } from "@/lib/brand";
import { useCartInStoreCurrency, useStoreCurrency } from "@/lib/useStoreCurrency";

// Side-effect import: registers this spine's Orders card with the account hub. Keep it —
// deleting it silently removes Orders from the account page and the header's account menu.
import "@/lib/storefrontChrome";

/**
 * The shop's two public surfaces, and both belong in the header.
 *
 * "Store" is the front page — a selection and the collections. "Browse" is the catalog, with the
 * collection nav, search and sort. Collapsing them to one entry would put the catalog behind a
 * click on a page whose whole job is to send people into it.
 */
const STORE_NAV: SiteLink[] = [
  { to: "/store", label: "Store" },
  { to: "/store/browse", label: "Browse" },
  { to: "/new-arrivals", label: "New Arrivals" },
  { to: "/hub", label: "My Hub" },
  { to: "/insights", label: "Insights" },
];

/**
 * The storefront's chrome, and the wrapper every one of its routes names.
 *
 * It exists so the section's links live beside the section's pages while the shell itself
 * stays in one component. An app that installs the subscription spine as well gets its own
 * shell on its own routes — one header per page either way, because each route names
 * exactly one shell.
 *
 * The newsletter form closes every store page, just above the site footer, except the cart and
 * the checkout: the cart asks the same question beside its own box.
 *
 * On a store that sells in two or more currencies the header carries the currency picker, and a
 * switch remounts the pages, so each reads the catalog again in the new currency rather than keep
 * prices read in the old one.
 */
export default function StorefrontShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { currency, offered, switches } = useStoreCurrency();
  useCartInStoreCurrency(currency);
  const actions = (
    <>
      {currency !== null && <CurrencyPicker currency={currency} offered={offered} />}
      <CartLink />
    </>
  );
  return (
    <AppShell actions={actions} nav={STORE_NAV}>
      <Fragment key={switches}>{children}</Fragment>
      {pathname === "/cart" || pathname === "/checkout" ? null : <NewsletterSignup />}
    </AppShell>
  );
}
