import { formatMoney } from "@/lib/shared/kliv-commerce.js";
import { hasSale, saleUnitAmount, type SalePrice } from "@/lib/salePrice";

export default function StorePrice({ price, currency, quantity = 1, now = new Date().getTime() }: {
  price: SalePrice;
  currency: string;
  quantity?: number;
  now?: number;
}) {
  const onSale = hasSale(price, now);
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2 tabular-nums">
      {onSale && (
        <span className="text-muted-foreground">
          <span className="sr-only">Regular price </span>
          <s>{formatMoney(price.unit_amount * quantity, currency)}</s>
        </span>
      )}
      <span>
        {onSale && <span className="sr-only">Sale price </span>}
        {formatMoney(saleUnitAmount(price, now) * quantity, currency)}
      </span>
    </span>
  );
}
