export interface CanvasBlock {
  type: string;
  content: unknown;
  order: number;
}

export interface PublicPostSummary {
  document_id: string;
  slug: string;
  title: string;
  template_id: string;
  metadata_values: Record<string, unknown>;
  published_at: string | null;
  views_total: number;
}

export interface PublicPostDetail {
  document_id: string;
  slug: string;
  title: string;
  canvas_blocks: CanvasBlock[];
  metadata_values: Record<string, unknown>;
  frozen_template: unknown | null;
  published_at: string | null;
  views_total: number;
}

export interface PublicPostsFetchResult {
  posts: PublicPostSummary[];
  apiReachable: boolean;
  errorReason?: string;
}

const DEFAULT_TIMEOUT_MS = 5000;

export function getApiBaseUrl(): string {
  const raw =
    (typeof process !== "undefined" ? process.env.PUBLIC_API_URL : undefined) ||
    import.meta.env.PUBLIC_API_URL ||
    "http://127.0.0.1:8000";
  return raw.trim().replace(/\/+$/, "");
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} (${response.statusText})`);
    }

    return (await response.json()) as T;
  } finally {
    clearTimeout(timeoutId);
  }
}

function sortPostsByPublishedDateDesc(
  posts: PublicPostSummary[],
): PublicPostSummary[] {
  return [...posts].sort((a, b) => {
    const timeA = a.published_at ? new Date(a.published_at).getTime() : 0;
    const timeB = b.published_at ? new Date(b.published_at).getTime() : 0;
    return (Number.isNaN(timeB) ? 0 : timeB) - (Number.isNaN(timeA) ? 0 : timeA);
  });
}

export async function fetchPublicPostsWithStatus(): Promise<PublicPostsFetchResult> {
  const apiUrl = getApiBaseUrl();
  const endpoint = `${apiUrl}/api/v1/public/posts`;

  try {
    const data = await fetchJsonWithTimeout<unknown>(endpoint);
    if (!Array.isArray(data)) {
      console.warn(
        `[blog-astro] Respuesta inesperada en ${endpoint}: se esperaba un arreglo.`,
      );
      return {
        posts: [],
        apiReachable: false,
        errorReason: "Formato de respuesta inválido",
      };
    }

    return {
      posts: sortPostsByPublishedDateDesc(data as PublicPostSummary[]),
      apiReachable: true,
    };
  } catch (error) {
    const reason =
      error instanceof Error ? error.message : "Error de red desconocido";
    console.warn(
      `[blog-astro] No se pudo conectar con ${endpoint} durante el build: ${reason}`,
    );
    return {
      posts: [],
      apiReachable: false,
      errorReason: reason,
    };
  }
}

export async function fetchPublicPosts(): Promise<PublicPostSummary[]> {
  const result = await fetchPublicPostsWithStatus();
  return result.posts;
}

export async function fetchPublicPostBySlug(
  slug: string,
): Promise<PublicPostDetail | null> {
  const apiUrl = getApiBaseUrl();
  const endpoint = `${apiUrl}/api/v1/public/posts/${encodeURIComponent(slug)}`;

  try {
    const data = await fetchJsonWithTimeout<PublicPostDetail>(endpoint);
    if (!data || typeof data !== "object" || !data.slug) {
      return null;
    }
    return data;
  } catch (error) {
    const reason =
      error instanceof Error ? error.message : "Error de red desconocido";
    console.warn(
      `[blog-astro] No se pudo obtener el artículo "${slug}" desde ${endpoint}: ${reason}`,
    );
    return null;
  }
}
