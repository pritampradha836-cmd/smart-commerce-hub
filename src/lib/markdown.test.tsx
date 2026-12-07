import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Markdown, MAX_MARKDOWN_LINES, parseInline, parseMarkdown } from "./markdown";

describe("parseInline", () => {
  it("returns a single text node for plain copy", () => {
    expect(parseInline("Hand stitched.")).toEqual([{ kind: "text", text: "Hand stitched." }]);
  });

  it("splits bold, italic and code out of the surrounding text", () => {
    expect(parseInline("a **b** c *d* e `f`")).toEqual([
      { kind: "text", text: "a " },
      { kind: "strong", text: "b" },
      { kind: "text", text: " c " },
      { kind: "em", text: "d" },
      { kind: "text", text: " e " },
      { kind: "code", text: "f" },
    ]);
  });

  it("parses a link", () => {
    expect(parseInline("[docs](https://example.com/a)")).toEqual([
      { kind: "link", text: "docs", href: "https://example.com/a" },
    ]);
  });

  it("renders a non-http link target as literal text instead of a link", () => {
    expect(parseInline("[x](javascript:alert)")).toEqual([
      { kind: "text", text: "[x](javascript:alert)" },
    ]);
  });

  it("leaves an unmatched marker as literal text", () => {
    expect(parseInline("2 * 3 = 6")).toEqual([{ kind: "text", text: "2 * 3 = 6" }]);
  });
});

describe("parseMarkdown", () => {
  it("returns nothing for empty source", () => {
    expect(parseMarkdown("")).toEqual([]);
    expect(parseMarkdown("\n\n  \n")).toEqual([]);
  });

  it("joins wrapped lines into one paragraph and splits on a blank line", () => {
    const blocks = parseMarkdown("one\ntwo\n\nthree");
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toEqual({ kind: "paragraph", content: [{ kind: "text", text: "one two" }] });
  });

  it("maps every heading level onto h2 or h3", () => {
    const blocks = parseMarkdown("# Top\n\n### Deeper");
    expect(blocks.map((b) => (b.kind === "heading" ? b.level : null))).toEqual([2, 3]);
  });

  it("collects bullet lists", () => {
    const blocks = parseMarkdown("- one\n* two\n+ three");
    expect(blocks).toHaveLength(1);
    expect(blocks[0].kind).toBe("bullets");
    expect(blocks[0].kind === "bullets" && blocks[0].items).toHaveLength(3);
  });

  it("collects numbered lists separately from bullets", () => {
    const blocks = parseMarkdown("- a\n\n1. one\n2) two");
    expect(blocks.map((b) => b.kind)).toEqual(["bullets", "numbers"]);
  });

  it("closes an open paragraph before a list starts", () => {
    const blocks = parseMarkdown("Intro copy\n- a bullet");
    expect(blocks.map((b) => b.kind)).toEqual(["paragraph", "bullets"]);
  });

  it("bounds the number of lines it will parse", () => {
    const source = Array.from({ length: MAX_MARKDOWN_LINES + 50 }, (_v, i) => `line ${i}\n`).join("\n");
    const blocks = parseMarkdown(source);
    expect(blocks.length).toBeLessThanOrEqual(MAX_MARKDOWN_LINES);
  });
});

describe("Markdown", () => {
  it("renders headings, emphasis, lists and links", () => {
    render(<Markdown source={"## Care\n\nWash **cold**.\n\n- Line dry\n\n[Guide](https://example.com)"} />);

    expect(screen.getByRole("heading", { name: "Care" })).toBeVisible();
    expect(screen.getByText("cold")).toBeVisible();
    expect(screen.getByRole("listitem")).toHaveTextContent("Line dry");
    expect(screen.getByRole("link", { name: "Guide" })).toHaveAttribute(
      "href",
      "https://example.com",
    );
  });

  it("does not turn merchant copy into markup", () => {
    const { container } = render(<Markdown source={"<img src=x onerror=boom>"} />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("<img src=x onerror=boom>")).toBeVisible();
  });
});
