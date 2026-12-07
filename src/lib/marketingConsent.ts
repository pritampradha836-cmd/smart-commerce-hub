// The store's own "email me news and offers" opt-in, shared by the cart's checkbox and the
// footer's newsletter form.
//
// THE WORDS ARE THE PROOF. What the buyer saw next to the box is stored with their consent, so
// the text sent is the label rendered, built by one function, never a paraphrase of it. Change
// the wording here and both the page and the record change together.
//
// THE BOX STARTS UNCHECKED, EVERY TIME. A choice is remembered only for this browser tab
// (sessionStorage), so the cart can hand it to the checkout page, and only while the label it
// was given for is still the label on the page. A remembered yes under different words is
// dropped, because the buyer never agreed to those.
//
// NOTHING HERE SUBSCRIBES ANYONE. The server writes the consent once the order is paid, and a
// guest joins the store's newsletter only after clicking the link in the confirmation email.

import type { MarketingConsentInput } from "@/lib/shared/kliv-commerce.js";

export const MARKETING_CONSENT_STORAGE_KEY = "storefront.marketing_consent";

/** The server keeps at most this many characters of consent text. */
export const MAX_CONSENT_TEXT = 500;

/** The server keeps a language tag of at most this many characters. */
export const MAX_LANGUAGE = 16;

/** The label beside the checkbox and under the newsletter heading. */
export function marketingConsentText(storeName: string): string {
  const name = storeName.trim();
  return name.length > 0 ? `Email me news and offers from ${name}` : "Email me news and offers";
}

/** The page's language (`<html lang>`), or undefined when it has none or one too long to keep. */
export function pageLanguage(): string | undefined {
  const lang = document.documentElement.lang.trim();
  return lang.length > 0 && lang.length <= MAX_LANGUAGE ? lang : undefined;
}

/** What a checkout or signup sends for the words shown: the text, and the language when known. */
export function consentFor(text: string): MarketingConsentInput {
  if (text.length === 0 || text.length > MAX_CONSENT_TEXT) {
    throw new RangeError(`Consent text must be 1 to ${MAX_CONSENT_TEXT} characters.`);
  }
  const language = pageLanguage();
  return language === undefined ? { text } : { text, language };
}

function isConsent(value: unknown): value is MarketingConsentInput {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.text === "string" &&
    (record.language === undefined || typeof record.language === "string")
  );
}

/** Remember that the buyer checked the box beside `text`, for this tab. */
export function saveMarketingConsent(text: string): void {
  try {
    sessionStorage.setItem(MARKETING_CONSENT_STORAGE_KEY, JSON.stringify(consentFor(text)));
  } catch {
    // Storage can be full or blocked. The box then reads unchecked at checkout, the safe side.
  }
}

export function clearMarketingConsent(): void {
  try {
    sessionStorage.removeItem(MARKETING_CONSENT_STORAGE_KEY);
  } catch {
    // Nothing stored that could be read back either.
  }
}

/**
 * The consent the buyer gave beside `text` in this tab, or null. A stored yes under other words
 * is cleared and reads as no.
 */
export function loadMarketingConsent(text: string): MarketingConsentInput | null {
  let raw: string | null;
  try {
    raw = sessionStorage.getItem(MARKETING_CONSENT_STORAGE_KEY);
  } catch {
    return null;
  }
  if (raw === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  if (!isConsent(parsed) || parsed.text !== text) {
    clearMarketingConsent();
    return null;
  }
  return parsed;
}
