import { marked } from "marked";
import sanitizeHtml from "sanitize-html";
import type { CanvasBlock } from "./api";

export type NormalizedBlockType =
  | "HEADING"
  | "PARAGRAPH"
  | "MARKDOWN"
  | "CODE"
  | "IMAGE"
  | "UNKNOWN";

export interface ImageBlockData {
  url: string;
  alt: string;
  caption?: string;
}

export interface MetadataEntry {
  key: string;
  value: string;
}

export function withBase(path = "/"): string {
  const base = import.meta.env.BASE_URL || "/";
  const normalizedBase = base.endsWith("/") ? base : `${base}/`;
  const cleanPath = path.replace(/^\/+/, "");
  return cleanPath ? `${normalizedBase}${cleanPath}` : normalizedBase;
}

export function formatSpanishDate(isoDate: string | null | undefined): string {
  if (!isoDate) return "Sin fecha";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "Sin fecha";
  return new Intl.DateTimeFormat("es-ES", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
}

export function normalizeBlockType(rawType: string): NormalizedBlockType {
  const upper = (rawType || "").trim().toUpperCase();
  if (
    upper === "HEADING" ||
    upper === "PARAGRAPH" ||
    upper === "MARKDOWN" ||
    upper === "CODE" ||
    upper === "IMAGE"
  ) {
    return upper;
  }
  return "UNKNOWN";
}

export function extractBlockText(content: unknown): string {
  if (typeof content === "string") {
    return content;
  }
  if (typeof content === "number" || typeof content === "boolean") {
    return String(content);
  }
  if (content && typeof content === "object") {
    const obj = content as Record<string, unknown>;
    if (typeof obj.text === "string") return obj.text;
    if (typeof obj.code === "string") return obj.code;
    if (typeof obj.markdown === "string") return obj.markdown;
    if (typeof obj.content === "string") return obj.content;
    if (typeof obj.url === "string") return obj.url;
    return JSON.stringify(content, null, 2);
  }
  return "";
}

function isSafeImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function extractImageBlock(
  content: unknown,
  fallbackAlt: string,
): ImageBlockData | null {
  if (typeof content === "string") {
    const url = content.trim();
    return isSafeImageUrl(url) ? { url, alt: fallbackAlt } : null;
  }

  if (content && typeof content === "object") {
    const obj = content as Record<string, unknown>;
    const rawUrl =
      typeof obj.url === "string"
        ? obj.url
        : typeof obj.src === "string"
          ? obj.src
          : "";
    const url = rawUrl.trim();
    if (!isSafeImageUrl(url)) return null;

    const alt =
      typeof obj.alt === "string" && obj.alt.trim()
        ? obj.alt.trim()
        : fallbackAlt;
    const caption =
      typeof obj.caption === "string" && obj.caption.trim()
        ? obj.caption.trim()
        : undefined;

    return { url, alt, caption };
  }

  return null;
}

export function sortCanvasBlocks(blocks: CanvasBlock[] | undefined): CanvasBlock[] {
  if (!Array.isArray(blocks)) return [];
  return [...blocks].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function calculateReadingTimeMinutes(
  blocks: CanvasBlock[] | undefined,
): number {
  const sorted = sortCanvasBlocks(blocks);
  const parts: string[] = [];

  for (const block of sorted) {
    const type = normalizeBlockType(block.type);
    if (type === "IMAGE") continue;
    const text = extractBlockText(block.content);
    if (text.trim()) {
      parts.push(text);
    }
  }

  const combined = parts.join(" ").replace(/[`*_#>\[\]()~-]/g, " ");
  const words = combined
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  return Math.max(1, Math.ceil(words / 200));
}

export function renderMarkdownSafe(markdown: string): string {
  if (!markdown.trim()) return "";

  const rawHtml = marked.parse(markdown, {
    async: false,
    gfm: true,
    breaks: true,
  }) as string;

  return sanitizeHtml(rawHtml, {
    allowedTags: [
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "p",
      "br",
      "hr",
      "ul",
      "ol",
      "li",
      "blockquote",
      "pre",
      "code",
      "strong",
      "b",
      "em",
      "i",
      "del",
      "s",
      "a",
      "img",
      "table",
      "thead",
      "tbody",
      "tr",
      "th",
      "td",
    ],
    allowedAttributes: {
      a: ["href", "title", "target", "rel"],
      img: ["src", "alt", "title", "width", "height", "loading"],
      code: ["class"],
      th: ["align"],
      td: ["align"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    transformTags: {
      a: (tagName, attribs) => {
        const href = attribs.href || "";
        const isExternal =
          href.startsWith("http://") || href.startsWith("https://");
        return {
          tagName,
          attribs: {
            ...attribs,
            ...(isExternal
              ? { target: "_blank", rel: "noopener noreferrer" }
              : {}),
          },
        };
      },
      img: (tagName, attribs) => ({
        tagName,
        attribs: {
          ...attribs,
          loading: attribs.loading || "lazy",
        },
      }),
    },
  });
}

function formatMetadataValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) {
    return value
      .map((item) => formatMetadataValue(item))
      .filter(Boolean)
      .join(", ");
  }
  if (typeof value === "boolean") {
    return value ? "Sí" : "No";
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return String(value).trim();
}

export function extractMetadataEntries(
  metadataValues: Record<string, unknown> | null | undefined,
): MetadataEntry[] {
  if (!metadataValues || typeof metadataValues !== "object") return [];

  const entries: MetadataEntry[] = [];
  for (const [key, rawVal] of Object.entries(metadataValues)) {
    const formatted = formatMetadataValue(rawVal);
    if (formatted) {
      entries.push({ key, value: formatted });
    }
  }
  return entries;
}

export function normalizeSearchText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function buildMetadataSearchText(
  metadataValues: Record<string, unknown> | null | undefined,
): string {
  const entries = extractMetadataEntries(metadataValues);
  const raw = entries.map((entry) => `${entry.key} ${entry.value}`).join(" ");
  return normalizeSearchText(raw);
}
