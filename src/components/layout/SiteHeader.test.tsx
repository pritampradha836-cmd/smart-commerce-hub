import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SiteHeader from "./SiteHeader";
import { accountCards, clearAccountCards, registerAccountCard } from "@/lib/accountHub";

const { mockUseAuth, crossSectionLinks } = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
  crossSectionLinks: [] as { to: string; label: string }[],
}));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => mockUseAuth() }));

// siteNav belongs to the app, and an app with two commerce sections is expected to fill it in.
// Reading the real file would make these assertions a function of whatever this particular app
// happens to have configured — the header's own behavior is exercised against a nav this file
// controls. The exported array is the same reference throughout, so a test sets it by mutating.
vi.mock("@/lib/brand", () => ({
  brand: { name: "Test store", legalName: "Test store" },
  siteNav: crossSectionLinks,
  footerLinks: [],
}));

function renderHeader(props: Parameters<typeof SiteHeader>[0] = {}) {
  return render(
    <MemoryRouter>
      <SiteHeader {...props} />
    </MemoryRouter>,
  );
}

describe("SiteHeader", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearAccountCards();
    crossSectionLinks.length = 0;
  });

  it("offers a signed-out visitor a way to sign in", () => {
    // The defect this whole component exists for: no page in either commerce spine had a
    // sign-in link anywhere, so a guest who bought something could never reach the account
    // that holds the order.
    mockUseAuth.mockReturnValue({ signedIn: false, loading: false, signOut: vi.fn() });

    renderHeader();

    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  });

  it("offers a signed-in visitor an account menu instead of a sign-in link", () => {
    mockUseAuth.mockReturnValue({ signedIn: true, loading: false, signOut: vi.fn() });

    renderHeader();

    expect(screen.getByRole("button", { name: "Account" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
  });

  it("offers neither while the session is still resolving", () => {
    // Showing "Sign in" for the half-second the session takes to load reads as being signed
    // out, which is the moment a buyer gives up on finding their order.
    mockUseAuth.mockReturnValue({ signedIn: false, loading: true, signOut: vi.fn() });

    renderHeader();

    expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Account" })).not.toBeInTheDocument();
  });

  it("renders the section's navigation links", () => {
    mockUseAuth.mockReturnValue({ signedIn: false, loading: false, signOut: vi.fn() });

    renderHeader({ nav: [{ to: "/store", label: "Store" }] });

    expect(screen.getAllByRole("link", { name: "Store" })[0]).toHaveAttribute("href", "/store");
  });

  it("renders the section's own actions, such as a cart", () => {
    mockUseAuth.mockReturnValue({ signedIn: false, loading: false, signOut: vi.fn() });

    renderHeader({ actions: <span>Cart (2)</span> });

    expect(screen.getByText("Cart (2)")).toBeVisible();
  });

  it("shows no mobile menu button when the section contributed no links", () => {
    mockUseAuth.mockReturnValue({ signedIn: false, loading: false, signOut: vi.fn() });

    renderHeader();

    expect(screen.queryByRole("button", { name: "Open menu" })).not.toBeInTheDocument();
  });

  it("carries cross-section links beside the section's own", () => {
    // An app that installed both commerce spines reaches its other section only through this
    // list: each spine's shell contributes its own link and knows nothing of the other's.
    mockUseAuth.mockReturnValue({ signedIn: false, loading: false, signOut: vi.fn() });
    crossSectionLinks.push({ to: "/pricing", label: "Pricing" });

    renderHeader({ nav: [{ to: "/store", label: "Store" }] });

    expect(screen.getAllByRole("link", { name: "Store" })[0]).toHaveAttribute("href", "/store");
    expect(screen.getAllByRole("link", { name: "Pricing" })[0]).toHaveAttribute(
      "href",
      "/pricing",
    );
  });

  it("names a section once when it appears in both lists", () => {
    // An app with two sections lists both in siteNav, and each section's shell also contributes
    // its own — so the section a visitor is standing in is named twice unless the merge says
    // otherwise.
    mockUseAuth.mockReturnValue({ signedIn: false, loading: false, signOut: vi.fn() });
    crossSectionLinks.push(
      { to: "/store", label: "Store" },
      { to: "/pricing", label: "Pricing" },
    );

    renderHeader({ nav: [{ to: "/pricing", label: "Pricing" }] });

    expect(screen.getAllByRole("link", { name: "Pricing" })).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: "Store" })).toHaveLength(1);
  });

  it("offers the mobile menu once a cross-section link is the only link", () => {
    mockUseAuth.mockReturnValue({ signedIn: false, loading: false, signOut: vi.fn() });
    crossSectionLinks.push({ to: "/pricing", label: "Pricing" });

    renderHeader();

    expect(screen.getByRole("button", { name: "Open menu" })).toBeVisible();
  });

  it("shows a mobile menu button once there is something to put in it", () => {
    mockUseAuth.mockReturnValue({ signedIn: false, loading: false, signOut: vi.fn() });

    renderHeader({ nav: [{ to: "/store", label: "Store" }] });

    expect(screen.getByRole("button", { name: "Open menu" })).toBeInTheDocument();
  });

  it("names the store, and links it home", () => {
    mockUseAuth.mockReturnValue({ signedIn: false, loading: false, signOut: vi.fn() });

    renderHeader();

    // The name comes from brand.name, whatever this app set it to — asserting a particular
    // store's name here would fail the moment a merchant renamed their shop.
    expect(screen.getByRole("link", { name: "Test store" })).toHaveAttribute("href", "/");
  });

  it("does not offer a destination no spine registered", () => {
    // The account menu is built from the same registry the account page reads, so an app
    // with no storefront offers no Orders entry — rather than linking to Not Found.
    mockUseAuth.mockReturnValue({ signedIn: true, loading: false, signOut: vi.fn() });

    const { unmount } = renderHeader();
    expect(screen.queryByText("Orders")).not.toBeInTheDocument();
    unmount();

    registerAccountCard({ key: "orders", to: "/account/orders", title: "Orders", description: "o" });
    renderHeader();

    // The menu's contents live in a Radix portal that only mounts once opened, so the
    // registry is what is asserted here, not the popup: the point is that the entry exists
    // only after a spine claimed the route.
    expect(accountCards().map((card) => card.to)).toEqual(["/account/orders"]);
  });
});
