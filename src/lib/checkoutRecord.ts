// What the checkout page hands the confirmation page across a redirect, and how the
// confirmation page is able to ask the server what actually happened.
//
// Checkout sends the buyer to a payment page hosted for this store, and the buyer comes
// back to the success URL afterwards. Landing on that URL proves nothing — anyone can
// type it — so the confirmation page has to RETRIEVE the checkout session and read its
// verified outcome. To retrieve it, it needs two things:
//
//   session_id     — which checkout to ask about. The success URL carries it too, so this
//                    is the durable copy rather than the only one.
//   attempt_token  — the credential a SIGNED-OUT buyer authenticates the read with. It is
//                    issued once, on the created session, and it is NOT recoverable
//                    afterwards: the moment the browser leaves for the payment page it is
//                    gone unless it was written down first. A signed-in buyer has no token
//                    and does not need one; their session identifies them.
//
// Router state (`navigate(path, { state })`) cannot carry either one: it survives a single
// client-side navigation, and this journey leaves the app entirely. `sessionStorage`
// survives the round trip in the tab that started it, which is exactly the buyer who comes
// back, so that is where the handle goes — written BEFORE the redirect, never after.

export const CHECKOUT_RECORD_KEY = "storefront.checkout";

export const CHECKOUT_RECORD_VERSION = 2;

/** A recorded checkout only stays actionable for this long. */
export const CHECKOUT_RECORD_TTL_MS = 24 * 60 * 60 * 1000;

/** Everything needed to retrieve one checkout session's outcome. */
export type CheckoutHandle = {
  session_id: string;
  /** The signed-out buyer's read credential; null when a session identifies the buyer. */
  attempt_token: string | null;
};

export type CheckoutRecord = CheckoutHandle & {
  version: number;
  /** Epoch milliseconds, for the TTL. */
  recorded_at: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function parseCheckoutRecord(value: unknown, now: number): CheckoutRecord | null {
  if (!isRecord(value)) return null;

  if (value.version !== CHECKOUT_RECORD_VERSION) return null;

  const sessionId = value.session_id;
  const attemptToken = value.attempt_token;
  const recordedAt = value.recorded_at;

  if (typeof sessionId !== "string" || sessionId.length === 0) return null;
  // A blank token is not a credential. Storing one would send an empty `at` on the read,
  // which is a different request from sending none at all.
  if (attemptToken !== null && (typeof attemptToken !== "string" || attemptToken.length === 0)) {
    return null;
  }
  if (typeof recordedAt !== "number" || !Number.isFinite(recordedAt)) return null;

  if (now - recordedAt > CHECKOUT_RECORD_TTL_MS || recordedAt > now + CHECKOUT_RECORD_TTL_MS) {
    return null;
  }

  return {
    version: CHECKOUT_RECORD_VERSION,
    session_id: sessionId,
    attempt_token: attemptToken,
    recorded_at: recordedAt,
  };
}

export function saveCheckoutRecord(
  handle: CheckoutHandle,
  storageKey: string = CHECKOUT_RECORD_KEY,
  now: number = Date.now(),
): CheckoutRecord {
  const stored: CheckoutRecord = {
    ...handle,
    version: CHECKOUT_RECORD_VERSION,
    recorded_at: now,
  };
  sessionStorage.setItem(storageKey, JSON.stringify(stored));
  return stored;
}

export function loadCheckoutRecord(
  storageKey: string = CHECKOUT_RECORD_KEY,
  now: number = Date.now(),
): CheckoutRecord | null {
  const raw = sessionStorage.getItem(storageKey);
  if (!raw) return null;
  try {
    return parseCheckoutRecord(JSON.parse(raw) as unknown, now);
  } catch {
    return null;
  }
}

export function clearCheckoutRecord(storageKey: string = CHECKOUT_RECORD_KEY): void {
  sessionStorage.removeItem(storageKey);
}

/**
 * Decide which checkout to retrieve, and with what credential, from the two sources the
 * return leg has: the id the success URL was stamped with, and the handle this browser
 * wrote down before it left.
 *
 * The URL wins on the id — it is the payment page's own statement of which checkout sent
 * the buyer back. The token comes only from the stored handle, and only when that handle
 * describes THIS checkout: a token minted for a different session is not a credential for
 * this one, and sending a wrong token is worse than sending none, because the read
 * answers on the token in preference to the caller's own session.
 *
 * @return the handle to retrieve with, or null when there is no checkout to ask about.
 */
export function resolveCheckoutHandle(
  sessionIdFromUrl: string | null,
  record: CheckoutRecord | null,
): CheckoutHandle | null {
  const fromUrl = sessionIdFromUrl?.trim() ?? "";
  const sessionId = fromUrl.length > 0 ? fromUrl : (record?.session_id ?? "");
  if (sessionId.length === 0) return null;
  return {
    session_id: sessionId,
    attempt_token: record !== null && record.session_id === sessionId ? record.attempt_token : null,
  };
}
