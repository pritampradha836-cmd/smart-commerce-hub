import { useState, type MouseEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { buyAgain, notAddedSentence, type OrderLineLike } from "@/lib/buyAgain";
import { refreshCatalog } from "@/lib/catalogClient";
import { loadCart } from "@/lib/cart";
import { useCart } from "@/lib/useCart";

/** The router state key the cart reads the lines it could not add from. */
export const BUY_AGAIN_STATE_KEY = "buyAgainNotAdded";

/**
 * Puts a past order's lines back in the cart at today's prices and opens the cart, which names
 * what could not be added. When nothing can be, the cart is left as it was and this says why,
 * here, rather than opening a cart that holds none of it.
 */
export default function BuyAgainButton({
  lines,
  orderLabel,
  size = "default",
}: {
  lines: OrderLineLike[];
  /** Names the order for a screen reader when several buttons share a page. */
  orderLabel?: string;
  size?: "default" | "sm";
}) {
  const navigate = useNavigate();
  const { write } = useCart();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function handleClick(event: MouseEvent<HTMLButtonElement>) {
    // On the order list the button sits in a row that opens the order.
    event.stopPropagation();
    setBusy(true);
    setMessage(null);
    try {
      // Fresh, not the visit's memo: the point is today's prices and stock.
      const catalog = await refreshCatalog();
      const outcome = buyAgain(lines, catalog, loadCart());
      if (outcome.added === 0) {
        const reasons = outcome.notAdded.map(notAddedSentence).join(" ");
        setMessage(`Nothing from this order can be added to your cart. ${reasons}`.trim());
        return;
      }
      write(outcome.cart);
      navigate("/cart", { state: { [BUY_AGAIN_STATE_KEY]: outcome.notAdded } });
    } catch {
      setMessage("We could not check the store's current prices. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    // A click on the message must not open the order behind it either.
    <div className="flex flex-col items-start gap-2" onClick={(event) => event.stopPropagation()}>
      <Button
        aria-label={orderLabel ? `Buy again: order ${orderLabel}` : undefined}
        className="focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        disabled={busy || lines.length === 0}
        onClick={(event) => void handleClick(event)}
        onKeyDown={(event) => event.stopPropagation()}
        size={size}
        type="button"
        variant="outline"
      >
        {busy ? (
          <Loader2 aria-hidden className="animate-spin" size={16} />
        ) : (
          <RotateCcw aria-hidden size={16} />
        )}
        Buy again
      </Button>
      {message !== null && (
        <p className="max-w-sm text-sm text-destructive" role="alert">
          {message}
        </p>
      )}
    </div>
  );
}
