import { describe, expect, it } from "vitest";

import { stockAlertRefusal } from "./stockAlert";

describe("stockAlertRefusal", () => {
  it("shows the server's sentence for the field it refused", () => {
    expect(stockAlertRefusal({
      message: "Invalid request.",
      validation_errors: [{ field: "email", code: "invalid_format", message: "Please enter a valid email address." }],
    })).toBe("Please enter a valid email address.");
  });

  it("shows the server's message when there is no field, but never the generic envelope text", () => {
    expect(stockAlertRefusal({ message: "You've asked for several alerts in a short time. Please try again in a while." }))
      .toBe("You've asked for several alerts in a short time. Please try again in a while.");
    expect(stockAlertRefusal({ message: "Invalid request." })).toBe("We couldn't save that just now. Please try again.");
    expect(stockAlertRefusal(undefined)).toBe("We couldn't save that just now. Please try again.");
  });
});
