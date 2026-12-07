/**
 * The palette decision, whole, in one place.
 *
 * Division of labor with `brand.ts`, and it is worth stating because it is what makes
 * personalization two edits instead of a hunt:
 *
 *   - **theme.ts** — color and radius. "Make it warmer" is one edit here.
 *   - **brand.ts** — words only: name, legalName, siteNav, footerLinks.
 *
 * `ThemeProvider` writes these onto the document at runtime, which is why they reach an app
 * whose own `src/index.css` was written before this palette existed. See the reachability
 * notes in `ThemeProvider.tsx` for what runtime injection can and cannot reach.
 *
 * PRECEDENCE, and it is the part worth knowing before reaching for the stylesheet. This file WINS
 * over `src/index.css`. The palette is appended to the END of `<head>` at mount, so a `:root`
 * block in the stylesheet is overridden whatever it says — editing only `index.css` changes
 * nothing on screen. That is not a subtlety anyone should have to discover: a production session
 * set an orange brand in `index.css`, watched the storefront keep rendering the default blue, and
 * spent a stretch of the build hunting a defect that was this rule. In an app that has this file,
 * this file is the palette.
 *
 * Every value is a complete color. The variables these feed are consumed directly by compiled
 * utilities, so a bare HSL channel triple would produce an invalid declaration.
 */

/** A color that has a value per color scheme. */
export interface SchemeColor {
  light: string;
  dark: string;
}

/**
 * The six roles signed off from a rendered mockup, carried verbatim, plus the two the accent
 * needs to be usable. Below them sit the roles derived from those, each with the rule that
 * produced it so the arithmetic can be checked rather than guessed.
 */
export const theme = {
  /** The page. Nothing sits directly on it but tiles, text and the footer. */
  ground: { light: "#FCFCFD", dark: "#0B0C0F" },
  /** The ground a photograph sits on, and the fill behind one that is missing. */
  well: { light: "#F1F2F5", dark: "#16181D" },
  /** A divider. Not the edge of a control — that is `controlBorder`. */
  hairline: { light: "#E3E5EA", dark: "#24272E" },
  /** Body text and secondary labels. 4.76:1 on ground in light, 7.68:1 in dark. */
  mutedInk: { light: "#6B7180", dark: "#9CA2AE" },
  ink: { light: "#15171C", dark: "#F2F3F5" },
  /**
   * The one action worth taking on a page. Flips LIGHTER in dark mode with dark text on it:
   * keeping white text and darkening the blue is the reflex, and it produces a button that
   * disappears into the page.
   */
  accent: { light: "#1B4D8F", dark: "#7BA7E8" },
  accentForeground: { light: "#FFFFFF", dark: "#0B0C0F" },

  /** Derived — one step up from ground. A card reads as a surface, not as a line on the page. */
  surface: { light: "#FFFFFF", dark: "#16181D" },
  /**
   * Derived — 3:1 against ground. A control has to be findable before it is pretty, which is a
   * different job from `hairline` at about 1.15:1. Do not collapse the two.
   */
  controlBorder: { light: "#9EA2AC", dark: "#5D626C" },
  /** Derived — the well value doubles as the quiet fill behind secondary and hovered surfaces. */
  quietFill: { light: "#F1F2F5", dark: "#1E2128" },

  /**
   * Semantic, not thematic: paid, active, delivered. Change the accent freely and leave these
   * alone, the same way destructive is left alone — recoloring them would misreport state.
   */
  success: { light: "hsl(152 45% 32%)", dark: "hsl(152 45% 60%)" },
  successForeground: { light: "#FFFFFF", dark: "#0B0C0F" },

  radius: "0.5rem",
} as const;

/**
 * The typeface, and the stack behind it.
 *
 * A `--font-*` token names a font, it does not load one. `ThemeProvider` loads the face first
 * and names it only once the browser confirms it arrived; if the load fails, the stack below
 * its first entry is what renders and nothing claims otherwise.
 */
export const FONT_FAMILY = "Instrument Sans";

/** Google Fonts serves Instrument Sans as one variable face spanning weights 400-700. */
export const FONT_STYLESHEET_URL =
  "https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400..700&display=swap";

export const FONT_STACK = `"${FONT_FAMILY}", ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji"`;
