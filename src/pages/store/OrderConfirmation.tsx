import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Check } from "lucide-react";

import EmptyState from "@/components/feedback/EmptyState";
import ErrorState from "@/components/feedback/ErrorState";
import LineItemsTable from "@/components/commerce/LineItemsTable";
import LoadingState from "@/components/feedback/LoadingState";
import MoneyRow from "@/components/commerce/MoneyRow";
import PageContainer from "@/components/layout/PageContainer";
import PageHeader from "@/components/layout/PageHeader";
import OrderPersonalization from "@/components/store/OrderPersonalization";
import { Button } from "@/components/ui/button";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { clearCartEverywhere } from "@/lib/useCart";
import {
  loadCheckoutRecord,
  resolveCheckoutHandle,
} from "@/lib/checkoutRecord";
import { clearPromoCode, DELIVERY_CODE_STORAGE_KEY } from "@/lib/promo";
import { clearNote } from "@/lib/note";
import { clearMarketingConsent } from "@/lib/marketingConsent";
import { commerce, formatMoney } from "@/lib/shared/kliv-commerce.js";

import OrderView, {
  DeliveryTotal,
  formatOrderDate,
  orderReference,
  type OrderLike,
} from "./OrderView";

/**
 * The order becomes readable when the payment settles, which is normally already true by
 * the time the buyer lands here — but a few bounded retries cost nothing and turn a rare
 * race into a slower success rather than a misleading "we can't find your order".
 */
export const MAX_ORDER_LOOKUP_ATTEMPTS = 4;
export const ORDER_LOOKUP_DELAY_MS = 400;

/**
 * The waits before each re-read of a paid checkout that names no order yet, about 10 s in all.
 * The order, and with it the download links, is written when the payment provider tells the
 * server the checkout completed, and on a live store the buyer's browser often gets here first.
 */
export const PENDING_ORDER_RETRY_DELAYS_MS: readonly number[] = [500, 1_000, 2_000, 3_000, 3_500];

type PaidLine = {
  description?: string;
  option_label?: string;
  quantity?: number;
  unit_amount?: number;
  amount_total?: number;
  currency?: string;
  price_id?: string;
  /** What the buyer typed for the line; on a paid checkout's lines only. */
  personalization?: { key: string; label: string; value: string }[] | null;
};

/**
 * What the checkout itself says about the purchase. For a guest this is everything they will
 * ever be able to read about it: the orders API is session-scoped and a guest has no session,
 * so this one read — authorized by the attempt token their browser is holding — is the whole
 * of their receipt on screen.
 */
type Payment = {
  amount: number | null;
  delivery: number | null;
  ships: boolean;
  currency: string | null;
  email: string | null;
  reference: string | null;
  placedAt: number;
  lines: PaidLine[];
  /** The note the buyer left, as the order records it; null when they left none. */
  note: string | null;
};

/** One digital product on the order: its name and the signed link that downloads its files. */
type Download = { name: string; url: string };

/**
 * What the receipt says about links it does not show, once the page stops re-reading: nothing,
 * that an order with digital products has its links in the email, or, when the order itself never
 * appeared, that any links are there.
 */
type DownloadsNote = "none" | "pending" | "unknown";

type Outcome =
  | { state: "verifying"; preparing: boolean }
  | { state: "no_checkout" }
  | {
      state: "confirmed";
      order: OrderLike;
      downloads: Download[];
      downloadsNote: DownloadsNote;
    }
  | {
      state: "paid";
      payment: Payment;
      guest: boolean;
      downloads: Download[];
      downloadsNote: DownloadsNote;
    }
  | { state: "unpaid" }
  | { state: "unreachable" }
  | { state: "unavailable" };

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

type CheckoutSession = Awaited<ReturnType<typeof commerce.checkoutSessions.get>>;

/** The download links a checkout read carries; an app's SDK copy may predate them, so absent reads as none. */
function downloadsOf(session: CheckoutSession): Download[] {
  return session.downloads ?? [];
}

/** Whether the order has digital products whose links have not arrived yet; absent reads as no. */
function awaitsDownloads(session: CheckoutSession): boolean {
  return session.has_digital_lines === true && downloadsOf(session).length === 0;
}
type CheckoutHandle = NonNullable<ReturnType<typeof resolveCheckoutHandle>>;
type ReadFailure = { state: "unavailable" | "unreachable" };

/**
 * The server's own answer for this checkout. Arriving at the confirmation URL proves nothing —
 * anyone can navigate to it — so this read is the only thing the page believes.
 */
async function readCheckout(handle: CheckoutHandle): Promise<CheckoutSession | ReadFailure> {
  try {
    return await commerce.checkoutSessions.get(
      handle.session_id,
      // A signed-in buyer must send NO token: a token is answered on in preference to the
      // caller's session, so an empty or stale one refuses a read that would have succeeded.
      handle.attempt_token === null
        ? undefined
        : { checkout_attempt_token: handle.attempt_token },
    );
  } catch (reason: unknown) {
    const failure = reason as { http_status?: number; error?: string } | null;
    const unavailable = failure?.http_status === 404 || failure?.http_status === 403
      || failure?.error === "not_found" || failure?.error === "forbidden";
    return { state: unavailable ? "unavailable" : "unreachable" };
  }
}

function isReadFailure(value: CheckoutSession | ReadFailure): value is ReadFailure {
  return (value as ReadFailure).state !== undefined;
}

function isPaid(session: CheckoutSession): boolean {
  return session.status === "complete" && session.payment_status === "paid";
}

/**
 * Whether this environment can send email at all.
 *
 * `commerce.config()` is the right way to ask, and the preferred path here. But an app carries
 * its OWN copy of the SDK, mounted read-only and refreshed on the platform's schedule rather than
 * the backend's, so a spine cannot assume a method exists just because it type-checks — the
 * declarations the checker reads come from the backend's build, and the JavaScript the browser
 * runs does not. Feature-detecting and falling back to the endpoint the SDK itself would call
 * makes this work on an app of any vintage.
 *
 * Any failure answers `true`, which is what every live and Stripe-test environment is: a config
 * read that did not happen must not turn a real store's receipt line into a denial.
 */
async function readSendsEmail(): Promise<boolean> {
  try {
    const config =
      typeof commerce.config === "function"
        ? await commerce.config()
        : ((await (
            await fetch("/api/v2/commerce/config", { cache: "no-store" })
          ).json()) as { external_effects_enabled?: boolean });
    return config.external_effects_enabled !== false;
  } catch {
    return true;
  }
}

/**
 * What actually happens to the receipt, in this environment.
 *
 * A sandbox that has not had external effects switched on reaches nobody: the platform skips
 * every send as `sandbox_external_effects_off`. Saying "a receipt is on its way" there is a
 * promise the store cannot keep, and it is the first thing a merchant evaluating Kliv meets —
 * they buy from their own store and the email never comes. So the page asks the platform rather
 * than guessing, and says which of the two happened, without going vague about it.
 */
function ReceiptNote({
  email,
  sendsEmail,
}: {
  email: string | null;
  sendsEmail: boolean;
}) {
  if (sendsEmail) {
    return (
      <p className="text-sm text-muted-foreground">
        {email
          ? `A receipt is on its way to ${email}.`
          : "A receipt is on its way to you."}
      </p>
    );
  }
  return (
    <p className="text-sm text-muted-foreground">
      This store is running in a test environment, so no receipt was emailed.{" "}
      {email
        ? `Once it is live, a receipt would go to ${email}.`
        : "Once it is live, a receipt would be emailed to the buyer."}
    </p>
  );
}

/**
 * The order's files, ready to download without signing in. The links come from the verified
 * checkout read, so they appear only for a paid order whose products deliver files. Each link
 * opens a page listing that product's files. They work for 30 days, and after that the buyer
 * signs in with the email they bought with.
 */
function DownloadsSection({ downloads }: { downloads: Download[] }) {
  if (downloads.length === 0) return null;
  return (
    <section
      aria-labelledby="downloads-heading"
      className="mt-6 rounded-lg border border-border bg-card p-6 shadow-xs"
    >
      <h2
        className="text-base font-semibold text-foreground"
        id="downloads-heading"
      >
        Your downloads
      </h2>
      <ul className="mt-3 space-y-2">
        {downloads.map((download) => (
          <li key={download.url}>
            <a
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
              href={download.url}
              rel="noreferrer"
            >
              {download.name}
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">
        These links work for 30 days. After that, sign in with the email you
        bought with to download again.
      </p>
    </section>
  );
}

/** Said when the page stopped waiting for download links it has not shown. */
const DOWNLOADS_NOTE_TEXT = {
  pending: {
    emailed: "Your download links are in your receipt email.",
    notEmailed: "Your downloads are still being prepared. Reload this page in a moment to see them.",
  },
  unknown: {
    emailed: "If this order includes downloads, the links are in your receipt email.",
    notEmailed: "If this order includes downloads, reload this page in a moment to see them.",
  },
} as const;

function PendingDownloadsNote({
  note,
  sendsEmail,
}: {
  note: DownloadsNote;
  sendsEmail: boolean;
}) {
  if (note === "none") return null;
  const text = DOWNLOADS_NOTE_TEXT[note];
  return (
    <p className="mt-3 text-sm text-muted-foreground">
      {sendsEmail ? text.emailed : text.notEmailed}
    </p>
  );
}

function ConfirmationHeading({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div>
      <span className="flex size-10 items-center justify-center rounded-full bg-success/10 text-success">
        <Check aria-hidden size={20} />
      </span>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-foreground">
        {title}
      </h1>
      <p className="mt-2 text-xs tabular-nums text-muted-foreground">
        {description}
      </p>
    </div>
  );
}

export default function OrderConfirmation() {
  const [searchParams] = useSearchParams();
  const [outcome, setOutcome] = useState<Outcome>({
    state: "verifying",
    preparing: false,
  });
  const [attempt, setAttempt] = useState(0);
  // Default true because that is what every live and Stripe-test environment is; a config read
  // that fails should not turn a real store's receipt line into a denial.
  const [sendsEmail, setSendsEmail] = useState(true);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const sessionIdFromUrl = searchParams.get("session");

  // Set the document title for the confirmation page
  useDocumentTitle("Order confirmation");

  useEffect(() => {
    let active = true;

    async function resolveOutcome() {
      // The handle is deliberately NOT cleared once it has been used. Reloading this page
      // re-runs the same verification, and a signed-out buyer who has lost the token has
      // no other way to authenticate the read. It retires on its own TTL instead.
      const handle = resolveCheckoutHandle(
        sessionIdFromUrl,
        loadCheckoutRecord(),
      );
      if (handle === null) {
        if (active) setOutcome({ state: "no_checkout" });
        return;
      }

      setOutcome({ state: "verifying", preparing: false });
      const first = await readCheckout(handle);
      if (!active) return;
      if (isReadFailure(first)) {
        setOutcome(first);
        return;
      }
      if (!isPaid(first)) {
        setOutcome({ state: "unpaid" });
        return;
      }
      // The server says this checkout is paid, so the basket is definitely spent.
      clearCartEverywhere();
      clearPromoCode();
      clearPromoCode(DELIVERY_CODE_STORAGE_KEY);
      clearNote();
      // The opt-in belonged to this order. The next one in this tab starts unchecked, as any
      // other order does, so a second buyer on the same screen never inherits a yes.
      clearMarketingConsent();

      // Asked after the money is settled and never allowed to fail the page: whether the
      // environment can email is about the sentence under the order, not about the order.
      void readSendsEmail().then((value) => {
        if (active) setSendsEmail(value);
      });

      // The order is written first and its download links a moment later, in separate steps on
      // the server, so a read can name the order and still carry no downloads. Until a read has
      // the order and, when the order has digital products, their links, read again a few times,
      // further apart each time: before the order exists the page says it is preparing; once it
      // exists the receipt shows while the re-reads continue. A failed re-read keeps the paid
      // answer already in hand.
      let session = first;
      let order: OrderLike | null = null;
      for (const delay of PENDING_ORDER_RETRY_DELAYS_MS) {
        if (session.order_reference && !awaitsDownloads(session)) break;
        if (session.order_reference) {
          order = await present(handle, session, order, false);
          if (!active) return;
        } else {
          setOutcome({ state: "verifying", preparing: true });
        }
        await sleep(delay);
        if (!active) return;
        const again = await readCheckout(handle);
        if (!active) return;
        if (isReadFailure(again) || !isPaid(again)) break;
        session = again;
      }
      await present(handle, session, order, true);
    }

    /**
     * Shows the paid checkout and returns the signed-in buyer's order, read once. `settled` marks
     * the last read: a receipt whose digital products still have no links then says where they are.
     */
    async function present(
      handle: CheckoutHandle,
      session: CheckoutSession,
      known: OrderLike | null,
      settled: boolean,
    ): Promise<OrderLike | null> {
      const downloads = downloadsOf(session);
      const downloadsNote: DownloadsNote = !settled
        ? "none"
        : !session.order_reference
          ? "unknown"
          : awaitsDownloads(session)
            ? "pending"
            : "none";
      const payment: Payment = {
        amount: session.amount_total,
        delivery: session.shipping_total ?? null,
        ships: !!session.delivery_method && session.delivery_method !== "pickup",
        currency: session.currency,
        email: session.customer_email,
        reference: session.order_reference_display ?? null,
        placedAt: session.created,
        lines: session.line_items ?? [],
        // An app's SDK copy may predate the field, so absent reads as no note.
        note: session.buyer_note ?? null,
      };
      // A guest holds a token because they have no session, and the order surface is
      // session-only. The checkout read is the one thing they CAN authenticate, and it now
      // carries the order number, the cart with each line's personalization, and the buyer's note —
      // so they leave with a number to quote and what they asked for, rather than a bare
      // "payment received".
      if (handle.attempt_token !== null) {
        setOutcome({ state: "paid", payment, guest: true, downloads, downloadsNote });
        return null;
      }
      // Signed in: the checkout's own id is the order's id, so the authoritative order —
      // line items, delivery address, fulfillment — can be read back and shown.
      const order = known ?? (await readOrder(handle.session_id));
      if (!active) return order;
      if (order !== null) setOutcome({ state: "confirmed", order, downloads, downloadsNote });
      else setOutcome({ state: "paid", payment, guest: false, downloads, downloadsNote });
      return order;
    }

    /** The signed-in buyer's order, read a few times in case it lags the checkout; null if it stays unreadable. */
    async function readOrder(sessionId: string): Promise<OrderLike | null> {
      for (let tries = 0; tries < MAX_ORDER_LOOKUP_ATTEMPTS; tries++) {
        try {
          return (await commerce.orders.get(sessionId)) as OrderLike;
        } catch {
          if (!active) return null;
          if (tries + 1 < MAX_ORDER_LOOKUP_ATTEMPTS)
            await sleep(ORDER_LOOKUP_DELAY_MS);
        }
      }
      return null;
    }

    void resolveOutcome();
    return () => {
      active = false;
    };
  }, [attempt, sessionIdFromUrl]);

  return (
    <PageContainer width="wide">
      {/* Centred, unlike a journey page. The frame stays `wide` so the header and footer keep
          their shared left edge, but a receipt is a terminal document rather than a step: left
          against a full-width header it left half the viewport empty and read as a broken
          layout. `mx-auto` centres the reading-width block without narrowing the frame. */}
      <div className="mx-auto max-w-2xl">
        {outcome.state === "verifying" && (
          <>
            <PageHeader title="Confirming your order…" />
            <LoadingState
              label={
                outcome.preparing
                  ? "Preparing your order and any downloads…"
                  : "Checking with the payment system"
              }
            />
          </>
        )}

        {outcome.state === "no_checkout" && (
          <EmptyState
            description="This browser has no record of a checkout to confirm. If you have just paid, check your email for the receipt — and if you have an account, your order will be listed in your order history."
            title="No recent order here"
          />
        )}

        {outcome.state === "confirmed" && (
          <>
            {/* The reference is what the confirmation email leads with. Printing it here is the
              whole point: a buyer emailing about this order now has a number to quote that
              both sides can see. */}
            <ConfirmationHeading
              description={`Order ${orderReference(outcome.order)} · placed ${formatOrderDate(
                outcome.order.created,
              )}`}
              title="Order confirmed"
            />
            <div className="mt-3">
              <ReceiptNote
                email={outcome.order.customer_email ?? null}
                sendsEmail={sendsEmail}
              />
            </div>
            <DownloadsSection downloads={outcome.downloads} />
            <PendingDownloadsNote
              note={outcome.downloadsNote}
              sendsEmail={sendsEmail}
            />
            <div className="mt-6">
              <OrderView order={outcome.order} />
            </div>
          </>
        )}

        {outcome.state === "paid" && (
          <>
            <ConfirmationHeading
              description={
                outcome.payment.reference
                  ? `Order ${outcome.payment.reference} · placed ${formatOrderDate(
                      outcome.payment.placedAt,
                    )}`
                  : outcome.payment.amount !== null &&
                      outcome.payment.currency !== null
                    ? `Your payment of ${formatMoney(outcome.payment.amount, outcome.payment.currency)} went through.`
                    : "Your payment went through."
              }
              title={
                outcome.payment.reference
                  ? "Order confirmed"
                  : "Payment received"
              }
            />
            <div className="mt-3">
              <ReceiptNote
                email={outcome.payment.email}
                sendsEmail={sendsEmail}
              />
            </div>

            <DownloadsSection downloads={outcome.downloads} />
            <PendingDownloadsNote
              note={outcome.downloadsNote}
              sendsEmail={sendsEmail}
            />

            {(outcome.payment.lines.length > 0 ||
              (outcome.payment.note ?? "").trim().length > 0) && (
              <section
                aria-labelledby="paid-items-heading"
                className="mt-6 rounded-lg border border-border bg-card p-6 shadow-xs"
              >
                <h2
                  className="text-base font-semibold text-foreground"
                  id="paid-items-heading"
                >
                  Items
                </h2>
                {outcome.payment.lines.length > 0 && (
                  <div className="mt-3">
                    <LineItemsTable
                      caption="Items in this order"
                      fallbackCurrency={outcome.payment.currency ?? "usd"}
                      items={outcome.payment.lines.map((line) => ({
                        description: line.description,
                        option_label: line.option_label,
                        quantity: line.quantity,
                        unit_amount: line.unit_amount,
                        amount: line.amount_total,
                        currency: line.currency,
                      }))}
                    />
                  </div>
                )}
                <OrderPersonalization
                  lines={outcome.payment.lines}
                  note={outcome.payment.note}
                />
                {outcome.payment.amount !== null && (
                  <dl className="ml-auto mt-6 max-w-sm space-y-2">
                    <DeliveryTotal
                      amount={outcome.payment.delivery}
                      currency={outcome.payment.currency ?? "usd"}
                      ships={outcome.payment.ships}
                    />
                    <MoneyRow
                      amount={outcome.payment.amount}
                      currency={outcome.payment.currency ?? "usd"}
                      emphasis
                      label="Total"
                    />
                  </dl>
                )}
              </section>
            )}

            {outcome.guest ? (
              <p className="mt-6 text-sm text-muted-foreground">
                Guest orders are not browsable — keep this order number, or
                create an account with the same email address to see this order
                in your history.
              </p>
            ) : (
              <>
                <p className="mt-6 text-sm text-muted-foreground">
                  The order itself is not readable yet. Nothing is wrong with
                  the payment.
                </p>
                <Button
                  className="mt-6"
                  onClick={retry}
                  type="button"
                  variant="outline"
                >
                  Try again
                </Button>
              </>
            )}
          </>
        )}

        {outcome.state === "unpaid" && (
          <EmptyState
            action={
              <Button asChild variant="outline">
                <Link to="/cart">Back to your cart</Link>
              </Button>
            }
            description="This checkout has not been paid, so no order has been placed and your cart is untouched. If you canceled on the payment page, nothing was charged."
            title="Checkout not confirmed"
          />
        )}

        {outcome.state === "unavailable" && (
          <ErrorState
            message="This checkout is missing or is not available to you. Check your receipt or contact the store for help."
            title="Checkout unavailable"
          />
        )}

        {outcome.state === "unreachable" && (
          <>
            <PageHeader title="We could not check your order" />
            <ErrorState
              action={
                <Button onClick={retry} type="button" variant="outline">
                  Try again
                </Button>
              }
              message="The payment system could not be reached, so this page will not say whether you paid. Your cart is untouched."
              title="The payment system could not be reached"
            />
          </>
        )}

        <div className="mt-10 flex flex-wrap items-center justify-center gap-5">
          <Button asChild variant="link">
            <Link to="/store">Continue shopping</Link>
          </Button>
          {/* Reading the order back is a session-scoped call, so its success means the buyer HAS
              a session. That is the honest gate for this link: a guest is told two lines up that
              guest orders are not browsable, and offering them a history link would contradict
              it. The route itself is unconditional because this spine requires the auth chain;
              the link appears only after the order read proves the buyer has a session. */}
          {outcome.state === "confirmed" && (
            <Button asChild variant="link">
              <Link to="/account/orders">View order history</Link>
            </Button>
          )}
        </div>
      </div>
    </PageContainer>
  );
}
