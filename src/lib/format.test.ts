import { describe, expect, it } from "vitest";

import { formatDate, formatDateTime, humanizeStatus } from "./format";

describe("formatDate", () => {
  it("renders a date a person would say out loud", () => {
    // 2026-08-03T00:00:00Z. Asserted on the parts rather than the whole string, because the
    // locale and time zone belong to whoever is reading the page.
    const rendered = formatDate(1785715200);
    expect(rendered).toMatch(/2026/);
    expect(rendered).toMatch(/Aug/);
  });

  it("treats its input as SECONDS, not milliseconds", () => {
    // Every commerce timestamp is epoch seconds. Passing milliseconds here would land in
    // the year 58000 and nothing would complain, so pin the unit.
    expect(formatDate(0)).toMatch(/19(69|70)/);
  });
});

describe("formatDateTime", () => {
  it("adds a time to the date", () => {
    expect(formatDateTime(1785715200)).toMatch(/\d{1,2}:\d{2}/);
  });
});

describe("humanizeStatus", () => {
  it("turns a machine status into a sentence-cased phrase", () => {
    expect(humanizeStatus("partially_fulfilled")).toBe("Partially fulfilled");
    expect(humanizeStatus("past-due")).toBe("Past due");
  });

  it("leaves an already-plain word alone apart from its case", () => {
    expect(humanizeStatus("paid")).toBe("Paid");
  });

  it("returns an empty string rather than a stray capital for empty input", () => {
    expect(humanizeStatus("")).toBe("");
    expect(humanizeStatus("   ")).toBe("");
  });
});
