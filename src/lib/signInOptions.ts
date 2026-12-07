import type { LucideIcon } from "lucide-react";

/**
 * Other ways to sign in, listed on the sign-in page with the passkey button, above the password form.
 *
 * `/login` belongs to this spine, but some sign-in methods belong to spines that may or may not
 * be installed: company sign-in (team_sso) is one. A spine that installs a sign-in page registers
 * it here at module scope, the way `@/lib/accountHub` takes account cards, and AuthPage links to
 * whatever turned up. With nothing registered the sign-in page shows no extra links.
 *
 *   // src/lib/teamSsoChrome.ts, owned by the team_sso spine
 *   import { registerSignInOption } from "@/lib/signInOptions";
 *   registerSignInOption({ key: "company", label: "Sign in with your company", to: "/login/company" });
 *
 * The link carries the sign-in page's `?redirect=` target, so the option's page can send the
 * visitor where they were headed.
 */
export interface SignInOption {
  /** Stable identity. Registering the same key twice replaces the earlier option. */
  key: string;
  label: string;
  /** Shown before the label, like the passkey button's key (a LucideIcon, as in accountHub). */
  icon?: LucideIcon;
  /** An in-app route path. Only register an option whose route your spine installs. */
  to: string;
  /** Lower sorts first; options default to 100. */
  order?: number;
}

const DEFAULT_ORDER = 100;

const registry = new Map<string, SignInOption>();

export function registerSignInOption(option: SignInOption): void {
  if (option.key.length === 0) throw new Error("A sign-in option needs a stable key.");
  if (option.label.trim().length === 0) throw new Error(`Sign-in option '${option.key}' needs a label.`);
  if (!option.to.startsWith("/") || option.to.startsWith("//")) {
    throw new Error(`Sign-in option '${option.key}' must link to an in-app path, got '${option.to}'.`);
  }
  registry.set(option.key, option);
}

/** Registered options, in display order. Ties break on key so the order is stable. */
export function signInOptions(): SignInOption[] {
  return [...registry.values()].sort(
    (left, right) =>
      (left.order ?? DEFAULT_ORDER) - (right.order ?? DEFAULT_ORDER) ||
      left.key.localeCompare(right.key),
  );
}

/** Empties the registry. For tests: module scope registration is otherwise permanent. */
export function clearSignInOptions(): void {
  registry.clear();
}
