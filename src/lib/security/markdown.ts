import { marked } from "marked";
import sanitizeHtml from "sanitize-html";

const ALLOWED_TAGS = [
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "ul",
  "ol",
  "li",
  "strong",
  "em",
  "code",
  "pre",
  "blockquote",
  "a",
  "br",
  "hr",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
];

function escapeRawHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderSafeMarkdown(markdown: string): string {
  const renderer = new marked.Renderer();
  // Disable raw HTML blocks/inline tags inside Markdown (§10 XSS)
  renderer.html = ({ text }) => escapeRawHtml(text);
  // Disallow external images completely (§10)
  renderer.image = ({ text }) => escapeRawHtml(text || "");

  const rawRendered = marked.parse(markdown || "", {
    async: false,
    gfm: true,
    breaks: true,
    renderer,
  }) as string;

  return sanitizeHtml(rawRendered, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ["href", "rel"],
    },
    allowedSchemes: ["https", "mailto"],
    allowedSchemesByTag: {
      a: ["https", "mailto"],
    },
    allowProtocolRelative: false,
    disallowedTagsMode: "discard",
    transformTags: {
      a: (_tagName, attribs) => {
        const href = (attribs.href || "").trim();
        const lower = href.toLowerCase();
        if (!lower.startsWith("https://") && !lower.startsWith("mailto:")) {
          const emptyAttribs: sanitizeHtml.Attributes = {};
          return { tagName: "span", attribs: emptyAttribs };
        }
        return {
          tagName: "a",
          attribs: {
            href,
            rel: "noopener noreferrer",
          },
        };
      },
    },
  });
}
