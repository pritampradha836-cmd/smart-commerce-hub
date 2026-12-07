import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import auth from "@/lib/shared/kliv-auth.js";

import Activate from "./Activate";

vi.mock("@/lib/shared/kliv-auth.js", () => ({
  default: { user: null, getUser: vi.fn(), getActivationInfo: vi.fn(), activate: vi.fn() },
}));

function renderActivate() {
  return render(
    <MemoryRouter initialEntries={["/auth/activate?token=act_link_token"]}>
      <Routes>
        <Route path="/auth/activate" element={<Activate />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Activate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("names the new address when the link confirms an email change", async () => {
    vi.mocked(auth.getActivationInfo).mockResolvedValue({
      email: "ada@old.example.test", newEmail: "ada@new.example.test", firstName: "Ada", lastName: null,
      requiresPassword: false, isEmailChange: true,
    } as never);
    renderActivate();

    expect(await screen.findByRole("heading", { name: "Confirm your new email" })).toBeInTheDocument();
    expect(screen.getByText("Confirm the change to ada@new.example.test.")).toBeInTheDocument();
    expect(screen.queryByText(/ada@old\.example\.test/)).not.toBeInTheDocument();
    expect(auth.getActivationInfo).toHaveBeenCalledWith("act_link_token");
  });

  it("names the account's address when the link activates the account", async () => {
    vi.mocked(auth.getActivationInfo).mockResolvedValue({
      email: "ada@example.test", newEmail: null, firstName: "Ada", lastName: null, requiresPassword: true, isEmailChange: false,
    } as never);
    renderActivate();

    expect(await screen.findByRole("heading", { name: "Activate your account" })).toBeInTheDocument();
    expect(screen.getByText("Welcome, Ada! Activate your account for ada@example.test.")).toBeInTheDocument();
  });
});
