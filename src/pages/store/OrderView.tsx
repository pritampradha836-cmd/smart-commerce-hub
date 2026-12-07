import AddressBlock from "@/components/commerce/AddressBlock";
import LineItemsTable from "@/components/commerce/LineItemsTable";
import MoneyRow from "@/components/commerce/MoneyRow";
import StatusBadge from "@/components/commerce/StatusBadge";
import OrderPersonalization from "@/components/store/OrderPersonalization";
import { formatDate } from "@/lib/format";

/**
 * The parts of an order this storefront renders. Kept structural rather than importing
 * `OrderDtoSchema` so the same component can render an order from the confirmation page
 * and from order history without either of them narrowing first.
 *
 * `order_reference_display` is the short reference a buyer can quote — "ACME-X7M4R2QB".
 * It is optional because not every order payload carries one; a page must fall back to `id`
 * rather than print an empty label.
 */
export type OrderLike = {
  id: string;
  order_reference_display?: string;
  created: number;
  currency: string;
  amount_subtotal?: number;
  amount_shipping?: number;
  delivery_method?: string | null;
  amount_tax?: number;
  amount_total: number;
  amount_refunded?: number;
  payment_status: string;
  fulfillment_status?: string;
  customer_email?: string;
  shipping_name?: string;
  shipping_address?: {
    line1?: string;
    line2?: string;
    city?: string;
    state?: string;
    postal_code?: string;
    country?: string;
  };
  shipped_on?: number;
  carrier?: string;
  tracking_number?: string;
  tracking_url?: string;
  /** The note the buyer left at checkout. Their own text: rendered as text, never as HTML. */
  buyer_note?: string | null;
  requests?: import("@/components/store/CancelRequest").BuyerRequest[];
  shipments?: unknown[];
  line_items?: {
    description?: string;
    /** Which option was bought — "Three-pack". The description names only the product. */
    option_label?: string;
    quantity?: number;
    unit_amount?: number;
    amount?: number;
    currency?: string;
    /** The price bought at. It may since have been archived: see lib/buyAgain. */
    price_id?: string;
    product_id?: string;
    /** What the buyer typed for the product's personalization fields. */
    personalization?: { key: string; label: string; value: string }[] | null;
  }[];
};

export function formatOrderDate(epochSeconds: number): string {
  return formatDate(epochSeconds);
}

/**
 * What a buyer should quote when they get in touch.
 *
 * The short reference when the order has one, the id when it does not. Never an empty
 * string: a heading reading "Order " is worse than a heading carrying a long id.
 */
export function orderReference(order: OrderLike): string {
  const reference = order.order_reference_display;
  return reference != null && reference.trim().length > 0
    ? reference
    : order.id;
}

const FULFILLMENT_LABELS: Record<string, string> = {
  unfulfilled: "Not yet shipped",
  fulfilled: "Shipped",
  partially_fulfilled: "Partly shipped",
  cancelled: "Canceled",
  returned: "Returned",
};

export function fulfillmentLabel(status: string | undefined): string {
  if (!status) return "Not yet shipped";
  return FULFILLMENT_LABELS[status] ?? status.replace(/_/g, " ");
}

/** Show a recorded delivery charge, including free shipping, without adding one to digital orders. */
export function DeliveryTotal({ amount, currency, ships }: {
  amount: number | null | undefined;
  currency: string;
  ships: boolean;
}) {
  if (typeof amount !== "number" || (amount === 0 && !ships)) return null;
  if (amount > 0) return <MoneyRow amount={amount} currency={currency} label="Delivery" />;
  return (
    <div className="flex items-baseline justify-between gap-8 text-sm text-muted-foreground">
      <dt>Delivery</dt>
      <dd className="tabular-nums text-foreground">Free</dd>
    </div>
  );
}

/** Line items, totals, shipping and fulfillment for one order. */
export default function OrderView({ order }: { order: OrderLike }) {
  const lineItems = order.line_items ?? [];
  const refunded = order.amount_refunded ?? 0;

  return (
    <div className="rounded-lg border border-border bg-card p-6 shadow-xs">
      <section aria-labelledby="items-heading">
        <h2
          className="text-base font-semibold text-foreground"
          id="items-heading"
        >
          Items
        </h2>
        {lineItems.length === 0 ? (
          <p className="mt-3 text-muted-foreground">
            This order has no itemized lines recorded.
          </p>
        ) : (
          <div className="mt-3">
            <LineItemsTable
              caption="Items in this order"
              fallbackCurrency={order.currency}
              items={lineItems}
            />
          </div>
        )}

        <OrderPersonalization lines={lineItems} note={order.buyer_note} />

        <dl className="ml-auto mt-6 max-w-sm space-y-2">
          {typeof order.amount_subtotal === "number" && (
            <MoneyRow
              amount={order.amount_subtotal}
              currency={order.currency}
              label="Subtotal"
            />
          )}
          <DeliveryTotal
            amount={order.amount_shipping}
            currency={order.currency}
            ships={!!order.delivery_method && order.delivery_method !== "pickup"}
          />
          {/* Tax is shown only when the order actually carries one. This storefront does
              not compute tax and must not imply that it did by printing a 0.00 line. */}
          {typeof order.amount_tax === "number" && order.amount_tax > 0 && (
            <MoneyRow
              amount={order.amount_tax}
              currency={order.currency}
              label="Tax"
            />
          )}
          <MoneyRow
            amount={order.amount_total}
            currency={order.currency}
            emphasis
            label="Total"
          />
          {refunded > 0 && (
            <MoneyRow
              amount={refunded}
              currency={order.currency}
              label="Refunded"
            />
          )}
        </dl>
      </section>

      <section
        aria-labelledby="fulfillment-heading"
        className="mt-6 border-t border-border pt-6"
      >
        <h2
          className="text-base font-semibold text-foreground"
          id="fulfillment-heading"
        >
          Delivery
        </h2>
        <div className="mt-2">
          <StatusBadge
            label={fulfillmentLabel(order.fulfillment_status)}
            status={order.fulfillment_status}
          />
        </div>

        {typeof order.shipped_on === "number" && (
          <p className="mt-2 text-sm tabular-nums text-muted-foreground">
            Shipped {formatOrderDate(order.shipped_on)}
          </p>
        )}

        {order.tracking_number && (
          <p className="mt-2 text-sm text-foreground">
            {order.carrier ? `${order.carrier} — ` : ""}
            {order.tracking_url ? (
              <a
                className="rounded-sm text-primary underline underline-offset-4 active:text-primary/80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                href={order.tracking_url}
                rel="noreferrer noopener"
                target="_blank"
              >
                {order.tracking_number}
              </a>
            ) : (
              order.tracking_number
            )}
          </p>
        )}

        <div className="mt-3">
          <AddressBlock
            address={order.shipping_address}
            name={order.shipping_name}
          />
        </div>
      </section>
    </div>
  );
}
