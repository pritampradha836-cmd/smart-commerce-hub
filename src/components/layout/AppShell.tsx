import { useLayoutEffect, useRef, type ReactNode } from "react";

import SiteFooter from "@/components/layout/SiteFooter";
import SiteHeader from "@/components/layout/SiteHeader";
import ThemeProvider from "@/components/layout/ThemeProvider";
import type { SiteLink } from "@/lib/brand";

/**
 * Header, page, footer — the whole app's chrome, in one component.
 *
 * MOUNTED AS A ROUTE WRAPPER, exactly like `RequireAuth`:
 *
 *   [[route]]
 *   path = "/store"
 *   component = { module = "./pages/store/StorePage", local = "StorePage" }
 *   wrappers = [{ module = "@/components/commerce/StorefrontShell", local = "StorefrontShell" }]
 *
 * The wrapper mechanism already existed and needed no platform change. What it buys is that
 * the shell lives in exactly ONE component: install two commerce spines into one app and each
 * page still renders one header, because each route names one shell.
 *
 * A spine does not wrap its routes in this directly — it ships its own thin shell that fills
 * in that section's nav and actions, and that shell renders this. Keeps the section's links
 * next to the section's pages.
 */
export default function AppShell({
  children,
  nav,
  actions,
  footerLinks,
}: {
  children: ReactNode;
  nav?: SiteLink[];
  actions?: ReactNode;
  /**
   * Footer links for this section, when the section can prove its destinations exist.
   *
   * Omitted, the footer falls back to `brand.footerLinks`, which is empty. A section that
   * discovers its own pages at run time — the storefront's policy pages are the case this
   * exists for — passes only the ones it resolved, so the footer cannot offer a link that
   * lands on a page with nothing on it.
   */
  footerLinks?: SiteLink[];
}) {
  const paymentNoticeSlot = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const notice = document.querySelector<HTMLElement>(
      "[data-payment-environment-notice]",
    );
    if (notice != null && paymentNoticeSlot.current != null) {
      paymentNoticeSlot.current.append(notice);
    }
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <ThemeProvider />
      <SiteHeader actions={actions} nav={nav} />
      <div data-payment-environment-notice-slot ref={paymentNoticeSlot} />
      <main className="flex-1">{children}</main>
      <SiteFooter links={footerLinks} />
    </div>
  );
}
