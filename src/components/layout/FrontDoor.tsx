import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { frontDoorTarget } from "@/lib/frontDoor";

/**
 * Where "/" goes, for every commerce spine in this app at once.
 *
 * WHY IT EXISTS. Sign-up sends the new customer to "/" — `AuthPage` navigates to the
 * `?redirect=` target and falls back to "/" when there is none, which is every visitor who
 * reached sign-up from anywhere but a guarded route. "/" is the starter's `src/pages/Index.tsx`,
 * a "Building your app…" placeholder, so the first screen a paying customer ever sees was a
 * loading animation for a build that finished days ago. Nothing on it links onward, and a
 * spine's nav only appears on the routes that spine owns, so there was no way forward either.
 *
 * WHY A MOUNT AND NOT A ROUTE. A spine cannot own "/". `AppRouteIntegrator` records
 * `path_conflict` for a declared route whose path App.tsx already carries, and the starter
 * carries `<Route path="/" element={<Index />} />`; shipping `src/pages/Index.tsx` instead
 * fails preflight with `VFS_FILE_COLLISION`, because that file exists and belongs to the app.
 * Both refusals are correct — a spine overwriting the app's own home page would be worse than
 * this — but the consequence had never been looked at: installing a commerce spine and opening
 * the site gave the starter's build placeholder, a spinner with no header, no footer and no way
 * to reach the shop. A shop whose front door is a loading screen is not a shop.
 * `[[app_mount]]` places this component inside the router beside `<Routes>`, the one place a
 * spine can reach that sees every URL. On "/" it hands the visitor onward; on every other path
 * it does nothing at all.
 *
 * WHY THE TARGET COMES FROM A REGISTRY. Each commerce spine used to ship its own front door
 * with its own constant. An app with the storefront AND the subscription spine mounted both,
 * both effects fired on "/", and which one won was undefined — so the arbitrary loser could be
 * the shop's own front page. Every spine now contributes its path to `@/lib/frontDoor` and this
 * component asks that registry once, so the answer is the same on every render and in every app
 * holding the same spines.
 *
 * WHY A PASSIVE EFFECT AND NOT A LAYOUT ONE. The router subscribes to its own history in a layout
 * effect, and React runs a child's layout effects BEFORE its parent's. A redirect issued from
 * `useLayoutEffect` on the first commit therefore reaches a router that is not listening yet: the
 * URL changes and the render does not. The address bar moved and the view stayed on the app's own
 * home page; only a later history event resynced them. Measured — the subscription spine's front
 * door failed its own test on exactly this until the effect became passive. Passive effects all
 * run after every layout effect in the commit, so by the time this one fires the router is
 * subscribed and re-renders. Do not move it back to `useLayoutEffect`.
 *
 * WHY IT READS THE LIVE BROWSER PATH. This used to render `<Navigate replace>` on every render
 * where the pathname was "/". `<Navigate>` redirects from an effect, which runs after the commit
 * — so a navigation issued in that window was overwritten by a redirect decided before it
 * happened, and the visitor landed on the shop having asked for somewhere else. A person opening
 * a deep link never meets this, because the app boots at that path and the front door never arms;
 * anything that boots at "/" and then navigates does meet it, which is why the scenario runner
 * met it two runs in four, and without this check three of its cases were dragged from /store and
 * /login onto /pricing. Router navigation writes the browser history synchronously, so the
 * browser's path at the moment of acting says whether anyone has already moved: still "/" means
 * nobody has, anything else means stand down.
 *
 * WHY IT ASKS FIRST WHETHER THE ROUTER IS DRIVING THE BROWSER. Under a MemoryRouter — a test
 * host, or an app that embeds this tree — `window.location` names the harness and never the app,
 * so a bare comparison against "/" is not "somebody moved us", it is "this router was never in
 * the browser bar", and it would silently disable the front door and every test of it. The two
 * are told apart at the FIRST render, before anything can have navigated: if the browser agreed
 * with the router then, the browser is worth consulting later. The check must be seeded then and
 * not from inside the effect, because by the time the effect runs the disagreement it is looking
 * for may already exist.
 *
 * WHEN AN APP OUTGROWS THIS. Write the landing page into the app's own `src/pages/Index.tsx` —
 * it is the app's file, so nothing here is in the way — and stop registering a target, or call
 * `clearFrontDoors()`. Leaving one registered would send visitors past the page you just wrote.
 */
export default function FrontDoor() {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const routerDrivesBrowser = useRef<boolean | null>(null);
  if (routerDrivesBrowser.current === null) {
    routerDrivesBrowser.current =
      typeof window !== "undefined" && window.location.pathname === pathname;
  }

  // Read on every render rather than once: a spine's registration runs at module scope, and
  // module scope is not guaranteed to have run before this component's first render in every
  // host. A registry lookup is a map walk over at most a handful of entries.
  const target = frontDoorTarget();

  useEffect(() => {
    if (target === null) return;
    if (pathname !== "/") return;
    if (routerDrivesBrowser.current && window.location.pathname !== "/") return;
    navigate(`${target}${search}${hash}`, { replace: true });
  }, [target, pathname, search, hash, navigate]);

  return null;
}
