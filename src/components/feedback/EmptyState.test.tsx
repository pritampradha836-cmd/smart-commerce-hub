import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Package } from "lucide-react";

import EmptyState from "./EmptyState";
import ErrorState from "./ErrorState";
import LoadingState from "./LoadingState";

describe("EmptyState", () => {
  it("states what is empty and offers the way out", () => {
    render(
      <EmptyState
        action={<a href="/store">Return to store</a>}
        description="Nothing in it yet."
        title="Your cart is empty"
      />,
    );

    expect(screen.getByText("Your cart is empty")).toBeVisible();
    expect(screen.getByText("Nothing in it yet.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Return to store" })).toBeVisible();
  });

  it("renders without a description or an action", () => {
    render(<EmptyState title="No orders yet" />);
    expect(screen.getByText("No orders yet")).toBeVisible();
  });

  it("uses a quiet icon well without wireframe borders", () => {
    const { container } = render(
      <EmptyState icon={Package} title="No orders yet" />,
    );
    expect(container.firstElementChild).not.toHaveClass("border-dashed");
    expect(
      container.querySelector(".size-10.bg-secondary"),
    ).toBeInTheDocument();
  });
});

describe("ErrorState", () => {
  it("announces itself to a screen reader", () => {
    render(<ErrorState message="We could not load your orders." />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We could not load your orders.",
    );
  });

  it("carries a retry when the caller supplies one", () => {
    render(
      <ErrorState
        action={<button type="button">Try again</button>}
        message="Failed."
      />,
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  // The defect this guards: `variant="destructive"` paints the message in `text-destructive`,
  // which is a BACKGROUND color in the shipped theme and measures 2.00:1 on the dark page.
  // Fourteen files render page-level errors through this component, so a silent revert to the
  // variant would make every one of them unreadable again.
  it("does not color the message with the destructive background token", () => {
    render(<ErrorState message="We could not load your orders." />);
    const alert = screen.getByRole("alert");
    expect(alert.className).not.toMatch(/(?:^|\s)text-destructive(?:\s|$)/);
    expect(alert.className).toContain("text-foreground");
  });
});

describe("LoadingState", () => {
  it("announces what is loading, not merely that something is", () => {
    render(<LoadingState label="Loading your orders" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading your orders");
  });
});
