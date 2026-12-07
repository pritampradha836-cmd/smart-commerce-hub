import { afterEach, describe, expect, it, vi } from "vitest";

import {
  MARKETING_CONSENT_STORAGE_KEY,
  MAX_CONSENT_TEXT,
  clearMarketingConsent,
  consentFor,
  loadMarketingConsent,
  marketingConsentText,
  pageLanguage,
  saveMarketingConsent,
} from "./marketingConsent";

const LABEL = "Email me news and offers from Daisan Tea";

afterEach(() => {
  sessionStorage.removeItem(MARKETING_CONSENT_STORAGE_KEY);
  document.documentElement.lang = "";
  vi.restoreAllMocks();
});

describe("marketingConsentText", () => {
  it("names the store", () => {
    expect(marketingConsentText("Daisan Tea")).toBe(LABEL);
  });

  it("trims the name, and reads plainly without one", () => {
    expect(marketingConsentText("  Daisan Tea ")).toBe(LABEL);
    expect(marketingConsentText("   ")).toBe("Email me news and offers");
  });
});

describe("pageLanguage", () => {
  it("is the page's <html lang>", () => {
    document.documentElement.lang = "ja-JP";
    expect(pageLanguage()).toBe("ja-JP");
  });

  it("is undefined when the page names none", () => {
    expect(pageLanguage()).toBeUndefined();
  });

  it("is undefined for a tag longer than the server keeps", () => {
    document.documentElement.lang = "x".repeat(17);
    expect(pageLanguage()).toBeUndefined();
    document.documentElement.lang = "x".repeat(16);
    expect(pageLanguage()).toBe("x".repeat(16));
  });
});

describe("consentFor", () => {
  it("carries the words unchanged, with the language when known", () => {
    expect(consentFor(LABEL)).toEqual({ text: LABEL });
    document.documentElement.lang = "en";
    expect(consentFor(LABEL)).toEqual({ text: LABEL, language: "en" });
  });

  it("accepts text up to the server's limit and refuses empty or longer text", () => {
    expect(consentFor("x".repeat(MAX_CONSENT_TEXT)).text).toHaveLength(MAX_CONSENT_TEXT);
    expect(() => consentFor("")).toThrow(RangeError);
    expect(() => consentFor("x".repeat(MAX_CONSENT_TEXT + 1))).toThrow(RangeError);
  });
});

describe("remembering the check", () => {
  it("reads back what was saved beside the same words", () => {
    document.documentElement.lang = "sv";
    saveMarketingConsent(LABEL);
    expect(loadMarketingConsent(LABEL)).toEqual({ text: LABEL, language: "sv" });
  });

  it("reads no when nothing was saved", () => {
    expect(loadMarketingConsent(LABEL)).toBeNull();
  });

  it("clears and reads no for a yes given beside other words", () => {
    saveMarketingConsent("Email me news and offers from Another store");
    expect(loadMarketingConsent(LABEL)).toBeNull();
    expect(sessionStorage.getItem(MARKETING_CONSENT_STORAGE_KEY)).toBeNull();
  });

  it("clears and reads no for a stored value it did not write", () => {
    sessionStorage.setItem(MARKETING_CONSENT_STORAGE_KEY, "{not json");
    expect(loadMarketingConsent(LABEL)).toBeNull();
    sessionStorage.setItem(MARKETING_CONSENT_STORAGE_KEY, JSON.stringify({ text: 7 }));
    expect(loadMarketingConsent(LABEL)).toBeNull();
    expect(sessionStorage.getItem(MARKETING_CONSENT_STORAGE_KEY)).toBeNull();
  });

  it("forgets on clear", () => {
    saveMarketingConsent(LABEL);
    clearMarketingConsent();
    expect(loadMarketingConsent(LABEL)).toBeNull();
  });

  it("reads no when storage is blocked, rather than failing the page", () => {
    vi.spyOn(window.sessionStorage, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(window.sessionStorage, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => saveMarketingConsent(LABEL)).not.toThrow();
    expect(loadMarketingConsent(LABEL)).toBeNull();
  });
});
