import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SiteLayout from "./SiteLayout";

// SiteLayout is the app's own layout: the builder is told to set its name, give it the site's
// header, navigation and footer, or reduce it to `<>{children}</>` or `<AppShell>`. So this test
// holds it only to what every auth page relies on: the default export renders the page it wraps,
// on every route auth_basic wraps, in every session state.

const { mockUseAuth } = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

const signedOut = { user: null, signedIn: false, loading: false, signOut: vi.fn() };
const signedIn = {
  user: { id: "u1", email: "member@example.com" },
  signedIn: true,
  loading: false,
  signOut: vi.fn(),
};
const loading = { user: null, signedIn: false, loading: true, signOut: vi.fn() };

const WRAPPED_ROUTES = [
  "/login",
  "/account",
  "/account/profile",
  "/account/security",
  "/auth/reset",
  "/auth/reset/complete",
  "/auth/activate",
  "/verify-sign-in",
];

function renderLayout(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SiteLayout>
        <h1>Page heading</h1>
      </SiteLayout>
    </MemoryRouter>,
  );
}

describe("SiteLayout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(WRAPPED_ROUTES)("renders the wrapped page on %s", (path: string) => {
    for (const session of [signedOut, signedIn, loading]) {
      mockUseAuth.mockReturnValue(session);

      const { unmount } = renderLayout(path);

      expect(screen.getByRole("heading", { name: "Page heading" })).toBeVisible();
      unmount();
    }
  });
});
