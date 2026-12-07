import type { ReactNode } from "react";
// A LucideIcon, not a ComponentType: lucide exports its icons as forwardRef exotic components,
// which `ComponentType` does not admit, so `icon={ShoppingBag}` was a type error on every call
// site while esbuild — which does not typecheck — built it happily.
import type { LucideIcon } from "lucide-react";

/**
 * Nothing here yet, said once and the same way everywhere.
 *
 * Replaces eight ad-hoc empty blocks across the two commerce spines, each of which was a
 * bare paragraph in a slightly different gray. An empty state carries an action wherever
 * there is one — "your cart is empty" with no way back to the store is a dead end.
 */
export default function EmptyState({
  title,
  description,
  action,
  icon: Icon,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  icon?: LucideIcon;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      {Icon != null && (
        <span className="mb-4 flex size-10 items-center justify-center rounded-full bg-secondary text-muted-foreground">
          <Icon size={20} />
        </span>
      )}
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      {description != null && (
        <div className="mt-2 max-w-prose text-sm text-muted-foreground">
          {description}
        </div>
      )}
      {action != null && <div className="mt-6">{action}</div>}
    </div>
  );
}
