import { Package } from "lucide-react";

import { registerAccountCard } from "@/lib/accountHub";

/**
 * What this spine contributes to surfaces another spine owns.
 *
 * The account page and the header's account menu both read `@/lib/accountHub`, and both
 * belong to auth_basic. This is the storefront saying "an Orders page exists here" — which
 * is only true because this bundle installs the route. An app without a storefront
 * registers nothing and therefore offers nothing, so neither surface can link to Not Found.
 *
 * Registration runs at MODULE SCOPE, and `StorefrontShell` imports this file, and App.tsx
 * imports `StorefrontShell` at the top as a route wrapper. So the card is registered before
 * React renders anything — there is no effect to wait for and no ordering hazard.
 */
registerAccountCard({
  key: "storefront_orders",
  to: "/account/orders",
  title: "Orders",
  description: "Everything you have bought, with delivery and tracking.",
  order: 30,
  icon: Package,
});

/**
 * Where "/" goes in a shop, and the one line to change if this app is not only a shop.
 *
 * Delete this registration and "/" is left exactly as the app found it. Point it at any path
 * this spine serves and that becomes the front door instead.
 *
 * ORDER 10 IS THE DECISION, not an arbitrary number. An app that sells goods AND subscriptions
 * has two sections that could open at "/", and the shop's own front page is the one a stranger
 * should land on: `/store` is a splash built to send people into the catalog, while `/pricing`
 * answers a question a visitor has not asked yet. The subscription spine registers 20.
 */
/* "/" is the hub landing page now. */
void ({
  key: "storefront_onetime",
  to: "/store",
  order: 10,
});
