// Width-sized variants of a platform-hosted image.
//
// The platform serves a stored image at `/!img/<token>` and resizes on demand when a width is
// appended as a path segment: `/!img/<token>/<width>`. The server answers with the nearest stored
// variant, generates a new one when the request is more than 50px off, and negotiates AVIF/WebP
// from the request's Accept header. So asking for a WIDTH is the whole of the optimization — the
// format is chosen for us, and there is nothing to encode client-side.
//
// Without a width the original is served. A storefront is mostly photographs, so that is the
// difference between shipping a merchant's 3000px product shot into a 280px tile and shipping a
// 280px one. It is bandwidth rather than layout: every image well here already has a fixed box
// (`aspect-square`, `size-20`), so nothing shifts while a picture loads.
//
// NOT every image can be resized. A merchant may put any absolute URL in a product gallery, and a
// width appended to someone else's URL is a 404, not a smaller picture. Anything that is not a
// platform image path is therefore returned untouched and offered no srcset.

/** The platform's image mount. Only a path under this can be resized. */
const IMAGE_PATH_PREFIX = "/!img/";

/**
 * The server rejects a width outside this range, so a caller asking for one would get the
 * original back at best. Clamping here keeps a bad constant from silently costing bandwidth.
 */
const MIN_WIDTH = 1;
const MAX_WIDTH = 4000;

/** A URL that already names a width — `/!img/<token>/480`. Appending a second one would 404. */
const ALREADY_SIZED = /\/\d+$/;

/**
 * Whether this URL is a platform image that accepts a width segment.
 *
 * Deliberately strict: a relative platform path only. An absolute URL — even one pointing back at
 * the same host — is a merchant-supplied address this storefront does not get to rewrite.
 */
export function isResizableImage(url: string): boolean {
  if (typeof url !== "string" || !url.startsWith(IMAGE_PATH_PREFIX)) return false;
  if (url.includes("?") || url.includes("#")) return false;
  return !ALREADY_SIZED.test(url);
}

/** The same image at `width`, or the URL untouched when it cannot be resized. */
export function imageAt(url: string, width: number): string {
  if (!isResizableImage(url)) return url;
  if (!Number.isFinite(width)) return url;
  const clamped = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(width)));
  return `${url}/${clamped}`;
}

/**
 * A `srcset` over `widths`, or null when the image cannot be resized.
 *
 * Null rather than a single-entry set on purpose: a srcset naming one candidate tells the browser
 * nothing it did not already know from `src`, and it would claim a width the file may not have.
 */
export function imageSrcSet(url: string, widths: readonly number[]): string | null {
  if (!isResizableImage(url)) return null;
  const seen = new Set<number>();
  const entries: string[] = [];
  for (const width of widths) {
    if (!Number.isFinite(width)) continue;
    const clamped = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(width)));
    if (seen.has(clamped)) continue;
    seen.add(clamped);
    entries.push(`${imageAt(url, clamped)} ${clamped}w`);
  }
  return entries.length > 0 ? entries.join(", ") : null;
}

/**
 * The candidate widths for a product tile, and the `sizes` that describes the shelf grid.
 *
 * The grid is at most four columns inside a 72rem frame, two from the small breakpoint, and one
 * on a phone. `sizes` states that so the browser can pick before layout; the widths bracket the
 * result at 1x and 2x rather than trying to name every device.
 */
export const TILE_WIDTHS = [240, 320, 480, 640, 800] as const;
export const TILE_SIZES =
  "(min-width: 1024px) 280px, (min-width: 640px) 45vw, 90vw";

/** The product page's main photograph: half of a 72rem frame on a desktop, near-full below it. */
export const HERO_WIDTHS = [400, 600, 800, 1200, 1600] as const;
export const HERO_SIZES = "(min-width: 1024px) 576px, 92vw";

/**
 * A fixed-size image — a cart thumbnail, a gallery chip — at twice its CSS box.
 *
 * These have one known size, so they take a single 2x URL rather than a srcset: a set exists to
 * let the browser choose, and here there is nothing to choose between.
 */
export function fixedImage(url: string, cssPx: number): string {
  return imageAt(url, cssPx * 2);
}
