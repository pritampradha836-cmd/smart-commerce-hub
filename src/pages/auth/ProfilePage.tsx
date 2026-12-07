import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import {
  draftFromUser,
  profileChanges,
  readUserMetadata,
  validateProfileDraft,
  type ProfileDraft,
} from "@/lib/authAccount";

const EMPTY_DRAFT: ProfileDraft = { firstName: "", lastName: "", email: "" };

export default function ProfilePage() {
  const { user, loading, updateUser, refresh, reauthenticateWithPasskey, cancelEmailChange, resendEmailChange } = useAuth();
  const initialized = useRef(false);
  const [draft, setDraft] = useState<ProfileDraft>(EMPTY_DRAFT);
  const [emailEdited, setEmailEdited] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [needsStepUp, setNeedsStepUp] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user && !initialized.current) {
      setDraft(draftFromUser(user));
      setEmailEdited(false);
      initialized.current = true;
    }
  }, [loading, user]);

  function updateDraft(field: keyof ProfileDraft, value: string): void {
    if (field === "email") setEmailEdited(true);
    setDraft((current: ProfileDraft) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!user) return;
    setError(null);
    setStatus(null);

    const validationError = validateProfileDraft(draft);
    if (validationError) {
      setError(validationError);
      return;
    }

    const changes = profileChanges(user, draft);
    const cancelPending = Boolean(user?.pendingEmail) && emailEdited && !emailChanged;
    if (!changes && !cancelPending) {
      setStatus("No changes to save.");
      return;
    }

    const proof = !cancelPending && changes?.email && currentPassword ? { currentPassword } : {};
    await saveChanges(cancelPending ? { ...changes, email: user.email } : changes ?? {}, proof, cancelPending);
  }

  async function saveChanges(
    changes: { firstName?: string; lastName?: string; email?: string },
    proof: { currentPassword?: string },
    cancelPending = false,
  ): Promise<void> {
    setSaving(true);
    setError(null);
    setStatus(null);
    try {
      if (Object.keys(changes).length > 0) await updateUser({ ...changes, ...proof });
      if (cancelPending && Object.keys(changes).length === 0) await cancelEmailChange();
      if (cancelPending || changes.email) {
        setDraft((current) => ({ ...current, email: draftFromUser(user).email }));
      }
      await refresh();
      setEmailEdited(false);
      setCurrentPassword("");
      setNeedsStepUp(false);
      const hasNameChanges = changes.firstName !== undefined || changes.lastName !== undefined;
      setStatus(cancelPending ? `Email change canceled.${hasNameChanges ? " Profile saved." : ""}`
        : emailChanged ? "Profile saved. Check your new inbox to confirm the email change." : "Profile saved.");
    } catch (caught: unknown) {
      const message = caught instanceof Error ? caught.message : "Update failed";
      if ((caught as { code?: string } | null)?.code === "impersonation_refused") {
        setError("Profile changes cannot be saved while impersonating an account.");
      } else if (message.includes("reauth_required")) {
        setNeedsStepUp(true);
        setError("Enter your current password, or confirm with a passkey, to change your email.");
      } else if (message.includes("bad_credentials")) {
        setError("That current password is not correct.");
      } else {
        setError(`Could not save your profile: ${message}`);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleResend(): Promise<void> {
    if (!user) return;
    setSaving(true);
    setError(null);
    setStatus(null);
    const pendingEmail = user.pendingEmail;
    try {
      await resendEmailChange();
      toast.success(`If the change is still pending, we sent a new link to ${pendingEmail}. It can take a few minutes to arrive.`);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : "Could not resend the confirmation link.");
    } finally {
      setSaving(false);
    }
  }

  async function handlePasskeyStepUp(): Promise<void> {
    const changes = profileChanges(user, draft);
    if (!changes) return;
    setError(null);
    try {
      await reauthenticateWithPasskey();
    } catch {
      setError("Passkey confirmation was canceled or failed. Try again, or sign out and sign in again.");
      return;
    }
    await saveChanges(changes, {});
  }

  const emailChanged = user !== null
    && draft.email.trim().toLowerCase() !== draftFromUser(user).email.trim().toLowerCase();

  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 aria-label="Loading profile" className="animate-spin w-8 h-8 text-primary" />
      </div>
    );
  }

  const metadata = readUserMetadata(user);
  const metadataEntries = Object.entries(metadata);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <div className="max-w-3xl space-y-6">
        <Link to="/account" className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground">
          <ArrowLeft size={16} /> Back to account
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Profile</h1>

        <section className="rounded-lg border border-border bg-card p-6 shadow-xs">
          <h2 className="text-base font-semibold text-foreground">Account details</h2>
          <p className="mt-1 text-sm text-muted-foreground">Update the name and email attached to your account.</p>
          <div className="mt-6">
            <form className="space-y-4" onSubmit={handleSubmit}>
              <div className="space-y-2">
                <Label htmlFor="profile-first-name">First name</Label>
                <Input
                  id="profile-first-name"
                  autoComplete="given-name"
                  value={draft.firstName}
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    updateDraft("firstName", event.target.value)
                  }
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="profile-last-name">Last name</Label>
                <Input
                  id="profile-last-name"
                  autoComplete="family-name"
                  value={draft.lastName}
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    updateDraft("lastName", event.target.value)
                  }
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="profile-email">Email</Label>
                <Input
                  id="profile-email"
                  type="email"
                  autoComplete="email"
                  value={draft.email}
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    updateDraft("email", event.target.value)
                  }
                />
                {user?.pendingEmail && (
                  <div className="space-y-2">
                    <p className="text-sm text-muted-foreground">
                      Waiting for confirmation at {user.pendingEmail}. Open the link we sent to that address to finish the change.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="outline" disabled={saving} onClick={handleResend}>
                        Resend link
                      </Button>
                      <Button type="button" variant="outline" disabled={saving} onClick={() => saveChanges({}, {}, true)}>
                        Cancel change
                      </Button>
                    </div>
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  Changing your email changes the address you sign in with. We email a
                  confirmation link to the new address, and the change takes effect once you open it.
                </p>
              </div>

              {emailChanged && (
                <div className="space-y-2">
                  <Label htmlFor="profile-current-password">Current password</Label>
                  <Input
                    id="profile-current-password"
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(event: ChangeEvent<HTMLInputElement>) =>
                      setCurrentPassword(event.target.value)
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    Required to change your email. Leave it blank if you signed in within the last few minutes.
                  </p>
                </div>
              )}

              {error && (
                <p className="text-sm text-destructive" role="alert">
                  {error}
                </p>
              )}
              {status && <p className="text-sm text-primary">{status}</p>}

              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={saving}>
                  {saving && <Loader2 size={16} className="animate-spin mr-2" />}
                  Save changes
                </Button>
                {needsStepUp && (
                  <Button type="button" variant="outline" disabled={saving} onClick={handlePasskeyStepUp}>
                    Confirm with a passkey
                  </Button>
                )}
              </div>
            </form>
          </div>
        </section>

        <section className="rounded-lg border border-border bg-card p-6 shadow-xs">
          <h2 className="text-base font-semibold text-foreground">Profile details</h2>
          <p className="mt-1 text-sm text-muted-foreground">Additional details supplied by this application.</p>
          <div className="mt-6">
            {metadataEntries.length === 0 ? (
              <p className="text-sm text-muted-foreground">No profile details stored yet.</p>
            ) : (
              <dl className="divide-y rounded-lg border bg-card">
                {metadataEntries.map(([key, value]: [string, string]) => (
                  <div key={key} className="grid gap-1 px-4 py-3 sm:grid-cols-3 sm:gap-4">
                    <dt className="text-sm font-medium">{key}</dt>
                    <dd className="text-sm text-muted-foreground sm:col-span-2">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
