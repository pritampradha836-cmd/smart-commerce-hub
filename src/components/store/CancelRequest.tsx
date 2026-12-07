import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import type { OrderRequest } from "@/lib/shared/kliv-commerce.js";

export type BuyerRequest = OrderRequest;
export type CancelInput = {
  kind: "cancel";
  reason: "changed_mind" | "damaged" | "wrong_item" | "doesnt_fit" | "other";
  note?: string;
};
const REASONS: Record<CancelInput["reason"], string> = {
  changed_mind: "Changed my mind", damaged: "Damaged", wrong_item: "Wrong item", doesnt_fit: "Does not fit", other: "Other",
};
const STATUS: Record<string, string> = {
  requested: "Waiting for the store's decision", approved: "Approved — waiting for the shipping service to confirm cancellation",
  completed: "Order canceled", declined: "Request declined", withdrawn: "Request withdrawn",
};

/** Shared signed-in and guest ask form. Approval and money movement belong to the owner. */
export default function CancelRequest({ eligible, requests, create, withdraw }: {
  eligible: boolean;
  requests: BuyerRequest[];
  create: (input: CancelInput) => Promise<BuyerRequest>;
  withdraw: (uuid: string) => Promise<BuyerRequest>;
}) {
  const id = useId();
  const [updated, setUpdated] = useState<BuyerRequest | null>(null);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<CancelInput["reason"]>("changed_mind");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = updated ?? requests.find((r) => r.status === "requested" || r.status === "approved") ?? requests[requests.length - 1];
  const open = current?.status === "requested" || current?.status === "approved";

  async function send(withdrawing = false) {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const result = withdrawing && current ? await withdraw(current.uuid) : await create({ kind: "cancel", reason, note: note.trim() || undefined });
      setUpdated(result); setAsking(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The request could not be saved. Please try again.");
    } finally { setBusy(false); }
  }
  if (!eligible && !current) return null;
  return <section className="mt-6 space-y-3 rounded-lg border border-border p-4" aria-label="Cancellation request">
    {current && <div className="space-y-2" role="status">
      <p className="font-medium">{STATUS[current.status] ?? current.status}</p>
      {current.buyer_note && <p className="whitespace-pre-wrap break-words">{current.buyer_note}</p>}
      {current.owner_note && <p className="whitespace-pre-wrap break-words">{current.owner_note}</p>}
      {current.status === "requested" && <Button variant="outline" disabled={busy} onClick={() => void send(true)}>Withdraw request</Button>}
    </div>}
    {eligible && current?.status !== "completed" && !open && !asking && <Button variant="outline" onClick={() => setAsking(true)}>Cancel order</Button>}
    {asking && !open && <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void send(); }}>
      <p>The store owner must approve your request. Any card payment goes back to the original payment method.</p>
      <div><label htmlFor={id + "-reason"}>Reason</label>
        <select id={id + "-reason"} className="block w-full rounded-md border border-input bg-background p-2" value={reason} disabled={busy}
          onChange={(event) => setReason(event.target.value as CancelInput["reason"])}>
          {Object.entries(REASONS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>
      <div><label htmlFor={id + "-note"}>Note to the store (optional)</label>
        <textarea id={id + "-note"} className="block w-full rounded-md border border-input bg-background p-2" maxLength={1000} value={note} disabled={busy} onChange={(event) => setNote(event.target.value)} />
      </div>
      <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>Ask to cancel</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => setAsking(false)}>Keep order</Button></div>
    </form>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
  </section>;
}
