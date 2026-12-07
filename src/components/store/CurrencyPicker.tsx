import { useState } from "react";
import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { switchCurrency } from "@/lib/useStoreCurrency";

/** "EUR", as a shopper reads a currency code. */
export function currencyCode(currency: string): string {
  return currency.toUpperCase();
}

/** "Euro", in the page's language, or the code when the browser can't name it. */
export function currencyName(currency: string): string {
  try {
    const names = new Intl.DisplayNames(undefined, { type: "currency" });
    return names.of(currencyCode(currency)) ?? currencyCode(currency);
  } catch {
    return currencyCode(currency);
  }
}

/**
 * The header's currency menu. Shown only on a store that sells in two or more currencies; each
 * is one the owner priced every product and delivery in, so switching never hides a product.
 * Switching moves the cart to the same items in the new currency before the pages re-read.
 */
export default function CurrencyPicker({
  currency,
  offered,
}: {
  currency: string;
  offered: string[];
}) {
  const [busy, setBusy] = useState(false);
  if (offered.length < 2) return null;

  async function choose(next: string) {
    if (next === currency || busy) return;
    setBusy(true);
    try {
      await switchCurrency(next);
    } catch {
      // The catalog couldn't be read in the new currency; the page stays as it was.
    } finally {
      setBusy(false);
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          aria-label={`Currency: ${currencyName(currency)}`}
          className="gap-1 px-2 tabular-nums focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          disabled={busy}
          size="sm"
          type="button"
          variant="ghost"
        >
          {currencyCode(currency)}
          <ChevronDown aria-hidden size={14} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {offered.map((code) => (
          <DropdownMenuItem key={code} onSelect={() => void choose(code)}>
            <span className="w-10 font-medium tabular-nums">{currencyCode(code)}</span>
            <span className="text-muted-foreground">{currencyName(code)}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
