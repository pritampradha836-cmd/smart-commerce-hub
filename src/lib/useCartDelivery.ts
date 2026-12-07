import { useEffect, useState } from "react";

import { commerce, type CommerceDelivery } from "@/lib/shared/kliv-commerce.js";

import { saleUnitAmount } from "@/lib/salePrice";

import type { CartLine } from "@/lib/cart";
import {
  ASK_DESTINATION,
  NO_LINE,
  checkoutDelivery,
  hasRateCard,
  quotesDelivery,
  toCartDelivery,
  type CartDelivery,
} from "@/lib/delivery";

/**
 * What delivery costs this cart, asked of the server, which prices it with the checkout's own
 * code and the promotion code the checkout will send. Asks again only when the cart's items,
 * the effective prices, destination, code or currency change, and keeps the answer to the latest question. A quote that
 * fails draws no delivery line: the payment page still shows the charge.
 */
export function useCartDelivery(
  lines: CartLine[],
  delivery: CommerceDelivery,
  destination: string | null,
  promotionCode: string | null,
  currency: string | undefined,
  deliveryCode: string | null = null,
  ready: boolean = true,
): CartDelivery {
  const quoted = ready && lines.length > 0;
  const asksDestination = quotesDelivery(lines, delivery) && hasRateCard(delivery) && destination === null;
  const question = JSON.stringify({
    items: lines.map((line) => [line.price_id, line.quantity]),
    amounts: lines.map((line) => saleUnitAmount(line)),
    destination,
    code: promotionCode,
    deliveryCode,
    currency: currency ?? null,
  });
  const [answer, setAnswer] = useState<{ question: string; delivery: CartDelivery } | null>(null);

  useEffect(() => {
    if (!quoted || asksDestination) return;
    let active = true;
    const { items } = JSON.parse(question) as { items: [string, number][] };
    const chosen = checkoutDelivery(delivery, destination).delivery;
    commerce.delivery
      .quote({
        line_items: items.map(([price_id, quantity]) => ({ price_id, quantity })),
        ...(chosen === undefined ? {} : { delivery: chosen }),
        ...(promotionCode === null ? {} : { promotion_code: promotionCode }),
        ...(deliveryCode === null ? {} : { delivery_code: deliveryCode }),
        // The cart's currency on a store that sells in several: delivery is priced in it.
        ...(currency === undefined ? {} : { currency }),
      })
      .then((quote) => {
        if (active) setAnswer({ question, delivery: toCartDelivery(quote) });
      })
      .catch((reason: unknown) => {
        if (active) setAnswer({ question, delivery: { ...NO_LINE, quoteState: "failed",
          quoteError: reason instanceof Error ? reason.message : "Unable to confirm this cart. Please try again." } });
      });
    return () => {
      active = false;
    };
  }, [quoted, asksDestination, question, delivery, destination, promotionCode, currency, deliveryCode]);

  if (!quoted) return NO_LINE;
  if (asksDestination) return ASK_DESTINATION;
  return answer !== null && answer.question === question ? answer.delivery : { ...NO_LINE, quoteState: "pending" };
}
