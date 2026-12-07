import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CHECKOUT_RECORD_KEY, loadCheckoutRecord } from "./checkoutRecord";
import { goToHostedCheckout } from "./hostedCheckout";

const guestSession = {
  id: "cs_123",
  url: "/pay#sid=cs_123&at=tok_guest",
  checkout_attempt_token: "tok_guest",
};

describe("goToHostedCheckout", () => {
  beforeEach(() => {
    sessionStorage.removeItem(CHECKOUT_RECORD_KEY);
  });

  afterEach(() => {
    sessionStorage.removeItem(CHECKOUT_RECORD_KEY);
  });

  it("writes the handle down BEFORE it leaves the page", () => {
    // The ordering is the whole contract: what is in storage at the moment of navigation
    // is all the confirmation page will ever have. Reading it from inside the navigation
    // is what makes "before" an assertion instead of a comment.
    let atRedirect: ReturnType<typeof loadCheckoutRecord> = null;
    goToHostedCheckout(guestSession, () => {
      atRedirect = loadCheckoutRecord();
    });

    expect(atRedirect).toMatchObject({ session_id: "cs_123", attempt_token: "tok_guest" });
  });

  it("navigates to the session's own payment URL", () => {
    const visited: string[] = [];
    goToHostedCheckout(guestSession, (url) => visited.push(url));
    expect(visited).toEqual(["/pay#sid=cs_123&at=tok_guest"]);
  });

  it("records no token for a signed-in buyer, who is carried by their session", () => {
    goToHostedCheckout(
      { id: "cs_456", url: "/pay#sid=cs_456", checkout_attempt_token: null },
      () => undefined,
    );
    expect(loadCheckoutRecord()).toMatchObject({ session_id: "cs_456", attempt_token: null });
  });
});
