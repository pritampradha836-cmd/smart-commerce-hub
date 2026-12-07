// The words for a "Tell me when it's back" signup's outcome.

/** What to tell the shopper when a signup is refused: the server's own sentence when it sent one. */
export function stockAlertRefusal(reason: unknown): string {
  if (reason !== null && typeof reason === "object") {
    const error = reason as { message?: unknown; validation_errors?: Array<{ message?: unknown }> };
    const first = error.validation_errors?.[0]?.message;
    if (typeof first === "string" && first.length > 0) return first;
    if (typeof error.message === "string" && error.message.length > 0 && error.message !== "Invalid request.") {
      return error.message;
    }
  }
  return "We couldn't save that just now. Please try again.";
}
