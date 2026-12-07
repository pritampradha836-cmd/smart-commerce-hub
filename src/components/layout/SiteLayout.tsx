import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";

/** The name the header and footer link home with. Set it to the site's own name. */
const SITE_NAME = "Home";

/**
 * The site's layout: header, page, footer. Every auth_basic route is wrapped in it
 * (`wrappers` in the route declaration), so sign-in and account pages render as page content
 * inside it. It is the app's layout, not an auth frame: give it the site's header, navigation
 * and footer, and wrap the app's own routes in it too. The auth pages' headings set no font
 * family: give the site's heading font to h1-h3 in src/index.css (`@layer base`) and it reaches
 * them as well as the app's own pages.
 */
export default function SiteLayout({ children }: { children: ReactNode }) {
  const { signedIn, loading } = useAuth();
  const { pathname } = useLocation();

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link className="text-base font-semibold text-foreground underline-offset-4 hover:underline" to="/">
            {SITE_NAME}
          </Link>
          <nav aria-label="Account">
            {!loading && signedIn && (
              <Button asChild size="sm" variant="ghost">
                <Link to="/account">Account</Link>
              </Button>
            )}
            {!loading && !signedIn && pathname !== "/login" && (
              <Button asChild size="sm" variant="outline">
                <Link to="/login">Sign in</Link>
              </Button>
            )}
          </nav>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-border">
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
          <Link className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" to="/">
            {SITE_NAME}
          </Link>
        </div>
      </footer>
    </div>
  );
}
