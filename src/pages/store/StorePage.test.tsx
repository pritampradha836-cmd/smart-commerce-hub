import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SHOW_PHOTO_CREDITS } from "@/lib/photoCredits";

import {
  listCatalog,
  listCollectionItems,
  listCollections,
} from "@/lib/catalogClient";

import StorePage from "./StorePage";

vi.mock("@/lib/catalogClient", () => ({
  listCatalog: vi.fn(),
  listCollectionItems: vi.fn(),
  listCollections: vi.fn(),
}));

vi.mock("@/lib/shared/kliv-commerce.js", () => ({
  formatMoney: (amount: number) => `$${(amount / 100).toFixed(2)}`,
}));

function product(id: string, name: string, order: number, amount: number) {
  return {
    display_order: order,
    product: { id, name },
    prices: [
      { id: `price_${id}`, active: true, currency: "usd", unit_amount: amount },
    ],
  };
}

const tee = product("prod_tee", "Cotton crew tee", 10, 2800);
const socks = product("prod_socks", "Merino hiking socks", 20, 2400);
const cap = product("prod_cap", "Waxed cotton cap", 30, 3200);
const tote = product("prod_tote", "Waxed canvas tote", 40, 8800);
const mug = product("prod_mug", "Enamel camp mug", 60, 1800);

const wear = { name: "spine.wear", label: "Wear", totalItems: 3 };
const carry = { name: "spine.carry", label: "Everyday carry", totalItems: 4 };

function renderSplash() {
  return render(
    <MemoryRouter initialEntries={["/store"]}>
      <StorePage />
    </MemoryRouter>,
  );
}

describe("StorePage — the shop's front page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listCollections).mockResolvedValue([wear, carry]);
    vi.mocked(listCollectionItems).mockImplementation((name: string) =>
      Promise.resolve(
        name === wear.name ? [tee, socks, cap] : [tote, mug],
      ),
    );
    vi.mocked(listCatalog).mockResolvedValue([tee, socks, cap, tote, mug]);
  });

  it("renders a row per collection, with the merchant's own label", async () => {
    renderSplash();

    expect(
      await screen.findByRole("heading", { name: "Wear", level: 2 }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Everyday carry", level: 2 }),
    ).toBeVisible();
    // The lookup key is namespaced by the installer and no shopper should ever read it.
    expect(screen.queryByText(/spine\./)).not.toBeInTheDocument();
  });

  it("stays inside its data budget: one collections call, one per row, nothing per tile", async () => {
    renderSplash();
    await screen.findByRole("heading", { name: "Wear", level: 2 });

    expect(listCollections).toHaveBeenCalledTimes(1);
    expect(listCollectionItems).toHaveBeenCalledTimes(2);
    expect(listCollectionItems).toHaveBeenCalledWith(wear.name, 4);
    // A shop with collections reads no canonical listing at all: the rows are the page. The
    // regression this guards is a front page that starts asking for the whole catalog on top.
    expect(listCatalog).not.toHaveBeenCalled();
  });

  it("caps the rows at three however many collections the merchant has", async () => {
    vi.mocked(listCollections).mockResolvedValue([
      wear,
      carry,
      { name: "spine.gifts", label: "Gifts", totalItems: 2 },
      { name: "spine.sale", label: "Sale", totalItems: 9 },
    ]);
    vi.mocked(listCollectionItems).mockResolvedValue([tee]);

    renderSplash();
    await screen.findByRole("heading", { name: "Wear", level: 2 });

    expect(listCollectionItems).toHaveBeenCalledTimes(3);
    expect(
      screen.queryByRole("heading", { name: "Sale", level: 2 }),
    ).not.toBeInTheDocument();
  });

  it("leads with the merchant's collections, and links each row to its shelf", async () => {
    renderSplash();
    await screen.findByRole("heading", { name: "Wear", level: 2 });

    // The collections ARE the front page, in the merchant's own order, and nothing sits above
    // them. A band built from the union of these very rows made each of its tiles a second copy
    // of a tile below it.
    const names = screen
      .getAllByRole("heading", { level: 2 })
      .map((node: HTMLElement) => node.textContent);
    expect(names).toEqual(["Wear", "Everyday carry"]);

    expect(screen.getByRole("link", { name: "See all 3" })).toHaveAttribute(
      "href",
      "/store/browse?collection=spine.wear",
    );
  });

  it("draws each product once, however many rows would have held it", async () => {
    // The duplication this replaced was invisible to every other assertion here: each row was
    // correct on its own and only the whole page was wrong. Counting tiles is what sees it.
    // `wear` and `carry` between them name five distinct products.
    renderSplash();
    await screen.findByRole("heading", { name: "Wear", level: 2 });

    // By tile, not by link text: a tile's link text is the name AND the price run together, so
    // matching on the name alone finds nothing and the test passes vacuously.
    const hrefs = screen
      .getAllByTestId("product-card")
      .map((tile: HTMLElement) => tile.querySelector("a")?.getAttribute("href"));
    expect(hrefs).toHaveLength(5);
    expect(new Set(hrefs).size).toBe(5);
  });

  it("offers a way into the whole catalog and no money step", async () => {
    renderSplash();

    expect(
      await screen.findByRole("link", { name: "Browse all products" }),
    ).toHaveAttribute("href", "/store/browse");
    // Nothing on the front page is a purchase: a shopper configures on the product page.
    expect(
      screen.queryByRole("button", { name: "Add to cart" }),
    ).not.toBeInTheDocument();
  });

  it("asserts nothing the platform cannot back", async () => {
    renderSplash();
    await screen.findByRole("heading", { name: "Wear", level: 2 });

    for (const banned of [
      /welcome/i,
      /best.?seller/i,
      /most popular/i,
      /free shipping/i,
      /only \d+ left/i,
    ]) {
      expect(screen.queryByText(banned)).not.toBeInTheDocument();
    }
  });

  it("reads as a small shop, not an error, when the merchant has no collections", async () => {
    vi.mocked(listCollections).mockResolvedValue([]);

    renderSplash();

    expect(
      await screen.findByRole("heading", { name: "Featured", level: 2 }),
    ).toBeVisible();
    // No shelf to draw the band from, so the canonical listing is read once — and the row
    // budget is unspent, so the page still costs two requests.
    expect(listCatalog).toHaveBeenCalledTimes(1);
    expect(listCollectionItems).not.toHaveBeenCalled();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("falls back to the catalog when every collection is empty", async () => {
    // A first build that archives the sample products leaves the sample collections in place,
    // empty. That is a shop with products to show, not a store that failed to load.
    vi.mocked(listCollectionItems).mockResolvedValue([]);
    vi.mocked(listCatalog).mockResolvedValue([tote, mug]);

    renderSplash();

    expect(
      await screen.findByRole("heading", { name: "Featured", level: 2 }),
    ).toBeVisible();
    expect(screen.getByText("Waxed canvas tote")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Wear", level: 2 }),
    ).not.toBeInTheDocument();
    expect(listCollectionItems).toHaveBeenCalledTimes(2);
    expect(listCatalog).toHaveBeenCalledTimes(1);
  });

  it("falls back to the catalog when one collection fails and the rest are empty", async () => {
    vi.mocked(listCollectionItems).mockImplementation((name: string) =>
      name === wear.name
        ? Promise.reject(new Error("collection not found"))
        : Promise.resolve([]),
    );
    vi.mocked(listCatalog).mockResolvedValue([tote]);

    renderSplash();

    expect(
      await screen.findByRole("heading", { name: "Featured", level: 2 }),
    ).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("reads as an empty shop, not an error, when the collections and the catalog are empty", async () => {
    vi.mocked(listCollectionItems).mockResolvedValue([]);
    vi.mocked(listCatalog).mockResolvedValue([]);

    renderSplash();

    expect(await screen.findByText("Nothing here yet")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the page when one collection fails and loses only its row", async () => {
    vi.mocked(listCollectionItems).mockImplementation((name: string) =>
      name === wear.name
        ? Promise.reject(new Error("collection not found"))
        : Promise.resolve([tote, mug]),
    );

    renderSplash();

    expect(
      await screen.findByRole("heading", { name: "Everyday carry", level: 2 }),
    ).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "Wear", level: 2 }),
    ).not.toBeInTheDocument();
  });

  it("reports a failure instead of showing an empty shop", async () => {
    vi.mocked(listCollectionItems).mockRejectedValue(
      new Error("catalog is unavailable"),
    );

    renderSplash();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No collection could be loaded",
    );
  });

  it("prints the photo credit only when the shop switches credits on", async () => {
    vi.mocked(listCollectionItems).mockResolvedValue([
      {
        display_order: 10,
        product: {
          id: "prod_tote",
          name: "Tote",
          kliv: { metadata: { photo_credit: "Stephanie Ho" } },
        },
        prices: [],
      },
    ]);

    renderSplash();
    // The tile, not the heading: the heading is already drawn over the loading skeleton.
    expect((await screen.findAllByText("Tote")).length).toBeGreaterThan(0);
    // SHOW_PHOTO_CREDITS is the merchant's switch, so the page follows it either way.
    expect(screen.queryByText(/Product photography: Stephanie Ho/) !== null).toBe(
      SHOW_PHOTO_CREDITS,
    );
  });

  it("shows tile skeletons under the real headings before the rows resolve", async () => {
    let release: (items: never[]) => void = () => undefined;
    vi.mocked(listCollectionItems).mockReturnValue(
      new Promise((resolve) => {
        release = resolve as (items: never[]) => void;
      }),
    );

    renderSplash();

    // The headings come from the collections call, so the page has its layout before any row
    // resolves and nothing moves when they do.
    expect(
      await screen.findByRole("status", { name: "Loading Wear" }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Wear", level: 2 })).toBeVisible();
    release([]);
  });
});
