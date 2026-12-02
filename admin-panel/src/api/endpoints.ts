import { apiRequest } from "./client";
import type {
  ArchiveResponse,
  Document,
  DocumentCreate,
  DocumentMetricsResponse,
  DocumentStatus,
  DocumentUpdate,
  LoginRequest,
  LoginResponse,
  PaginatedTemplateResponse,
  PublicPostSummary,
  PublishResponse,
  Template,
  TemplateCreate,
  TemplateUpdate,
  User,
} from "../types/cms";

export const authApi = {
  login(payload: LoginRequest): Promise<LoginResponse> {
    return apiRequest<LoginResponse>("/api/v1/auth/login", {
      method: "POST",
      body: payload,
      skipAuthRedirect: true,
    });
  },
  me(): Promise<User> {
    return apiRequest<User>("/api/v1/auth/me", {
      method: "GET",
    });
  },
};

export const templatesApi = {
  list(page = 1, size = 10): Promise<PaginatedTemplateResponse> {
    const params = new URLSearchParams({
      page: String(page),
      size: String(size),
    });
    return apiRequest<PaginatedTemplateResponse>(
      `/api/v1/templates?${params.toString()}`,
    );
  },
  getById(templateId: string): Promise<Template> {
    return apiRequest<Template>(`/api/v1/templates/${encodeURIComponent(templateId)}`);
  },
  create(payload: TemplateCreate): Promise<Template> {
    return apiRequest<Template>("/api/v1/templates", {
      method: "POST",
      body: payload,
    });
  },
  update(templateId: string, payload: TemplateUpdate): Promise<Template> {
    return apiRequest<Template>(`/api/v1/templates/${encodeURIComponent(templateId)}`, {
      method: "PUT",
      body: payload,
    });
  },
  remove(templateId: string): Promise<void> {
    return apiRequest<void>(`/api/v1/templates/${encodeURIComponent(templateId)}`, {
      method: "DELETE",
    });
  },
};

export const documentsApi = {
  list(filters?: {
    status?: DocumentStatus;
    template_id?: string;
  }): Promise<Document[]> {
    const params = new URLSearchParams();
    if (filters?.status) params.set("status", filters.status);
    if (filters?.template_id) params.set("template_id", filters.template_id);
    const query = params.toString();
    return apiRequest<Document[]>(
      `/api/v1/documents${query ? `?${query}` : ""}`,
    );
  },
  getById(documentId: string): Promise<Document> {
    return apiRequest<Document>(`/api/v1/documents/${encodeURIComponent(documentId)}`);
  },
  create(payload: DocumentCreate): Promise<Document> {
    return apiRequest<Document>("/api/v1/documents", {
      method: "POST",
      body: payload,
    });
  },
  update(documentId: string, payload: DocumentUpdate): Promise<Document> {
    return apiRequest<Document>(`/api/v1/documents/${encodeURIComponent(documentId)}`, {
      method: "PUT",
      body: payload,
    });
  },
  sendToReview(documentId: string): Promise<Document> {
    return apiRequest<Document>(
      `/api/v1/documents/${encodeURIComponent(documentId)}/review`,
      { method: "POST" },
    );
  },
  remove(documentId: string): Promise<void> {
    return apiRequest<void>(`/api/v1/documents/${encodeURIComponent(documentId)}`, {
      method: "DELETE",
    });
  },
};

export const publishingApi = {
  publish(documentId: string): Promise<PublishResponse> {
    return apiRequest<PublishResponse>(
      `/api/v1/publish/${encodeURIComponent(documentId)}`,
      { method: "POST" },
    );
  },
  archive(documentId: string): Promise<ArchiveResponse> {
    return apiRequest<ArchiveResponse>(
      `/api/v1/archive/${encodeURIComponent(documentId)}`,
      { method: "POST" },
    );
  },
  getMetrics(documentId: string): Promise<DocumentMetricsResponse> {
    return apiRequest<DocumentMetricsResponse>(
      `/api/v1/metrics/${encodeURIComponent(documentId)}`,
    );
  },
  listPublicPosts(): Promise<PublicPostSummary[]> {
    return apiRequest<PublicPostSummary[]>("/api/v1/public/posts");
  },
};
