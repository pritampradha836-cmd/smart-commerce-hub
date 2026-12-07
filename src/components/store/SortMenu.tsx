import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { SortKey } from "@/lib/catalog";

/**
 * How the shelf is ordered, as a menu button rather than a native `<select>`.
 *
 * The four keys are the whole set, and sorting stays client-side over the loaded page: the
 * catalog API deliberately has no `sort` parameter, because "cheapest first" is undefined for a
 * product carrying several prices and a sort value that changes between pages skips and repeats
 * rows.
 *
 * "Featured" is the merchant's own catalog order, which is a fact about the shop. It is not a
 * claim about what sells.
 */
export const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "featured", label: "Featured" },
  { key: "price_asc", label: "Price: low to high" },
  { key: "price_desc", label: "Price: high to low" },
  { key: "name", label: "Name" },
];

export function sortLabel(key: SortKey): string {
  return SORT_OPTIONS.find((option) => option.key === key)?.label ?? "Featured";
}

export default function SortMenu({
  value,
  onChange,
}: {
  value: SortKey;
  onChange: (key: SortKey) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          className="h-9 gap-2 border-input px-3 text-[15px] font-normal focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          type="button"
          variant="outline"
        >
          <span className="text-muted-foreground">Sort</span>
          <span className="text-foreground">{sortLabel(value)}</span>
          <ChevronDown aria-hidden size={16} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {SORT_OPTIONS.map((option) => (
          <DropdownMenuItem
            key={option.key}
            onSelect={() => onChange(option.key)}
          >
            {option.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
