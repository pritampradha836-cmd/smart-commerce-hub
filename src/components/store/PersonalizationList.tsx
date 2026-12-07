/**
 * What the buyer typed for one line — "Engraving: Mia" — on the cart, the checkout and orders.
 * The values are the buyer's own text, so they render as text, never as HTML.
 */
export default function PersonalizationList({
  values,
  className = "mt-1",
}: {
  values: { key: string; label: string; value: string }[] | null | undefined;
  className?: string;
}) {
  if (!values || values.length === 0) return null;
  return (
    <dl className={`${className} space-y-0.5 text-xs text-muted-foreground`}>
      {values.map((entry) => (
        <div className="flex flex-wrap gap-x-1" key={entry.key}>
          <dt>{entry.label}:</dt>
          <dd className="break-words text-foreground">{entry.value}</dd>
        </div>
      ))}
    </dl>
  );
}
