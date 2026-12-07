import { useCallback, useEffect, useState, type KeyboardEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loader2, Package } from "lucide-react";

import StatusBadge from "@/components/commerce/StatusBadge";
import BuyAgainButton from "@/components/store/BuyAgainButton";
import EmptyState from "@/components/feedback/EmptyState";
import ErrorState from "@/components/feedback/ErrorState";
import PageContainer from "@/components/layout/PageContainer";
import PageHeader from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { commerce, formatMoney } from "@/lib/shared/kliv-commerce.js";

import { formatOrderDate, orderReference, type OrderLike } from "./OrderView";

/**
 * True when the failure is "this signed-in person has no commerce customer yet", which is an
 * empty history rather than an error. `KlivError.error` is the container's discriminator; the
 * v1 JSON field is `error`, not `code`.
 */
function isNoCustomerRecord(reason: unknown): boolean {
  return (
    typeof reason === "object" &&
    reason !== null &&
    (reason as { error?: unknown }).error === "not_found"
  );
}

export const ORDERS_PAGE_SIZE = 20;

export default function MyOrders() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState<OrderLike[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPage = useCallback(async (startingAfter: string | null) => {
    setLoading(true);
    setError(null);
    try {
      const page = await commerce.orders.list({
        limit: ORDERS_PAGE_SIZE,
        ...(startingAfter ? { starting_after: startingAfter } : {}),
      });
      const rows = (page.data ?? []) as OrderLike[];
      // Append on "load more", replace on first load — the cursor tells them apart.
      setOrders((previous) =>
        startingAfter === null ? rows : [...previous, ...rows],
      );
      setHasMore(page.has_more === true);
      setCursor(page.next_cursor ?? null);
    } catch (reason: unknown) {
      // A buyer who has never bought anything has no commerce customer record, and the API
      // answers that with 404 not_found rather than an empty page. Rendering it as a failure
      // told every newly registered customer that we could not load their orders and offered
      // them a "Try again" that could never succeed — and it made the EmptyState below dead
      // code for the one case it exists to serve.
      if (isNoCustomerRecord(reason)) {
        setOrders([]);
        setHasMore(false);
        setCursor(null);
        return;
      }
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to load your orders.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPage(null);
  }, [loadPage]);

  return (
    <PageContainer width="wide">
      <PageHeader title="Orders" />

      {error && (
        <ErrorState
          action={
            <Button
              onClick={() => void loadPage(null)}
              type="button"
              variant="outline"
            >
              Try again
            </Button>
          }
          message={error}
          title="We could not load your orders"
        />
      )}

      {!error && !loading && orders.length === 0 && (
        <EmptyState
          action={
            <Button asChild>
              <Link to="/store">Go to store</Link>
            </Button>
          }
          icon={Package}
          title="No orders yet"
        />
      )}

      {orders.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border bg-card shadow-xs">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Order</TableHead>
                <TableHead>Placed</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((order) => {
                const path = `/account/orders/${order.id}`;
                return (
                  <TableRow
                    aria-label={`View order ${orderReference(order)}`}
                    className="cursor-pointer hover:bg-secondary active:bg-secondary/80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    key={order.id}
                    onClick={() => navigate(path)}
                    onKeyDown={(event: KeyboardEvent<HTMLTableRowElement>) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        navigate(path);
                      }
                    }}
                    role="link"
                    tabIndex={0}
                  >
                    <TableCell className="text-sm font-medium">
                      {/* The reference is what the confirmation email leads with and what a
                        buyer will quote. Falls back to the id for an order placed before
                        references existed. */}
                      <Link
                        className="rounded-sm text-primary underline-offset-4 hover:underline active:text-primary/80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                        to={path}
                      >
                        {orderReference(order)}
                      </Link>
                    </TableCell>
                    <TableCell className="tabular-nums">
                      <time
                        className="tabular-nums"
                        dateTime={new Date(order.created * 1000).toISOString()}
                      >
                        {formatOrderDate(order.created)}
                      </time>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(order.amount_total, order.currency)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={order.payment_status} />
                      {(order.requests ?? []).some((request) => request.status === "requested" || request.status === "approved") && (
                        <p className="mt-1 text-sm text-muted-foreground">Cancellation pending</p>
                      )}
                    </TableCell>
                    <TableCell>
                      {(order.line_items ?? []).length > 0 && (
                        <BuyAgainButton
                          lines={order.line_items ?? []}
                          orderLabel={orderReference(order)}
                          size="sm"
                        />
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {loading && orders.length === 0 && (
        <div className="space-y-2" role="status">
          <span className="sr-only">Loading your orders</span>
          {Array.from({ length: 4 }, (_, index) => (
            <div
              className="h-12 animate-pulse rounded-md border border-border bg-card"
              key={index}
            />
          ))}
        </div>
      )}

      {hasMore && (
        <div className="mt-6 text-center">
          <Button
            className="focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            disabled={loading}
            onClick={() => void loadPage(cursor)}
            type="button"
            variant="outline"
          >
            {loading && (
              <Loader2 aria-hidden className="animate-spin" size={16} />
            )}
            {loading ? "Loading more orders…" : "Load more orders"}
          </Button>
        </div>
      )}
    </PageContainer>
  );
}
