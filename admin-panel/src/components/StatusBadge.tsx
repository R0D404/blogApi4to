import type { DocumentStatus } from "../types/cms";

const STATUS_META: Record<
  DocumentStatus,
  { label: string; className: string }
> = {
  BORRADOR: { label: "Borrador", className: "badge-draft" },
  EN_REVISION: { label: "En Revisión", className: "badge-review" },
  PUBLICADO: { label: "Publicado", className: "badge-published" },
  ARCHIVADO: { label: "Archivado", className: "badge-archived" },
};

export function StatusBadge({ status }: { status: DocumentStatus }) {
  const meta = STATUS_META[status] ?? {
    label: status,
    className: "badge-draft",
  };
  return <span className={`status-badge ${meta.className}`}>{meta.label}</span>;
}
