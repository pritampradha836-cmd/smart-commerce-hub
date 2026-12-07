import { render, screen } from "@testing-library/react";
import { BrowserRouter, MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";

import { clearFrontDoors, registerFrontDoor } from "@/lib/frontDoor";

import FrontDoor from "./FrontDoor";

/**
 * The front door is mounted beside <Routes>, exactly as [[app_mount]] places it, because the
 * defect it guards against is one of ordering between the two: a redirect issued from a layout
 * effect runs before BrowserRouter has subscribed to the history, so the address bar moves and
 * the view does not.
 */
function renderApp(initialPath: string) {
  window.history.replaceState(null, "", initialPath);
  return render(
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/" element={<h1>App home</h1>} />
        <Route path="/store" element={<h1>Store</h1>} />
        <Route path="/pricing" element={<h1>Pricing</h1>} />
      </Routes>
      <FrontDoor />
    </BrowserRouter>,
  );
}

describe("FrontDoor", () => {
  beforeEach(() => {
    clearFrontDoors();
  });

  it("renders the registered target, not just its URL, at the site root", async () => {
    registerFrontDoor({ key: "storefront", to: "/store", order: 10 });
    renderApp("/");

    expect(await screen.findByRole("heading", { name: "Store" })).toBeTruthy();
    expect(window.location.pathname).toBe("/store");
    // The whole defect: the address bar said /store while the app's own home page was on screen.
    expect(screen.queryByRole("heading", { name: "App home" })).toBeNull();
  });

  it("leaves a visitor who asked for another path where they are", async () => {
    registerFrontDoor({ key: "storefront", to: "/store", order: 10 });
    renderApp("/pricing");

    expect(await screen.findByRole("heading", { name: "Pricing" })).toBeTruthy();
    expect(window.location.pathname).toBe("/pricing");
  });

  it("leaves the app's own home page alone when no spine claims the front door", async () => {
    renderApp("/");

    expect(
      await screen.findByRole("heading", { name: "App home" }),
    ).toBeTruthy();
    expect(window.location.pathname).toBe("/");
  });

  it("sends a visitor to the shop, not the pricing table, when both spines are installed", async () => {
    registerFrontDoor({ key: "subscription", to: "/pricing", order: 20 });
    registerFrontDoor({ key: "storefront", to: "/store", order: 10 });
    renderApp("/");

    // The defect this replaces: two mounted components raced and the loser's section could
    // become the front page. One component asking one registry cannot race with itself.
    expect(await screen.findByRole("heading", { name: "Store" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Pricing" })).toBeNull();
  });

  it("still forwards under a MemoryRouter, whose window.location names the host", async () => {
    // window.location is the test harness here and never "/", so a bare comparison against it
    // would silently disable the front door — and every test of it.
    window.history.replaceState(null, "", "/some/harness/path");
    registerFrontDoor({ key: "storefront", to: "/store", order: 10 });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<h1>App home</h1>} />
          <Route path="/store" element={<h1>Store</h1>} />
        </Routes>
        <FrontDoor />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "Store" })).toBeTruthy();
  });
});
