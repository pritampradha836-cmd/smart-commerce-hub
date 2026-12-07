import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Loader2 } from "lucide-react";

import AddressBlock from "@/components/commerce/AddressBlock";
import ErrorState from "@/components/feedback/ErrorState";
import PageContainer from "@/components/layout/PageContainer";
import PageHeader from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  EMPTY_ADDRESS,
  clearAddress,
  isEmptyAddress,
  loadSavedAddress,
  saveAddress,
  validateAddress,
  type DeliveryAddress,
  type FieldError,
} from "@/lib/deliveryAddress";

/** The form's fields, in the order a person writes an address. */
const FIELDS: {
  key: keyof DeliveryAddress;
  label: string;
  required?: boolean;
  autoComplete: string;
  className?: string;
}[] = [
  { key: "name", label: "Full name", required: true, autoComplete: "name" },
  {
    key: "line1",
    label: "Street address",
    required: true,
    autoComplete: "address-line1",
  },
  {
    key: "line2",
    label: "Apartment, suite, etc.",
    autoComplete: "address-line2",
  },
  { key: "city", label: "City", autoComplete: "address-level2" },
  { key: "state", label: "State or region", autoComplete: "address-level1" },
  { key: "postal_code", label: "Postal code", autoComplete: "postal-code" },
  {
    key: "country",
    label: "Country code",
    required: true,
    autoComplete: "country",
    className: "uppercase",
  },
  { key: "phone", label: "Phone", autoComplete: "tel" },
];

/**
 * The buyer's one saved delivery address.
 *
 * The platform has stored a default shipping block on every customer for as long as the commerce
 * API has existed, and nothing in the storefront ever showed it. This is that value, visible and
 * editable, so a returning buyer stops retyping their address on the payment page.
 *
 * ONE ADDRESS. Not an address book — `CustomerDtoSchema.shipping` is a single block, and there is
 * nowhere to put a second.
 *
 * WHAT IT DOES NOT CLAIM. The saved address is a default the payment page starts from; the
 * address a buyer confirms at checkout is what the order records. Editing this later never
 * rewrites an order already placed, and the page says so rather than implying the two are one
 * value.
 */
export default function AccountAddress() {
  const [form, setForm] = useState<DeliveryAddress>(EMPTY_ADDRESS);
  const [saved, setSaved] = useState<DeliveryAddress | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldError[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void loadSavedAddress().then((state) => {
      if (!active) return;
      setLoading(false);
      if (state.status === "failed") {
        setLoadFailed(state.message ?? "We could not load your saved address just now. Try again in a moment.");
        return;
      }
      setForm(state.address);
      setSaved(isEmptyAddress(state.address) ? null : state.address);
    });
    return () => {
      active = false;
    };
  }, []);

  function update(key: keyof DeliveryAddress, value: string) {
    setForm((previous) => ({ ...previous, [key]: value }));
    setConfirmation(null);
  }

  function errorFor(key: keyof DeliveryAddress): string | null {
    return fieldErrors.find((error) => error.field === key)?.message ?? null;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const errors = validateAddress(form);
    setFieldErrors(errors);
    setSaveError(null);
    setConfirmation(null);
    if (errors.length > 0) return;

    setBusy(true);
    try {
      const stored = await saveAddress(form);
      setForm(stored);
      setSaved(isEmptyAddress(stored) ? null : stored);
      setConfirmation("Your delivery address is saved.");
    } catch (reason: unknown) {
      setSaveError(
        reason instanceof Error
          ? reason.message
          : "We could not save your address.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setFieldErrors([]);
    setSaveError(null);
    setConfirmation(null);
    try {
      const stored = await clearAddress();
      setForm(stored);
      setSaved(null);
      setConfirmation("Your delivery address is removed.");
    } catch (reason: unknown) {
      setSaveError(
        reason instanceof Error
          ? reason.message
          : "We could not remove your address.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageContainer width="wide">
      <PageHeader
        description="Where your orders go by default. The payment page starts from this address, and you can change it there for a single order."
        title="Delivery address"
      />

      {loading && (
        <p className="text-[15px] text-muted-foreground" role="status">
          Loading your address…
        </p>
      )}

      {loadFailed && (
        <ErrorState
          message={loadFailed}
          title="This page did not load"
        />
      )}

      {!loading && !loadFailed && (
        <div className="grid items-start gap-10 lg:grid-cols-[1fr_360px]">
          <form className="space-y-6" noValidate onSubmit={(event) => void submit(event)}>
            <section className="rounded-lg border border-border bg-card p-6 shadow-xs">
              <div className="grid gap-6 sm:grid-cols-2">
                {FIELDS.map((field) => {
                  const message = errorFor(field.key);
                  return (
                    <div
                      className={
                        field.key === "name" || field.key === "line1"
                          ? "sm:col-span-2"
                          : undefined
                      }
                      key={field.key}
                    >
                      <Label className="block" htmlFor={field.key}>
                        {field.label}
                        {field.required === true && (
                          <span aria-hidden className="text-destructive">
                            {" "}
                            *
                          </span>
                        )}
                      </Label>
                      <Input
                        aria-describedby={
                          message === null ? undefined : `${field.key}-error`
                        }
                        aria-invalid={message === null ? undefined : true}
                        autoComplete={field.autoComplete}
                        className={`mt-2 block w-full focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${field.className ?? ""}`}
                        id={field.key}
                        onChange={(event: ChangeEvent<HTMLInputElement>) =>
                          update(field.key, event.target.value)
                        }
                        value={form[field.key]}
                      />
                      {/* Ink, not `text-destructive`: that token is a BACKGROUND color in the
                          theme every Kliv app ships and measures 2.00:1 as text on a dark page.
                          The asterisk above can carry it because it is decorative and aria-hidden;
                          a sentence the reader has to act on cannot. */}
                      {message !== null && (
                        <p
                          className="mt-2 text-sm text-foreground"
                          id={`${field.key}-error`}
                        >
                          {message}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mt-6 flex flex-wrap items-baseline gap-3">
                <Button
                  className="h-11 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  disabled={busy}
                  type="submit"
                >
                  {busy && <Loader2 aria-hidden className="animate-spin" size={16} />}
                  {busy ? "Saving…" : "Save address"}
                </Button>
                {saved !== null && (
                  <Button
                    className="h-11"
                    disabled={busy}
                    onClick={() => void remove()}
                    type="button"
                    variant="outline"
                  >
                    Remove address
                  </Button>
                )}
              </div>

              {confirmation !== null && (
                <p className="mt-4 text-sm text-muted-foreground" role="status">
                  {confirmation}
                </p>
              )}
            </section>

            {saveError !== null && (
              <ErrorState message={saveError} title="That did not save" />
            )}
          </form>

          {/* What is stored right now, rendered by the same block that prints a shipping address
              on an order — so what a buyer sees here is what an order will show. */}
          <aside
            aria-labelledby="saved-heading"
            className="h-fit rounded-lg border border-border bg-card p-6 shadow-xs lg:sticky lg:top-20"
          >
            <h2
              className="text-base font-semibold text-foreground"
              id="saved-heading"
            >
              Saved address
            </h2>
            {saved === null ? (
              <p className="mt-6 text-sm text-muted-foreground">
                You have no delivery address saved. Fill in the form and it will
                be filled in for you next time you buy.
              </p>
            ) : (
              <div className="mt-6">
                <AddressBlock address={saved} name={saved.name} />
              </div>
            )}
          </aside>
        </div>
      )}
    </PageContainer>
  );
}
