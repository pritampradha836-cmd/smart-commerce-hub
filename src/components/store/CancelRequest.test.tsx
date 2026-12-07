import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import CancelRequest, { type BuyerRequest } from "./CancelRequest";

const request: BuyerRequest = { uuid: "request1", status: "requested", reason: "changed_mind", kind: "cancel", created: 1, buyer_note: "<img src=x>", owner_note: null, decided_on: null, completed_on: null, lines: [] };

describe("buyer cancel request", () => {
  it("shows the latest closed request when the history has no open request", () => {
    render(<CancelRequest eligible requests={[
      { ...request, status: "declined", owner_note: "Earlier decision" },
      { ...request, uuid: "request2", status: "completed", buyer_note: null, created: 2 },
    ]} create={vi.fn()} withdraw={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Order canceled");
    expect(screen.queryByText("Earlier decision")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("prefers an open request over the latest closed request", () => {
    render(<CancelRequest eligible requests={[
      request,
      { ...request, uuid: "request2", status: "declined", created: 2 },
    ]} create={vi.fn()} withdraw={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Waiting for the store's decision");
    expect(screen.getByRole("button", { name: "Withdraw request" })).toBeEnabled();
  });

  it("renders a pending request with null notes and decision timestamps", () => {
    render(<CancelRequest eligible requests={[{ ...request, buyer_note: null }]} create={vi.fn()} withdraw={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Waiting for the store's decision");
    expect(screen.getByRole("status").querySelectorAll("p")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Withdraw request" })).toBeEnabled();
    expect(screen.queryByText("Order canceled")).toBeNull();
  });

  it("asks for approval with the selected reason and note, then can withdraw", async () => {
    const create = vi.fn().mockResolvedValue(request);
    const withdraw = vi.fn().mockResolvedValue({ ...request, status: "withdrawn" });
    render(<CancelRequest eligible requests={[]} create={create} withdraw={withdraw} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel order" }));
    expect(screen.getByText(/owner must approve/)).toBeVisible();
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "other" } });
    fireEvent.change(screen.getByLabelText("Note to the store (optional)"), { target: { value: " Please cancel " } });
    fireEvent.click(screen.getByRole("button", { name: "Ask to cancel" }));
    await screen.findByText("Waiting for the store's decision");
    expect(create).toHaveBeenCalledExactlyOnceWith({ kind: "cancel", reason: "other", note: "Please cancel" });
    expect(document.querySelector("img")).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Withdraw request" }));
    await screen.findByText("Request withdrawn");
    expect(withdraw).toHaveBeenCalledExactlyOnceWith("request1");
  });

  it("keeps provider-pending and completed outcomes visible without another ask or withdrawal", () => {
    const props = { eligible: true, create: vi.fn(), withdraw: vi.fn() };
    const view = render(<CancelRequest {...props} requests={[{ ...request, status: "approved" }]} />);
    expect(screen.getByText(/shipping service to confirm/)).toBeVisible();
    expect(screen.queryByRole("button")).toBeNull();
    view.rerender(<CancelRequest {...props} requests={[{ ...request, status: "completed" }]} />);
    expect(screen.getByText("Order canceled")).toBeVisible();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows a shipment decline literally and offers no cancellation after shipping", () => {
    render(<CancelRequest eligible={false} requests={[{ ...request, status: "declined", owner_note: "Already shipped <script>" }]} create={vi.fn()} withdraw={vi.fn()} />);
    expect(screen.getByText("Already shipped <script>")).toBeVisible();
    expect(document.querySelector("script")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("preserves the form and reports a failed submit", async () => {
    const create = vi.fn().mockRejectedValue(new Error("Already shipped"));
    render(<CancelRequest eligible requests={[]} create={create} withdraw={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel order" }));
    fireEvent.click(screen.getByRole("button", { name: "Ask to cancel" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Already shipped"));
    expect(screen.getByRole("button", { name: "Ask to cancel" })).toBeEnabled();
  });
});
