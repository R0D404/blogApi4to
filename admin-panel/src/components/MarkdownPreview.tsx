import { useMemo } from "react";
import { marked } from "marked";
import DOMPurify from "dompurify";

export function MarkdownPreview({ content }: { content: string }) {
  const sanitizedHtml = useMemo(() => {
    if (!content.trim()) return "";
    const parsed = marked.parse(content, {
      async: false,
      breaks: true,
      gfm: true,
    }) as string;
    return DOMPurify.sanitize(parsed);
  }, [content]);

  if (!sanitizedHtml) {
    return <p className="preview-empty-block">Bloque Markdown vacío...</p>;
  }

  return (
    <div
      className="preview-markdown"
      dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
    />
  );
}
