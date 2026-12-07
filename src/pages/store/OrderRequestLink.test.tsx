import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { commerce, type LinkedOrder } from "@/lib/shared/kliv-commerce.js";
import OrderRequestLink from "./OrderRequestLink";

vi.mock("@/lib/shared/kliv-commerce.js", () => ({ commerce: { orders: { fromLink: vi.fn(), requests: { createFromLink: vi.fn(), withdrawFromLink: vi.fn() } } } }));
const order: LinkedOrder = { order_reference_display: "DT-1042", fulfillment_status: "unfulfilled", can_request_cancel: true, delivered_on: null, return_until: null, requests: [],
  line_items: [{ quantity: 2, description: "Tea", line_ref: null, returnable: 0 }] };
function page(path = "/order-request?token=proof") {
  return render(<MemoryRouter initialEntries={[path]}><OrderRequestLink /></MemoryRouter>);
}
describe("ask-only order link page", () => {
  beforeEach(() => vi.clearAllMocks());
  it("shows the order number and items and asks using the token", async () => {
    // Extra fields must never be rendered even if a future server accidentally includes them.
    vi.mocked(commerce.orders.fromLink).mockResolvedValue({ ...order, shipping_address: { line1: "Secret Street" }, amount_total: 12345 } as LinkedOrder);
    vi.mocked(commerce.orders.requests.createFromLink).mockResolvedValue({ uuid: "r1", kind: "cancel", status: "requested", reason: "changed_mind", created: 1, buyer_note: null, owner_note: null, decided_on: null, completed_on: null });
    page();
    expect(await screen.findByRole("heading", { name: "Order DT-1042" })).toBeVisible();
    expect(screen.getByText("2 × Tea")).toBeVisible();
    expect(screen.queryByText(/Secret Street|12345/)).toBeNull();
    expect(document.querySelector('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
    fireEvent.click(screen.getByRole("button", { name: "Cancel order" }));
    fireEvent.click(screen.getByRole("button", { name: "Ask to cancel" }));
    await screen.findByText("Waiting for the store's decision");
    expect(commerce.orders.requests.createFromLink).toHaveBeenCalledWith("proof", { kind: "cancel", reason: "changed_mind", note: undefined });
  });
  it("offers withdrawal for a pending request even when the order can no longer accept an ask", async () => {
    const request = { uuid: "r1", kind: "cancel", status: "requested", reason: "other", created: 1, buyer_note: null, owner_note: null, decided_on: null, completed_on: null };
    vi.mocked(commerce.orders.fromLink).mockResolvedValue({ ...order, can_request_cancel: false, open_request: request });
    vi.mocked(commerce.orders.requests.withdrawFromLink).mockResolvedValue({ ...request, status: "withdrawn" });
    page();
    fireEvent.click(await screen.findByRole("button", { name: "Withdraw request" }));
    await screen.findByText("Request withdrawn");
    expect(commerce.orders.requests.withdrawFromLink).toHaveBeenCalledExactlyOnceWith("proof", "r1");
    expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull();
  });
  it("renders an unavailable state without leaking a server error", async () => {
    vi.mocked(commerce.orders.fromLink).mockRejectedValue(new Error("private server data"));
    page();
    await screen.findByRole("heading", { name: "Order link unavailable" });
    expect(screen.queryByText(/private server data/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull();
  });
  it("never calls commerce without a token", async () => {
    page("/order-request");
    await screen.findByRole("heading", { name: "Order link unavailable" });
    expect(commerce.orders.fromLink).not.toHaveBeenCalled();
  });
});
