import { render, screen } from "@testing-library/react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { accountCards } from "@/lib/accountHub";
import { frontDoorTarget } from "@/lib/frontDoor";

import StoreFrontDoor from "./StoreFrontDoor";

/**
 * The mount is rendered beside <Routes>, exactly as [[app_mount]] places it. What is asserted
 * here is this spine's half of the contract: importing the mount loads storefrontChrome, and the
 * shared front door then lands wherever storefrontChrome points it. Which path that is belongs to
 * the merchant, since storefrontChrome.ts invites deleting or retargeting the registration, so
 * these tests read the configured target instead of naming "/store". The ordering and
 * MemoryRouter behavior belong to the foundation's FrontDoor and are tested there.
 */
function Section() {
  const { pathname } = useLocation();
  return <h1>{`Section ${pathname}`}</h1>;
}

function renderApp(initialPath: string) {
  window.history.replaceState(null, "", initialPath);
  return render(
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/" element={<h1>App home</h1>} />
        <Route path="*" element={<Section />} />
      </Routes>
      <StoreFrontDoor />
    </BrowserRouter>,
  );
}

describe("StoreFrontDoor", () => {
  it("loads the storefront's contributions simply by being imported", () => {
    // The mount side-effect-imports storefrontChrome, so a stale mount left behind by an
    // upgrade still contributes what a fresh install does. The Orders card registers in the
    // same file as the front door, so its presence shows the import ran.
    expect(accountCards().some((card) => card.key === "storefront_orders")).toBe(true);
  });

  it("renders the configured front page, not just its URL, when a visitor opens the site root", async () => {
    const target = frontDoorTarget();
    renderApp("/");

    if (target === null) {
      // The registration was deleted: "/" stays the app's own home page.
      expect(await screen.findByRole("heading", { name: "App home" })).toBeTruthy();
      expect(window.location.pathname).toBe("/");
      return;
    }
    expect(
      await screen.findByRole("heading", { name: `Section ${target}` }),
    ).toBeTruthy();
    expect(window.location.pathname).toBe(target);
    // The whole defect: the address bar showed the shop while the app's own home page was on screen.
    expect(screen.queryByRole("heading", { name: "App home" })).toBeNull();
  });

  it("leaves a visitor who asked for another path where they are", async () => {
    renderApp("/store");

    expect(await screen.findByRole("heading", { name: "Section /store" })).toBeTruthy();
    expect(window.location.pathname).toBe("/store");
  });
});
