import PersonalizationList from "@/components/store/PersonalizationList";

type PersonalizedLine = {
  description?: string;
  option_label?: string;
  price_id?: string;
  personalization?: { key: string; label: string; value: string }[] | null;
};

/**
 * What the buyer asked the store for on one order: each personalized line with its values, and
 * the note they left. Shared by the signed-in order page and the guest receipt so both read the
 * same. Everything here is the buyer's own text, so it renders as text, never as HTML.
 */
export default function OrderPersonalization({
  lines,
  note,
}: {
  lines: PersonalizedLine[];
  note: string | null | undefined;
}) {
  const personalized = lines.filter(
    (line) => (line.personalization ?? []).length > 0,
  );
  const trimmed = note?.trim() ?? "";
  if (personalized.length === 0 && trimmed.length === 0) return null;

  return (
    <>
      {personalized.length > 0 && (
        <div className="mt-4">
          <h3 className="text-sm font-medium text-foreground">Personalization</h3>
          <ul className="mt-2 space-y-2">
            {personalized.map((line, index) => (
              <li className="text-sm" key={`${line.price_id ?? ""}:${index}`}>
                <span className="text-foreground">
                  {line.description ?? "Item"}
                  {line.option_label ? `, ${line.option_label}` : ""}
                </span>
                <PersonalizationList values={line.personalization} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {trimmed.length > 0 && (
        <div className="mt-4">
          <h3 className="text-sm font-medium text-foreground">Your note</h3>
          <p className="mt-1 whitespace-pre-line break-words text-sm text-muted-foreground">
            {trimmed}
          </p>
        </div>
      )}
    </>
  );
}
