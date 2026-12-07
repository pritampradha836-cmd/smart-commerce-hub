import { describe, expect, it } from "vitest";

import {
  fixedImage,
  imageAt,
  imageSrcSet,
  isResizableImage,
  TILE_WIDTHS,
} from "./productImage";

const PLATFORM = "/!img/tok3n";

describe("isResizableImage", () => {
  it("accepts a platform image path", () => {
    expect(isResizableImage(PLATFORM)).toBe(true);
  });

  it("refuses an absolute URL, even one pointing at the same host", () => {
    // A merchant may put any address in a gallery. Appending a width to someone else's URL
    // produces a 404, not a smaller picture.
    expect(isResizableImage("https://example.com/photo.jpg")).toBe(false);
    expect(isResizableImage("https://shop.example.com/!img/tok3n")).toBe(false);
  });

  it("refuses a URL that already names a width", () => {
    expect(isResizableImage(`${PLATFORM}/480`)).toBe(false);
  });

  it("refuses a path carrying a query or fragment", () => {
    expect(isResizableImage(`${PLATFORM}?w=100`)).toBe(false);
    expect(isResizableImage(`${PLATFORM}#top`)).toBe(false);
  });
});

describe("imageAt", () => {
  it("appends the width as a path segment", () => {
    expect(imageAt(PLATFORM, 480)).toBe(`${PLATFORM}/480`);
  });

  it("returns anything it cannot resize untouched", () => {
    const external = "https://example.com/photo.jpg";
    expect(imageAt(external, 480)).toBe(external);
  });

  it("never appends a second width", () => {
    const once = imageAt(PLATFORM, 480);
    expect(imageAt(once, 800)).toBe(once);
  });

  it("clamps to the range the server accepts, and rounds", () => {
    expect(imageAt(PLATFORM, 99999)).toBe(`${PLATFORM}/4000`);
    expect(imageAt(PLATFORM, 0)).toBe(`${PLATFORM}/1`);
    expect(imageAt(PLATFORM, 480.6)).toBe(`${PLATFORM}/481`);
  });

  it("returns the URL untouched for a width that is not a number", () => {
    expect(imageAt(PLATFORM, Number.NaN)).toBe(PLATFORM);
    expect(imageAt(PLATFORM, Number.POSITIVE_INFINITY)).toBe(PLATFORM);
  });
});

describe("imageSrcSet", () => {
  it("emits a w-descriptor per width", () => {
    expect(imageSrcSet(PLATFORM, [200, 400])).toBe(
      `${PLATFORM}/200 200w, ${PLATFORM}/400 400w`,
    );
  });

  it("drops duplicates, including ones created by clamping", () => {
    expect(imageSrcSet(PLATFORM, [400, 400])).toBe(`${PLATFORM}/400 400w`);
    expect(imageSrcSet(PLATFORM, [5000, 9000])).toBe(`${PLATFORM}/4000 4000w`);
  });

  it("is null for an image it cannot resize", () => {
    // Null rather than a one-entry set: a srcset naming a single candidate tells the browser
    // nothing `src` did not, and would claim a width the file may not have.
    expect(imageSrcSet("https://example.com/photo.jpg", TILE_WIDTHS)).toBeNull();
  });

  it("is null when no width survives", () => {
    expect(imageSrcSet(PLATFORM, [])).toBeNull();
    expect(imageSrcSet(PLATFORM, [Number.NaN])).toBeNull();
  });
});

describe("fixedImage", () => {
  it("asks for twice the CSS box, for a hi-DPI screen", () => {
    expect(fixedImage(PLATFORM, 80)).toBe(`${PLATFORM}/160`);
  });

  it("leaves an image it cannot resize alone", () => {
    const external = "https://example.com/photo.jpg";
    expect(fixedImage(external, 80)).toBe(external);
  });
});
