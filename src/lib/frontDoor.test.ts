import { beforeEach, describe, expect, it } from "vitest";

import {
  clearFrontDoors,
  frontDoorTarget,
  frontDoorTargets,
  registerFrontDoor,
} from "./frontDoor";

describe("frontDoor registry", () => {
  beforeEach(() => {
    clearFrontDoors();
  });

  it("claims nothing when no spine has registered", () => {
    expect(frontDoorTarget()).toBeNull();
    expect(frontDoorTargets()).toEqual([]);
  });

  it("forwards to the only registered target", () => {
    registerFrontDoor({ key: "storefront", to: "/store", order: 10 });
    expect(frontDoorTarget()).toBe("/store");
  });

  it("gives the shop the front page when both commerce spines register", () => {
    registerFrontDoor({ key: "subscription", to: "/pricing", order: 20 });
    registerFrontDoor({ key: "storefront", to: "/store", order: 10 });

    // The whole point of the registry: the answer does not depend on which spine's module
    // happened to evaluate first, which is what decided it when each shipped its own mount.
    expect(frontDoorTarget()).toBe("/store");
    expect(frontDoorTargets().map((entry) => entry.key)).toEqual([
      "storefront",
      "subscription",
    ]);
  });

  it("breaks an order tie on key so the answer is still deterministic", () => {
    registerFrontDoor({ key: "zeta", to: "/zeta" });
    registerFrontDoor({ key: "alpha", to: "/alpha" });
    expect(frontDoorTarget()).toBe("/alpha");
  });

  it("replaces a target registered twice under one key", () => {
    registerFrontDoor({ key: "storefront", to: "/store", order: 10 });
    registerFrontDoor({ key: "storefront", to: "/shop", order: 10 });
    expect(frontDoorTargets()).toHaveLength(1);
    expect(frontDoorTarget()).toBe("/shop");
  });

  it("ignores a target of '/', which would redirect the front door to itself forever", () => {
    registerFrontDoor({ key: "loop", to: "/", order: 1 });
    expect(frontDoorTarget()).toBeNull();

    registerFrontDoor({ key: "storefront", to: "/store", order: 10 });
    expect(frontDoorTarget()).toBe("/store");
  });

  it("refuses a target that is not an in-app path", () => {
    expect(() =>
      registerFrontDoor({ key: "offsite", to: "https://example.com" }),
    ).toThrow(/in-app path/);
    expect(frontDoorTarget()).toBeNull();
  });

  it("refuses a target with no key", () => {
    expect(() => registerFrontDoor({ key: "", to: "/store" })).toThrow(
      /stable key/,
    );
  });
});
