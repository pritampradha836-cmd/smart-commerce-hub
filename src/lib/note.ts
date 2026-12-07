// The buyer's note to the store: a gift message, delivery instructions. Written in the cart,
// sent with the checkout as `note`, and recorded on the order as `buyer_note`. Kept for the tab
// like the promotion code, and cleared with the cart once the order is paid.

import { characterCount } from "@/lib/personalization";

export const NOTE_STORAGE_KEY = "storefront.note";

/** Most characters the checkout accepts, counted after trimming. */
export const MAX_NOTE_LENGTH = 500;

/** The note as the checkout takes it: trimmed, or null when there is nothing to send. */
export function noteToSend(draft: string): string | null {
  const note = draft.trim();
  return note.length > 0 ? note : null;
}

/** The note's length as the checkout counts it: code points, after trimming. */
export function noteLength(draft: string): number {
  return characterCount(draft.trim());
}

/** True when the trimmed note fits the checkout's limit. */
export function noteFits(draft: string): boolean {
  return noteLength(draft) <= MAX_NOTE_LENGTH;
}

export function loadNote(storageKey: string = NOTE_STORAGE_KEY): string {
  return sessionStorage.getItem(storageKey) ?? "";
}

export function saveNote(note: string, storageKey: string = NOTE_STORAGE_KEY): void {
  if (note.length === 0) sessionStorage.removeItem(storageKey);
  else sessionStorage.setItem(storageKey, note);
}

export function clearNote(storageKey: string = NOTE_STORAGE_KEY): void {
  sessionStorage.removeItem(storageKey);
}
