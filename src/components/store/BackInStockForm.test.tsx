import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { commerce } from "@/lib/shared/kliv-commerce.js";

import BackInStockForm from "./BackInStockForm";

vi.mock("@/lib/shared/kliv-commerce.js", () => ({
  commerce: { stockAlerts: { create: vi.fn() } },
}));

const create = vi.mocked(commerce.stockAlerts.create);

function fillAndSubmit(email: string) {
  fireEvent.change(screen.getByLabelText(/Sold out for now/), { target: { value: email } });
  fireEvent.click(screen.getByRole("button", { name: "Tell me when it's back" }));
}

describe("BackInStockForm", () => {
  beforeEach(() => create.mockReset());

  it("signs the trimmed address up for the sold-out product and confirms it", async () => {
    create.mockResolvedValue({ email: "ann@example.com" } as Awaited<ReturnType<typeof create>>);
    render(<BackInStockForm productId="prod_mug_blue" />);

    fillAndSubmit("  ann@example.com ");

    expect(await screen.findByRole("status")).toHaveTextContent("We'll email ann@example.com once");
    expect(create).toHaveBeenCalledWith({ product_id: "prod_mug_blue", email: "ann@example.com" });
  });

  it("keeps the form and shows the server's reason when the signup is refused", async () => {
    create.mockRejectedValue({
      message: "Invalid request.",
      validation_errors: [{ field: "email", message: "Please enter a valid email address." }],
    });
    render(<BackInStockForm productId="prod_mug_blue" />);

    // An address the browser's own email check accepts, so the submit reaches the server.
    fillAndSubmit("ann@example");

    expect(await screen.findByRole("alert")).toHaveTextContent("Please enter a valid email address.");
    expect(screen.queryByRole("status")).toBeNull();
    await waitFor(() => expect(screen.getByRole("button", { name: "Tell me when it's back" })).toBeEnabled());
  });

  it("sends nothing for an empty address", () => {
    render(<BackInStockForm productId="prod_mug_blue" />);
    expect(screen.getByRole("button", { name: "Tell me when it's back" })).toBeDisabled();
    expect(create).not.toHaveBeenCalled();
  });
});
