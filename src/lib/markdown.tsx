// A deliberately small Markdown renderer for `product.description_markdown`.
//
// Merchants author product copy as Markdown, so rendering it as a single flat
// paragraph throws away the structure they wrote. This supports the subset that
// product copy actually uses: headings, paragraphs, bullet and numbered lists, bold,
// italic, inline code, and links.
//
// It builds React elements. It NEVER uses `dangerouslySetInnerHTML` and never emits
// raw HTML from the source, so merchant copy cannot inject markup into the storefront.
// Link targets are restricted to http(s) — a `javascript:` href is rendered as plain
// text instead of a link.
//
// Anything outside the subset (tables, images, block quotes, HTML) is shown as its
// literal source text rather than silently dropped: the merchant can see that it did
// not render, instead of wondering where their content went.

import type { ReactNode } from "react";

/** Bounds the parse. Product copy far past this is a data problem, not a render problem. */
export const MAX_MARKDOWN_LINES = 500;
export const MAX_INLINE_TOKENS = 200;

export type InlineNode =
  | { kind: "text"; text: string }
  | { kind: "strong"; text: string }
  | { kind: "em"; text: string }
  | { kind: "code"; text: string }
  | { kind: "link"; text: string; href: string };

export type Block =
  | { kind: "heading"; level: 2 | 3; content: InlineNode[] }
  | { kind: "paragraph"; content: InlineNode[] }
  | { kind: "bullets"; items: InlineNode[][] }
  | { kind: "numbers"; items: InlineNode[][] };

const INLINE_PATTERN =
  /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/;

function isSafeHref(href: string): boolean {
  return /^https?:\/\//i.test(href);
}

/** Split one line of source into inline nodes. Unmatched markers stay literal text. */
export function parseInline(source: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let rest = source;

  for (let token = 0; token < MAX_INLINE_TOKENS && rest.length > 0; token++) {
    const match = INLINE_PATTERN.exec(rest);
    if (match === null || match.index === undefined) break;

    if (match.index > 0) {
      nodes.push({ kind: "text", text: rest.slice(0, match.index) });
    }
    const raw = match[0];

    if (raw.startsWith("**")) {
      nodes.push({ kind: "strong", text: raw.slice(2, -2) });
    } else if (raw.startsWith("`")) {
      nodes.push({ kind: "code", text: raw.slice(1, -1) });
    } else if (raw.startsWith("[")) {
      const split = raw.indexOf("](");
      const text = raw.slice(1, split);
      const href = raw.slice(split + 2, -1);
      if (isSafeHref(href)) {
        nodes.push({ kind: "link", text, href });
      } else {
        nodes.push({ kind: "text", text: raw });
      }
    } else {
      nodes.push({ kind: "em", text: raw.slice(1, -1) });
    }

    rest = rest.slice(match.index + raw.length);
  }

  if (rest.length > 0) {
    nodes.push({ kind: "text", text: rest });
  }
  return nodes;
}

/** Parse Markdown source into the supported block subset. */
export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source
    .replace(/\r\n/g, "\n")
    .split("\n")
    .slice(0, MAX_MARKDOWN_LINES);

  let paragraph: string[] = [];
  let bullets: string[] = [];
  let numbers: string[] = [];

  function flushParagraph(): void {
    if (paragraph.length === 0) return;
    blocks.push({
      kind: "paragraph",
      content: parseInline(paragraph.join(" ")),
    });
    paragraph = [];
  }
  function flushBullets(): void {
    if (bullets.length === 0) return;
    blocks.push({ kind: "bullets", items: bullets.map(parseInline) });
    bullets = [];
  }
  function flushNumbers(): void {
    if (numbers.length === 0) return;
    blocks.push({ kind: "numbers", items: numbers.map(parseInline) });
    numbers = [];
  }
  function flushAll(): void {
    flushParagraph();
    flushBullets();
    flushNumbers();
  }

  for (const line of lines) {
    const trimmed = line.trim();

    if (trimmed.length === 0) {
      flushAll();
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading !== null) {
      flushAll();
      // Everything h1..h6 in merchant copy renders as h2/h3: the page already owns its
      // own h1, and a merchant-authored h1 would break the document outline.
      blocks.push({
        kind: "heading",
        level: heading[1].length <= 2 ? 2 : 3,
        content: parseInline(heading[2]),
      });
      continue;
    }

    const bullet = /^[-*+]\s+(.*)$/.exec(trimmed);
    if (bullet !== null) {
      flushParagraph();
      flushNumbers();
      bullets.push(bullet[1]);
      continue;
    }

    const numbered = /^\d+[.)]\s+(.*)$/.exec(trimmed);
    if (numbered !== null) {
      flushParagraph();
      flushBullets();
      numbers.push(numbered[1]);
      continue;
    }

    flushBullets();
    flushNumbers();
    paragraph.push(trimmed);
  }

  flushAll();
  return blocks;
}

function renderInline(nodes: InlineNode[]): ReactNode[] {
  return nodes.map((node, index) => {
    switch (node.kind) {
      case "strong":
        return <strong key={index}>{node.text}</strong>;
      case "em":
        return <em key={index}>{node.text}</em>;
      case "code":
        return (
          <code
            key={index}
            className="rounded bg-muted px-1 py-0.5 text-[0.9em]"
          >
            {node.text}
          </code>
        );
      case "link":
        return (
          <a
            key={index}
            className="text-primary underline"
            href={node.href}
            rel="noreferrer noopener"
            target="_blank"
          >
            {node.text}
          </a>
        );
      default:
        return <span key={index}>{node.text}</span>;
    }
  });
}

export function Markdown({ source }: { source: string }) {
  const blocks = parseMarkdown(source);

  return (
    <div className="space-y-4 text-base leading-7 text-muted-foreground">
      {blocks.map((block, index) => {
        if (block.kind === "heading") {
          const className =
            block.level === 2
              ? "text-base font-semibold text-foreground"
              : "text-sm font-medium text-foreground";
          return block.level === 2 ? (
            <h2 key={index} className={className}>
              {renderInline(block.content)}
            </h2>
          ) : (
            <h3 key={index} className={className}>
              {renderInline(block.content)}
            </h3>
          );
        }
        if (block.kind === "bullets") {
          return (
            <ul key={index} className="list-disc space-y-1 pl-5">
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{renderInline(item)}</li>
              ))}
            </ul>
          );
        }
        if (block.kind === "numbers") {
          return (
            <ol key={index} className="list-decimal space-y-1 pl-5">
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{renderInline(item)}</li>
              ))}
            </ol>
          );
        }
        return <p key={index}>{renderInline(block.content)}</p>;
      })}
    </div>
  );
}
