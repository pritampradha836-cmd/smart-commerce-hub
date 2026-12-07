import FrontDoor from "@/components/layout/FrontDoor";

// Side-effect import: registers "/store" as this spine's front-door target. Keep it — without
// it this mount renders and claims nothing, and "/" is left as the starter's build placeholder.
import "@/lib/storefrontChrome";

/**
 * This spine's `[[app_mount]]`, and nothing more.
 *
 * The redirect itself lives in `@/components/layout/FrontDoor`, owned by commerce_foundation,
 * because "/" is one destination and two spines used to argue over it: each shipped its own
 * mounted component with its own constant, both fired off the same commit, and which one kept
 * the visitor came down to mount order. The target now comes from `@/lib/frontDoor`, which this
 * spine contributes "/store" to.
 *
 * WHY THIS FILE STILL EXISTS rather than the mount naming FrontDoor directly. A spine cannot
 * retract an `[[app_mount]]`: there is no uninstall, and the route integrator never removes what
 * a previous version anchored into App.tsx. An app that installed an earlier version of this
 * spine already has `store_front_door` mounted, pointing here. Keeping the declaration and
 * emptying the component is what makes an upgrade converge — the stale mount renders the shared
 * front door too, so it cannot race with it. Retiring the mount would have left the old
 * component behind, still redirecting on its own.
 */
export default function StoreFrontDoor() {
  return <FrontDoor />;
}
