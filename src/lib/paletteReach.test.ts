import { afterEach, describe, expect, it } from "vitest";

import { CASCADE_LAYER_ORDER } from "@/lib/cascadeLayers";

import {
  applyPaletteReach,
  buildReachCss,
  harvestTokenRules,
  REACH_STYLE_ELEMENT_ID,
  splitSelectorList,
  THEMED_TOKENS,
  tokenOf,
  unreachableTokens,
  utilityClassOf,
  type TokenRule,
} from "./paletteReach";

/**
 * The two shapes, as an app's compiled stylesheet actually spells them.
 *
 * Shape A maps each token through a variable, so a runtime write lands. Shape B baked the
 * literal in at build time, so nothing written at runtime can reach it. Both are real output:
 * the escapes, the `@layer utilities` wrapper and the `@media (hover: hover)` around the hover
 * variant are Tailwind v4's, not invented for the test.
 */
const SHAPE_B = `
@layer utilities {
  .bg-primary { background-color: #0f172a; }
  .bg-card { background-color: #fff; }
  .bg-card\\/80 { background-color: oklab(1 0 0 / 0.8); }
  .text-muted-foreground { color: #64748b; }
  .border-border { border-color: #e2e8f0; }
  .ring-ring { --tw-ring-color: #020817; }
  .border-sidebar-border { border-color: #e5e7eb; }
  .bg-destructive { background-color: #ef4444; }
  .data-\\[state\\=open\\]\\:bg-secondary[data-state="open"] { background-color: #f1f5f9; }
  @media (hover: hover) {
    .hover\\:bg-primary\\/90:hover { background-color: oklab(0.2 0 0 / 0.9); }
  }
}`;

const SHAPE_A = `
@layer utilities {
  .bg-primary { background-color: var(--primary); }
  .bg-card { background-color: var(--card); }
  .bg-card\\/80 { background-color: color-mix(in oklab, var(--card) 80%, transparent); }
  .text-muted-foreground { color: var(--muted-foreground); }
  .border-border { border-color: var(--border); }
  .ring-ring { --tw-ring-color: var(--ring); }
  @media (hover: hover) {
    .hover\\:bg-primary\\/90:hover { background-color: color-mix(in oklab, var(--primary) 90%, transparent); }
  }
}`;

function sheetOf(css: string): CSSStyleSheet {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  return sheet;
}

/** A document whose only stylesheet is the one under test. */
function documentOf(sheet: CSSStyleSheet): Document {
  return { styleSheets: [sheet] } as unknown as Document;
}

/** Adopts a sheet so the probe elements in `unreachableTokens` actually match its rules. */
function adopt(sheet: CSSStyleSheet): void {
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}

afterEach(() => {
  document.adoptedStyleSheets = [];
  document.getElementById(REACH_STYLE_ELEMENT_ID)?.remove();
});

describe("splitSelectorList", () => {
  it("splits on top-level commas only", () => {
    expect(splitSelectorList(".a, .b")).toEqual([".a", ".b"]);
  });

  it("keeps a comma inside an attribute selector, a function or a string", () => {
    expect(splitSelectorList('.a[data-x="1,2"], .b')).toEqual(['.a[data-x="1,2"]', ".b"]);
    expect(splitSelectorList(".a:is(.b, .c), .d")).toEqual([".a:is(.b, .c)", ".d"]);
  });

  it("keeps an escaped comma with the class it belongs to", () => {
    expect(splitSelectorList(".w-\\[1\\,2\\], .b")).toEqual([".w-\\[1\\,2\\]", ".b"]);
  });
});

describe("utilityClassOf", () => {
  it("stops at the first unescaped pseudo-class, not the escaped one", () => {
    // `.hover\:bg-primary:hover` has two colons and only the escaped one is part of the class.
    // Splitting on ":" would yield "hover" and lose the utility entirely.
    expect(utilityClassOf(".hover\\:bg-primary:hover")).toEqual({
      name: "hover:bg-primary",
      bare: false,
    });
  });

  it("reads an arbitrary-variant class through its escapes", () => {
    expect(
      utilityClassOf('.data-\\[state\\=open\\]\\:bg-accent[data-state="open"]'),
    ).toEqual({ name: "data-[state=open]:bg-accent", bare: false });
    expect(utilityClassOf(".\\[\\&\\>svg\\]\\:text-foreground > svg")).toEqual({
      name: "[&>svg]:text-foreground",
      bare: false,
    });
  });

  it("marks a bare utility, which is the one shape a probe element can wear", () => {
    expect(utilityClassOf(".bg-primary")).toEqual({ name: "bg-primary", bare: true });
    expect(utilityClassOf(".bg-card\\/80")).toEqual({ name: "bg-card/80", bare: true });
  });

  it("ignores a selector that does not start with a class", () => {
    expect(utilityClassOf(":root")).toBeNull();
    expect(utilityClassOf("html.dark")).toBeNull();
  });
});

describe("tokenOf", () => {
  it("reads the token and the opacity modifier off a utility", () => {
    expect(tokenOf("bg-primary")).toEqual({
      utility: "bg-primary",
      token: "primary",
      alpha: null,
    });
    expect(tokenOf("bg-card/80")).toEqual({
      utility: "bg-card/80",
      token: "card",
      alpha: 80,
    });
  });

  it("takes the longest token, so a -foreground pair is never read as its base", () => {
    expect(tokenOf("text-accent-foreground")?.token).toBe("accent-foreground");
    expect(tokenOf("text-muted-foreground")?.token).toBe("muted-foreground");
  });

  it("looks past every variant to the utility itself", () => {
    expect(tokenOf("data-[state=open]:hover:bg-accent")?.token).toBe("accent");
    expect(tokenOf("[&>svg]:text-foreground")?.token).toBe("foreground");
  });

  it("refuses a family that carries its own colors", () => {
    // These are the two traps a naive suffix match falls into. `border-sidebar-border` ends in
    // "-border" and `text-destructive-foreground` ends in "-foreground", and neither has a
    // palette variable behind it — an override would aim at a variable with no value, which
    // paints nothing at all.
    expect(tokenOf("border-sidebar-border")).toBeNull();
    expect(tokenOf("bg-sidebar-accent")).toBeNull();
    expect(tokenOf("text-destructive-foreground")).toBeNull();
    expect(tokenOf("bg-destructive")).toBeNull();
  });

  it("refuses a utility family that is not a color", () => {
    expect(tokenOf("w-primary")).toBeNull();
    expect(tokenOf("rounded-card")).toBeNull();
  });
});

describe("harvestTokenRules", () => {
  it("reads the app's own compiled rules, variants and conditions included", () => {
    const harvest = harvestTokenRules(documentOf(sheetOf(SHAPE_B)), []);
    const selectors = harvest.map((rule) => rule.selector);

    expect(selectors).toContain(".bg-primary");
    expect(selectors).toContain(".bg-card\\/80");
    expect(selectors).toContain('.data-\\[state\\=open\\]\\:bg-secondary[data-state="open"]');
    // The hover wrapper has to survive: hoisting a hover rule out of it would apply the hover
    // color permanently on a touch device.
    const hover = harvest.find((rule) => rule.selector.startsWith(".hover"));
    expect(hover?.conditions).toEqual(["@media (hover: hover)"]);
    expect(hover?.alpha).toBe(90);
  });

  it("harvests no rule for a family outside the palette", () => {
    const harvest = harvestTokenRules(documentOf(sheetOf(SHAPE_B)), []);

    expect(harvest.map((rule) => rule.selector)).not.toContain(".border-sidebar-border");
    expect(harvest.map((rule) => rule.selector)).not.toContain(".bg-destructive");
  });

  it("marks a rule that already resolves through the token", () => {
    const shapeA = harvestTokenRules(documentOf(sheetOf(SHAPE_A)), []);
    const shapeB = harvestTokenRules(documentOf(sheetOf(SHAPE_B)), []);

    expect(shapeA.every((rule) => rule.readsToken)).toBe(true);
    expect(shapeB.every((rule) => rule.readsToken)).toBe(false);
  });

  it("skips the sheets this component owns", () => {
    const sheet = sheetOf(SHAPE_B);
    const owned = {
      styleSheets: [{ ownerNode: { id: "commerce-theme" }, cssRules: sheet.cssRules }],
    } as unknown as Document;

    // Reading its own output back is how a second pass would conclude the app was reading the
    // variables all along, and delete the override that made it look that way.
    expect(harvestTokenRules(owned, ["commerce-theme"])).toHaveLength(0);
  });
});

describe("unreachableTokens", () => {
  it("reports every token unreachable when the app baked its colors in", () => {
    const sheet = sheetOf(SHAPE_B);
    adopt(sheet);
    const harvest = harvestTokenRules(documentOf(sheet), []);

    const unreachable = unreachableTokens(document, harvest);

    expect([...unreachable].sort()).toEqual(
      ["border", "card", "muted-foreground", "primary", "ring", "secondary"].sort(),
    );
  });

  it("reports nothing unreachable when the app's utilities read the variables", () => {
    const sheet = sheetOf(SHAPE_A);
    adopt(sheet);
    const harvest = harvestTokenRules(documentOf(sheet), []);

    // The measurement, not the text: the probe sets a sentinel on itself and only a utility
    // that resolves `var(--token)` can hand that sentinel back.
    expect(unreachableTokens(document, harvest).size).toBe(0);
  });

  it("leaves no probe behind", () => {
    const sheet = sheetOf(SHAPE_B);
    adopt(sheet);
    unreachableTokens(document, harvestTokenRules(documentOf(sheet), []));

    expect(document.querySelectorAll("[data-commerce-palette-probe]")).toHaveLength(0);
  });
});

describe("buildReachCss", () => {
  function shapeBCss(): string {
    const sheet = sheetOf(SHAPE_B);
    adopt(sheet);
    const harvest = harvestTokenRules(documentOf(sheet), []);
    return buildReachCss(harvest, unreachableTokens(document, harvest));
  }

  it("writes nothing at all when nothing is unreachable", () => {
    const sheet = sheetOf(SHAPE_A);
    adopt(sheet);
    const harvest = harvestTokenRules(documentOf(sheet), []);

    expect(buildReachCss(harvest, unreachableTokens(document, harvest))).toBe("");
  });

  it("points each utility at its own token and nothing else", () => {
    const css = shapeBCss();

    expect(css).toContain(".bg-primary { background-color: var(--primary); }");
    expect(css).toContain(".text-muted-foreground { color: var(--muted-foreground); }");
    expect(css).toContain(".ring-ring { --tw-ring-color: var(--ring); }");
  });

  it("rebuilds an opacity modifier as a color-mix, with a plain fallback ahead of it", () => {
    // The compiled rule carries a pre-resolved oklab, so the percentage has to come back off
    // the class name. The plain value goes first: a browser without color-mix drops the second
    // declaration and keeps a color rather than falling through to the literal underneath.
    expect(shapeBCss()).toContain(
      ".bg-card\\/80 { background-color: var(--card); background-color: color-mix(in oklab, var(--card) 80%, transparent); }",
    );
  });

  it("reproduces the condition a variant was compiled under", () => {
    const css = shapeBCss();

    expect(css).toContain("@media (hover: hover) {");
    expect(css).toContain(".hover\\:bg-primary\\/90:hover {");
  });

  it("puts everything in the utilities layer, where the app's own utilities live", () => {
    // Same layer and identical specificity means the later rule — ours — wins, while anything
    // the merchant wrote outside a layer still outranks both.
    expect(shapeBCss()).toContain("@layer utilities {");
  });

  it("declares the cascade layer order before using a layer", () => {
    // This sheet mounts before Tailwind's own build has written its order statement, so it can be
    // the first `@layer` the document sees. Naming `utilities` without naming the order first
    // leaves `base` above it, and preflight then strips every margin, padding and border.
    const css = shapeBCss();

    expect(css.startsWith(CASCADE_LAYER_ORDER)).toBe(true);
    expect(css.indexOf(CASCADE_LAYER_ORDER)).toBeLessThan(css.indexOf("@layer utilities"));
  });

  it("stays empty when there is nothing to override, order declaration included", () => {
    // An empty sheet must not become a non-empty one carrying only a layer declaration: the
    // element is written unconditionally, and a sheet that is "empty" is how the no-op case is
    // recognised elsewhere.
    expect(buildReachCss([], new Set())).toBe("");
  });

  it("never names a variable ThemeProvider does not write", () => {
    const named = shapeBCss().match(/var\(--([a-z-]+)\)/g) ?? [];

    expect(named.length).toBeGreaterThan(0);
    for (const reference of named) {
      const token = reference.slice("var(--".length, -1);
      expect(THEMED_TOKENS).toContain(token);
    }
  });
});

describe("applyPaletteReach", () => {
  it("adds no element to a document whose utilities already read the variables", () => {
    adopt(sheetOf(SHAPE_A));

    expect(applyPaletteReach(document, [])).toBe(0);
    expect(document.getElementById(REACH_STYLE_ELEMENT_ID)).toBeNull();
  });

  it("is a no-op on a second call, so a second shell mount cannot undo the first", () => {
    const sheet = sheetOf(SHAPE_B);
    adopt(sheet);
    const style = document.createElement("style");
    style.id = REACH_STYLE_ELEMENT_ID;
    style.textContent = "@layer utilities { .bg-primary { background-color: var(--primary); } }";
    document.head.append(style);

    expect(applyPaletteReach(document, [REACH_STYLE_ELEMENT_ID])).toBe(0);
    expect(document.getElementById(REACH_STYLE_ELEMENT_ID)?.textContent).toBe(style.textContent);
  });
});

describe("THEMED_TOKENS", () => {
  it("lists no duplicates", () => {
    expect(new Set(THEMED_TOKENS).size).toBe(THEMED_TOKENS.length);
  });

  it("is what an override may name, so a harvested rule can only carry one of these", () => {
    const rule: TokenRule = {
      selector: ".bg-primary",
      conditions: [],
      token: "primary",
      alpha: null,
      properties: ["background-color"],
      isBaseUtility: true,
      utility: "bg-primary",
      readsToken: false,
    };

    expect(THEMED_TOKENS).toContain(rule.token);
  });
});
