/**
 * Makes the palette reach an app whose compiled utilities have the color baked in.
 *
 * THE TWO SHAPES. A Tailwind v4 app declares its theme one of two ways, and which one it
 * picked decides whether anything written onto `:root` at runtime is ever read:
 *
 *   `@theme inline { --color-primary: var(--primary); }` — the MAPPING is substituted, so
 *   `bg-primary` compiles to `background-color: var(--primary)` and re-resolves whenever
 *   `--primary` changes. ThemeProvider's write lands.
 *
 *   `@theme inline { --color-primary: hsl(222.2 47.4% 11.2%); }` — the LITERAL is substituted,
 *   so `bg-primary` compiles to that color and nothing set at runtime can reach it. The palette
 *   is on `:root`, correct, and invisible. Measured on a live app: `--primary` read `#1B4D8F`
 *   while `bg-primary` painted `rgb(15, 23, 42)`.
 *
 * `src/index.css` is app-owned — a spine cannot edit it and it differs per app — so on the
 * second shape the reach has to be recovered from inside the running page.
 *
 * HOW, in two steps, in this order, because the second must never run on an app that does not
 * need it:
 *
 *   1. MEASURE. For each token, an off-screen probe carries the app's OWN compiled utility for
 *      that token and a sentinel value for the variable. If the painted color comes back as the
 *      sentinel, that utility reads the variable and the token is then left completely alone.
 *      The sentinel is a color no palette contains, and it is set on the PROBE rather than on
 *      the document, so a positive can only be produced by that utility resolving
 *      `var(--token)` through the probe — no other rule in the document can manufacture one,
 *      and nothing outside the probe is mutated in either shape.
 *
 *   2. OVERRIDE, and only for the tokens that failed. The rules are not guessed: they are read
 *      back out of the app's own stylesheet, so every variant the app actually compiled —
 *      `hover:`, `focus-visible:`, `data-[state=open]:`, a `/50` opacity, the
 *      `@media (hover: hover)` wrapper Tailwind puts hover inside — is covered by construction,
 *      and a variant the app never compiled is never invented. That completeness is the point:
 *      a themed base color next to an unthemed hover state reads as broken in a way a uniformly
 *      unthemed page does not.
 *
 * WHAT IS DELIBERATELY LEFT ALONE. `destructive` and the whole `sidebar-*` family. Neither is
 * in the approved palette, so ThemeProvider writes no variable for either, and an override
 * would aim a utility at a variable that does not exist — which paints nothing at all.
 */

/**
 * The tokens ThemeProvider writes, and therefore the only ones an override may name. Kept in
 * step with `paletteBlock` in ThemeProvider: a token here that is not written there produces a
 * `var()` with no value, and the utility paints nothing.
 */
import { withCascadeLayerOrder } from "@/lib/cascadeLayers";

export const THEMED_TOKENS: readonly string[] = [
  "background",
  "foreground",
  "card",
  "card-foreground",
  "popover",
  "popover-foreground",
  "paper",
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "success",
  "success-foreground",
  "border",
  "input",
  "ring",
];

/**
 * Utility families whose color comes from a token.
 *
 * The whitelist is what keeps `border-sidebar-border` from being read as the `border` token
 * with a `border-sidebar` prefix — the sidebar family carries its own colors and no palette
 * variable backs it.
 */
const UTILITY_PREFIXES: readonly string[] = [
  "bg",
  "text",
  "border",
  "border-t",
  "border-r",
  "border-b",
  "border-l",
  "border-x",
  "border-y",
  "border-s",
  "border-e",
  "divide",
  "ring",
  "ring-offset",
  "outline",
  "fill",
  "stroke",
  "placeholder",
  "caret",
  "decoration",
  "accent",
  "shadow",
  "from",
  "via",
  "to",
];

/** A color no approved palette contains, so reading it back can only mean the probe's own. */
const SENTINEL = "rgb(1, 2, 3)";

/** Guards against a pathological stylesheet; the real apps sit around a thousand rules. */
const MAX_RULES_VISITED = 20000;
const MAX_GROUP_DEPTH = 8;

/** One compiled utility rule that paints a palette token. */
export interface TokenRule {
  /** A single selector, verbatim, so the override matches at identical specificity. */
  selector: string;
  /** Enclosing at-rule preludes, outermost first, e.g. `@media (hover: hover)`. */
  conditions: readonly string[];
  token: string;
  /** The `/40` in `bg-primary/40`, or null for a plain utility. */
  alpha: number | null;
  /** The color properties this rule sets. */
  properties: readonly string[];
  /** True when the rule is a bare `.utility`, which is what the probe can wear. */
  isBaseUtility: boolean;
  /** The unescaped class name, for the probe. */
  utility: string;
  /** True when every color property here already resolves through this token's variable. */
  readsToken: boolean;
}

function isColorValue(value: string): boolean {
  if (value.length === 0) {
    return false;
  }
  if (typeof CSS !== "undefined" && typeof CSS.supports === "function") {
    return CSS.supports("color", value);
  }
  // A host without CSS.supports is a test host, not a browser. The shapes below are every form
  // Tailwind emits for a color, plus the var() a themed app already carries.
  return /^\s*(#|rgba?\(|hsla?\(|hwb\(|ok(lab|lch)\(|lab\(|lch\(|color\(|color-mix\(|var\()/i.test(
    value,
  );
}

function readsTokenVariable(value: string, token: string): boolean {
  // A `var(--primary, #fff)` fallback form still reads the token, so the closing delimiter has
  // to allow a comma. `--muted` must not match inside `var(--muted-foreground)`.
  return new RegExp(`var\\(\\s*--${token}\\s*[,)]`).test(value);
}

/** Splits a selector list on its top-level commas, honoring escapes, brackets, parens, quotes. */
export function splitSelectorList(selectorText: string): string[] {
  const parts: string[] = [];
  let current = "";
  let depth = 0;
  let quote = "";
  for (let i = 0; i < selectorText.length; i += 1) {
    const ch = selectorText[i];
    if (ch === "\\") {
      current += ch;
      i += 1;
      if (i < selectorText.length) {
        current += selectorText[i];
      }
      continue;
    }
    if (quote !== "") {
      current += ch;
      if (ch === quote) {
        quote = "";
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === "[" || ch === "(") {
      depth += 1;
    } else if (ch === "]" || ch === ")") {
      depth -= 1;
    } else if (ch === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  const last = current.trim();
  if (last.length > 0) {
    parts.push(last);
  }
  return parts;
}

/** Everything that ends a class name in a compiled selector when it is not backslash-escaped. */
const CLASS_TERMINATORS = ':[.,>+~ \t\n#*()"\'';

/**
 * The class name a compiled selector was generated from, unescaped, and whether that class is
 * the whole selector.
 *
 * `.hover\:bg-primary:hover` has TWO colons and only the escaped one belongs to the class, so
 * this cannot be a split on `:` — it has to walk the escapes. `bare` says the selector ended
 * with the class, which is the one shape a probe element can wear.
 */
export function utilityClassOf(
  selector: string,
): { name: string; bare: boolean } | null {
  const trimmed = selector.trim();
  if (!trimmed.startsWith(".")) {
    return null;
  }
  let name = "";
  let index = 1;
  for (; index < trimmed.length; index += 1) {
    const ch = trimmed[index];
    if (ch === "\\") {
      index += 1;
      if (index < trimmed.length) {
        name += trimmed[index];
      }
      continue;
    }
    if (CLASS_TERMINATORS.includes(ch)) {
      break;
    }
    name += ch;
  }
  if (name.length === 0) {
    return null;
  }
  return { name, bare: index >= trimmed.length };
}

/** The token a utility class paints with, and the opacity modifier it carries. */
export function tokenOf(
  utilityClass: string,
): { utility: string; token: string; alpha: number | null } | null {
  // Variants sit ahead of the utility: `data-[state=open]:hover:bg-accent`. The utility is
  // whatever follows the last colon, and by this point escapes are already resolved.
  const utility = utilityClass.slice(utilityClass.lastIndexOf(":") + 1);
  const modifier = /^(.*)\/(\d{1,3})$/.exec(utility);
  const base = modifier == null ? utility : modifier[1];
  const alpha = modifier == null ? null : Number(modifier[2]);
  if (alpha != null && (alpha < 0 || alpha > 100)) {
    return null;
  }
  for (let cut = base.indexOf("-"); cut > 0; cut = base.indexOf("-", cut + 1)) {
    const prefix = base.slice(0, cut);
    const token = base.slice(cut + 1);
    if (THEMED_TOKENS.includes(token) && UTILITY_PREFIXES.includes(prefix)) {
      return { utility, token, alpha };
    }
  }
  return null;
}

/** The prelude that reproduces a grouping rule, or null when it is one we do not reproduce. */
function conditionOf(rule: CSSRule): string | null {
  const group = rule as CSSRule & { conditionText?: string };
  const text = group.conditionText;
  if (typeof text !== "string" || text.length === 0) {
    return null;
  }
  const constructorName = rule.constructor?.name ?? "";
  if (constructorName === "CSSMediaRule") {
    return `@media ${text}`;
  }
  if (constructorName === "CSSSupportsRule") {
    return `@supports ${text}`;
  }
  if (constructorName === "CSSContainerRule") {
    return `@container ${text}`;
  }
  return null;
}

function isLayerRule(rule: CSSRule): boolean {
  return rule.constructor?.name === "CSSLayerBlockRule";
}

function collectFromRule(
  rule: CSSStyleRule,
  conditions: readonly string[],
  into: TokenRule[],
): void {
  for (const selector of splitSelectorList(rule.selectorText ?? "")) {
    const parsed = utilityClassOf(selector);
    if (parsed == null) {
      continue;
    }
    const match = tokenOf(parsed.name);
    if (match == null) {
      continue;
    }
    const properties: string[] = [];
    let readsToken = true;
    for (const property of Array.from(rule.style)) {
      const value = rule.style.getPropertyValue(property);
      if (!isColorValue(value)) {
        continue;
      }
      properties.push(property);
      if (!readsTokenVariable(value, match.token)) {
        readsToken = false;
      }
    }
    if (properties.length === 0) {
      continue;
    }
    into.push({
      selector,
      conditions,
      token: match.token,
      alpha: match.alpha,
      properties,
      isBaseUtility: parsed.bare,
      utility: match.utility,
      readsToken,
    });
  }
}

/**
 * Every compiled rule in the document that paints a palette token.
 *
 * Sheets this component owns are skipped, so a second pass never reads its own output back and
 * concludes the app was themed all along.
 */
export function harvestTokenRules(doc: Document, ownSheetIds: readonly string[]): TokenRule[] {
  const found: TokenRule[] = [];
  let visited = 0;

  const walk = (rules: CSSRuleList, conditions: readonly string[], depth: number): void => {
    if (depth > MAX_GROUP_DEPTH || visited > MAX_RULES_VISITED) {
      return;
    }
    for (const rule of Array.from(rules)) {
      visited += 1;
      if (visited > MAX_RULES_VISITED) {
        return;
      }
      const styleRule = rule as CSSStyleRule;
      if (typeof styleRule.selectorText === "string" && styleRule.style != null) {
        collectFromRule(styleRule, conditions, found);
        continue;
      }
      const nested = (rule as CSSGroupingRule).cssRules;
      if (nested == null) {
        continue;
      }
      if (isLayerRule(rule)) {
        // Our own output always goes into `@layer utilities`, so the layer name is not carried.
        walk(nested, conditions, depth + 1);
        continue;
      }
      const condition = conditionOf(rule);
      if (condition == null) {
        // A grouping rule whose prelude cannot be reproduced — keyframes, `@scope`, anything
        // added later. Descending would harvest rules we could only re-emit unconditionally,
        // which is a wider override than the app itself wrote.
        continue;
      }
      walk(nested, conditions.concat(condition), depth + 1);
    }
  };

  for (const sheet of Array.from(doc.styleSheets)) {
    if (visited > MAX_RULES_VISITED) {
      break;
    }
    const owner = sheet.ownerNode as Element | null;
    if (owner != null && owner.id !== "" && ownSheetIds.includes(owner.id)) {
      continue;
    }
    let rules: CSSRuleList | null = null;
    try {
      rules = sheet.cssRules;
    } catch {
      // A cross-origin sheet — the font host. Nothing in it reads a palette variable.
      continue;
    }
    if (rules != null) {
      walk(rules, [], 0);
    }
  }
  return found;
}

/**
 * The tokens whose utilities do NOT read the variable ThemeProvider writes, measured.
 *
 * One probe per token, wearing the app's own base utility for it, with the sentinel set as an
 * inline custom property on the probe itself. A token is declared reachable only on a positive
 * reading of that sentinel, so an app whose utilities already resolve through the variables is
 * left with nothing to override.
 */
export function unreachableTokens(doc: Document, harvest: readonly TokenRule[]): Set<string> {
  const unreachable = new Set<string>();
  const tokens = new Set(harvest.map((rule) => rule.token));
  if (tokens.size === 0 || doc.body == null) {
    return unreachable;
  }

  const host = doc.createElement("div");
  // `display: none` costs no layout and cannot paint, and custom-property substitution still
  // happens: computed values do not depend on a box existing.
  host.style.display = "none";
  host.setAttribute("data-commerce-palette-probe", "");
  doc.body.append(host);

  try {
    for (const token of tokens) {
      const probeRule = harvest.find(
        (rule) => rule.token === token && rule.isBaseUtility && rule.conditions.length === 0,
      );
      if (probeRule == null) {
        // No plain `.utility` rule to wear, so there is nothing to measure with. Fall back to
        // what the compiled rules say about themselves: if any one of them baked a literal in,
        // the token is unreachable.
        const reads = harvest
          .filter((rule) => rule.token === token)
          .every((rule) => rule.readsToken);
        if (!reads) {
          unreachable.add(token);
        }
        continue;
      }
      const probe = doc.createElement("div");
      probe.className = probeRule.utility;
      probe.style.setProperty(`--${token}`, SENTINEL);
      host.append(probe);
      const computed = doc.defaultView?.getComputedStyle(probe);
      const painted =
        computed == null
          ? ""
          : probeRule.properties
              .map((property) => computed.getPropertyValue(property))
              .join("|");
      probe.remove();
      if (!squash(painted).includes(squash(SENTINEL))) {
        unreachable.add(token);
      }
    }
  } finally {
    host.remove();
  }
  return unreachable;
}

function squash(value: string): string {
  return value.replace(/\s+/g, "");
}

function declarations(rule: TokenRule): string {
  const variable = `var(--${rule.token})`;
  return rule.properties
    .map((property) =>
      rule.alpha == null
        ? `${property}: ${variable};`
        : // The plain value first so a browser without color-mix keeps a color rather than
          // dropping the declaration and falling back to the literal underneath.
          `${property}: ${variable}; ${property}: color-mix(in oklab, ${variable} ${rule.alpha}%, transparent);`,
    )
    .join(" ");
}

/**
 * The override sheet, or an empty string when there is nothing to override.
 *
 * Everything goes into `@layer utilities`, which is where the app's own utilities live: same
 * layer and identical specificity means the later rule — ours — wins, while a rule the merchant
 * wrote outside a layer still outranks both.
 */
export function buildReachCss(
  harvest: readonly TokenRule[],
  unreachable: ReadonlySet<string>,
): string {
  const byCondition = new Map<
    string,
    { conditions: readonly string[]; rules: string[] }
  >();
  for (const rule of harvest) {
    if (!unreachable.has(rule.token) || rule.readsToken) {
      continue;
    }
    const key = rule.conditions.join(" ");
    const block = byCondition.get(key) ?? { conditions: rule.conditions, rules: [] };
    block.rules.push(`${rule.selector} { ${declarations(rule)} }`);
    byCondition.set(key, block);
  }
  if (byCondition.size === 0) {
    return "";
  }

  const blocks: string[] = [];
  for (const { conditions, rules } of byCondition.values()) {
    if (conditions.length === 0) {
      blocks.push(rules.map((rule) => `  ${rule}`).join("\n"));
      continue;
    }
    const open = conditions.map((condition) => `  ${condition} {`).join("\n");
    const close = conditions.map(() => "  }").join("\n");
    blocks.push(`${open}\n${rules.map((rule) => `    ${rule}`).join("\n")}\n${close}`);
  }
  return withCascadeLayerOrder(`@layer utilities {\n${blocks.join("\n")}\n}`);
}

export const REACH_STYLE_ELEMENT_ID = "commerce-theme-reach";

/**
 * Measures, and overrides only what failed.
 *
 * Returns the number of rules written, which is zero on an app whose utilities already read the
 * variables — and on such an app no element is added to the document at all.
 */
export function applyPaletteReach(doc: Document, ownSheetIds: readonly string[]): number {
  if (doc.getElementById(REACH_STYLE_ELEMENT_ID) != null) {
    return 0;
  }
  const harvest = harvestTokenRules(doc, ownSheetIds);
  if (harvest.length === 0) {
    return 0;
  }
  const css = buildReachCss(harvest, unreachableTokens(doc, harvest));
  if (css === "") {
    return 0;
  }
  const style = doc.createElement("style");
  style.id = REACH_STYLE_ELEMENT_ID;
  style.textContent = css;
  doc.head.append(style);
  return css.split("\n").length;
}
