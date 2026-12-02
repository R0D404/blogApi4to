export const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

export const TOKEN_STORAGE_KEY = "r0d404_cms_token";
export const USER_STORAGE_KEY = "r0d404_cms_user";

export class ApiError extends Error {
  readonly status: number;
  readonly rawDetail?: unknown;

  constructor(status: number, message: string, rawDetail?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.rawDetail = rawDetail;
  }
}

let onUnauthorizedCallback: (() => void) | null = null;

export function registerUnauthorizedHandler(handler: () => void): void {
  onUnauthorizedCallback = handler;
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function clearStoredSession(): void {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function generateUuidV4(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const rand = Math.floor(Math.random() * 16);
    const value = char === "x" ? rand : (rand & 0x3) | 0x8;
    return value.toString(16);
  });
}

function requiresIdempotencyKey(method: string, path: string): boolean {
  if (method.toUpperCase() !== "POST") return false;
  const cleanPath = path.split("?")[0].replace(/\/+$/, "");
  return (
    cleanPath === "/api/v1/templates" ||
    cleanPath === "/api/v1/documents" ||
    cleanPath.startsWith("/api/v1/publish/")
  );
}

interface PydanticValidationItem {
  loc?: Array<string | number>;
  msg?: string;
  type?: string;
}

function translateDetailString(detail: string, status: number): string {
  if (detail === "Invalid username or password.") {
    return "Usuario o contraseña incorrectos.";
  }
  if (detail.includes("Field 'target_type' is immutable")) {
    return "Conflicto (409): El campo 'target_type' es inmutable y no puede modificarse tras la creación.";
  }
  if (detail.includes("Cannot delete the last existing template")) {
    return "Conflicto (409): No puedes eliminar la última plantilla existente.";
  }
  if (detail.includes("Cannot delete default template")) {
    return "Conflicto (409): No puedes eliminar la plantilla por defecto sin otra disponible para reasignar.";
  }
  if (detail.startsWith("Template with name '")) {
    return `Conflicto (409): Ya existe una plantilla con ese nombre (${detail}).`;
  }
  if (detail.startsWith("Document with slug '")) {
    return `Conflicto (409): Ya existe una entrada con ese slug (${detail}).`;
  }
  if (detail.includes("Missing required metadata fields:")) {
    const fields = detail.split("Missing required metadata fields:")[1]?.trim() || "";
    return `No se puede enviar a revisión: faltan metadatos obligatorios (${fields}).`;
  }
  if (detail.includes("Only documents in 'BORRADOR' can be deleted")) {
    return "Conflicto (409): Solo se pueden eliminar entradas en estado BORRADOR.";
  }
  if (detail.includes("It must be in 'EN_REVISION'")) {
    return "Conflicto (409): La entrada debe estar en estado EN_REVISION para poder publicarse.";
  }
  if (detail.includes("Only 'PUBLICADO' documents can be archived")) {
    return "Conflicto (409): Solo se pueden archivar entradas en estado PUBLICADO.";
  }
  if (detail.includes("does not exist")) {
    return `Referencia inválida: ${detail}`;
  }
  if (status === 404) {
    return `Recurso no encontrado (404): ${detail}`;
  }
  return detail;
}

function parseFastApiError(status: number, body: unknown): string {
  if (body && typeof body === "object" && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;

    if (typeof detail === "string") {
      return translateDetailString(detail, status);
    }

    if (Array.isArray(detail)) {
      const messages = detail.map((item) => {
        const entry = item as PydanticValidationItem;
        const pathParts = Array.isArray(entry.loc)
          ? entry.loc.filter((part) => part !== "body")
          : [];
        const fieldLabel = pathParts.length > 0 ? pathParts.join(".") : "campo";
        const msg = entry.msg || "Valor inválido";
        return `${fieldLabel}: ${msg}`;
      });
      return `Error de validación (${status}): ${messages.join(" · ")}`;
    }
  }

  switch (status) {
    case 401:
      return "Sesión expirada o credenciales inválidas (401).";
    case 403:
      return "No tienes permisos suficientes para realizar esta acción (403).";
    case 404:
      return "El recurso solicitado no existe (404).";
    case 409:
      return "Conflicto de estado o duplicidad en el servidor (409).";
    case 422:
      return "Los datos enviados no cumplen con el contrato esperado (422).";
    default:
      return `Error inesperado del servidor (HTTP ${status}).`;
  }
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  skipAuthRedirect?: boolean;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const method = options.method || "GET";
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...options.headers,
  };

  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const token = getStoredToken();
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  if (requiresIdempotencyKey(method, path) && !headers["Idempotency-Key"]) {
    headers["Idempotency-Key"] = generateUuidV4();
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(
      0,
      `No se pudo conectar con la API en ${API_BASE_URL}. Verifica que el backend esté activo.`,
    );
  }

  const contentType = response.headers.get("content-type") || "";
  const hasJson = contentType.includes("application/json");
  let parsedBody: unknown = null;

  if (response.status !== 204 && hasJson) {
    try {
      parsedBody = await response.json();
    } catch {
      parsedBody = null;
    }
  }

  if (!response.ok) {
    if (response.status === 401 && !options.skipAuthRedirect) {
      clearStoredSession();
      if (onUnauthorizedCallback) {
        onUnauthorizedCallback();
      } else if (window.location.pathname !== "/login") {
        window.location.assign("/login");
      }
    }

    const message = parseFastApiError(response.status, parsedBody);
    const detail =
      parsedBody && typeof parsedBody === "object" && "detail" in parsedBody
        ? (parsedBody as { detail: unknown }).detail
        : parsedBody;

    throw new ApiError(response.status, message, detail);
  }

  return parsedBody as T;
}
