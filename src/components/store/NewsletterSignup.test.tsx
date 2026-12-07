import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { brand } from "@/lib/brand";
import { marketingConsentText } from "@/lib/marketingConsent";
import { commerce } from "@/lib/shared/kliv-commerce.js";

import NewsletterSignup from "./NewsletterSignup";

vi.mock("@/lib/shared/kliv-commerce.js", () => ({
  commerce: { marketingSignup: vi.fn() },
}));

const label = marketingConsentText(brand.name);

function signUp(email: string) {
  render(<NewsletterSignup />);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
}

describe("NewsletterSignup", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  afterEach(() => {
    document.documentElement.lang = "";
  });

  it("shows the words that are sent as the consent", () => {
    render(<NewsletterSignup />);
    expect(screen.getByRole("heading", { name: "Get our newsletter" })).toBeVisible();
    expect(screen.getByText(label)).toBeVisible();
  });

  it("sends the address with the exact words shown and the page language, then asks to confirm", async () => {
    document.documentElement.lang = "en";
    vi.mocked(commerce.marketingSignup).mockResolvedValue({ status: "pending" });

    signUp(" buyer@example.com ");

    expect(await screen.findByText("Check your inbox to confirm.")).toBeVisible();
    expect(commerce.marketingSignup).toHaveBeenCalledWith({
      email: "buyer@example.com",
      text: label,
      language: "en",
    });
    expect(screen.queryByRole("button", { name: "Sign up" })).toBeNull();
  });

  it("asks for an address before sending anything", async () => {
    signUp("   ");
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter your email address.");
    expect(commerce.marketingSignup).not.toHaveBeenCalled();
  });

  it("holds the button while the signup is in flight", async () => {
    let answer: (value: { status: "pending" }) => void = () => undefined;
    vi.mocked(commerce.marketingSignup).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );

    signUp("buyer@example.com");

    expect(await screen.findByRole("button", { name: "Signing up…" })).toBeDisabled();
    answer({ status: "pending" });
    expect(await screen.findByText("Check your inbox to confirm.")).toBeVisible();
  });

  it("says to try later when one network sends too many", async () => {
    vi.mocked(commerce.marketingSignup).mockRejectedValue({ http_status: 429 });
    signUp("buyer@example.com");
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many signups from here. Try again later.");
  });

  it("names a malformed address as the problem", async () => {
    vi.mocked(commerce.marketingSignup).mockRejectedValue({
      http_status: 422,
      validation_errors: [{ field: "email", code: "invalid", message: "Not an email." }],
    });
    signUp("not-an-email");
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a valid email address.");
  });

  it("keeps the form for another try after any other failure", async () => {
    vi.mocked(commerce.marketingSignup).mockRejectedValue(new Error("offline"));
    signUp("buyer@example.com");
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't sign you up just now.");
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign up" })).toBeEnabled());
  });
});
