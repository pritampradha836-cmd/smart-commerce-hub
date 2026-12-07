// Sign-in verification on new devices: when the app verifies sign-ins, a browser it does not
// recognize gets `verification_required` from signIn, and the member is emailed a link to
// /verify-sign-in?token=... and a 6-digit code. Both only work in the browser that entered the
// password, so the page the member was headed for can be kept in that browser until they return.

const TARGET_KEY = "auth_basic.signInTarget";

export type VerificationFailure = {
  title: string;
  description: string;
  /** The verification is over: the member has to sign in again for a new email. */
  restart: boolean;
};

/** What to tell the member when verifySignIn refuses, by error code and by how they verified. */
export function verificationFailure(reason: unknown, via: "link" | "code"): VerificationFailure {
  const code = (reason as { code?: string } | null)?.code;
  switch (code) {
    case "verification_invalid":
      return via === "link"
        ? { title: "This link can't be used", description: "It has expired or was already used. Sign in again to get a new link.", restart: true }
        : { title: "Invalid code", description: "That code is wrong or has expired. Check the email and try again.", restart: false };
    case "verification_other_browser":
      return via === "link"
        ? {
            title: "Open this link in the browser you signed in from",
            description: "For your security, a sign-in link only works in the browser where you entered your password. Open it there, or type the 6-digit code from the email on that sign-in page.",
            restart: false,
          }
        : { title: "Sign-in expired", description: "This sign-in started in another browser or has expired. Sign in again.", restart: true };
    case "too_many_attempts":
      return { title: "Too many attempts", description: "Sign in again to get a new code.", restart: true };
    case "verification_unavailable":
      return { title: "Sign-in verification is unavailable", description: "We couldn't confirm your sign-in right now. Try again later, or contact the site owner.", restart: true };
    default:
      return { title: "Something went wrong", description: "Your sign-in could not be confirmed. Sign in again.", restart: true };
  }
}

/** Keeps a site-relative target for the verification link, which opens in a new tab. */
export function rememberSignInTarget(target: string) {
  try {
    if (target.startsWith("/") && !target.startsWith("//")) localStorage.setItem(TARGET_KEY, target);
  } catch {
    // Storage can be off (private windows, blocked site data); the link then lands on the home page.
  }
}

/** Returns and forgets the remembered target; "/" when there is none or it is not site-relative. */
export function takeSignInTarget(): string {
  let target: string | null = null;
  try {
    target = localStorage.getItem(TARGET_KEY);
    localStorage.removeItem(TARGET_KEY);
  } catch {
    // As above: no storage means no remembered target.
  }
  return target && target.startsWith("/") && !target.startsWith("//") ? target : "/";
}

/**
 * Calls `check` when this tab may have been signed in from another one: the emailed link opens in a
 * new tab, which signs the browser in and takes the remembered target (a `storage` event here), and
 * the member then comes back to this tab (it becomes visible or gains focus). At most one check runs
 * at a time. Returns the function that stops listening.
 */
export function onSignInElsewhere(check: () => Promise<unknown>): () => void {
  let checking = false;
  const run = () => {
    if (checking) return;
    checking = true;
    check()
      .catch(() => {
        // A failed look is the same as no sign-in yet: the next return to this tab looks again.
      })
      .finally(() => {
        checking = false;
      });
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === TARGET_KEY && event.newValue === null) run();
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") run();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener("focus", run);
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("focus", run);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
