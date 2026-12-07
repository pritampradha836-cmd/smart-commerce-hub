// What a buyer types for a product at checkout: an engraving, a monogram, a name to print.
//
// The store owner defines up to three text fields on a product (`kliv.personalization_fields`).
// This storefront draws one input per field, keeps what the buyer typed on the cart line, and
// sends it with the checkout as the line's `personalization`. The checkout checks it again
// against the owner's fields and refuses what doesn't fit, so the checks here are for the
// buyer's sake: say what's missing before the payment page, not after.
//
// Everything a buyer typed is plain text. It is rendered as React text, never as HTML.
//
// A field key is any `[a-z0-9_]`, so `constructor` and `__proto__` are valid keys. Every record
// keyed by field key is therefore a null-prototype object, read through `ownText`: on a plain
// object those keys read inherited members, and assigning `__proto__` sets the prototype instead
// of a value.

/** One field the owner asks for. */
export type PersonalizationField = {
  key: string;
  label: string;
  required: boolean;
  /** Most characters (code points) the value may have. */
  max_length: number;
};

/** One value the buyer gave, with the field's label so the cart and orders can show it. */
export type PersonalizationValue = { key: string; label: string; value: string };

/** Most fields a product can ask for. Bounds every loop over a product's fields. */
export const MAX_PERSONALIZATION_FIELDS = 3;

/** Longest value any field allows. */
export const MAX_PERSONALIZATION_LENGTH = 255;

const KEY_PATTERN = /^[a-z0-9_]{1,20}$/;

/** Length in characters as the checkout counts them: code points, so an emoji is one. */
export function characterCount(text: string): number {
  return Array.from(text).length;
}

/** A record keyed by field key, with no prototype, so every valid key is an ordinary entry. */
export function keyedRecord(): Record<string, string> {
  return Object.create(null) as Record<string, string>;
}

/** The record's own entry for a key; never an inherited member such as `constructor`. */
export function ownText(record: Readonly<Record<string, string>>, key: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}

/** A copy of the record with one key set; the copy has no prototype either. */
export function withText(
  record: Readonly<Record<string, string>>,
  key: string,
  text: string,
): Record<string, string> {
  const copy = Object.assign(keyedRecord(), record);
  copy[key] = text;
  return copy;
}

/** A copy of the record without one key; the copy has no prototype either. */
export function withoutKey(record: Readonly<Record<string, string>>, key: string): Record<string, string> {
  const copy = Object.assign(keyedRecord(), record);
  delete copy[key];
  return copy;
}

/** The refusal for a value longer than the field allows, or null when it fits. */
export function overLimitMessage(field: PersonalizationField, typed: string): string | null {
  return characterCount(typed.trim()) > field.max_length
    ? `${field.label} can be at most ${field.max_length} characters.`
    : null;
}

function parseField(value: unknown): PersonalizationField | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.key !== "string" || !KEY_PATTERN.test(raw.key)) return null;
  if (typeof raw.label !== "string" || raw.label.trim().length === 0) return null;
  if (
    typeof raw.max_length !== "number" ||
    !Number.isInteger(raw.max_length) ||
    raw.max_length < 1 ||
    raw.max_length > MAX_PERSONALIZATION_LENGTH
  ) {
    return null;
  }
  return {
    key: raw.key,
    label: raw.label.trim(),
    required: raw.required === true,
    max_length: raw.max_length,
  };
}

/**
 * The fields a catalog product asks for, in the owner's order. Empty when it asks for none. A
 * malformed or repeated field is skipped rather than drawn as an input the checkout won't accept.
 */
export function personalizationFields(product: {
  kliv?: { personalization_fields?: unknown };
}): PersonalizationField[] {
  const raw = product.kliv?.personalization_fields;
  if (!Array.isArray(raw)) return [];
  const fields: PersonalizationField[] = [];
  const bound = Math.min(raw.length, MAX_PERSONALIZATION_FIELDS);
  for (let i = 0; i < bound; i++) {
    const field = parseField(raw[i]);
    if (field === null || fields.some((known) => known.key === field.key)) continue;
    fields.push(field);
  }
  return fields;
}

export type PersonalizationCheck =
  | { ok: true; values: PersonalizationValue[] }
  | { ok: false; errors: Record<string, string> };

/**
 * What the buyer typed, checked against the fields the way the checkout checks it: trimmed, every
 * required field present, none longer than its limit. Blank optional fields are left out.
 */
export function checkPersonalization(
  fields: PersonalizationField[],
  typed: Readonly<Record<string, string>>,
): PersonalizationCheck {
  const values: PersonalizationValue[] = [];
  const errors = keyedRecord();
  const bound = Math.min(fields.length, MAX_PERSONALIZATION_FIELDS);
  for (let i = 0; i < bound; i++) {
    const field = fields[i];
    const value = (ownText(typed, field.key) ?? "").trim();
    if (value.length === 0) {
      if (field.required) errors[field.key] = `Enter the ${field.label.toLowerCase()}.`;
      continue;
    }
    const overLimit = overLimitMessage(field, value);
    if (overLimit !== null) {
      errors[field.key] = overLimit;
      continue;
    }
    values.push({ key: field.key, label: field.label, value });
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, values };
}

/**
 * Validate personalization read back from storage. Null when it does not parse, so the caller
 * can drop the line rather than send the checkout something the buyer didn't type.
 */
export function parsePersonalization(value: unknown): PersonalizationValue[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_PERSONALIZATION_FIELDS) {
    return null;
  }
  const values: PersonalizationValue[] = [];
  for (const entry of value) {
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) return null;
    const raw = entry as Record<string, unknown>;
    if (typeof raw.key !== "string" || !KEY_PATTERN.test(raw.key)) return null;
    if (typeof raw.label !== "string" || typeof raw.value !== "string") return null;
    if (raw.value.length === 0 || characterCount(raw.value) > MAX_PERSONALIZATION_LENGTH) return null;
    if (values.some((known) => known.key === raw.key)) return null;
    values.push({ key: raw.key, label: raw.label, value: raw.value });
  }
  return values;
}

/** The values as the checkout takes them: `{ key: text }`, every key an own entry. */
export function personalizationInput(values: PersonalizationValue[]): Record<string, string> {
  const input = keyedRecord();
  for (const { key, value } of values) input[key] = value;
  return input;
}
