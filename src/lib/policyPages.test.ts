import { beforeEach, describe, expect, it, vi } from "vitest";

import knowledge from "@/lib/shared/kliv-knowledge.js";

import {
  ARTICLE_NAMESPACE,
  POLICY_PAGES,
  articleKeys,
  loadPolicyArticle,
  policyLinks,
  policyPageFor,
  resetPolicyLinks,
} from "./policyPages";

vi.mock("@/lib/shared/kliv-knowledge.js", () => {
  const stub = { list: vi.fn(), get: vi.fn(), getByKey: vi.fn(), search: vi.fn() };
  return { default: stub, knowledge: stub };
});

const list = vi.mocked(knowledge.list);
const getByKey = vi.mocked(knowledge.getByKey);

function article(key: string) {
  return {
    uuid: "kb0000000000000000000000000000000",
    key,
    topic: "Policies",
    title: "Shipping information",
    content: "We post on weekdays.",
    updatedOn: 0,
    createdOn: 0,
  };
}

function summary(key: string) {
  return { uuid: `kb${key}`, key, topic: null, title: key, snippet: "", updatedOn: 0 };
}

const shipping = POLICY_PAGES[0];

beforeEach(() => {
  vi.clearAllMocks();
  resetPolicyLinks();
});

describe("policyPageFor", () => {
  it("resolves each declared route and nothing else", () => {
    expect(POLICY_PAGES.map((page) => page.path)).toEqual([
      "/shipping",
      "/returns",
      "/terms",
      "/privacy",
    ]);
    for (const page of POLICY_PAGES) {
      expect(policyPageFor(page.path)).toBe(page);
    }
    expect(policyPageFor("/store")).toBeNull();
    expect(policyPageFor("/shipping/")).toBeNull();
  });
});

describe("articleKeys", () => {
  // Stores installed before BI-5458 hold seeds namespaced by the installer; the bare key is what a
  // merchant writes by hand. Both must resolve.
  it("tries the installer's namespaced key before the bare one", () => {
    expect(articleKeys(shipping)).toEqual([
      `${ARTICLE_NAMESPACE}.shipping_policy`,
      "shipping_policy",
    ]);
  });
});

describe("loadPolicyArticle", () => {
  it("renders the seeded article and asks only once for it", async () => {
    getByKey.mockResolvedValue(article(`${ARTICLE_NAMESPACE}.shipping_policy`));

    await expect(loadPolicyArticle(shipping)).resolves.toEqual({
      status: "ready",
      article: article(`${ARTICLE_NAMESPACE}.shipping_policy`),
    });
    expect(getByKey).toHaveBeenCalledTimes(1);
    expect(getByKey).toHaveBeenCalledWith(`${ARTICLE_NAMESPACE}.shipping_policy`);
  });

  it("falls back to an article the merchant wrote under the bare key", async () => {
    getByKey.mockImplementation(async (key: string) =>
      key === "shipping_policy" ? article("shipping_policy") : null,
    );

    const state = await loadPolicyArticle(shipping);
    expect(state.status).toBe("ready");
    expect(getByKey).toHaveBeenCalledTimes(2);
  });

  // An article that exists but carries no public access policy is invisible to this path, and is
  // indistinguishable from one that was never written. Both are "unwritten", not an error.
  it("reports an unresolvable key as unwritten rather than as a failure", async () => {
    getByKey.mockResolvedValue(null);
    await expect(loadPolicyArticle(shipping)).resolves.toEqual({ status: "unwritten" });
  });

  it("reports a thrown read as failed", async () => {
    getByKey.mockRejectedValue(new Error("offline"));
    await expect(loadPolicyArticle(shipping)).resolves.toEqual({ status: "failed" });
  });
});

describe("policyLinks", () => {
  it("offers only the pages whose article exists, in footer order", async () => {
    list.mockResolvedValue({
      data: [
        summary("privacy"),
        summary(`${ARTICLE_NAMESPACE}.shipping_policy`),
        summary("some_other_article"),
      ],
      count: 3,
    });

    await expect(policyLinks()).resolves.toEqual([POLICY_PAGES[0], POLICY_PAGES[3]]);
  });

  it("offers nothing when the store has written nothing", async () => {
    list.mockResolvedValue({ data: [], count: 0 });
    await expect(policyLinks()).resolves.toEqual([]);
  });

  // A footer is not worth an error state. A store whose knowledgebase is briefly unreachable
  // should read as a store with no policies, not as a broken page.
  it("offers nothing, rather than throwing, when the read fails", async () => {
    list.mockRejectedValue(new Error("offline"));
    await expect(policyLinks()).resolves.toEqual([]);
  });

  it("reads once and shares the answer with every route's footer", async () => {
    list.mockResolvedValue({ data: [summary("terms")], count: 1 });

    await Promise.all([policyLinks(), policyLinks(), policyLinks()]);
    expect(list).toHaveBeenCalledTimes(1);
  });
});
