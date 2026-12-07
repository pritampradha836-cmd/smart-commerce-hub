import { beforeEach, describe, expect, it, vi } from "vitest";

import { commerce } from "@/lib/shared/kliv-commerce.js";

import {
  EMPTY_ADDRESS,
  clearAddress,
  isEmptyAddress,
  loadSavedAddress,
  saveAddress,
  toFormValues,
  toShippingInput,
  validateAddress,
  type DeliveryAddress,
} from "./deliveryAddress";

vi.mock("@/lib/shared/kliv-commerce.js", () => ({
  commerce: { customer: { get: vi.fn(), update: vi.fn() } },
}));

const get = vi.mocked(commerce.customer.get);
const update = vi.mocked(commerce.customer.update);

const filled: DeliveryAddress = {
  name: "Noriko Olsson",
  phone: "+46 70 000 00 00",
  line1: "12 Kungsgatan",
  line2: "",
  city: "Stockholm",
  state: "",
  postal_code: "111 43",
  country: "se",
};

function customer(shipping: unknown) {
  return { shipping } as never;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("toFormValues", () => {
  it("reads the saved block, and normalizes the country for display", () => {
    expect(
      toFormValues(
        customer({
          name: "Noriko Olsson",
          phone: "+46 70 000 00 00",
          address: { line1: "12 Kungsgatan", city: "Stockholm", country: "se" },
        }),
      ),
    ).toEqual({
      ...EMPTY_ADDRESS,
      name: "Noriko Olsson",
      phone: "+46 70 000 00 00",
      line1: "12 Kungsgatan",
      city: "Stockholm",
      country: "SE",
    });
  });

  it("reads a customer with no shipping block as an empty form", () => {
    const values = toFormValues(customer(null));
    expect(values).toEqual(EMPTY_ADDRESS);
    expect(isEmptyAddress(values)).toBe(true);
  });
});

describe("validateAddress", () => {
  // Exactly the three the server requires when a shipping block is set. A fourth rule here would
  // be a second, drifting copy of a validation the server owns.
  it("names the three fields the server requires, and nothing else", () => {
    expect(validateAddress(EMPTY_ADDRESS).map((error) => error.field)).toEqual([
      "name",
      "line1",
      "country",
    ]);
    expect(validateAddress(filled)).toEqual([]);
  });

  it("rejects a country that is not two letters", () => {
    expect(
      validateAddress({ ...filled, country: "Sweden" }).map((e) => e.field),
    ).toEqual(["country"]);
  });
});

describe("toShippingInput", () => {
  // An empty string CLEARS a field on this API. Sending one for every blank optional input would
  // wipe values a buyer never touched, so blanks are omitted instead.
  it("omits blank optional fields rather than sending them as empty strings", () => {
    expect(toShippingInput(filled)).toEqual({
      name: "Noriko Olsson",
      phone: "+46 70 000 00 00",
      address: {
        line1: "12 Kungsgatan",
        city: "Stockholm",
        postal_code: "111 43",
        country: "SE",
      },
    });
  });
});

describe("loadSavedAddress", () => {
  it("returns the saved address", async () => {
    get.mockResolvedValue(
      customer({ name: "Noriko Olsson", address: { line1: "12 Kungsgatan", country: "SE" } }),
    );
    await expect(loadSavedAddress()).resolves.toEqual({
      status: "ready",
      address: { ...EMPTY_ADDRESS, name: "Noriko Olsson", line1: "12 Kungsgatan", country: "SE" },
    });
  });

  // The customer is created on the first write, so every signed-in person who has never
  // bought anything reads null here. That is an empty form, not a broken page.
  it("treats a customer that does not exist yet as an empty address", async () => {
    get.mockResolvedValue(null);
    await expect(loadSavedAddress()).resolves.toEqual({
      status: "ready",
      address: EMPTY_ADDRESS,
    });
  });

  it("reports any other failure as a failure", async () => {
    get.mockRejectedValue(new Error("offline"));
    await expect(loadSavedAddress()).resolves.toEqual({ status: "failed" });
  });
});

describe("saveAddress and clearAddress", () => {
  it("returns what the server stored, not what was typed", async () => {
    update.mockResolvedValue(
      customer({ name: "Noriko Olsson", address: { line1: "12 Kungsgatan", country: "SE" } }),
    );
    const stored = await saveAddress(filled);
    expect(update).toHaveBeenCalledWith({ shipping: toShippingInput(filled) });
    expect(stored.city).toBe("");
  });

  // `shipping: null` is the documented clear. An empty block would be a validation error, so
  // removing an address has to be its own call rather than an empty save.
  it("clears the whole block with an explicit null", async () => {
    update.mockResolvedValue(customer(null));
    await expect(clearAddress()).resolves.toEqual(EMPTY_ADDRESS);
    expect(update).toHaveBeenCalledWith({ shipping: null });
  });
  it("explains a forbidden saved-address read", async () => {
    get.mockRejectedValue({ error: "forbidden", http_status: 403 });
    expect(await loadSavedAddress()).toEqual({
      status: "failed", message: "Your saved address is not available to this account.",
    });
  });

});
