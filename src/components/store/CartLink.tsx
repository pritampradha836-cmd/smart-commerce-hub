import { Link } from "react-router-dom";
import { ShoppingBag } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { itemCount } from "@/lib/cart";
import { useCart } from "@/lib/useCart";

/**
 * The cart, in the header, on every page.
 *
 * `useCart` subscribes to the shared store, so adding an item on the product page updates
 * this count immediately rather than at the next full navigation.
 *
 * The count is in the accessible name as well as the badge: "Cart, 2 items" is what a
 * screen reader says, where a bare bag icon beside a "2" says "Cart 2".
 */
export default function CartLink() {
  const { lines } = useCart();
  const count = itemCount(lines);

  return (
    <Button asChild size="sm" variant="ghost">
      <Link
        aria-label={count === 1 ? "Cart, 1 item" : `Cart, ${count} items`}
        className="relative gap-2"
        to="/cart"
      >
        <ShoppingBag size={18} />
        {count > 0 && (
          <Badge
            className="px-1.5 py-0 text-xs tabular-nums"
            variant="secondary"
          >
            {count}
          </Badge>
        )}
      </Link>
    </Button>
  );
}
