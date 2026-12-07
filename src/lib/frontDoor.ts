/**
 * Where "/" goes, as a registry rather than a constant per spine.
 *
 * A spine cannot own "/" — see `components/layout/FrontDoor.tsx` for the three refusals that
 * make that true — so each commerce spine used to ship its own mounted component that forwarded
 * "/" to its own section. Two spines in one app meant two components, both firing off the same
 * commit, and which one kept the visitor came down to mount order. An app selling goods AND
 * subscriptions therefore landed somewhere arbitrary.
 *
 * One front door reads this registry instead. Each spine contributes the path IT serves, the
 * lowest `order` wins, and the answer is the same on every render and in every app that holds
 * the same spines.
 *
 * Contributing a target:
 *
 *   // src/lib/storefrontChrome.ts, owned by the storefront spine
 *   import { registerFrontDoor } from "@/lib/frontDoor";
 *   registerFrontDoor({ key: "storefront", to: "/store", order: 10 });
 *
 * ...then `import "@/lib/storefrontChrome";` from that spine's mounted component, exactly as
 * the account hub's cards are contributed.
 *
 * TURNING IT OFF. An app that writes its own `src/pages/Index.tsx` wants none of this: call
 * `clearFrontDoors()` after the registrations, or delete the registering line. Leaving a target
 * registered would send visitors past the landing page you just wrote.
 */
export interface FrontDoorTarget {
  /** Stable identity. Registering the same key twice replaces the earlier target. */
  key: string;
  /** An in-app route path this spine actually installs. */
  to: string;
  /** Lower wins. A shop outranks a pricing table, so the storefront registers 10 and plans 20. */
  order?: number;
}

const DEFAULT_ORDER = 100;

const registry = new Map<string, FrontDoorTarget>();

export function registerFrontDoor(target: FrontDoorTarget): void {
  if (target.key.length === 0) {
    throw new Error("A front-door target needs a stable key.");
  }
  if (!target.to.startsWith("/")) {
    throw new Error(
      `Front door '${target.key}' must point at an in-app path, got '${target.to}'.`,
    );
  }
  registry.set(target.key, target);
}

/**
 * The path "/" forwards to, or null when nothing claims it.
 *
 * A target of "/" is answered as null: the front door would otherwise redirect to itself,
 * forever. Ties break on key, so the answer never depends on registration order.
 */
export function frontDoorTarget(): string | null {
  let chosen: FrontDoorTarget | null = null;
  for (const candidate of registry.values()) {
    if (candidate.to === "/") continue;
    if (chosen === null) {
      chosen = candidate;
      continue;
    }
    const byOrder =
      (candidate.order ?? DEFAULT_ORDER) - (chosen.order ?? DEFAULT_ORDER);
    if (byOrder < 0 || (byOrder === 0 && candidate.key < chosen.key)) {
      chosen = candidate;
    }
  }
  return chosen === null ? null : chosen.to;
}

/** Every registered target, in the order the front door considers them. For tests and diagnostics. */
export function frontDoorTargets(): FrontDoorTarget[] {
  return [...registry.values()].sort(
    (left, right) =>
      (left.order ?? DEFAULT_ORDER) - (right.order ?? DEFAULT_ORDER) ||
      left.key.localeCompare(right.key),
  );
}

/** Empties the registry. For tests, and for an app that has its own landing page. */
export function clearFrontDoors(): void {
  registry.clear();
}
