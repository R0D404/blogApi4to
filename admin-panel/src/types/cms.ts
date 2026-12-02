export type DocumentStatus =
  | "BORRADOR"
  | "EN_REVISION"
  | "PUBLICADO"
  | "ARCHIVADO";

export type MetadataExpectedType =
  | "string"
  | "number"
  | "boolean"
  | "date"
  | "url";

export interface MetadataContractItem {
  field_key: string;
  expected_type: string;
  is_required: boolean;
}

export interface Template {
  template_id: string;
  name: string;
  target_type: string;
  is_default: boolean;
  metadata_contract: MetadataContractItem[];
  allow_published_edit: boolean;
}

export interface TemplateCreate {
  name: string;
  target_type: string;
  is_default: boolean;
  metadata_contract: MetadataContractItem[];
  allow_published_edit: boolean;
}

export interface TemplateUpdate {
  name?: string;
  is_default?: boolean;
  metadata_contract?: MetadataContractItem[];
  allow_published_edit?: boolean;
}

export interface PaginatedTemplateResponse {
  total: number;
  page: number;
  size: number;
  items: Template[];
}

export type CanvasBlockType =
  | "HEADING"
  | "PARAGRAPH"
  | "MARKDOWN"
  | "CODE"
  | "IMAGE";

export interface CanvasBlock {
  type: string;
  content: unknown;
  order: number;
}

export interface Document {
  document_id: string;
  slug: string;
  title: string;
  status: DocumentStatus;
  template_id: string;
  canvas_blocks: CanvasBlock[];
  metadata_values: Record<string, unknown>;
  frozen_template?: unknown | null;
  published_at?: string | null;
}

export interface DocumentCreate {
  title: string;
  slug: string;
  template_id: string;
  canvas_blocks: CanvasBlock[];
  metadata_values: Record<string, unknown>;
}

export interface DocumentUpdate {
  title?: string;
  slug?: string;
  canvas_blocks?: CanvasBlock[];
  metadata_values?: Record<string, unknown>;
}

export interface GA4Metrics {
  users: number | null;
  sessions: number | null;
}

export interface GSCMetrics {
  clicks: number | null;
  impressions: number | null;
  ctr: number | null;
}

export interface DocumentMetricsResponse {
  document_id: string;
  views_total: number;
  ga4: GA4Metrics | null;
  gsc: GSCMetrics | null;
}

export interface PublishResponse {
  message: string;
  document_id: string;
  status: DocumentStatus;
  published_at: string;
  frozen_template: unknown;
  webhook_status: string;
}

export interface ArchiveResponse {
  message: string;
  document_id: string;
  status: DocumentStatus;
  webhook_status: string;
}

export interface User {
  id: number;
  username: string;
  role: string;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  username: string;
  role: string;
}

export interface PublicPostSummary {
  document_id: string;
  slug: string;
  title: string;
  template_id: string;
  metadata_values: Record<string, unknown>;
  published_at?: string | null;
  views_total: number;
}
