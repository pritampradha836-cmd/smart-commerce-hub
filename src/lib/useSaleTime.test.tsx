import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { hasSale } from "./salePrice";
import { useSaleTime } from "./useSaleTime";

function PriceState({ end }: { end: number | null }) {
  const price = { unit_amount: 2400, sale_amount: 1800, sale_ends_at: end };
  const now = useSaleTime([price]);
  return <p>{hasSale(price, now) ? "On sale" : "Regular price"}</p>;
}

describe("sale expiration while the page stays open", () => {
  it("updates at the boundary without navigating or interacting", async () => {
    // Real timers also work in the browser test host, whose fake timers do not replace Date.
    const end = Math.ceil(new Date().getTime() / 1000) + 1;
    render(<PriceState end={end} />);
    expect(screen.getByText("On sale")).toBeVisible();
    await waitFor(() => expect(screen.getByText("Regular price")).toBeVisible(), { timeout: 3000 });
  });

  it("keeps an open-ended sale and unmounts cleanly", () => {
    const { unmount } = render(<PriceState end={null} />);
    expect(screen.getByText("On sale")).toBeVisible();
    unmount();
  });
});
