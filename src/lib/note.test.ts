import { afterEach, describe, expect, it } from "vitest";

import {
  clearNote,
  loadNote,
  MAX_NOTE_LENGTH,
  NOTE_STORAGE_KEY,
  noteFits,
  noteLength,
  noteToSend,
  saveNote,
} from "@/lib/note";

describe("noteToSend", () => {
  it("trims, and keeps line breaks inside the note", () => {
    expect(noteToSend("  Happy birthday!\nLove, Mia  ")).toBe("Happy birthday!\nLove, Mia");
  });

  it("sends nothing for a blank note", () => {
    expect(noteToSend("")).toBeNull();
    expect(noteToSend(" \n\t ")).toBeNull();
  });
});

describe("noteFits", () => {
  it("counts after trimming, in code points", () => {
    expect(noteFits("x".repeat(MAX_NOTE_LENGTH))).toBe(true);
    expect(noteFits(`  ${"x".repeat(MAX_NOTE_LENGTH)}  `)).toBe(true);
    expect(noteFits("x".repeat(MAX_NOTE_LENGTH + 1))).toBe(false);
    expect(noteFits("🎁".repeat(MAX_NOTE_LENGTH))).toBe(true);
    expect(noteFits("🎁".repeat(MAX_NOTE_LENGTH + 1))).toBe(false);
    expect(noteLength(` ${"🎁".repeat(MAX_NOTE_LENGTH)} `)).toBe(MAX_NOTE_LENGTH);
  });
});

describe("note storage", () => {
  afterEach(() => sessionStorage.removeItem(NOTE_STORAGE_KEY));

  it("keeps the note for the tab and clears it", () => {
    expect(loadNote()).toBe("");
    saveNote("Leave it at the back door");
    expect(loadNote()).toBe("Leave it at the back door");
    clearNote();
    expect(loadNote()).toBe("");
  });

  it("removes the entry when the note is emptied", () => {
    saveNote("Gift");
    saveNote("");
    expect(sessionStorage.getItem(NOTE_STORAGE_KEY)).toBeNull();
  });
});
