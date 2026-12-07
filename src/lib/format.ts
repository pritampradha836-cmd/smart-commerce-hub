/**
 * Presentation helpers shared by every commerce page, so a date does not read one way on
 * the confirmation and another way in order history.
 *
 * Money is NOT here: `formatMoney` from the commerce SDK is the single formatter, because
 * it knows each currency's minor units and a hand-rolled `/ 100` does not.
 */

/** A date a person would say out loud: "3 August 2026". */
export function formatDate(epochSeconds: number): string {
  return new Date(epochSeconds * 1000).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/** The same date with a time, for anything a person might need to correlate with a receipt. */
export function formatDateTime(epochSeconds: number): string {
  return new Date(epochSeconds * 1000).toLocaleString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * A machine status rendered for a person: `partially_fulfilled` becomes "Partially fulfilled".
 * Only a fallback — prefer a written label for a status you actually expect.
 */
export function humanizeStatus(status: string): string {
  const spaced = status.replace(/[_-]+/g, " ").trim();
  if (spaced.length === 0) return "";
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}
