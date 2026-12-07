// The store's own marketing opt-in, end to end in a real browser.
//
//   1. THE CART'S BOX STARTS UNCHECKED, and a check survives a remount: the scenario ticks it,
//      leaves for another route and comes back, so what it then sees was read back from the tab's
//      storage, not carried in component state.
//   2. THE CHECKOUT CARRIES IT. The checkout page reads the same remembered consent the create
//      sends as `marketing_consent`, and tells a guest that one confirmation email comes first.
//      A shopper who never checked the box is told nothing of the kind.
//   3. THE FOOTER FORM POSTS TO THE SERVER. "Check your inbox to confirm." appears only once
//      `POST /v2/commerce/marketing-signups` has answered, and an address the server refuses
//      gets the form's error instead: the allow and deny halves of the same request.
//
// WHERE THIS STOPS. Like storefront.scenario.ts, it never presses "Continue to payment": opening
// a checkout is a commerce write a scenario world rolls back. The create body itself
// (`marketing_consent: { text, language }`, sent only for a checked box) is proven in
// CheckoutPage.test.tsx at the SDK boundary, and the consent row only exists once an order is
// paid, which happens on the payment page.

import { expect, scenario, step } from "kliv-scenario";

const STORE = {
  currency: "USD",
  products: [
    {
      key: "field-notebook",
      name: "Field Notebook",
      description: "A pocket notebook for site visits.",
      prices: [{ key: "field-notebook-once", amount: "18.00" }],
    },
  ],
  collections: [{ name: "Notebooks", products: ["field-notebook"] }],
};

/** The start of the label; the rest is the store's name, which the merchant sets. */
const CONSENT_LABEL = "Email me news and offers";

scenario(
  "a guest checks the cart's opt-in and the checkout carries it",
  { setup: { store: STORE } },
  async ({ kliv }) => {
    const shopper = await kliv.actor("anonymous");
    const page = shopper.page;

    await step("put a product in the cart", async () => {
      await page.goto("/store/browse");
      await page.getByRole("link", { name: "Field Notebook", exact: true }).click();
      await page.getByRole("button", { name: "Add to cart" }).click();
    });

    await step("the cart offers the box unchecked", async () => {
      await page.goto("/cart");
      const box = page.getByRole("checkbox", { name: CONSENT_LABEL });
      await expect(box).toBeVisible();
      // Unchecked is what the checkout reads: without a check it says nothing about news and offers.
      await page.getByRole("button", { name: "Proceed to checkout" }).click();
      await expect(page.getByRole("heading", { name: "Checkout", exact: true })).toBeVisible();
      await expect(page.getByText("You asked for news and offers by email.")).not.toBeVisible();
    });

    await step("check the box", async () => {
      await page.goto("/cart");
      await page.getByRole("checkbox", { name: CONSENT_LABEL }).click();
    });

    await step("the checkout page carries the check after a remount", async () => {
      // /store/browse and back: the checkout page below reads the consent from storage.
      await page.goto("/store/browse");
      await page.goto("/checkout");
      await expect(page.getByRole("heading", { name: "Checkout", exact: true })).toBeVisible();
      await expect(
        page.getByText("You asked for news and offers by email. We'll send one email to confirm first."),
      ).toBeVisible();
      await expect(page.getByRole("link", { name: "Change in your cart" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Continue to payment" })).toBeEnabled();
    });
  },
);

scenario(
  "the footer signup posts to the store's newsletter and asks to confirm",
  { setup: { store: STORE } },
  async ({ kliv }) => {
    const visitor = await kliv.actor("anonymous");
    const page = visitor.page;

    await step("the store page closes with the signup form", async () => {
      await page.goto("/store");
      await expect(page.getByRole("heading", { name: "Get our newsletter" })).toBeVisible();
      await expect(page.getByText(CONSENT_LABEL)).toBeVisible();
    });

    await step("an address the server refuses gets the form's error", async () => {
      await page.getByLabel("Email", { exact: true }).fill("not-an-email");
      await page.getByRole("button", { name: "Sign up" }).click();
    });

    await step("the refusal is shown and the form stays", async () => {
      await expect(page.getByTestId("newsletter-error")).toBeVisible();
      await expect(page.getByText("Check your inbox to confirm.")).not.toBeVisible();
      await expect(page.getByRole("button", { name: "Sign up" })).toBeEnabled();
    });

    await step("sign up a real address", async () => {
      await page.getByLabel("Email", { exact: true }).fill(kliv.unique("newsletter") + "@example.com");
      await page.getByRole("button", { name: "Sign up" }).click();
    });

    await step("the server's answer asks the visitor to confirm", async () => {
      await expect(page.getByText("Check your inbox to confirm.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Sign up" })).not.toBeVisible();
    });
  },
);
