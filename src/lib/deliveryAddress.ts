// The buyer's saved delivery address: one address, read from and written to the commerce
// customer record.
//
// The platform has stored a default shipping block on every customer since v2 shipped, and no
// storefront page has ever rendered it. So a returning buyer retyped their address on the payment
// page every time, and the value the API was already keeping was invisible and uneditable. This
// module is the read/write half of fixing that; `pages/store/AccountAddress.tsx` is the surface.
//
// ONE ADDRESS, NOT AN ADDRESS BOOK. `CustomerDtoSchema.shipping` is a single block. Multi-entry
// has no storage anywhere to put it, so offering "add another address" would be a form that
// silently overwrote the previous one.
//
// THE FIELDS AND THEIR RULES ARE THE SERVER'S, NOT THIS FILE'S. `POST /v2/commerce/customer`
// requires `name`, `address.line1` and a recognized two-letter `address.country` whenever a
// shipping block is set, and validates them identically to checkout. `validateAddress` below
// mirrors exactly those three so a buyer sees a named field under the input rather than a 422
// they cannot act on — it is a courtesy copy of the server's rule, never a second rule.
//
// TRI-STATE, AND WHY CLEARING IS EXPLICIT. `shipping: null` clears the block; omitting the key
// leaves it untouched. An empty form submitted as an empty block would be a validation error, so
// "Remove this address" sends null and is its own action rather than an empty save.

import { commerce, type CustomerDtoSchema } from "@/lib/shared/kliv-commerce.js";

/** The form's shape. Every field is a string so an input can be bound to it directly. */
export interface DeliveryAddress {
  name: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
}

export const EMPTY_ADDRESS: DeliveryAddress = {
  name: "",
  phone: "",
  line1: "",
  line2: "",
  city: "",
  state: "",
  postal_code: "",
  country: "",
};

function text(value: string | null | undefined): string {
  return typeof value === "string" ? value : "";
}

/** The saved block as form values. A customer with no shipping block yields an empty form. */
export function toFormValues(customer: CustomerDtoSchema): DeliveryAddress {
  const shipping = customer.shipping;
  if (!shipping) return { ...EMPTY_ADDRESS };
  const address = shipping.address ?? {};
  return {
    name: text(shipping.name),
    phone: text(shipping.phone),
    line1: text(address.line1),
    line2: text(address.line2),
    city: text(address.city),
    state: text(address.state),
    postal_code: text(address.postal_code),
    country: text(address.country).toUpperCase(),
  };
}

/** True when the buyer has nothing saved — every field blank. */
export function isEmptyAddress(address: DeliveryAddress): boolean {
  return Object.values(address).every((value) => value.trim().length === 0);
}

export interface FieldError {
  field: keyof DeliveryAddress;
  message: string;
}

/**
 * The three fields the server requires, checked here so the buyer sees which one to fix.
 *
 * The country check is a shape check only — two letters. Whether those two letters name a country
 * the payment provider ships to is the server's answer, and this deliberately does not carry a
 * second copy of that list: a client-side list would go stale and start refusing addresses the
 * server accepts.
 */
export function validateAddress(address: DeliveryAddress): FieldError[] {
  const errors: FieldError[] = [];
  if (address.name.trim().length === 0) {
    errors.push({ field: "name", message: "Enter the name this should be delivered to." });
  }
  if (address.line1.trim().length === 0) {
    errors.push({ field: "line1", message: "Enter a street address." });
  }
  if (address.country.trim().length !== 2) {
    errors.push({
      field: "country",
      message: "Enter a two-letter country code, for example US or SE.",
    });
  }
  return errors;
}

/** Blank optional fields are omitted rather than sent as empty strings, which would clear them. */
function optional(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

export function toShippingInput(address: DeliveryAddress) {
  return {
    name: address.name.trim(),
    ...(optional(address.phone) ? { phone: address.phone.trim() } : {}),
    address: {
      line1: address.line1.trim(),
      ...(optional(address.line2) ? { line2: address.line2.trim() } : {}),
      ...(optional(address.city) ? { city: address.city.trim() } : {}),
      ...(optional(address.state) ? { state: address.state.trim() } : {}),
      ...(optional(address.postal_code)
        ? { postal_code: address.postal_code.trim() }
        : {}),
      country: address.country.trim().toUpperCase(),
    },
  };
}

/**
 * The outcome of a completed read. A caller awaits `loadSavedAddress`, so a pending read is the
 * caller's own state to track and never a value this type can hold.
 */
export type AddressState =
  | { status: "ready"; address: DeliveryAddress }
  | { status: "failed"; message?: string };

/**
 * Read the signed-in buyer's saved address.
 *
 * `commerce.customer.get()` resolves to null for a signed-in person who has never bought
 * anything, because the customer is created on the first write. That person has no address
 * saved, which is exactly the empty form — and the save below creates the customer.
 */
export async function loadSavedAddress(): Promise<AddressState> {
  try {
    const customer = await commerce.customer.get();
    return { status: "ready", address: customer ? toFormValues(customer) : { ...EMPTY_ADDRESS } };
  } catch (reason: unknown) {
    const failure = reason as { http_status?: number; error?: string } | null;
    if (failure?.http_status === 403 || failure?.error === "forbidden") {
      return { status: "failed", message: "Your saved address is not available to this account." };
    }
    return { status: "failed" };
  }
}

/** Write the address, and return what the server stored so the form shows the saved truth. */
export async function saveAddress(
  address: DeliveryAddress,
): Promise<DeliveryAddress> {
  const customer = await commerce.customer.update({
    shipping: toShippingInput(address),
  });
  return toFormValues(customer);
}

/** Clear the whole block. `shipping: null` is the documented way to remove it. */
export async function clearAddress(): Promise<DeliveryAddress> {
  const customer = await commerce.customer.update({ shipping: null });
  return toFormValues(customer);
}
