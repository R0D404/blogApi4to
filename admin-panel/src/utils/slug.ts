const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Convierte cualquier título en un slug válido según ^[a-z0-9]+(?:-[a-z0-9]+)*$.
 */
export function generateSlug(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

export function isValidSlug(slug: string): boolean {
  return SLUG_REGEX.test(slug);
}

/**
 * Extrae una representación de texto segura de CanvasBlock.content
 * (soporta string directo u objetos simples en documentos externos).
 */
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
    if (typeof obj.url === "string") return obj.url;
    if (typeof obj.markdown === "string") return obj.markdown;
    return JSON.stringify(content, null, 2);
  }
  return "";
}
