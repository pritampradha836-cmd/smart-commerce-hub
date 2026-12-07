import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Toaster } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import auth from "@/lib/shared/kliv-auth.js";

import AuthPage from "./AuthPage";

vi.mock("@/lib/shared/kliv-auth.js", () => ({
  default: { getUser: vi.fn(), getOAuthProviders: vi.fn(), signUp: vi.fn(), signIn: vi.fn() },
}));

describe("AuthPage signup refusals", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth.getUser).mockResolvedValue(null);
    vi.mocked(auth.getOAuthProviders).mockResolvedValue([]);
  });

  for (const [code, message] of [
    ["signup_disabled", "Sign-up is not available on this site."],
    ["account_pending_deletion", "This account is scheduled for deletion. Contact the site owner for help."],
    ["invalid_email", "That doesn't look like an email address."],
  ]) {
    it(`explains the ${code} refusal`, async () => {
      vi.mocked(auth.signUp).mockRejectedValue(Object.assign(new Error(`Signup failed (${code})`), { code }));
      render(<MemoryRouter><AuthPage /><Toaster /></MemoryRouter>);
      fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
      fireEvent.change(screen.getByPlaceholderText("Your name"), { target: { value: "Ada" } });
      fireEvent.change(screen.getByPlaceholderText("Email"), { target: { value: "ada@example.test" } });
      fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "correct-horse-battery" } });
      fireEvent.click(screen.getByRole("button", { name: "Create Account" }));
      expect(await screen.findByText(message)).toBeInTheDocument();
    });
  }
});

describe("AuthPage refusals the server explains", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth.getUser).mockResolvedValue(null);
    vi.mocked(auth.getOAuthProviders).mockResolvedValue([]);
  });

  for (const [code, reason] of [
    ["email_mailbox_not_found", "We couldn't find that mailbox. Check your email address. Did you mean ada@gmail.com?"],
    ["email_not_allowed", "We can't accept this email address. Please use a different one."],
    ["insufficient_password_complexity", "Password must be at most 128 characters long."],
  ]) {
    it(`shows the server's reason for ${code}`, async () => {
      vi.mocked(auth.signUp).mockRejectedValue(Object.assign(new Error(`${reason} (${code})`), { code }));
      render(<MemoryRouter><AuthPage /><Toaster /></MemoryRouter>);
      fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
      fireEvent.change(screen.getByPlaceholderText("Your name"), { target: { value: "Ada" } });
      fireEvent.change(screen.getByPlaceholderText("Email"), { target: { value: "ada@gmial.com" } });
      fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "correct-horse-battery" } });
      fireEvent.click(screen.getByRole("button", { name: "Create Account" }));
      expect(await screen.findByText(reason)).toBeInTheDocument();
    });
  }

  it("falls back to its own words when the server gives no reason", async () => {
    const code = "email_mailbox_not_found";
    vi.mocked(auth.signUp).mockRejectedValue(Object.assign(new Error(` (${code})`), { code }));
    render(<MemoryRouter><AuthPage /><Toaster /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    fireEvent.change(screen.getByPlaceholderText("Your name"), { target: { value: "Ada" } });
    fireEvent.change(screen.getByPlaceholderText("Email"), { target: { value: "ada@example.test" } });
    fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "correct-horse-battery" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));
    expect(await screen.findByText("We couldn't find that mailbox. Check your email address.")).toBeInTheDocument();
  });

  it("goes by the code when a mailbox suggestion happens to contain another code's name", async () => {
    const code = "email_mailbox_not_found";
    vi.mocked(auth.signUp).mockRejectedValue(
      Object.assign(new Error(`We couldn't find that mailbox. Did you mean email_exists@gmail.com? (${code})`), { code }));
    render(<MemoryRouter><AuthPage /><Toaster /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    fireEvent.change(screen.getByPlaceholderText("Your name"), { target: { value: "Ada" } });
    fireEvent.change(screen.getByPlaceholderText("Email"), { target: { value: "ada@example.test" } });
    fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "correct-horse-battery" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));
    expect(await screen.findByText("Check your email address")).toBeInTheDocument();
    expect(screen.getByText("We couldn't find that mailbox. Did you mean email_exists@gmail.com?")).toBeInTheDocument();
    expect(screen.queryByText("An account with this email already exists")).not.toBeInTheDocument();
  });
});

describe("AuthPage sign-up with an address that already has an account", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth.getUser).mockResolvedValue(null);
    vi.mocked(auth.getOAuthProviders).mockResolvedValue([]);
  });

  it("keeps the toast, switches to sign-in with the email kept, and signs in from there", async () => {
    vi.mocked(auth.signUp).mockRejectedValue(
      Object.assign(new Error("An account with this email already exists (email_exists)"), { code: "email_exists" }));
    vi.mocked(auth.signIn).mockResolvedValue({ status: "authenticated", user: { userUuid: "us1", email: "ada@example.test" } } as Awaited<ReturnType<typeof auth.signIn>>);
    render(<MemoryRouter><AuthPage /><Toaster /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    fireEvent.change(screen.getByPlaceholderText("Your name"), { target: { value: "Ada" } });
    fireEvent.change(screen.getByPlaceholderText("Email"), { target: { value: "ada@example.test" } });
    fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "correct-horse-battery" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));

    expect(await screen.findByText("An account with this email already exists")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Sign In" })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Your name")).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Email")).toHaveValue("ada@example.test");
    expect(screen.getByPlaceholderText("Password")).toHaveValue("");

    fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "my-real-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));
    await waitFor(() => expect(auth.signIn).toHaveBeenCalledWith("ada@example.test", "my-real-password"));
  });
});

describe("AuthPage sign-in refusals", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth.getUser).mockResolvedValue(null);
    vi.mocked(auth.getOAuthProviders).mockResolvedValue([]);
  });

  it("says when there were too many sign-in attempts", async () => {
    vi.mocked(auth.signIn).mockRejectedValue(Object.assign(new Error("too_many_attempts"), { code: "too_many_attempts" }));
    render(<MemoryRouter><AuthPage /><Toaster /></MemoryRouter>);
    fireEvent.change(screen.getByPlaceholderText("Email"), { target: { value: "ada@example.test" } });
    fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "correct-horse-battery" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));
    expect(await screen.findByText("Too many sign-in attempts. Try again later.")).toBeInTheDocument();
  });
});
