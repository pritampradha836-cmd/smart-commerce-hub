import { afterEach, describe, expect, it } from "vitest";

import {
  CHECKOUT_RECORD_TTL_MS,
  CHECKOUT_RECORD_VERSION,
  clearCheckoutRecord,
  loadCheckoutRecord,
  parseCheckoutRecord,
  resolveCheckoutHandle,
  saveCheckoutRecord,
  type CheckoutRecord,
} from "./checkoutRecord";

const TEST_KEY = "checkout.test";
const NOW = 1_800_000_000_000;

const valid = {
  version: CHECKOUT_RECORD_VERSION,
  session_id: "cs_123",
  attempt_token: "tok_guest",
  recorded_at: NOW,
};

describe("parseCheckoutRecord", () => {
  it("accepts a guest record carrying a token", () => {
    expect(parseCheckoutRecord(valid, NOW)).toEqual(valid);
  });

  it("accepts a signed-in record, which has no token", () => {
    const signedIn = { ...valid, attempt_token: null };
    expect(parseCheckoutRecord(signedIn, NOW)).toEqual(signedIn);
  });

  it("rejects a blank token — an empty credential is not the same as no credential", () => {
    expect(parseCheckoutRecord({ ...valid, attempt_token: "" }, NOW)).toBeNull();
  });

  it("rejects a record without a session to retrieve", () => {
    expect(parseCheckoutRecord({ ...valid, session_id: "" }, NOW)).toBeNull();
  });

  it("rejects a record from another schema version", () => {
    expect(parseCheckoutRecord({ ...valid, version: 99 }, NOW)).toBeNull();
  });

  it("rejects a record older than the TTL", () => {
    expect(parseCheckoutRecord(valid, NOW + CHECKOUT_RECORD_TTL_MS + 1)).toBeNull();
  });

  it("accepts a record right at the TTL boundary", () => {
    expect(parseCheckoutRecord(valid, NOW + CHECKOUT_RECORD_TTL_MS)).not.toBeNull();
  });

  it("rejects a record stamped implausibly far in the future", () => {
    expect(
      parseCheckoutRecord({ ...valid, recorded_at: NOW + CHECKOUT_RECORD_TTL_MS * 3 }, NOW),
    ).toBeNull();
  });

  it.each([
    ["null", null],
    ["an array", []],
    ["a string", "cs_123"],
    ["a numeric session id", { ...valid, session_id: 7 }],
    ["a numeric token", { ...valid, attempt_token: 7 }],
    ["a missing token field", { ...valid, attempt_token: undefined }],
    ["a missing timestamp", { ...valid, recorded_at: undefined }],
    ["a non-numeric timestamp", { ...valid, recorded_at: "yesterday" }],
  ])("rejects %s", (_label: string, value: unknown) => {
    expect(parseCheckoutRecord(value, NOW)).toBeNull();
  });
});

describe("checkout record storage", () => {
  afterEach(() => {
    sessionStorage.removeItem(TEST_KEY);
  });

  it("round-trips a saved handle", () => {
    saveCheckoutRecord({ session_id: "cs_9", attempt_token: "tok_9" }, TEST_KEY, NOW);
    expect(loadCheckoutRecord(TEST_KEY, NOW)).toEqual({
      version: CHECKOUT_RECORD_VERSION,
      session_id: "cs_9",
      attempt_token: "tok_9",
      recorded_at: NOW,
    });
  });

  it("returns null when nothing is stored", () => {
    expect(loadCheckoutRecord(TEST_KEY, NOW)).toBeNull();
  });

  it("returns null rather than throwing on unparseable storage", () => {
    sessionStorage.setItem(TEST_KEY, "{not json");
    expect(loadCheckoutRecord(TEST_KEY, NOW)).toBeNull();
  });

  it("stops returning a handle once it has aged out", () => {
    saveCheckoutRecord({ session_id: "cs_9", attempt_token: null }, TEST_KEY, NOW);
    expect(loadCheckoutRecord(TEST_KEY, NOW + CHECKOUT_RECORD_TTL_MS + 1)).toBeNull();
  });

  it("clears a handle", () => {
    saveCheckoutRecord({ session_id: "cs_9", attempt_token: null }, TEST_KEY, NOW);
    clearCheckoutRecord(TEST_KEY);
    expect(loadCheckoutRecord(TEST_KEY, NOW)).toBeNull();
  });
});

describe("resolveCheckoutHandle", () => {
  const stored: CheckoutRecord = {
    version: CHECKOUT_RECORD_VERSION,
    session_id: "cs_123",
    attempt_token: "tok_guest",
    recorded_at: NOW,
  };

  it("pairs the id from the return URL with the token this browser wrote down", () => {
    expect(resolveCheckoutHandle("cs_123", stored)).toEqual({
      session_id: "cs_123",
      attempt_token: "tok_guest",
    });
  });

  it("falls back to the stored id when the return URL carries none", () => {
    expect(resolveCheckoutHandle(null, stored)).toEqual({
      session_id: "cs_123",
      attempt_token: "tok_guest",
    });
  });

  it("withholds a token minted for a different checkout", () => {
    // The URL says the buyer came back from cs_other. The stored token authorizes cs_123
    // only, and a wrong token is answered on in preference to the caller's own session —
    // so sending it would refuse a read that might otherwise have succeeded.
    expect(resolveCheckoutHandle("cs_other", stored)).toEqual({
      session_id: "cs_other",
      attempt_token: null,
    });
  });

  it("sends no token when the browser wrote nothing down", () => {
    expect(resolveCheckoutHandle("cs_123", null)).toEqual({
      session_id: "cs_123",
      attempt_token: null,
    });
  });

  it("carries a signed-in handle through with no token", () => {
    expect(resolveCheckoutHandle(null, { ...stored, attempt_token: null })).toEqual({
      session_id: "cs_123",
      attempt_token: null,
    });
  });

  it("ignores a blank id in the return URL", () => {
    expect(resolveCheckoutHandle("   ", stored)?.session_id).toBe("cs_123");
  });

  it("has nothing to retrieve when neither source names a checkout", () => {
    expect(resolveCheckoutHandle(null, null)).toBeNull();
    expect(resolveCheckoutHandle("", null)).toBeNull();
  });
});
