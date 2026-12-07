import { useState, type ChangeEvent, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { brand } from "@/lib/brand";
import { consentFor, marketingConsentText } from "@/lib/marketingConsent";
import { commerce } from "@/lib/shared/kliv-commerce.js";

type SignupState =
  | { status: "idle" }
  | { status: "sending" }
  | { status: "sent" }
  | { status: "failed"; message: string };

/** What a refused signup tells the visitor: something they can act on, never the server's words. */
function refusalMessage(reason: unknown): string {
  // The SDK rejects with a KlivError; read its fields rather than its class, so a refusal reads
  // the same however the module was loaded.
  const refusal = (typeof reason === "object" && reason !== null ? reason : {}) as {
    http_status?: unknown;
    validation_errors?: Array<{ field?: unknown }>;
  };
  if (refusal.http_status === 429) return "Too many signups from here. Try again later.";
  if (refusal.validation_errors?.some((entry) => entry.field === "email")) {
    return "Enter a valid email address.";
  }
  return "We couldn't sign you up just now. Try again in a moment.";
}

/**
 * "Get our newsletter", at the foot of every store page.
 *
 * The sentence under the heading is the consent: it is what gets sent as `text` and kept as the
 * record, so it is built by the same function as the cart's checkbox label. Success always reads
 * the same, whether the address is new or already on the list, because the server answers the
 * same way: the form must not reveal who has signed up. A guest is on the list only after
 * clicking the link in the confirmation email.
 */
export default function NewsletterSignup() {
  const consentText = marketingConsentText(brand.name);
  const [email, setEmail] = useState("");
  const [state, setState] = useState<SignupState>({ status: "idle" });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = email.trim();
    if (address.length === 0) {
      setState({ status: "failed", message: "Enter your email address." });
      return;
    }
    setState({ status: "sending" });
    try {
      await commerce.marketingSignup({ email: address, ...consentFor(consentText) });
      setState({ status: "sent" });
    } catch (reason: unknown) {
      setState({ status: "failed", message: refusalMessage(reason) });
    }
  }

  return (
    <section
      aria-labelledby="newsletter-heading"
      className="mt-16 border-t border-border bg-paper"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-10 sm:px-6 md:flex-row md:items-end md:justify-between">
        <div>
          <h2
            className="text-base font-semibold text-foreground"
            id="newsletter-heading"
          >
            Get our newsletter
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{consentText}</p>
        </div>

        {state.status === "sent" ? (
          <p className="text-sm text-foreground" role="status">
            Check your inbox to confirm.
          </p>
        ) : (
          <form
            className="flex w-full flex-col gap-2 md:w-auto"
            noValidate
            onSubmit={(event) => void submit(event)}
          >
            <Label className="sr-only" htmlFor="newsletter-email">
              Email
            </Label>
            <div className="flex gap-2">
              <Input
                autoComplete="email"
                className="w-full md:w-72 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                id="newsletter-email"
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  setEmail(event.target.value)
                }
                placeholder="name@example.com"
                type="email"
                value={email}
              />
              <Button
                className="focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                disabled={state.status === "sending"}
                type="submit"
                variant="outline"
              >
                {state.status === "sending" ? "Signing up…" : "Sign up"}
              </Button>
            </div>
            {state.status === "failed" && (
              <p className="text-sm text-destructive" data-testid="newsletter-error" role="alert">
                {state.message}
              </p>
            )}
          </form>
        )}
      </div>
    </section>
  );
}
