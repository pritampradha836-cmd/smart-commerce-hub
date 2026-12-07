import { Badge } from "@/components/ui/badge";
import { humanizeStatus } from "@/lib/format";

/**
 * A commerce status, rendered as a badge whose tone matches what the status MEANS.
 *
 * The tone is derived from a small table rather than from the word, because a status the
 * table does not know must not be guessed at: an unknown status renders neutral and spelled
 * out, never green. Coloring "requires_action" as success because it is not the word
 * "failed" is exactly the kind of confident wrongness a buyer acts on.
 *
 * Tones map onto the Badge variants the app already ships — there is no fifth color to
 * invent, and every one of them flips with the theme.
 */
export type StatusTone = "positive" | "attention" | "negative" | "neutral";

const TONES: Record<string, StatusTone> = {
  // Payment
  paid: "positive",
  succeeded: "positive",
  complete: "positive",
  no_payment_required: "positive",
  unpaid: "attention",
  requires_action: "attention",
  requires_payment_method: "attention",
  processing: "attention",
  past_due: "negative",
  failed: "negative",
  canceled: "neutral",
  cancelled: "neutral",
  refunded: "neutral",
  // Fulfillment
  fulfilled: "positive",
  partially_fulfilled: "attention",
  unfulfilled: "neutral",
  returned: "neutral",
  // Subscription
  active: "positive",
  trialing: "positive",
  incomplete: "attention",
  incomplete_expired: "negative",
  paused: "neutral",
};

const VARIANTS: Record<StatusTone, "secondary" | "destructive" | "outline"> = {
  positive: "outline",
  attention: "secondary",
  negative: "destructive",
  neutral: "outline",
};

export function toneFor(status: string | null | undefined): StatusTone {
  if (status == null || status.length === 0) return "neutral";
  return TONES[status.toLowerCase()] ?? "neutral";
}

export default function StatusBadge({
  status,
  label,
}: {
  status: string | null | undefined;
  /** Say it in the app's own words. Falls back to the raw status, humanized. */
  label?: string;
}) {
  const text =
    label ??
    (status != null && status.length > 0 ? humanizeStatus(status) : "Unknown");
  const tone = toneFor(status);
  return (
    <Badge
      className={
        tone === "positive"
          ? "border-success/20 bg-success/10 text-success"
          : undefined
      }
      variant={VARIANTS[tone]}
    >
      {text}
    </Badge>
  );
}
