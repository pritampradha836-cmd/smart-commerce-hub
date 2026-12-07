import { render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CASCADE_LAYER_ORDER } from "@/lib/cascadeLayers";
import { THEMED_TOKENS } from "@/lib/paletteReach";
import { FONT_STACK, FONT_STYLESHEET_URL, theme } from "@/lib/theme";

import ThemeProvider, { buildThemeCss } from "./ThemeProvider";

function themeStyle(): HTMLStyleElement | null {
  return document.getElementById("commerce-theme") as HTMLStyleElement | null;
}

/** The `:root` half of the emitted sheet, up to the `.dark` rule that follows it. */
function rootBlock(css: string): string {
  return css.slice(css.indexOf(":root"), css.indexOf(".dark"));
}

function darkBlock(css: string): string {
  // Bounded by the token-gap BLOCK, not by the first `@layer` in the sheet: the order declaration
  // now leads the file, so `indexOf("@layer")` would land at zero and slice nothing.
  return css.slice(css.indexOf(".dark"), css.indexOf("@layer utilities"));
}

describe("buildThemeCss", () => {
  it("puts the light palette on :root and the dark palette on .dark", () => {
    const css = buildThemeCss();

    expect(rootBlock(css)).toContain(`--background: ${theme.ground.light};`);
    expect(rootBlock(css)).toContain(`--paper: ${theme.well.light};`);
    expect(rootBlock(css)).toContain(`--border: ${theme.hairline.light};`);
    expect(rootBlock(css)).toContain(`--foreground: ${theme.ink.light};`);
    expect(rootBlock(css)).toContain(
      `--muted-foreground: ${theme.mutedInk.light};`,
    );

    expect(darkBlock(css)).toContain(`--background: ${theme.ground.dark};`);
    expect(darkBlock(css)).toContain(`--paper: ${theme.well.dark};`);
    expect(darkBlock(css)).toContain(`--border: ${theme.hairline.dark};`);
    expect(darkBlock(css)).toContain(`--foreground: ${theme.ink.dark};`);
    expect(darkBlock(css)).toContain(
      `--muted-foreground: ${theme.mutedInk.dark};`,
    );
  });

  it("maps the brand accent onto --primary, not onto shadcn's quiet-fill --accent", () => {
    const root = rootBlock(buildThemeCss());

    expect(root).toContain(`--primary: ${theme.accent.light};`);
    expect(root).toContain(
      `--primary-foreground: ${theme.accentForeground.light};`,
    );
    // The quiet fill is a wash behind a hovered row and must never carry the accent: an app
    // whose every menu row is accent-blue has no accent left for the one thing to press.
    expect(root).toContain(`--accent: ${theme.quietFill.light};`);
    expect(root).not.toContain(`--accent: ${theme.accent.light};`);
  });

  it("keeps the hairline and the control border apart", () => {
    // They measure about 1.15:1 and 3:1 against ground. Collapsing them makes every input
    // edge as faint as a divider, which is the state a person cannot find a form control in.
    expect(theme.hairline.light).not.toBe(theme.controlBorder.light);
    expect(rootBlock(buildThemeCss())).toContain(
      `--input: ${theme.controlBorder.light};`,
    );
  });

  it("derives the hover and active shades rather than hard-coding them", () => {
    const css = buildThemeCss();

    expect(css).toContain(
      "--primary-hover: color-mix(in oklab, var(--primary) 94%, var(--shade));",
    );
    expect(css).toContain(
      "--primary-active: color-mix(in oklab, var(--primary) 88%, var(--shade));",
    );
    // The shade has to reverse with the scheme or a light-on-dark accent darkens INTO the page.
    expect(rootBlock(css)).toContain("--shade: #000000;");
    expect(darkBlock(css)).toContain("--shade: #FFFFFF;");
  });

  it("sets the variable the compiled base font actually reads", () => {
    // Tailwind resolves --font-sans at build time and emits the result as --default-font-family.
    // Setting only --font-sans at runtime changes the token and not a single rendered glyph.
    const root = rootBlock(buildThemeCss());

    expect(root).toContain(`--default-font-family: ${FONT_STACK};`);
    expect(root).toContain(`--font-sans: ${FONT_STACK};`);
  });

  it("ships rules for the tokens an app's stylesheet may never have declared", () => {
    // An app whose @theme has no --color-paper had NO .bg-paper rule compiled, so the image
    // well painted nothing and the padding inside it read as a misaligned tile. A variable
    // cannot fix that; only the rule can.
    const css = buildThemeCss();

    expect(css).toContain(".bg-paper { background-color: var(--paper); }");
    expect(css).toContain(".text-success { color: var(--success); }");
    expect(css).toContain(".bg-success\\/10");
    expect(css).toContain(".border-success\\/20");
  });

  it("writes a value for every token an override is allowed to name", () => {
    // The override sheet turns `bg-primary` into `background-color: var(--primary)`. A token in
    // that list with no value written here would leave the utility resolving to nothing, which
    // paints the element transparent — strictly worse than the wrong color it started with.
    const css = buildThemeCss();

    for (const token of THEMED_TOKENS) {
      expect(rootBlock(css)).toContain(`--${token}: `);
      expect(darkBlock(css)).toContain(`--${token}: `);
    }
  });

  it("keeps the token-gap rules in a layer and the palette out of one", () => {
    const css = buildThemeCss();

    // The palette must outrank the app's own @layer theme :root, so it cannot sit in a layer.
    expect(css.indexOf(":root")).toBeLessThan(css.indexOf("@layer utilities"));
    // The gap rules must NOT outrank Tailwind's own variants of the same class, so they must.
    expect(css.indexOf("@layer utilities")).toBeLessThan(
      css.indexOf(".bg-paper"),
    );
  });

  it("declares the cascade layer order before using a layer", () => {
    const css = buildThemeCss();

    // This sheet can be the first `@layer` a page ever sees — it mounts before Tailwind's own
    // build has written its order statement. Naming `utilities` without naming the order first is
    // what leaves `base` sorting above it, and preflight then strips every margin, padding and
    // border in the app. The declaration has to LEAD; anywhere later is too late.
    expect(css.startsWith(CASCADE_LAYER_ORDER)).toBe(true);
    expect(css.indexOf(CASCADE_LAYER_ORDER)).toBeLessThan(
      css.indexOf("@layer utilities"),
    );
  });
});

describe("ThemeProvider", () => {
  beforeEach(() => {
    document.getElementById("commerce-theme")?.remove();
    document.getElementById("commerce-theme-font")?.remove();
    document.documentElement.removeAttribute("style");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders no markup of its own", () => {
    const { container } = render(<ThemeProvider />);

    expect(container).toBeEmptyDOMElement();
  });

  it("applies the palette last in head, so a stylesheet the document loaded cannot outrank it", () => {
    // This is the whole reachability claim: the app's own index.css is a document stylesheet
    // and is therefore always earlier than a sheet appended at mount. Editing the starter
    // template changes that sheet and cannot change this one.
    const starter = document.createElement("style");
    starter.textContent = ":root { --background: #FFFFFF; }";
    document.head.append(starter);

    render(<ThemeProvider />);

    expect(document.head.lastElementChild).toBe(themeStyle());
    expect(themeStyle()?.textContent).toContain(
      `--background: ${theme.ground.light};`,
    );

    starter.remove();
  });

  it("applies once however many shells mount", () => {
    render(<ThemeProvider />);
    render(<ThemeProvider />);

    expect(document.querySelectorAll("#commerce-theme")).toHaveLength(1);
    expect(document.querySelectorAll("#commerce-theme-font")).toHaveLength(1);
  });

  it("requests the typeface from the font host", () => {
    render(<ThemeProvider />);

    const link = document.getElementById(
      "commerce-theme-font",
    ) as HTMLLinkElement | null;
    expect(link?.rel).toBe("stylesheet");
    expect(link?.getAttribute("href")).toBe(FONT_STYLESHEET_URL);
  });

  it("names the family only after the browser confirms the face loaded", async () => {
    const check = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: { load: vi.fn().mockResolvedValue([]), check },
    });

    render(<ThemeProvider />);
    await waitFor(() => {
      expect(
        document.documentElement.style.getPropertyValue(
          "--default-font-family",
        ),
      ).toBe(FONT_STACK);
    });
    expect(check).toHaveBeenCalled();
  });

  it("leaves the font stack alone when the face never arrives", async () => {
    // Naming a family that did not load is how an app renders in the OS UI font for a year
    // while its stylesheet claims a typeface. Failing to load must fail visibly honest.
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: {
        load: vi.fn().mockRejectedValue(new Error("offline")),
        check: vi.fn().mockReturnValue(false),
      },
    });

    render(<ThemeProvider />);
    await Promise.resolve();
    await Promise.resolve();

    expect(
      document.documentElement.style.getPropertyValue("--default-font-family"),
    ).toBe("");
  });
});
