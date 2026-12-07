import { useLayoutEffect } from "react";

import { withCascadeLayerOrder } from "@/lib/cascadeLayers";
import { applyPaletteReach, REACH_STYLE_ELEMENT_ID } from "@/lib/paletteReach";
import {
  FONT_FAMILY,
  FONT_STACK,
  FONT_STYLESHEET_URL,
  theme,
  type SchemeColor,
} from "@/lib/theme";

/**
 * Puts the palette and the typeface on the document at runtime.
 *
 * WHY AT RUNTIME. The palette an app is born with lives in its own `src/index.css`, which is
 * the app's file: a spine cannot ship it and cannot edit it. Fixing the starter template
 * reaches apps created after the fix and no others — there is no inheritance and no re-seed.
 * Writing the variables onto the document at mount reaches an app whatever its stylesheet
 * says, which is the property `index.css` can never have.
 *
 * WHAT THIS REACHES, AND WHAT IT DOES NOT. Compiled Tailwind utilities only re-resolve at
 * runtime if the app's `@theme` maps each token through a variable
 * (`--color-primary: var(--primary)`). Where a stylesheet instead puts a literal in `@theme`,
 * the utility is compiled to that literal and NOTHING set below can reach it. The template
 * apps are born from today uses the variable form; every app made before 2026-08-22 uses the
 * literal form, and apps in between are mixed token by token. `applyPaletteReach` closes that
 * gap by measuring which tokens the app's own utilities actually read and overriding only the
 * rules for the ones that do not — see `lib/paletteReach.ts` for how it cannot false-positive.
 *
 * A token its `@theme` never declared is a second, separate problem: no utility was compiled
 * for it at all, so `bg-paper` on such an app matches no rule and paints nothing — which is
 * how a product tile's image well came to be invisible, and why the block below ships the
 * rules for those tokens outright.
 *
 * The scheme flip needs no JavaScript. The values go in as `:root` and `.dark` rules, so the
 * same class the app already toggles switches these too, and a change lands without a render.
 */

const STYLE_ELEMENT_ID = "commerce-theme";
const FONT_LINK_ID = "commerce-theme-font";

/**
 * The sheets this component owns. `applyPaletteReach` skips them, so a second mount never reads
 * an override back and concludes the app was reading the variables all along.
 */
const OWN_SHEET_IDS = [STYLE_ELEMENT_ID, REACH_STYLE_ELEMENT_ID];

function light(color: SchemeColor): string {
  return color.light;
}

function dark(color: SchemeColor): string {
  return color.dark;
}

/**
 * Variable names follow the app's own stylesheet, so shadcn components and pages pick these up
 * without knowing this file exists.
 *
 * One name is a trap worth reading twice: `--accent` is shadcn's QUIET FILL — the wash behind a
 * hovered menu row. The brand accent, the one thing on a page worth pressing, is `--primary`.
 */
function paletteBlock(pick: (color: SchemeColor) => string): string {
  return [
    `--radius: ${theme.radius};`,

    `--background: ${pick(theme.ground)};`,
    `--foreground: ${pick(theme.ink)};`,

    `--card: ${pick(theme.surface)};`,
    `--card-foreground: ${pick(theme.ink)};`,
    `--popover: ${pick(theme.surface)};`,
    `--popover-foreground: ${pick(theme.ink)};`,

    `--paper: ${pick(theme.well)};`,

    `--primary: ${pick(theme.accent)};`,
    `--primary-foreground: ${pick(theme.accentForeground)};`,

    `--secondary: ${pick(theme.quietFill)};`,
    `--secondary-foreground: ${pick(theme.ink)};`,
    `--muted: ${pick(theme.quietFill)};`,
    `--muted-foreground: ${pick(theme.mutedInk)};`,
    `--accent: ${pick(theme.quietFill)};`,
    `--accent-foreground: ${pick(theme.ink)};`,

    `--success: ${pick(theme.success)};`,
    `--success-foreground: ${pick(theme.successForeground)};`,

    `--border: ${pick(theme.hairline)};`,
    `--input: ${pick(theme.controlBorder)};`,
    `--ring: ${pick(theme.accent)};`,

    // Hover darkens by about 6% and active is one step darker again. The shade mixed in has to
    // reverse with the scheme: the accent flips light-on-dark, so mixing black into it there
    // would push it toward the page rather than away from it.
    `--shade: ${pick({ light: "#000000", dark: "#FFFFFF" })};`,
    "--primary-hover: color-mix(in oklab, var(--primary) 94%, var(--shade));",
    "--primary-active: color-mix(in oklab, var(--primary) 88%, var(--shade));",

    // The base font family. Tailwind reads --font-sans at BUILD time and emits the result here
    // as a literal, so this is the variable that actually decides what the page renders in;
    // --font-sans is set beside it for anything reading the token directly.
    `--default-font-family: ${FONT_STACK};`,
    `--font-sans: ${FONT_STACK};`,
  ].join("\n    ");
}

/**
 * Rules for tokens an app's `@theme` may never have declared.
 *
 * These are not overrides. Where the token exists, the app's own compiled utility says the same
 * thing and this changes nothing; where it does not, this is the only rule the class has. They
 * go inside `@layer utilities` so Tailwind's own variants keep the specificity advantage they
 * are supposed to have over an unmodified class.
 */
function tokenGapBlock(): string {
  return `@layer utilities {
    .bg-paper { background-color: var(--paper); }
    .text-success { color: var(--success); }
    .bg-success\\/10 { background-color: color-mix(in oklab, var(--success) 10%, transparent); }
    .border-success\\/20 { border-color: color-mix(in oklab, var(--success) 20%, transparent); }
  }`;
}

export function buildThemeCss(): string {
  // The order declaration leads, because the block below uses a layer and this sheet can be the
  // first `@layer` the document sees. See `lib/cascadeLayers.ts`.
  return withCascadeLayerOrder(`:root {
    ${paletteBlock(light)}
  }

  .dark {
    ${paletteBlock(dark)}
  }

  ${tokenGapBlock()}`);
}

function applyPalette(doc: Document): void {
  let style = doc.getElementById(STYLE_ELEMENT_ID);
  if (style == null) {
    style = doc.createElement("style");
    style.id = STYLE_ELEMENT_ID;
    doc.head.append(style);
  }
  style.textContent = buildThemeCss();
}

/**
 * Loads the face, and names it only once the browser says it arrived.
 *
 * Naming a family in a token does not load it. A stack whose first entry never loads renders
 * as the second entry while claiming to be the first, which is how an app can spend a year
 * "set in Inter" and render in the OS UI font. So the stack goes in only after
 * `document.fonts` confirms the face is usable; a failed or blocked load leaves whatever the
 * app already had.
 */
function loadTypeface(doc: Document): void {
  if (doc.getElementById(FONT_LINK_ID) == null) {
    const link = doc.createElement("link");
    link.id = FONT_LINK_ID;
    link.rel = "stylesheet";
    link.href = FONT_STYLESHEET_URL;
    doc.head.append(link);
  }

  const fonts = doc.fonts;
  if (fonts == null || typeof fonts.load !== "function") {
    return;
  }

  const probe = `400 1rem "${FONT_FAMILY}"`;
  // `load` is specified to return a promise and does in every browser. A host that stubs
  // `document.fonts` need not, and a bare `.then` on what it returns throws out of a layout
  // effect and takes the whole page down with it — which is what a route-smoke run measured.
  // The face is a nicety; nothing here is worth a blank screen.
  const pending: unknown = fonts.load(probe);
  if (pending == null || typeof (pending as Promise<unknown>).then !== "function") {
    return;
  }

  void (pending as Promise<unknown>)
    .then(() => {
      if (typeof fonts.check === "function" && fonts.check(probe)) {
        doc.documentElement.style.setProperty("--default-font-family", FONT_STACK);
        doc.documentElement.style.setProperty("--font-sans", FONT_STACK);
      }
    })
    .catch(() => {
      // A blocked or unreachable font host is not an error worth surfacing to a shopper. The
      // fallback stack is already rendering and nothing has claimed otherwise.
    });
}

/**
 * Renders nothing. It exists so the shell has one place to apply the theme from, and so a
 * spine that builds its own shell can apply it without copying the mechanism.
 *
 * The style element is deliberately NOT removed on unmount: it is document-wide, and tearing it
 * down as a route unmounts would unpaint the app mid-navigation.
 */
export default function ThemeProvider(): null {
  useLayoutEffect(() => {
    // The font link goes in FIRST so the palette stays the last stylesheet in head. Nothing in
    // the font sheet reads a palette variable, so this is about the invariant rather than about
    // this pair: whatever else this component appends, the palette outranks it.
    loadTypeface(document);
    applyPalette(document);
    // Ordered after the palette so the variables the overrides point at already have values,
    // and so a probe reading `bg-paper` sees the token-gap rule rather than nothing.
    applyPaletteReach(document, OWN_SHEET_IDS);
  }, []);

  return null;
}
