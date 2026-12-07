import { beforeEach, describe, expect, it } from "vitest";

import { clearSignInOptions, registerSignInOption, signInOptions } from "./signInOptions";

describe("signInOptions", () => {
  beforeEach(() => {
    clearSignInOptions();
  });

  it("starts empty so an app with no contributing spine shows no extra sign-in links", () => {
    expect(signInOptions()).toEqual([]);
  });

  it("returns options in order, breaking ties on key", () => {
    registerSignInOption({ key: "magic", label: "Email me a link", to: "/login/link" });
    registerSignInOption({ key: "badge", label: "Use a badge", to: "/login/badge" });
    registerSignInOption({ key: "company", label: "Sign in with your company", to: "/login/company", order: 10 });

    expect(signInOptions().map((option) => option.key)).toEqual(["company", "badge", "magic"]);
  });

  it("replaces an option registered twice under one key rather than duplicating it", () => {
    registerSignInOption({ key: "company", label: "First", to: "/login/company" });
    registerSignInOption({ key: "company", label: "Second", to: "/login/company" });

    expect(signInOptions()).toHaveLength(1);
    expect(signInOptions()[0].label).toBe("Second");
  });

  it("refuses an option with no key or no label", () => {
    expect(() => registerSignInOption({ key: "", label: "x", to: "/login/x" })).toThrow(/stable key/);
    expect(() => registerSignInOption({ key: "x", label: " ", to: "/login/x" })).toThrow(/label/);
  });

  it("refuses an external or protocol-relative destination, because the sign-in page links in-app only", () => {
    expect(() => registerSignInOption({ key: "x", label: "x", to: "https://example.com" })).toThrow(/in-app path/);
    expect(() => registerSignInOption({ key: "x", label: "x", to: "//example.com" })).toThrow(/in-app path/);
  });
});
