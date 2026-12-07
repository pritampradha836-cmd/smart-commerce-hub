import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SHOW_PHOTO_CREDITS } from "@/lib/photoCredits";

import {
  listCatalog,
  listCollectionItems,
  listCollections,
  searchCatalog,
} from "@/lib/catalogClient";

import StoreBrowse from "./StoreBrowse";

vi.mock("@/lib/catalogClient", () => ({
  listCatalog: vi.fn(),
  listCollectionItems: vi.fn(),
  listCollections: vi.fn(),
  searchCatalog: vi.fn(),
}));

vi.mock("@/lib/shared/kliv-commerce.js", () => ({
  formatMoney: (amount: number) => `$${(amount / 100).toFixed(2)}`,
}));

const bag = {
  display_order: 1,
  product: { id: "prod_bag", name: "Canvas bag", description: "Roomy." },
  prices: [{ id: "price_bag", active: true, currency: "usd", unit_amount: 2500 }],
};

const mug = {
  display_order: 2,
  product: { id: "prod_mug", name: "Enamel mug" },
  prices: [{ id: "price_mug", active: true, currency: "usd", unit_amount: 1200 }],
};

const brewKit = {
  display_order: 3,
  product: { id: "prod_brew", name: "Pour-over brew kit" },
  prices: [
    { id: "price_brew", active: true, currency: "usd", unit_amount: 5400 },
  ],
};

const wear = { name: "spine.wear", label: "Wear", totalItems: 1 };
const carry = { name: "spine.carry", label: "Everyday carry", totalItems: 1 };

function renderBrowse(path = "/store/browse") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <StoreBrowse />
    </MemoryRouter>,
  );
}

describe("StoreBrowse", () => {
  afterEach(() => vi.useRealTimers());
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listCollections).mockResolvedValue([wear, carry]);
    vi.mocked(listCatalog).mockResolvedValue([bag, mug, brewKit]);
    vi.mocked(listCollectionItems).mockResolvedValue([bag]);
    vi.mocked(searchCatalog).mockResolvedValue({
      items: [mug],
      nextCursor: null,
    });
  });

  it.each(["low to high", "high to low"])("reorders Price: %s when a loaded sale expires", async (direction: string) => {
    vi.useFakeTimers();
    const end = new Date().getTime() / 1000 + 10;
    vi.mocked(listCatalog).mockResolvedValue([
      { ...bag, prices: [{ ...bag.prices[0], unit_amount: 3000, sale_amount: 1000, sale_ends_at: end }] },
      { ...mug, prices: [{ ...mug.prices[0], unit_amount: 2000 }] },
    ]);
    await act(async () => { renderBrowse(); });
    fireEvent.pointerDown(screen.getByRole("button", { name: /Sort/ }), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByRole("menuitem", { name: `Price: ${direction}` }));
    const order = () => screen.getAllByTestId("product-card").map((card: HTMLElement) => within(card).getByRole("heading", { level: 3 }).textContent);
    const ascending = direction === "low to high";
    expect(order()).toEqual(ascending ? ["Canvas bag", "Enamel mug"] : ["Enamel mug", "Canvas bag"]);
    await act(async () => { vi.advanceTimersByTime(10_000); });
    expect(screen.queryByText("$10.00")).toBeNull();
    expect(order()).toEqual(ascending ? ["Enamel mug", "Canvas bag"] : ["Canvas bag", "Enamel mug"]);
  });

  it("reorders prices on focus when the tab missed a sale boundary", async () => {
    vi.useFakeTimers();
    vi.mocked(listCatalog).mockResolvedValue([
      { ...bag, prices: [{ ...bag.prices[0], unit_amount: 3000, sale_amount: 1000,
        sale_ends_at: new Date().getTime() / 1000 + 10 }] },
      { ...mug, prices: [{ ...mug.prices[0], unit_amount: 2000 }] },
    ]);
    // A suspended tab can miss its expiry timer; only focus should refresh these prices.
    const expiryTimer = vi.spyOn(window, "setTimeout").mockReturnValue(0);
    try {
      await act(async () => { renderBrowse(); });
      expect(expiryTimer).toHaveBeenCalledWith(expect.any(Function), 10_000);
    } finally {
      expiryTimer.mockRestore();
    }
    fireEvent.pointerDown(screen.getByRole("button", { name: /Sort/ }), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByRole("menuitem", { name: "Price: low to high" }));
    await act(async () => { vi.advanceTimersByTime(11_000); });
    const staleCards = screen.getAllByTestId("product-card");
    expect(within(staleCards[0]).getByRole("link")).toHaveTextContent("Canvas bag");
    expect(within(staleCards[1]).getByRole("link")).toHaveTextContent("Enamel mug");
    expect(screen.getByText("$10.00")).toBeVisible();
    fireEvent(window, new Event("focus"));
    expect(screen.queryByText("$10.00")).toBeNull();
    const cards = screen.getAllByTestId("product-card");
    expect(within(cards[0]).getByRole("link")).toHaveTextContent("Enamel mug");
    expect(within(cards[1]).getByRole("link")).toHaveTextContent("Canvas bag");
  });

  it("shows tile skeletons, then the published products and prices", async () => {
    renderBrowse();
    const loading = screen.getByRole("status", { name: "Loading products" });
    expect(loading.querySelectorAll(".aspect-square")).toHaveLength(6);

    expect(
      await screen.findByRole("link", { name: "Canvas bag" }),
    ).toBeVisible();
    expect(screen.getByText("$25.00")).toBeVisible();
    expect(screen.getByText("3 products")).toBeVisible();
  });

  it("lists a product that belongs to no collection at all", async () => {
    renderBrowse();

    // A collection is a merchandising label, not a gate. The seeded catalog ships a product in
    // no collection precisely so an install proves this.
    expect(
      await screen.findByRole("link", { name: "Pour-over brew kit" }),
    ).toBeVisible();
    expect(listCatalog).toHaveBeenCalledTimes(1);
    expect(listCollectionItems).not.toHaveBeenCalled();
  });

  it("renders each tile as one link without descriptions or cart controls", async () => {
    renderBrowse();
    expect(
      await screen.findByRole("link", { name: "Canvas bag" }),
    ).toHaveAttribute("href", "/store/product/prod_bag");
    expect(screen.queryByText("Roomy.")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Add to cart" }),
    ).not.toBeInTheDocument();
  });

  it("offers the collections as real links, with All first", async () => {
    renderBrowse();
    const nav = await screen.findByRole("navigation", { name: "Collections" });

    const labels = within(nav)
      .getAllByRole("link")
      .map((node: HTMLElement) => node.textContent);
    expect(labels).toEqual(["All", "Wear", "Everyday carry"]);
    expect(screen.getByRole("link", { name: "Wear" })).toHaveAttribute(
      "href",
      "/store/browse?collection=spine.wear",
    );
  });

  it("renders no collection nav at all in a shop that has none", async () => {
    vi.mocked(listCollections).mockResolvedValue([]);
    renderBrowse();
    await screen.findByRole("link", { name: "Canvas bag" });

    // Not an empty row and not a lone "All": one choice is furniture pretending to be a
    // decision.
    expect(
      screen.queryByRole("navigation", { name: "Collections" }),
    ).not.toBeInTheDocument();
  });

  it("reads the shelf from the URL and marks it current", async () => {
    renderBrowse("/store/browse?collection=spine.wear");

    await waitFor(() =>
      expect(listCollectionItems).toHaveBeenCalledWith("spine.wear", 100),
    );
    expect(await screen.findByRole("link", { name: "Wear" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(listCatalog).not.toHaveBeenCalled();
  });

  it("names the collection that could not be loaded instead of showing an empty shop", async () => {
    vi.mocked(listCollectionItems).mockRejectedValue(
      new Error("collection not found"),
    );
    renderBrowse("/store/browse?collection=spine.wear");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("That collection is not available");
    // Named by its label once the nav resolves, so the person reading it knows which shelf
    // is broken rather than being told the shop is empty.
    await waitFor(() => expect(alert).toHaveTextContent("“Wear”"));
    expect(screen.queryByText("Nothing here yet")).not.toBeInTheDocument();
  });

  it("reports a catalog failure instead of showing an empty store", async () => {
    vi.mocked(listCatalog).mockRejectedValue(
      new Error("catalog is unavailable"),
    );
    renderBrowse();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "catalog is unavailable",
    );
  });

  it("still renders the shelf when the collections call fails", async () => {
    vi.mocked(listCollections).mockRejectedValue(new Error("no collections"));
    renderBrowse();

    // A shop whose collections cannot be read still sells everything it lists.
    expect(
      await screen.findByRole("link", { name: "Canvas bag" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("navigation", { name: "Collections" }),
    ).not.toBeInTheDocument();
  });

  it("searches the catalog when the URL carries a query", async () => {
    renderBrowse("/store/browse?q=mug");

    await waitFor(() => expect(searchCatalog).toHaveBeenCalledWith("mug"));
    expect(
      await screen.findByRole("link", { name: "Enamel mug" }),
    ).toBeVisible();
    expect(screen.queryByRole("link", { name: "Canvas bag" })).toBeNull();
  });

  it("debounces typed search into the URL-backed catalog request", async () => {
    renderBrowse();
    await screen.findByRole("link", { name: "Canvas bag" });

    fireEvent.change(screen.getByLabelText("Search products"), {
      target: { value: "mug" },
    });
    await waitFor(() => expect(searchCatalog).toHaveBeenCalledWith("mug"), {
      timeout: 1000,
    });
  });

  it("narrows a search to the collection the shopper is already in", async () => {
    // The bag is in Wear; the mug the search returns is not. A shopper who chose a collection
    // and then typed has narrowed twice, and dropping the first narrowing would move them.
    vi.mocked(searchCatalog).mockResolvedValue({
      items: [mug, bag],
      nextCursor: null,
    });
    renderBrowse("/store/browse?collection=spine.wear&q=thing");

    expect(
      await screen.findByRole("link", { name: "Canvas bag" }),
    ).toBeVisible();
    expect(screen.queryByRole("link", { name: "Enamel mug" })).toBeNull();
  });

  it("reports an empty search distinctly from an empty store", async () => {
    vi.mocked(searchCatalog).mockResolvedValue({ items: [], nextCursor: null });
    renderBrowse("/store/browse?q=zzz");
    expect(
      await screen.findByText("No products matched that search"),
    ).toBeVisible();
  });

  it("prints the photo credit only when the shop switches credits on", async () => {
    vi.mocked(listCatalog).mockResolvedValue([
      {
        product: {
          id: "prod_tote",
          name: "Tote",
          kliv: { metadata: { photo_credit: "Stephanie Ho" } },
        },
        prices: [],
      },
    ]);

    renderBrowse();
    await screen.findByRole("link", { name: "Tote" });
    // SHOW_PHOTO_CREDITS is the merchant's switch, so the page follows it either way.
    expect(screen.queryByText(/Product photography: Stephanie Ho/) !== null).toBe(
      SHOW_PHOTO_CREDITS,
    );
  });

  it("opens on a browsing toolbar, not on a money step", async () => {
    renderBrowse();
    await screen.findByRole("link", { name: "Canvas bag" });

    expect(screen.getByLabelText("Search products")).toBeVisible();
    expect(screen.getByRole("button", { name: /^Sort/ })).toBeVisible();
    // A native select is the least slick control a shop can put on a page.
    expect(document.querySelector("select")).toBeNull();
  });
});
