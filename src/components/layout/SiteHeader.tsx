import { useState, type ReactNode } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { Menu } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useAuth } from "@/hooks/useAuth";
import { accountCards } from "@/lib/accountHub";
import { brand, siteNav, type SiteLink } from "@/lib/brand";
import { cn } from "@/lib/utils";

/**
 * The header every commerce page carries.
 *
 * Two things it does that nothing in the library did before:
 *
 *  1. A SIGNED-OUT VISITOR IS OFFERED A WAY IN. No page in either commerce spine had a
 *     sign-in link anywhere, so a guest who bought something could never reach the account
 *     that holds the order.
 *  2. The account menu's destinations come from `accountCards()` — the same registry the
 *     account page reads — so it offers Orders only in an app that installed a storefront
 *     and Billing only in one that installed subscriptions. Nothing here links to a route
 *     that does not exist.
 */
export default function SiteHeader({
  nav = [],
  actions,
}: {
  /** This section's links. Merged with `siteNav` from lib/brand for cross-section links. */
  nav?: SiteLink[];
  /** The section's own control — a cart button, typically. */
  actions?: ReactNode;
}) {
  const navigate = useNavigate();
  const { signedIn, loading, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  // The section contributes its own link and `siteNav` carries the ones every section shows, so
  // an app that lists all its sections in `siteNav` — which is what an app with more than one is
  // told to do — offers this section twice. First mention wins, so a section keeps its own
  // wording and position.
  const links = [...nav, ...siteNav].filter(
    (link, index, all) => all.findIndex((other) => other.to === link.to) === index,
  );
  const cards = accountCards();

  async function handleSignOut(): Promise<void> {
    await signOut();
    setMobileOpen(false);
    navigate("/");
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-card/90 backdrop-blur">
      {/* items-CENTER, not items-baseline. A baseline row aligns the text baselines of its
          children, which is right for a price beside its label and wrong for a bar 64px tall
          holding a wordmark, some links and two buttons: the button boxes carry padding around
          their text, so matching baselines pushed every box toward the top and left 25px of dead
          space under the whole header. Measured before the change — the wordmark sat at 8→32px
          and the Sign in button at 3→39px in a 64px bar, with nothing centred in it. */}
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Link
          className="mr-8 rounded-sm text-base font-semibold text-foreground underline-offset-4 hover:underline active:text-primary/80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          to="/"
        >
          {brand.name}
        </Link>

        <nav
          aria-label="Main"
          className="hidden flex-1 items-center gap-6 md:flex"
        >
          {links.map((link) => (
            <NavLink
              // `end` so a section's front page stops being marked active on the pages under
              // it. Without it a nav carrying both /store and /store/browse lights up both
              // entries on the second, and nothing tells a shopper where they are.
              end
              className={({ isActive }) =>
                cn(
                  "rounded-sm text-sm font-medium underline-offset-4 hover:underline active:text-primary/80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
                  isActive ? "text-foreground" : "text-muted-foreground",
                )
              }
              key={link.to}
              to={link.to}
            >
              {link.label}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          {actions}

          {/* `loading` renders nothing rather than guessing. Showing "Sign in" to someone who
              is signed in, for the half-second the session takes to resolve, reads as being
              signed out and is exactly the moment a buyer gives up on finding their order. */}
          {!loading && !signedIn && (
            <Button asChild size="sm" variant="outline">
              <Link to="/login">Sign in</Link>
            </Button>
          )}

          {!loading && signedIn && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="ghost">
                  Account
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild>
                  <Link to="/account">Your account</Link>
                </DropdownMenuItem>
                {cards.map((card) => (
                  <DropdownMenuItem asChild key={card.key}>
                    <Link to={card.to}>{card.title}</Link>
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void handleSignOut()}>
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {links.length > 0 && (
            <Sheet onOpenChange={setMobileOpen} open={mobileOpen}>
              <SheetTrigger asChild>
                <Button
                  aria-label="Open menu"
                  className="md:hidden"
                  size="icon"
                  variant="ghost"
                >
                  <Menu size={18} />
                </Button>
              </SheetTrigger>
              {/* The bundled SheetContent renders no SheetDescription, and Radix warns on a
                  Dialog content without one. This is the documented opt-out; the title is
                  present, which is the part Radix actually requires. */}
              <SheetContent aria-describedby={undefined} side="right">
                <SheetHeader>
                  <SheetTitle>{brand.name}</SheetTitle>
                </SheetHeader>
                <nav aria-label="Main" className="mt-6 flex flex-col gap-1">
                  {links.map((link) => (
                    <Link
                      className="rounded-md px-2 py-2 text-sm font-medium text-foreground hover:bg-secondary active:bg-secondary/80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                      key={link.to}
                      onClick={() => setMobileOpen(false)}
                      to={link.to}
                    >
                      {link.label}
                    </Link>
                  ))}
                </nav>
              </SheetContent>
            </Sheet>
          )}
        </div>
      </div>
    </header>
  );
}
