import { fireEvent, render, screen } from "@testing-library/react";
import { Building2 } from "lucide-react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { clearSignInOptions, registerSignInOption } from "@/lib/signInOptions";

import AuthPage from "./AuthPage";

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    signedIn: false,
    loading: false,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signInWithPasskey: vi.fn(),
    submitTotp: vi.fn(),
    submitRecoveryCode: vi.fn(),
    getOAuthProviders: vi.fn().mockResolvedValue([]),
    signInWithOAuth: vi.fn(),
  }),
}));

function Landing() {
  const location = useLocation();
  return <p>Company page at {location.pathname}{location.search}</p>;
}

function renderAt(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/login" element={<AuthPage />} />
        <Route path="/login/company" element={<Landing />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("AuthPage sign-in options", () => {
  beforeEach(() => {
    clearSignInOptions();
  });

  it("shows no extra sign-in links when no spine registered one", async () => {
    renderAt("/login");

    expect(await screen.findByRole("heading", { name: "Welcome" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Sign in with your company" })).toBeNull();
  });

  it("links to a registered option, in order", async () => {
    registerSignInOption({ key: "later", label: "Use a badge", to: "/login/badge", order: 200 });
    registerSignInOption({ key: "company", label: "Sign in with your company", to: "/login/company" });
    renderAt("/login");

    const links = await screen.findAllByRole("link", { name: /Sign in with your company|Use a badge/ });
    expect(links.map((link: HTMLElement) => link.textContent)).toEqual(["Sign in with your company", "Use a badge"]);
  });

  it("shows an option's icon before its label", async () => {
    registerSignInOption({ key: "company", label: "Sign in with your company", to: "/login/company", icon: Building2 });
    renderAt("/login");

    const link = await screen.findByRole("link", { name: "Sign in with your company" });
    expect(link.querySelector("svg")).not.toBeNull();
  });

  it("carries the visitor's redirect target to the option's page", async () => {
    registerSignInOption({ key: "company", label: "Sign in with your company", to: "/login/company" });
    renderAt("/login?redirect=%2Fprojects%3Fid%3D7");

    fireEvent.click(await screen.findByRole("link", { name: "Sign in with your company" }));

    expect(await screen.findByText("Company page at /login/company?redirect=%2Fprojects%3Fid%3D7")).toBeVisible();
  });

  it("hides the options on the sign-up form", async () => {
    registerSignInOption({ key: "company", label: "Sign in with your company", to: "/login/company" });
    renderAt("/login");

    fireEvent.click(await screen.findByRole("button", { name: "Sign up" }));

    expect(screen.queryByRole("link", { name: "Sign in with your company" })).toBeNull();
  });
});
