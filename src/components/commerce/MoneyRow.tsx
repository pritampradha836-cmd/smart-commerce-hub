import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/shared/kliv-commerce.js";

/**
 * One line of a totals breakdown: a label, an amount, and nothing else.
 *
 * Amounts arrive as minor units and go through the SDK's `formatMoney`, which knows each
 * currency's minor units. Do not divide by 100 anywhere — JPY has no minor unit and the
 * result would be wrong by two orders of magnitude.
 *
 * `negative` renders a discount or a refund with a real minus sign, which is a display
 * choice and not a sign change on the number.
 */
export default function MoneyRow({
  label,
  amount,
  currency,
  emphasis = false,
  negative = false,
  note,
}: {
  label: ReactNode;
  amount: number;
  currency: string;
  emphasis?: boolean;
  negative?: boolean;
  note?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-8",
        emphasis
          ? "border-t border-border pt-2 text-base font-semibold text-foreground"
          : "text-sm text-muted-foreground",
      )}
    >
      <dt>
        {label}
        {note != null && (
          <span className="ml-2 text-xs text-muted-foreground">{note}</span>
        )}
      </dt>
      <dd
        className={cn("tabular-nums", emphasis ? undefined : "text-foreground")}
      >
        {negative ? "−" : ""}
        {formatMoney(amount, currency)}
      </dd>
    </div>
  );
}
