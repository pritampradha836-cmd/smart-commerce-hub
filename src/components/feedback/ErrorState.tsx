import type { ReactNode } from "react";
import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/**
 * Something failed, said once and the same way everywhere.
 *
 * Replaces twelve ad-hoc error paragraphs across the two commerce spines. `Alert` already carries
 * `role="alert"`, so a screen reader announces it. Takes an `action` because "we could
 * not load your orders" with no retry leaves the reader nothing to do.
 *
 * Keep the message about what the READER can do. The exception's own text is often a
 * transport detail and belongs in the console, not on the page.
 *
 * WHY THIS DOES NOT USE `variant="destructive"`, AND MUST NOT GO BACK TO IT.
 * That variant paints the message itself in `text-destructive` over the page background. In the
 * theme every Kliv app ships, `--destructive` is a BACKGROUND color — the fill under
 * `text-destructive-foreground` on a destructive button — so as a text color it measures
 * 2.00:1 on the dark page and 3.76:1 on the light one, where AA needs 4.5. Both fail; dark is
 * unreadable. Lightening the token would fix the text and break every destructive button, and a
 * token edit reaches only apps created after it, because each app owns its own copy of
 * `index.css`. So the color carries the alarm as FILL — a tinted panel and a solid icon chip —
 * and the words are `text-foreground`, which is legible against that panel in either theme.
 */
export default function ErrorState({
  title = "That did not work",
  message,
  action,
}: {
  title?: string;
  message: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Alert className="border-destructive/60 bg-destructive/10 text-foreground">
      {/* The icon is NOT a direct <svg> child of Alert on purpose: the base variant absolutely
          positions any direct svg and repaints it, which is the styling this component is
          deliberately stepping out of. Wrapping it in a flex row keeps the layout local. */}
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-destructive text-destructive-foreground"
        >
          <AlertCircle size={13} />
        </span>
        <div className="min-w-0 flex-1">
          <AlertTitle className="text-base font-semibold text-foreground">
            {title}
          </AlertTitle>
          <AlertDescription className="text-sm text-foreground">
            {message}
            {action != null && <div className="mt-4">{action}</div>}
          </AlertDescription>
        </div>
      </div>
    </Alert>
  );
}
