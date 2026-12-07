// The storefront's end-to-end proof: a guest browses the merchant's catalog, builds a cart
// that survives real remounts, reaches a correctly composed guest checkout, and cannot talk
// the confirmation page into claiming a purchase.
//
// Four things make this more than a page-render smoke test.
//
//   0. THE SHOP HAS TWO PUBLIC SURFACES AND BOTH ARE DRIVEN. "/store" is the front page and
//      "/store/browse" is the catalog; the shopper finds the product on each. HOW the front page
//      lays itself out (a row per collection, no Featured band, each product drawn once, the
//      "Browse all products" link) is StorePage.test.tsx's to prove, not this scenario's: the
//      merchant's builder is told to restyle these pages freely, and a front page it redesigns
//      must not fail the shopper's journey here.
//   1. THE CART IS READ BACK. After adding an item, the scenario navigates to another
//      declared route and returns, forcing a remount and a fresh read of the persisted
//      cart. What it then asserts is what actually persisted, not optimistic state.
//   2. THE CHECKOUT PAGE IS COMPOSED FROM THAT CART, on the guest branch: the line and
//      quantity come from the persisted cart, an email is requested because no session
//      identifies the buyer, and the email is REQUIRED — pressing the action without one
//      is refused in the page rather than sent to the server.
//   3. THE CONFIRMATION PAGE REFUSES TO BE TALKED INTO A PURCHASE. Checkout ends on a
//      payment page the shopper is redirected to, and they come back to a URL anyone can
//      type. The scenario types it — with no checkout of its own, and then with an id that
//      names nothing — and the page claims neither an order nor a payment either time.
//      That is the property the whole return leg exists to protect.
//   4. THE DENY HALF IS PROVEN. The same anonymous shopper who is allowed to browse and to
//      reach checkout is REFUSED the order-history read, because that surface is
//      session-only. That refusal is precisely why the confirmation page reports a guest
//      purchase as a payment instead of pretending to retrieve an order.
//
// The catalog under test is DECLARED by this scenario and read back from the commerce API
// at run time. The scenario proves the storefront agrees with the catalog the API reports,
// without depending on whatever the merchant's live store happens to hold.
//
// It has to be declared. Every scenario runs in its own world with an empty store. The product
// belongs to a collection so the fixture is published, while the storefront enumerates the
// catalog without filtering to that collection.
//
// WHERE THIS SCENARIO STOPS, AND WHY (do NOT "fix" this boundary).
//
// NO COMMERCE MUTATION. Opening a checkout creates a checkout session, which is a commerce
// write. Under a scenario run a commerce write is accepted against the run's clone and then
// rolled back, because completing it emits a commerce audit event whose writer is not on the
// scenario platform-write allowlist. So the scenario proves the action is composed and
// gated, without pressing it through. Everything past that point — the created session, its
// payment page, the redirect, the verified paid outcome, and the order read back from it —
// is covered by the colocated unit tests against fixtures at the SDK boundary, and by
// installing the spine and buying something.
//
// WHAT IT DELIBERATELY DOES NOT ASSERT. This scenario targets a single-price catalog item so the
// product page's price is unambiguous. The multi-price branch is covered by ProductDetail.test.tsx.
//
// PREREQUISITES this run depends on (see the KB article): the account is `access =
// "public"` with `guest_checkout_enabled = true`. Without both, guest checkout is
// refused at the API and a real purchase cannot happen — which is correct behavior, not
// a scenario bug.

import {
  expect,
  scenario,
  step,
  type AnonymousActor,
  type Page,
} from "kliv-scenario";

const MAX_ITEMS = 100;

type CatalogPrice = {
  id?: unknown;
  active?: unknown;
  recurring?: unknown;
  currency?: unknown;
  unit_amount?: unknown;
};

type CatalogItem = {
  product?: { name?: unknown };
  prices?: CatalogPrice[];
};

type CatalogResponse = {
  data?: CatalogItem[];
};

type CatalogTarget = {
  name: string;
  unitAmount: number;
  currency: string;
};

function money(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount / 100);
}

function sellablePrices(
  prices: CatalogPrice[],
): { unitAmount: number; currency: string }[] {
  const sellable: { unitAmount: number; currency: string }[] = [];
  for (let priceIndex = 0; priceIndex < prices.length; priceIndex += 1) {
    const price = prices[priceIndex];
    if (!price) continue;
    if (price.active === false) continue;
    if (price.recurring != null) continue;
    if (typeof price.id !== "string" || price.id.length === 0) continue;
    if (typeof price.currency !== "string" || price.currency.length === 0)
      continue;
    if (
      typeof price.unit_amount !== "number" ||
      !Number.isFinite(price.unit_amount)
    )
      continue;
    sellable.push({ unitAmount: price.unit_amount, currency: price.currency });
  }
  return sellable;
}

async function findBuyableProductOnGrid(
  shopper: AnonymousActor,
  page: Page,
): Promise<CatalogTarget> {
  const catalogPath = `/api/v2/commerce/catalog?type=one_time&limit=${MAX_ITEMS}`;
  const catalogResponse = await shopper.request(catalogPath);
  if (!catalogResponse.ok) {
    throw new Error(
      `catalog request ${catalogPath} failed with status ${catalogResponse.status}`,
    );
  }

  const catalog = catalogResponse.json<CatalogResponse>();
  const items = Array.isArray(catalog?.data) ? catalog.data : [];
  let itemsExamined = 0;

  for (
    let itemIndex = 0;
    itemIndex < items.length && itemIndex < MAX_ITEMS;
    itemIndex += 1
  ) {
    itemsExamined += 1;
    const candidate = items[itemIndex];
    const candidateName = candidate?.product?.name;
    const prices = sellablePrices(
      Array.isArray(candidate?.prices) ? candidate.prices : [],
    );
    if (typeof candidateName !== "string" || candidateName.length === 0)
      continue;
    if (prices.length !== 1) continue;

    const price = prices[0];
    if (!price) continue;
    if (
      !(await page
        .getByRole("link", { name: candidateName, exact: true })
        .isVisible())
    ) {
      continue;
    }

    return {
      name: candidateName,
      unitAmount: price.unitAmount,
      currency: price.currency,
    };
  }

  throw new Error(
    `the store grid rendered no product that the catalog API reports; examined ` +
      `${itemsExamined} items`,
  );
}

scenario(
  "a guest shops, keeps a cart across remounts, and reaches guest checkout",
  {
    setup: {
      store: {
        currency: "USD",
        // One sellable price keeps the product page's displayed amount unambiguous.
        products: [
          {
            key: "field-notebook",
            name: "Field Notebook",
            description: "A pocket notebook for site visits.",
            prices: [{ key: "field-notebook-once", amount: "18.00" }],
          },
        ],
        // In a collection so the product is published; the scenario asserts no collection name.
        collections: [
          { name: "Notebooks", products: ["field-notebook"] },
        ],
      },
    },
  },
  async ({ kliv }) => {
    const shopper = await kliv.actor("anonymous");
    const page = shopper.page;

    let targetName = "";
    let unitPrice = "";
    let twoOfThem = "";

    await step("the shop's front page shows its product", async () => {
      await page.goto("/store");
      // isVisible() is true when ANY match is visible, so a redesign that also keeps a hidden
      // copy (a responsive variant, say) still passes; first() would pick by DOM order.
      if (!(await page.getByText("Field Notebook").isVisible())) {
        throw new Error('the front page shows no visible "Field Notebook", the product this world declares');
      }
    });

    // Its own step: the catalog walk costs one request per published collection, and a step's
    // assertion budget is 10s for the whole body.
    await step("the grid lists a product the catalog API reports", async () => {
      await page.goto("/store/browse");
      const target = await findBuyableProductOnGrid(shopper, page);
      targetName = target.name;
      unitPrice = money(target.unitAmount, target.currency);
      twoOfThem = money(target.unitAmount * 2, target.currency);
      await expect(
        page.getByRole("link", { name: targetName, exact: true }),
      ).toBeVisible();
    });

    await step("the cart starts empty", async () => {
      await page.goto("/cart");
      await expect(page.getByText("Your cart is empty")).toBeVisible();
    });

    await step("open the product from the grid", async () => {
      await page.goto("/store/browse");
      await page.getByRole("link", { name: targetName, exact: true }).click();
    });

    await step("the product page shows the product and its price", async () => {
      await expect(
        page.getByRole("heading", { name: targetName, exact: true }),
      ).toBeVisible();
      await expect(page.getByText(unitPrice)).toBeVisible();
      // By ROLE, not by label. `getByLabel("Quantity")` matches the label, the stepper group
      // AND both stepper buttons — "Decrease quantity" and "Increase quantity" carry the word —
      // so it fails on ambiguity rather than on anything being wrong. Only the group has the role.
      await expect(page.getByRole("group", { name: "Quantity" })).toBeVisible();
    });

    await step("add it to the cart", async () => {
      await page.getByRole("button", { name: "Add to cart" }).click();
    });

    await step(
      "the cart reads the added line back after a remount",
      async () => {
        // /cart is a different route, so this is a genuine unmount + remount: the line
        // below was loaded from storage, not carried over in component state.
        await page.goto("/cart");
        await expect(
          page.getByRole("link", { name: targetName, exact: true }),
        ).toBeVisible();
        // Scoped to the line's own row. A bare getByText(unitPrice) matches four elements at
        // quantity one — the unit price, the line total, the subtotal and the total are all the
        // same string — so it fails on ambiguity rather than on anything being wrong.
        await expect(
          page.getByTestId("cart-line").filter({ hasText: targetName }),
        ).toContainText(unitPrice);
      },
    );

    await step(
      "a quantity change survives leaving the page and coming back",
      async () => {
        await page
          .getByRole("button", {
            name: `Increase quantity for ${targetName.toLowerCase()}`,
            exact: true,
          })
          .click();
        await page.goto("/store/browse");
        await page.goto("/cart");
        await expect(
          page.getByLabel(`Quantity for ${targetName}`, { exact: true }),
        ).toContainText("2");
        // Subtotal and Total are the same amount with no discount applied, so the breakdown is
        // asserted as a whole rather than by a locator that would match both rows.
        await expect(page.getByLabel("Totals")).toContainText(twoOfThem);
      },
    );

    await step("checkout composes the guest branch from the cart", async () => {
      await page.getByRole("button", { name: "Proceed to checkout" }).click();
      await expect(
        page.getByRole("heading", { name: "Checkout", exact: true }),
      ).toBeVisible();
      // The line and its quantity came from the cart the earlier steps built.
      await expect(
        page.getByText(`${targetName} × 2`, { exact: true }),
      ).toBeVisible();
      // The guest branch: an email is asked for, because no session identifies this buyer.
      await expect(page.getByLabel("Email")).toBeVisible();
      // The cart's arithmetic is shown as an items total, and said to be an estimate: the
      // payment page is what prices the order.
      const totals = page.getByLabel("Totals");
      await expect(
        totals.getByText("Items total", { exact: true }),
      ).toBeVisible();
      await expect(totals.getByText(twoOfThem)).toBeVisible();
      await expect(
        page.getByText(
          "The payment page confirms the amount you pay, including any discount and delivery.",
        ),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Continue to payment" }),
      ).toBeVisible();
    });

    await step(
      "a guest with no email is refused before any checkout is opened",
      async () => {
        // The gate is in the page, not a hope about the server: a guest checkout with no email
        // identifies nobody, and the receipt would have nowhere to go.
        await page.getByRole("button", { name: "Continue to payment" }).click();
        await expect(page.getByRole("alert")).toBeVisible();
        await expect(
          page.getByText("Enter an email so we can send your receipt."),
        ).toBeVisible();
        // Still on checkout: nothing was opened and nothing was navigated to.
        await expect(
          page.getByRole("heading", { name: "Checkout", exact: true }),
        ).toBeVisible();
      },
    );

    await step(
      "the confirmation page claims nothing when no checkout names it",
      async () => {
        // The success URL is public. Anyone can arrive here without having paid, and the page
        // has to say so rather than congratulate them.
        await page.goto("/checkout/confirmation");
        await expect(
          page.getByRole("heading", {
            name: "No recent order here",
            exact: true,
          }),
        ).toBeVisible();
        await expect(page.getByText("Order confirmed")).not.toBeVisible();
        await expect(page.getByText("Payment received")).not.toBeVisible();
      },
    );

    await step(
      "naming a checkout that does not exist confirms nothing either",
      async () => {
        // A fabricated id drives the real retrieval. However the server answers it, the page
        // must not turn the landing itself into evidence of a purchase.
        await page.goto(
          "/checkout/confirmation?session=cs_not_a_real_checkout",
        );
        await expect(
          page.getByRole("link", { name: "Continue shopping" }),
        ).toBeVisible();
        await expect(page.getByText("Order confirmed")).not.toBeVisible();
        await expect(page.getByText("Payment received")).not.toBeVisible();
      },
    );

    await step("the same guest is refused an order history", async () => {
      // The allow/deny pair's deny half, at the API. The confirmation page's guest branch
      // exists precisely because this surface is session-only: a guest can never read
      // back an order, so the page must report a payment instead of claiming an order.
      const refused = await shopper.request("/api/v2/commerce/orders");
      if (refused.ok) {
        throw new Error(
          `anonymous order read should be refused, got ${refused.status} — the guest ` +
            "branch of the confirmation page assumes this surface is session-only",
        );
      }
    });
  },
);

// THE BUYER'S CURRENCY. A store priced in dollars and euros, every product in both, offers both
// (Kliv never converts: a currency is offered only when every product has the owner's own price
// in it). The shopper starts in dollars through the URL (so neither the runner's locale nor which
// currency the store leads with decides it), fills a cart of three, switches the header picker to
// euros, and the cart holds the same three products at their euro prices, read back after a
// remount; the grid shows each product at its euro price; the checkout page composes the euro cart.
// The deny half: the server refuses to price this cart in a currency the owner set no price in.
//
// What this does NOT prove: that the checkout request carries the currency (the checkout is not
// pressed, for the reason the first scenario gives; CheckoutPage.test.tsx asserts the request
// body), and delivery in euros (this world has no delivery; the backend's BuyerCurrencyCheckoutTest
// and SimulatorBuyerCurrencyOrderTest charge euro delivery).

type CurrencyProduct = { name: string; usd: string; eur: string; usdCents: number; eurCents: number };

const CURRENCY_PRODUCTS: CurrencyProduct[] = [
  { name: "Enamel Mug", usd: "15.00", eur: "14.00", usdCents: 1500, eurCents: 1400 },
  { name: "Linen Towel", usd: "22.00", eur: "20.00", usdCents: 2200, eurCents: 2000 },
  { name: "Brass Bell", usd: "9.00", eur: "8.50", usdCents: 900, eurCents: 850 },
];

function catalogPriceIds(catalog: CatalogResponse, currency: string): string[] {
  const ids: string[] = [];
  const items = Array.isArray(catalog?.data) ? catalog.data : [];
  for (let i = 0; i < items.length && i < MAX_ITEMS; i += 1) {
    for (const price of items[i]?.prices ?? []) {
      if (price.currency === currency && typeof price.id === "string") ids.push(price.id);
    }
  }
  return ids;
}

scenario(
  "a buyer switches the cart to euros and reaches checkout in euros",
  {
    setup: {
      store: {
        currency: "USD",
        products: CURRENCY_PRODUCTS.map((product, index) => ({
          key: `two-currency-${index}`,
          name: product.name,
          prices: [
            { key: `two-currency-${index}-usd`, amount: product.usd },
            { key: `two-currency-${index}-eur`, amount: product.eur, currency: "EUR" },
          ],
        })),
        collections: [
          { name: "Home", products: CURRENCY_PRODUCTS.map((_, index) => `two-currency-${index}`) },
        ],
      },
    },
  },
  async ({ kliv }) => {
    const shopper = await kliv.actor("anonymous");
    const page = shopper.page;
    const dollars = CURRENCY_PRODUCTS.reduce((sum, product) => sum + product.usdCents, 0);
    const euros = CURRENCY_PRODUCTS.reduce((sum, product) => sum + product.eurCents, 0);

    await step("the store offers both currencies", async () => {
      const config = await shopper.request("/api/v2/commerce/config");
      const offered = config.json<{ currencies?: { offered?: string[] } }>()?.currencies?.offered ?? [];
      if (!offered.includes("usd") || !offered.includes("eur")) {
        throw new Error(`the config offers ${JSON.stringify(offered)}; every product is priced in usd and eur`);
      }
    });

    await step("a link in dollars shows the grid in dollars, with the picker in the header", async () => {
      await page.goto("/store/browse?currency=usd");
      await expect(page.getByRole("button", { name: /^Currency/ })).toContainText("USD");
      for (const product of CURRENCY_PRODUCTS) {
        await expect(page.getByTestId("product-card").filter({ hasText: product.name }))
          .toContainText(money(product.usdCents, "usd"));
      }
    });

    for (const product of CURRENCY_PRODUCTS) {
      await step(`open ${product.name}`, async () => {
        await page.goto("/store/browse");
        await page.getByRole("link", { name: product.name, exact: true }).click();
        await expect(page.getByRole("heading", { name: product.name, exact: true })).toBeVisible();
      });
      await step(`add ${product.name} to the cart`, async () => {
        await page.getByRole("button", { name: "Add to cart" }).click();
      });
    }

    await step("the cart holds the three in dollars", async () => {
      await page.goto("/cart");
      await expect(page.getByRole("button", { name: /^Currency/ })).toContainText("USD");
      for (const product of CURRENCY_PRODUCTS) {
        await expect(page.getByTestId("cart-line").filter({ hasText: product.name }))
          .toContainText(money(product.usdCents, "usd"));
      }
      await expect(page.getByLabel("Totals")).toContainText(money(dollars, "usd"));
    });

    await step("switch the picker to euros", async () => {
      await page.getByRole("button", { name: /^Currency/ }).click();
      await page.getByRole("menuitem", { name: /EUR/ }).click();
    });

    await step("the cart says so and shows the owner's euro prices", async () => {
      await expect(page.getByText("Prices changed to EUR.")).toBeVisible();
      for (const product of CURRENCY_PRODUCTS) {
        await expect(page.getByTestId("cart-line").filter({ hasText: product.name }))
          .toContainText(money(product.eurCents, "eur"));
      }
      await expect(page.getByLabel("Totals")).toContainText(money(euros, "eur"));
    });

    await step("the euro cart persisted: read back after a remount", async () => {
      await page.goto("/store/browse");
      await page.goto("/cart");
      await expect(page.getByLabel("Totals")).toContainText(money(euros, "eur"));
      await expect(page.getByLabel("Totals")).not.toContainText(money(dollars, "usd"));
    });

    await step("the grid now shows each product at its euro price", async () => {
      await page.goto("/store/browse");
      for (const product of CURRENCY_PRODUCTS) {
        await expect(page.getByTestId("product-card").filter({ hasText: product.name }))
          .toContainText(money(product.eurCents, "eur"));
      }
      await page.goto("/cart");
    });

    await step("the checkout page shows the euro cart", async () => {
      await page.getByRole("button", { name: "Proceed to checkout" }).click();
      await expect(page.getByRole("heading", { name: "Checkout", exact: true })).toBeVisible();
      await expect(page.getByLabel("Totals")).toContainText(money(euros, "eur"));
      await expect(page.getByRole("button", { name: "Continue to payment" })).toBeVisible();
    });

    await step("the server prices the cart in euros and refuses a currency the owner set no price in", async () => {
      const eurCatalog = await shopper.request(`/api/v2/commerce/catalog?type=one_time&limit=${MAX_ITEMS}&currency=eur`);
      const eurIds = catalogPriceIds(eurCatalog.json<CatalogResponse>(), "eur");
      if (eurIds.length !== CURRENCY_PRODUCTS.length) {
        throw new Error(`the euro catalog lists ${eurIds.length} prices; the store declares ${CURRENCY_PRODUCTS.length}`);
      }
      const lineItems = eurIds.map((price_id) => ({ price_id, quantity: 1 }));
      const inEuros = await shopper.request("/api/v2/commerce/delivery/quote", {
        method: "POST",
        body: { line_items: lineItems, currency: "eur" },
      });
      if (!inEuros.ok) throw new Error(`a euro cart's quote in eur was refused with ${inEuros.status}`);
      const quoted = inEuros.json<{ outcome?: string; delivered_subtotal?: number }>();
      // Nothing in this world ships, so the store charges no delivery in euros or anything else.
      if (quoted?.outcome !== "none") {
        throw new Error(`the euro quote's outcome is ${JSON.stringify(quoted?.outcome)}; nothing here ships`);
      }
      const inPounds = await shopper.request("/api/v2/commerce/delivery/quote", {
        method: "POST",
        body: { line_items: lineItems, currency: "gbp" },
      });
      if (inPounds.status !== 422) {
        throw new Error(`a quote in gbp, which no product is priced in, answered ${inPounds.status}; expected 422`);
      }
      const refusal = inPounds.json<{ validation_errors?: Array<{ code?: string }> }>();
      const codes = (refusal?.validation_errors ?? []).map((entry) => entry.code);
      if (!codes.includes("currency_not_priced")) {
        throw new Error(`the gbp refusal names ${JSON.stringify(codes)}; expected currency_not_priced`);
      }
    });
  },
);
