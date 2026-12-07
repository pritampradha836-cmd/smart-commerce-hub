import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CART_STORAGE_KEY, loadCart, saveCart } from "@/lib/cart";
import { getProductWithPrices } from "@/lib/catalogClient";

import ProductDetail from "./ProductDetail";
import { commerce } from "@/lib/shared/kliv-commerce.js";

vi.mock("@/lib/catalogClient", () => ({
  getProductWithPrices: vi.fn(),
  listCatalog: vi.fn(() => Promise.resolve([])),
  stockByPrice: vi.fn(() => new Map()),
}));

vi.mock("@/lib/shared/kliv-commerce.js", () => ({
  commerce: { stockAlerts: { create: vi.fn() }, trackProductView: vi.fn(), trackAddToCart: vi.fn() },
  formatMoney: (amount: number) => `$${(amount / 100).toFixed(2)}`,
}));

// Data URIs, not http(s) URLs: these tests run in a real browser, so an <img> with a
// fake remote src fires an asynchronous load error that surfaces inside whichever test
// happens to be running when it lands.
const PIXEL_A =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const PIXEL_B =
  "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

const item = {
  product: {
    id: "prod_bag",
    name: "Canvas bag",
    description: "Roomy.",
    description_markdown: "## Care\n\nWash **cold**.",
    marketing_features: ["Waxed canvas", "Lifetime repairs"],
    unit_label: "bag",
    images: [PIXEL_A],
    kliv: { gallery: [{ url: PIXEL_B, display_order: 1 }] },
  },
  prices: [
    { id: "price_bag", active: true, currency: "usd", unit_amount: 2500 },
  ],
};

let savedCart: string | null = null;

function renderDetail(id = "prod_bag") {
  return render(
    <MemoryRouter initialEntries={[`/store/product/${id}`]}>
      <Routes>
        <Route path="/store/product/:id" element={<ProductDetail />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ProductDetail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    savedCart = localStorage.getItem(CART_STORAGE_KEY);
    localStorage.removeItem(CART_STORAGE_KEY);
    vi.mocked(getProductWithPrices).mockResolvedValue(item);
  });

  afterEach(() => {
    if (savedCart === null) localStorage.removeItem(CART_STORAGE_KEY);
    else localStorage.setItem(CART_STORAGE_KEY, savedCart);
  });

  it("counts a product once across remounts in the same page session", async () => {
    const product = { ...item, product: { ...item.product, id: "prod_tracking_once" } };
    vi.mocked(getProductWithPrices).mockResolvedValue(product);
    const first = renderDetail("prod_tracking_once");
    await screen.findByRole("heading", { name: "Canvas bag" });
    expect(commerce.trackProductView).toHaveBeenCalledWith("prod_tracking_once");
    first.unmount();
    renderDetail("prod_tracking_once");
    await screen.findByRole("heading", { name: "Canvas bag" });
    expect(commerce.trackProductView).toHaveBeenCalledTimes(1);
  });

  it("tracks successful cart additions with the parent product ID", async () => {
    vi.mocked(getProductWithPrices).mockResolvedValue({ ...item, product: { ...item.product, id: "prod_tracking_parent" },
      prices: [{ ...item.prices[0], product_id: "prod_tracking_variant" }] });
    renderDetail("prod_tracking_parent");
    await screen.findByRole("heading", { name: "Canvas bag" });
    expect(commerce.trackProductView).toHaveBeenCalledWith("prod_tracking_parent");
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(commerce.trackAddToCart).toHaveBeenCalledWith("prod_tracking_parent");
  });

  it("does not count a rejected cart addition", async () => {
    saveCart([{ price_id: "price_other_eur", product_id: "prod_other", product_name: "Other",
      unit_amount: 100, currency: "eur", quantity: 1 }]);
    renderDetail();
    await screen.findByRole("heading", { name: "Canvas bag" });
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(screen.getByText(/different currency than your cart/)).toBeInTheDocument();
    expect(commerce.trackAddToCart).not.toHaveBeenCalled();
    expect(loadCart()).toHaveLength(1);
  });

  it("counts no view for a missing product", async () => {
    vi.mocked(getProductWithPrices).mockResolvedValue(null);
    renderDetail("prod_tracking_missing");
    await screen.findByText("Product not found");
    expect(commerce.trackProductView).not.toHaveBeenCalled();
    expect(commerce.trackAddToCart).not.toHaveBeenCalled();
  });

  it("shows the sale and end date and adds the base price with its sale snapshot", async () => {
    vi.mocked(getProductWithPrices).mockResolvedValue({ ...item, prices: [
      { ...item.prices[0], sale_amount: 1800, sale_ends_at: 4_102_444_800 },
    ] });
    renderDetail();
    expect(await screen.findByText("$18.00")).toBeVisible();
    expect(screen.getByText("$25.00").tagName).toBe("S");
    expect(screen.getByText("Regular price")).toBeInTheDocument();
    const end = screen.getByText(/Sale ends/).querySelector("time");
    expect(end).toHaveAttribute("datetime", "2100-01-01T00:00:00.000Z");
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(loadCart()[0]).toMatchObject({ price_id: "price_bag", unit_amount: 2500, sale_amount: 1800 });
  });

  it("shows both amounts in named and unnamed option selectors", async () => {
    vi.mocked(getProductWithPrices).mockResolvedValue({ ...item, prices: [
      { ...item.prices[0], nickname: "Single", sale_amount: 1800 },
      { id: "pair", currency: "usd", unit_amount: 5000, sale_amount: 3600 },
    ] });
    renderDetail();
    const single = await screen.findByRole("radio", { name: /Single.*Regular price.*25.00.*Sale price.*18.00/ });
    expect(single).toBeChecked();
    const pair = screen.getByRole("radio", { name: /Regular price.*50.00.*Sale price.*36.00/ });
    fireEvent.click(pair);
    expect(pair).toBeChecked();
    expect(screen.getAllByText("$36.00")).toHaveLength(2);
  });

  it("returns to the regular price after the sale end", async () => {
    vi.mocked(getProductWithPrices).mockResolvedValue({ ...item, prices: [
      { ...item.prices[0], sale_amount: 1800, sale_ends_at: 1 },
    ] });
    const { container } = renderDetail();
    expect(await screen.findByText("$25.00")).toBeVisible();
    expect(container.querySelector("s")).toBeNull();
    expect(screen.queryByText(/Sale ends/)).not.toBeInTheDocument();
  });

  it("renders the gallery, price, features and markdown body", async () => {
    renderDetail();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Canvas bag" }),
    ).toBeVisible();
    expect(screen.getByText("$25.00")).toBeVisible();
    expect(screen.getByText("/ bag")).toBeVisible();
    expect(screen.getByText("Waxed canvas")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Care" })).toBeVisible();
    expect(screen.getByText("cold")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Show image 2 of 2" }),
    ).toBeVisible();
    const quantityLabel = screen.getByText("Quantity", { selector: "label" });
    expect(quantityLabel).toHaveClass("block");
    expect(screen.getByRole("group", { name: "Quantity" })).toHaveClass(
      "mt-2",
      "flex",
      "w-fit",
    );
  });

  it("asks for the product's personalization and keeps it on the cart line", async () => {
    vi.mocked(getProductWithPrices).mockResolvedValue({
      ...item,
      product: {
        ...item.product,
        kliv: {
          ...item.product.kliv,
          personalization_fields: [
            { key: "engraving", label: "Engraving", required: true, max_length: 12 },
            { key: "gift_tag", label: "Gift tag", required: false, max_length: 30 },
          ],
        },
      },
    });
    renderDetail();

    const engraving = await screen.findByLabelText(/^Engraving/);
    expect(engraving).toBeRequired();
    expect(engraving).not.toHaveAttribute("maxlength");
    expect(screen.getByLabelText(/^Gift tag/)).not.toBeRequired();

    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter the engraving.");
    expect(engraving).toHaveAttribute("aria-invalid", "true");
    expect(loadCart()).toEqual([]);

    fireEvent.change(engraving, { target: { value: " Mia " } });
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    await waitFor(() => expect(loadCart()).toHaveLength(1));
    expect(loadCart()[0].personalization).toEqual([
      { key: "engraving", label: "Engraving", value: "Mia" },
    ]);
    // The inputs clear once the line is in the cart.
    expect(engraving).toHaveValue("");
    expect(screen.getByRole("status")).toHaveTextContent("Added");

    // A second engraving of the same bag is a second line, not one more of the first.
    fireEvent.change(engraving, { target: { value: "Leo" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    await waitFor(() => expect(loadCart()).toHaveLength(2));
    expect(loadCart().map((line) => line.quantity)).toEqual([1, 1]);
  });

  it("does not carry one item's optional text onto the next one added", async () => {
    vi.mocked(getProductWithPrices).mockResolvedValue({
      ...item,
      product: {
        ...item.product,
        kliv: {
          ...item.product.kliv,
          personalization_fields: [
            { key: "engraving", label: "Engraving", required: true, max_length: 12 },
            { key: "gift_tag", label: "Gift tag", required: false, max_length: 30 },
          ],
        },
      },
    });
    renderDetail();

    const engraving = await screen.findByLabelText(/^Engraving/);
    const giftTag = screen.getByLabelText(/^Gift tag/);
    fireEvent.change(engraving, { target: { value: "Mia" } });
    fireEvent.change(giftTag, { target: { value: "Happy birthday" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    await waitFor(() => expect(loadCart()).toHaveLength(1));
    expect(giftTag).toHaveValue("");

    fireEvent.change(engraving, { target: { value: "Leo" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    await waitFor(() => expect(loadCart()).toHaveLength(2));
    expect(loadCart()[1].personalization).toEqual([
      { key: "engraving", label: "Engraving", value: "Leo" },
    ]);
  });

  it("takes emoji up to the limit in characters and says so past it", async () => {
    vi.mocked(getProductWithPrices).mockResolvedValue({
      ...item,
      product: {
        ...item.product,
        kliv: {
          ...item.product.kliv,
          personalization_fields: [
            { key: "monogram", label: "Monogram", required: true, max_length: 3 },
          ],
        },
      },
    });
    renderDetail();

    const monogram = await screen.findByLabelText(/^Monogram/);
    fireEvent.change(monogram, { target: { value: "🎁🐱🌸🎁" } });
    expect(monogram).toHaveValue("🎁🐱🌸🎁");
    expect(screen.getByRole("alert")).toHaveTextContent("Monogram can be at most 3 characters.");
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(loadCart()).toEqual([]);

    fireEvent.change(monogram, { target: { value: "🎁🐱🌸" } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    await waitFor(() => expect(loadCart()).toHaveLength(1));
    expect(loadCart()[0].personalization).toEqual([
      { key: "monogram", label: "Monogram", value: "🎁🐱🌸" },
    ]);
  });

  it("treats fields keyed __proto__ and constructor as ordinary inputs", async () => {
    vi.mocked(getProductWithPrices).mockResolvedValue({
      ...item,
      product: {
        ...item.product,
        kliv: {
          ...item.product.kliv,
          personalization_fields: [
            { key: "__proto__", label: "Initials", required: true, max_length: 5 },
            { key: "constructor", label: "Name", required: false, max_length: 10 },
          ],
        },
      },
    });
    renderDetail();

    const initials = await screen.findByLabelText(/^Initials/);
    const name = screen.getByLabelText(/^Name/);
    expect(initials).toHaveValue("");
    expect(name).toHaveValue("");

    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter the initials.");
    expect(loadCart()).toEqual([]);

    fireEvent.change(initials, { target: { value: "MK" } });
    fireEvent.change(name, { target: { value: "Mia" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    await waitFor(() => expect(loadCart()).toHaveLength(1));
    expect(loadCart()[0].personalization).toEqual([
      { key: "__proto__", label: "Initials", value: "MK" },
      { key: "constructor", label: "Name", value: "Mia" },
    ]);
  });

  it("draws no personalization inputs for a product that asks for none", async () => {
    renderDetail();
    await screen.findByRole("button", { name: "Add to cart" });
    expect(screen.queryByText("Personalize")).toBeNull();
  });

  it("adds the chosen quantity to the cart", async () => {
    renderDetail();
    await screen.findByLabelText("Quantity");
    fireEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
    fireEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));

    await waitFor(() => expect(loadCart()).toHaveLength(1));
    expect(loadCart()[0]).toMatchObject({ price_id: "price_bag", quantity: 3 });
    expect(screen.getByRole("status")).toHaveTextContent("Added · View cart");
  });

  it("records whether the product ships, for the cart's delivery line", async () => {
    vi.mocked(getProductWithPrices).mockResolvedValue({
      ...item,
      product: { ...item.product, kliv: { ...item.product.kliv, ships: true, weight_grams: 650 } },
    });
    renderDetail();
    fireEvent.click(await screen.findByRole("button", { name: "Add to cart" }));

    await waitFor(() => expect(loadCart()).toHaveLength(1));
    expect(loadCart()[0]).toMatchObject({ ships: true });
    expect(loadCart()[0]).not.toHaveProperty("weight_grams");
  });

  it("keeps quantity within the stepper bounds", async () => {
    renderDetail();
    await screen.findByLabelText("Quantity");

    expect(
      screen.getByRole("button", { name: "Decrease quantity" }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
    expect(screen.getByText("2", { selector: "#quantity" })).toBeVisible();
  });

  it("lets the shopper pick between several prices", async () => {
    vi.mocked(getProductWithPrices).mockResolvedValue({
      product: { id: "prod_shirt", name: "Shirt" },
      prices: [
        {
          id: "price_s",
          active: true,
          currency: "usd",
          unit_amount: 2000,
          nickname: "Small",
        },
        {
          id: "price_l",
          active: true,
          currency: "usd",
          unit_amount: 2500,
          nickname: "Large",
        },
      ],
    });

    renderDetail("prod_shirt");
    fireEvent.click(await screen.findByRole("radio", { name: /Large/ }));
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));

    await waitFor(() => expect(loadCart()[0].price_id).toBe("price_l"));
  });

  it("brings the quantity down to what the newly chosen option has left", async () => {
    vi.mocked(getProductWithPrices).mockResolvedValue({
      product: { id: "prod_shirt", name: "Shirt" },
      prices: [
        { id: "price_s", active: true, currency: "usd", unit_amount: 2000, nickname: "Small" },
        {
          id: "price_l",
          active: true,
          currency: "usd",
          unit_amount: 2500,
          nickname: "Large",
          product_id: "prod_shirt_l",
          kliv: { available_quantity: 1 },
        },
      ],
    });

    renderDetail("prod_shirt");
    await screen.findByLabelText("Quantity");
    for (let i = 0; i < 4; i++) {
      fireEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
    }
    expect(screen.getByText("5", { selector: "#quantity" })).toBeVisible();

    fireEvent.click(screen.getByRole("radio", { name: /Large/ }));
    expect(await screen.findByText("1", { selector: "#quantity" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Increase quantity" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    await waitFor(() => expect(loadCart()).toHaveLength(1));
    expect(loadCart()[0]).toMatchObject({
      price_id: "price_l",
      quantity: 1,
      max_quantity: 1,
      stock_product_id: "prod_shirt_l",
    });
    expect(
      await screen.findByRole("button", { name: "All left are in your cart" }),
    ).toBeDisabled();
  });

  it("shows a sold-out option as sold out", async () => {
    vi.mocked(getProductWithPrices).mockResolvedValue({
      product: { id: "prod_bag", name: "Canvas bag" },
      prices: [
        {
          id: "price_bag",
          active: true,
          currency: "usd",
          unit_amount: 2500,
          kliv: { available_quantity: 0 },
        },
      ],
    });

    renderDetail();
    expect(await screen.findByRole("button", { name: "Sold out" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Tell me when it's back" })).toBeInTheDocument();
  });

  it("says a product is not for sale rather than offering a broken button", async () => {
    vi.mocked(getProductWithPrices).mockResolvedValue({
      product: { id: "prod_x", name: "Archive print" },
      prices: [
        { id: "price_x", active: false, currency: "usd", unit_amount: 100 },
      ],
    });

    renderDetail("prod_x");
    expect(
      await screen.findByText("This product is not currently for sale."),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add to cart" })).toBeNull();
  });

  it("renders a not-found state for an unknown product", async () => {
    vi.mocked(getProductWithPrices).mockResolvedValue(null);
    renderDetail("prod_missing");
    expect(
      await screen.findByRole("heading", { name: "Product not found" }),
    ).toBeVisible();
  });

  it("reports a load failure", async () => {
    vi.mocked(getProductWithPrices).mockRejectedValue(
      new Error("catalog unreachable"),
    );
    renderDetail();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "catalog unreachable",
    );
  });
});
