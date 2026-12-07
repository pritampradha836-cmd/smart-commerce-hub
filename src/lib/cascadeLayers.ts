/**
 * The cascade layer order, declared before this app uses a layer.
 *
 * A document's layer order is fixed by the FIRST `@layer` declaration it sees, and Tailwind's own
 * order statement is not written until its first build completes. Anything that registers a layer
 * before that decides the order for the whole page: name `utilities` first and Tailwind can only
 * append the names it has not seen, leaving `base` sorting AFTER `utilities`. Preflight's
 * `*{margin:0;padding:0;border:0}` then beats every utility in the app, so colours, typography and
 * sizing keep working while spacing and borders vanish.
 *
 * This spine injects two stylesheets at mount that use `@layer utilities`, so on a page whose
 * Tailwind has not built yet, it IS that first declaration. Emitting the canonical order ahead of
 * its own rules costs two lines and makes the outcome independent of who wins that race — which
 * matters because the race is real: the same app rendered correctly in one session and stripped of
 * its spacing in another, at the same moment.
 *
 * `properties` is named too. Tailwind emits that layer only when something it compiled needs the
 * `@property` fallback, so most apps never see it — but leaving it out means an app that DOES need
 * it gets `properties` appended after `utilities`, where its `--tw-*` initialisers would land on
 * top of the utilities that set them.
 *
 * Declaring an order that is already established is a no-op, so this is safe to repeat: a published
 * build has its compiled stylesheet in `<head>` before any of this runs, and the preview runtime
 * declares the same order at boot.
 */
export const CASCADE_LAYER_ORDER =
  "@layer properties;\n@layer theme, base, components, utilities;";

/** Prefixes `css` with the order declaration. Returns `css` untouched when it is empty. */
export function withCascadeLayerOrder(css: string): string {
  return css === "" ? "" : `${CASCADE_LAYER_ORDER}\n\n${css}`;
}
