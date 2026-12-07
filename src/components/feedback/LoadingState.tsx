/**
 * A neutral content placeholder for pages that have not loaded yet.
 *
 * The label tells assistive technology what is loading while the visual placeholder preserves
 * the page rhythm without adding another piece of interface chrome.
 */
export default function LoadingState({ label }: { label: string }) {
  return (
    <div className="animate-pulse space-y-4 py-10" role="status">
      <span className="sr-only">{label}</span>
      <div aria-hidden className="h-7 w-2/5 rounded-md bg-secondary" />
      <div aria-hidden className="h-4 w-full rounded bg-secondary" />
      <div aria-hidden className="h-4 w-4/5 rounded bg-secondary" />
    </div>
  );
}
