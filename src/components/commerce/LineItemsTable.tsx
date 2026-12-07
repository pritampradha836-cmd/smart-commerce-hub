import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMoney } from "@/lib/shared/kliv-commerce.js";

export interface LineItemLike {
  description?: string;
  /**
   * Which form of the product was bought — "Three-pack", "XL / Black". Separate from
   * `description`, which names the PRODUCT: two prices on one product produce two lines whose
   * descriptions are identical, and without this the buyer cannot tell a $63 line from a $24 one
   * and the merchant cannot tell what to ship.
   */
  option_label?: string;
  quantity?: number;
  unit_amount?: number;
  amount?: number;
  currency?: string;
  product_id?: string;
}

/**
 * The itemized half of an order, rendered the same way on a confirmation and in history.
 *
 * Every field on a line item is optional in the DTO, so each cell falls back to an em dash
 * rather than printing "undefined" or a zero it cannot justify. `fallbackCurrency` is the
 * order's currency, used when a line does not carry its own.
 */
export default function LineItemsTable({
  items,
  fallbackCurrency,
  caption,
}: {
  items: LineItemLike[];
  fallbackCurrency: string;
  caption?: string;
}) {
  // The OUTER columns lose their cell padding so the table's content edges are the card's content
  // edges. The table primitives pad every cell (px-4 on a head, p-4 on a cell), which inset the
  // whole table 16px inside the card: "Item" sat indented from the "Items" heading above it, and
  // the Amount column stopped 16px short of the Subtotal/Total block below it, which is the one
  // column a reader actually compares down the page. Inner padding between columns is untouched.
  return (
    <div className="overflow-x-auto">
      <Table>
        {caption != null && <caption className="sr-only">{caption}</caption>}
        <TableHeader>
          <TableRow>
            <TableHead className="pl-0">Item</TableHead>
            <TableHead className="text-right">Quantity</TableHead>
            <TableHead className="pr-0 text-right">Amount</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((line, index) => (
            <TableRow key={`${line.product_id ?? "line"}-${index}`}>
              <TableCell className="pl-0 text-sm font-medium text-foreground">
                {line.description ?? "Item"}
                {line.option_label != null && line.option_label !== "" && (
                  <span className="block text-xs font-normal text-muted-foreground">
                    {line.option_label}
                  </span>
                )}
              </TableCell>
              <TableCell className="text-right tabular-nums text-muted-foreground">
                {typeof line.quantity === "number" ? line.quantity : "—"}
              </TableCell>
              <TableCell className="pr-0 text-right tabular-nums">
                {typeof line.amount === "number"
                  ? formatMoney(line.amount, line.currency ?? fallbackCurrency)
                  : "—"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
