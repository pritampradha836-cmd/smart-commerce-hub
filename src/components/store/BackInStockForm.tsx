import { useState, type ChangeEvent, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { stockAlertRefusal } from "@/lib/stockAlert";
import { commerce } from "@/lib/shared/kliv-commerce.js";

/**
 * "Tell me when it's back" on a sold-out product: the shopper leaves an address and gets one email
 * when the store can sell it again. No sign-in. `productId` is the product whose stock ran out (a
 * variant's own id for a variant).
 */
export default function BackInStockForm({ productId }: { productId: string }) {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = email.trim();
    if (address.length === 0 || sending) return;
    setSending(true);
    setRefusal(null);
    try {
      const signup = await commerce.stockAlerts.create({ product_id: productId, email: address });
      setSaved(signup.email);
    } catch (reason: unknown) {
      setRefusal(stockAlertRefusal(reason));
    } finally {
      setSending(false);
    }
  }

  if (saved !== null) {
    return (
      <p className="mt-6 text-[15px] leading-[1.6] text-muted-foreground" role="status">
        Thanks. We'll email {saved} once, when it's back.
      </p>
    );
  }

  return (
    <form className="mt-6 max-w-md" onSubmit={(event) => void submit(event)}>
      <Label className="text-[15px] text-foreground" htmlFor="back-in-stock-email">
        Sold out for now. Leave your email and we'll write once when it's back.
      </Label>
      <div className="mt-2 flex items-center gap-2">
        <Input
          autoComplete="email"
          className="block w-full focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          id="back-in-stock-email"
          onChange={(event: ChangeEvent<HTMLInputElement>) => setEmail(event.target.value)}
          placeholder="you@example.com"
          type="email"
          value={email}
        />
        <Button
          className="shrink-0 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          disabled={sending || email.trim().length === 0}
          type="submit"
          variant="outline"
        >
          {sending ? "Saving…" : "Tell me when it's back"}
        </Button>
      </div>
      {refusal !== null && (
        <p className="mt-2 text-[15px] text-destructive" role="alert">
          {refusal}
        </p>
      )}
    </form>
  );
}
