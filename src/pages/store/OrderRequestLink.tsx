import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import CancelRequest from "@/components/store/CancelRequest";
import ErrorState from "@/components/feedback/ErrorState";
import LoadingState from "@/components/feedback/LoadingState";
import PageContainer from "@/components/layout/PageContainer";
import PageHeader from "@/components/layout/PageHeader";
import { commerce, type LinkedOrder } from "@/lib/shared/kliv-commerce.js";

/** The email link only allows an ask. This page never renders the signed-in order/address view. */
export default function OrderRequestLink() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [order, setOrder] = useState<LinkedOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "referrer"; meta.content = "no-referrer"; document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
  useEffect(() => {
    let active = true;
    setOrder(null); setError(null);
    if (!token) { setError("This order link is missing or has expired."); return; }
    commerce.orders.fromLink(token).then((found) => { if (active) setOrder(found); })
      .catch(() => { if (active) setError("This order link is missing or has expired. Open the link in your order email."); });
    return () => { active = false; };
  }, [token]);
  return <PageContainer width="wide"><div className="mx-auto max-w-2xl">
    <PageHeader title={order?.order_reference_display ? `Order ${order.order_reference_display}` : "Order request"} />
    {!order && !error && <LoadingState label="Loading this order" />}
    {error && <ErrorState title="Order link unavailable" message={error} />}
    {order && <>
      <p>{order.fulfillment_status === "fulfilled" ? "Shipped" : order.fulfillment_status === "canceled" ? "Canceled" : "Not yet shipped"}</p>
      <ul>{order.line_items.map((line, i) => <li key={i}>{line.quantity} × {line.description ?? "Item"}{line.option_label ? ` — ${line.option_label}` : ""}</li>)}</ul>
      <CancelRequest key={token} eligible={order.can_request_cancel}
        requests={order.open_request ? [order.open_request] : []}
        create={(input) => commerce.orders.requests.createFromLink(token, input)}
        withdraw={(uuid) => commerce.orders.requests.withdrawFromLink(token, uuid)} />
    </>}
  </div></PageContainer>;
}
