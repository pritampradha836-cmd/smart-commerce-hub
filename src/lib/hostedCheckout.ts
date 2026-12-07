import { saveCheckoutRecord } from "@/lib/checkoutRecord";

/** The part of a created checkout session this handoff needs. */
export type HostedCheckoutSession = {
  id: string;
  url: string;
  checkout_attempt_token: string | null;
};

/**
 * Send the buyer to the hosted payment page.
 *
 * The order of the two statements below is the whole point of this function. The handle is
 * written down BEFORE the browser leaves, because once it has left there is no second
 * chance: the attempt token exists only in the response that is being navigated away from,
 * and a signed-out buyer who returns without it cannot read their own outcome. Redirect
 * first and the confirmation page can only guess — which is the one thing it must not do.
 *
 * `go` is the navigation itself, isolated so it can be observed instead of performed.
 */
export function goToHostedCheckout(
  session: HostedCheckoutSession,
  go: (url: string) => void = (url) => window.location.assign(url),
): void {
  saveCheckoutRecord({
    session_id: session.id,
    attempt_token: session.checkout_attempt_token,
  });
  go(session.url);
}
