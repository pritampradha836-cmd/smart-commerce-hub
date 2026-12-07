import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import StatusBadge, { toneFor } from "./StatusBadge";

describe("toneFor", () => {
  it("reads a paid order as positive and a past-due one as negative", () => {
    expect(toneFor("paid")).toBe("positive");
    expect(toneFor("past_due")).toBe("negative");
  });

  it("reads a status that needs the buyer to do something as attention, not success", () => {
    expect(toneFor("requires_action")).toBe("attention");
    expect(toneFor("unpaid")).toBe("attention");
  });

  it("is case-insensitive, because the API's casing is not a design decision", () => {
    expect(toneFor("PAID")).toBe("positive");
  });

  it("falls back to neutral for a status it does not know", () => {
    // The important half: an unknown status must NOT be guessed at. Rendering an
    // unrecognized status green because it is not the word "failed" is how a buyer is told
    // a payment worked when nobody checked.
    expect(toneFor("some_status_added_next_year")).toBe("neutral");
  });

  it("falls back to neutral for a missing status", () => {
    expect(toneFor(null)).toBe("neutral");
    expect(toneFor(undefined)).toBe("neutral");
    expect(toneFor("")).toBe("neutral");
  });
});

describe("StatusBadge", () => {
  it("prefers the app's own words for the status", () => {
    render(<StatusBadge label="Not yet shipped" status="unfulfilled" />);
    expect(screen.getByText("Not yet shipped")).toBeVisible();
  });

  it("humanizes the raw status when the caller supplies no label", () => {
    render(<StatusBadge status="partially_fulfilled" />);
    expect(screen.getByText("Partially fulfilled")).toBeVisible();
  });

  it("says Unknown rather than printing nothing when the status is absent", () => {
    render(<StatusBadge status={undefined} />);
    expect(screen.getByText("Unknown")).toBeVisible();
  });

  it("uses the semantic success tokens for a positive status", () => {
    render(<StatusBadge status="paid" />);
    expect(screen.getByText("Paid")).toHaveClass(
      "bg-success/10",
      "text-success",
    );
  });
});
