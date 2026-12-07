import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import knowledge from "@/lib/shared/kliv-knowledge.js";

import PolicyPage from "./PolicyPage";

vi.mock("@/lib/shared/kliv-knowledge.js", () => {
  const stub = { list: vi.fn(), get: vi.fn(), getByKey: vi.fn(), search: vi.fn() };
  return { default: stub, knowledge: stub };
});

const getByKey = vi.mocked(knowledge.getByKey);

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PolicyPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("PolicyPage", () => {
  it("heads the page from the route, not from the article's own title", async () => {
    getByKey.mockResolvedValue({
      uuid: "kb1",
      key: "storefront_onetime.returns_policy",
      topic: "Policies",
      title: "Changed your mind?",
      content: "Send it back within a fortnight.",
      updatedOn: 0,
      createdOn: 0,
    });

    renderAt("/returns");

    // The page is Returns however the merchant retitled their article; the article's own title
    // is shown as the article's title. Collapsing the two would make the footer read differently
    // on every store.
    expect(
      screen.getByRole("heading", { name: "Returns", exact: true }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "Changed your mind?", exact: true }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Send it back within a fortnight."),
    ).toBeInTheDocument();
  });

  it("asks for the article whose key its own route names", async () => {
    getByKey.mockResolvedValue(null);
    renderAt("/privacy");
    await screen.findByText(/no privacy information yet/i);
    expect(getByKey).toHaveBeenCalledWith("storefront_onetime.privacy");
  });

  // Not an error, and not a fabricated policy. The footer does not link here until the article
  // exists, so the usual reader of this state is the merchant checking their own store.
  it("says a policy is unwritten instead of inventing one", async () => {
    getByKey.mockResolvedValue(null);
    renderAt("/shipping");

    expect(
      await screen.findByText(/no shipping information yet/i),
    ).toBeInTheDocument();
    expect(screen.getByText("shipping_policy")).toBeInTheDocument();
  });

  it("reports a failed read as a failure the reader can retry", async () => {
    getByKey.mockRejectedValue(new Error("offline"));
    renderAt("/terms");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /could not load this page/i,
    );
  });

  it("renders a not-found state for a path it does not serve, and reads nothing", () => {
    renderAt("/nowhere");
    expect(
      screen.getByRole("heading", { name: "Not found", exact: true }),
    ).toBeInTheDocument();
    expect(getByKey).not.toHaveBeenCalled();
  });
});
