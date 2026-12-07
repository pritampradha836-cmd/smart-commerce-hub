import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import CancelRequest from "@/components/store/CancelRequest";
import StatusBadge from "@/components/commerce/StatusBadge";
import BuyAgainButton from "@/components/store/BuyAgainButton";
import ErrorState from "@/components/feedback/ErrorState";
import LoadingState from "@/components/feedback/LoadingState";
import PageContainer from "@/components/layout/PageContainer";
import PageHeader from "@/components/layout/PageHeader";
import { commerce } from "@/lib/shared/kliv-commerce.js";

import OrderView, {
  formatOrderDate,
  orderReference,
  type OrderLike,
} from "./OrderView";

export default function OrderDetail() {
  const { id } = useParams();
  const [order, setOrder] = useState<OrderLike | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    if (!id) {
      setError("No order was requested.");
      setLoading(false);
      return;
    }

    commerce.orders
      .get(id)
      .then((found) => {
        if (active) setOrder(found as OrderLike);
      })
      .catch((reason: unknown) => {
        // The commerce API answers "not yours" and "does not exist" identically, on
        // purpose. Reporting a single not-found is the only honest rendering of that.
        if (active) {
          setError(
            reason instanceof Error
              ? reason.message
              : "That order could not be found.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  return (
    <PageContainer width="wide">
      {/* Centred for the same reason as the confirmation: one order is a document to read, not a
          step in a journey, and the two must not disagree — a buyer reaches this page FROM that
          one. See OrderConfirmation. */}
      <div className="mx-auto max-w-2xl">
        <Link
          className="mb-6 inline-block rounded-sm text-xs text-muted-foreground underline-offset-4 hover:underline active:text-primary/80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          to="/account/orders"
        >
          Order history
        </Link>

        {loading && <LoadingState label="Loading this order" />}

        {error && !loading && (
          <>
            <PageHeader title="Order not found" />
            <ErrorState message={error} title="That order could not be shown" />
          </>
        )}

        {order && !loading && !error && (
          <>
            <PageHeader
              actions={<StatusBadge status={order.payment_status} />}
              description={
                <time
                  className="tabular-nums"
                  dateTime={new Date(order.created * 1000).toISOString()}
                >
                  Placed {formatOrderDate(order.created)}
                </time>
              }
              title={`Order ${orderReference(order)}`}
            />
            <OrderView order={order} />
            <CancelRequest key={order.id}
              eligible={order.fulfillment_status !== "canceled" && order.fulfillment_status !== "fulfilled" && !order.shipped_on && (order.shipments ?? []).length === 0}
              requests={order.requests ?? []}
              create={(input) => commerce.orders.requests.create(order.id, input)}
              withdraw={(uuid) => commerce.orders.requests.withdraw(order.id, uuid)} />
            {(order.line_items ?? []).length > 0 && (
              <div className="mt-6">
                <BuyAgainButton lines={order.line_items ?? []} />
              </div>
            )}
          </>
        )}
      </div>
    </PageContainer>
  );
}
