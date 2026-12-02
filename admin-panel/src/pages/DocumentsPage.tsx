import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Archive,
  BarChart3,
  Edit3,
  Eye,
  Plus,
  Search,
  Send,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { ApiError } from "../api/client";
import { documentsApi, publishingApi, templatesApi } from "../api/endpoints";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { StatusBadge } from "../components/StatusBadge";
import { useToast } from "../context/ToastContext";
import type { Document, DocumentStatus, Template } from "../types/cms";

type FilterTab = "TODOS" | DocumentStatus;

const TABS: Array<{ key: FilterTab; label: string }> = [
  { key: "TODOS", label: "Todos" },
  { key: "BORRADOR", label: "Borradores" },
  { key: "EN_REVISION", label: "En Revisión" },
  { key: "PUBLICADO", label: "Publicados" },
  { key: "ARCHIVADO", label: "Archivados" },
];

export function DocumentsPage() {
  const { showToast, showWebhookToast } = useToast();
  const navigate = useNavigate();

  const [documents, setDocuments] = useState<Document[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<FilterTab>("TODOS");
  const [searchQuery, setSearchQuery] = useState("");
  const [templateFilter, setTemplateFilter] = useState("");
  const [busyDocId, setBusyDocId] = useState<string | null>(null);

  const [confirmState, setConfirmState] = useState<{
    type: "delete" | "archive";
    doc: Document;
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [docsRes, templatesRes] = await Promise.all([
        documentsApi.list(),
        templatesApi.list(1, 100),
      ]);
      setDocuments(docsRes);
      setTemplates(templatesRes.items);
    } catch (err) {
      showToast(
        err instanceof ApiError
          ? err.message
          : "No se pudieron cargar las entradas.",
        "error",
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const templateMap = useMemo(() => {
    const map = new Map<string, Template>();
    for (const t of templates) {
      map.set(t.template_id, t);
    }
    return map;
  }, [templates]);

  const countsByStatus = useMemo(() => {
    const counts: Record<FilterTab, number> = {
      TODOS: documents.length,
      BORRADOR: 0,
      EN_REVISION: 0,
      PUBLICADO: 0,
      ARCHIVADO: 0,
    };
    for (const doc of documents) {
      counts[doc.status] += 1;
    }
    return counts;
  }, [documents]);

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      if (activeTab !== "TODOS" && doc.status !== activeTab) return false;
      if (templateFilter && doc.template_id !== templateFilter) return false;
      if (q) {
        const matchesTitle = doc.title.toLowerCase().includes(q);
        const matchesSlug = doc.slug.toLowerCase().includes(q);
        if (!matchesTitle && !matchesSlug) return false;
      }
      return true;
    });
  }, [documents, activeTab, templateFilter, searchQuery]);

  async function handleSendToReview(doc: Document) {
    setBusyDocId(doc.document_id);
    try {
      const updated = await documentsApi.sendToReview(doc.document_id);
      setDocuments((prev) =>
        prev.map((item) =>
          item.document_id === updated.document_id ? updated : item,
        ),
      );
      showToast(
        `"${updated.title}" pasó a estado EN_REVISION.`,
        "success",
      );
    } catch (err) {
      showToast(
        err instanceof ApiError
          ? err.message
          : "Error al enviar la entrada a revisión.",
        "error",
      );
    } finally {
      setBusyDocId(null);
    }
  }

  async function handlePublish(doc: Document) {
    setBusyDocId(doc.document_id);
    try {
      const res = await publishingApi.publish(doc.document_id);
      setDocuments((prev) =>
        prev.map((item) =>
          item.document_id === doc.document_id
            ? {
                ...item,
                status: res.status,
                published_at: res.published_at,
                frozen_template: res.frozen_template,
              }
            : item,
        ),
      );
      showWebhookToast(`Entrada "${doc.title}" publicada`, res.webhook_status);
    } catch (err) {
      showToast(
        err instanceof ApiError
          ? err.message
          : "No se pudo publicar la entrada.",
        "error",
      );
    } finally {
      setBusyDocId(null);
    }
  }

  async function handleConfirmAction() {
    if (!confirmState) return;
    const { type, doc } = confirmState;
    setBusyDocId(doc.document_id);

    try {
      if (type === "delete") {
        await documentsApi.remove(doc.document_id);
        setDocuments((prev) =>
          prev.filter((item) => item.document_id !== doc.document_id),
        );
        showToast(`Borrador "${doc.title}" eliminado.`, "success");
      } else {
        const res = await publishingApi.archive(doc.document_id);
        setDocuments((prev) =>
          prev.map((item) =>
            item.document_id === doc.document_id
              ? { ...item, status: res.status }
              : item,
          ),
        );
        showWebhookToast(`Entrada "${doc.title}" archivada`, res.webhook_status);
      }
      setConfirmState(null);
    } catch (err) {
      showToast(
        err instanceof ApiError
          ? err.message
          : "No se pudo completar la acción.",
        "error",
      );
      setConfirmState(null);
    } finally {
      setBusyDocId(null);
    }
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Gestor de Entradas</h1>
          <p className="page-subtitle">
            Administra borradores, revisiones, publicaciones y archivos del blog.
          </p>
        </div>
        <div className="page-actions">
          <Link to="/documents/new" className="btn btn-primary">
            <Plus size={16} aria-hidden="true" />
            <span>Nueva entrada</span>
          </Link>
        </div>
      </div>

      <div className="panel">
        <div className="filter-tabs" role="tablist" aria-label="Filtrar por estado">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              className={`filter-tab ${
                activeTab === tab.key ? "filter-tab-active" : ""
              }`}
              onClick={() => setActiveTab(tab.key)}
            >
              <span>{tab.label}</span>
              <span className="tab-count">{countsByStatus[tab.key]}</span>
            </button>
          ))}
        </div>

        <search className="filters-bar">
          <div className="search-input-wrap">
            <Search size={16} className="search-icon" aria-hidden="true" />
            <label htmlFor="doc-search" className="sr-only">
              Buscar por título o slug
            </label>
            <input
              id="doc-search"
              type="search"
              placeholder="Buscar por título o slug..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="template-filter-wrap">
            <label htmlFor="doc-template-filter" className="sr-only">
              Filtrar por plantilla
            </label>
            <select
              id="doc-template-filter"
              value={templateFilter}
              onChange={(e) => setTemplateFilter(e.target.value)}
            >
              <option value="">Todas las plantillas</option>
              {templates.map((t) => (
                <option key={t.template_id} value={t.template_id}>
                  {t.name} ({t.target_type})
                </option>
              ))}
            </select>
          </div>
        </search>

        {loading ? (
          <div className="empty-state">Cargando entradas...</div>
        ) : filteredDocuments.length === 0 ? (
          <div className="empty-state">
            <p>No hay entradas que coincidan con los filtros actuales.</p>
            {documents.length === 0 ? (
              <Link to="/documents/new" className="btn btn-primary btn-sm">
                Crear primera entrada
              </Link>
            ) : null}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Entrada</th>
                  <th>Plantilla</th>
                  <th>Estado</th>
                  <th>Bloques</th>
                  <th className="col-actions">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filteredDocuments.map((doc) => {
                  const tmpl = templateMap.get(doc.template_id);
                  const isBusy = busyDocId === doc.document_id;

                  return (
                    <tr key={doc.document_id}>
                      <td>
                        <div className="cell-primary">{doc.title}</div>
                        <div className="cell-secondary">/{doc.slug}</div>
                      </td>
                      <td>
                        <span className="chip">
                          {tmpl ? tmpl.name : doc.template_id.slice(0, 8)}
                        </span>
                      </td>
                      <td>
                        <StatusBadge status={doc.status} />
                      </td>
                      <td>
                        <span className="cell-secondary">
                          {doc.canvas_blocks.length}{" "}
                          {doc.canvas_blocks.length === 1 ? "bloque" : "bloques"}
                        </span>
                      </td>
                      <td className="col-actions">
                        <div className="row-actions">
                          {doc.status === "BORRADOR" ? (
                            <>
                              <Link
                                to={`/documents/${doc.document_id}`}
                                className="btn btn-secondary btn-sm"
                              >
                                <Edit3 size={14} aria-hidden="true" />
                                <span>Editar</span>
                              </Link>
                              <button
                                type="button"
                                className="btn btn-sky btn-sm"
                                disabled={isBusy}
                                onClick={() => handleSendToReview(doc)}
                              >
                                <Send size={14} aria-hidden="true" />
                                <span>Enviar a Revisión</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost-danger btn-sm"
                                disabled={isBusy}
                                onClick={() =>
                                  setConfirmState({ type: "delete", doc })
                                }
                                aria-label={`Eliminar borrador ${doc.title}`}
                              >
                                <Trash2 size={14} aria-hidden="true" />
                              </button>
                            </>
                          ) : null}

                          {doc.status === "EN_REVISION" ? (
                            <>
                              <Link
                                to={`/documents/${doc.document_id}`}
                                className="btn btn-secondary btn-sm"
                              >
                                <Edit3 size={14} aria-hidden="true" />
                                <span>Editar</span>
                              </Link>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={isBusy}
                                onClick={() => handlePublish(doc)}
                              >
                                <UploadCloud size={14} aria-hidden="true" />
                                <span>Publicar</span>
                              </button>
                            </>
                          ) : null}

                          {doc.status === "PUBLICADO" ? (
                            <>
                              <Link
                                to={`/documents/${doc.document_id}`}
                                className="btn btn-secondary btn-sm"
                              >
                                <Edit3 size={14} aria-hidden="true" />
                                <span>Editar</span>
                              </Link>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={isBusy}
                                onClick={() =>
                                  navigate(`/?metrics=${doc.document_id}`)
                                }
                              >
                                <BarChart3 size={14} aria-hidden="true" />
                                <span>Ver Métricas</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost-danger btn-sm"
                                disabled={isBusy}
                                onClick={() =>
                                  setConfirmState({ type: "archive", doc })
                                }
                              >
                                <Archive size={14} aria-hidden="true" />
                                <span>Archivar</span>
                              </button>
                            </>
                          ) : null}

                          {doc.status === "ARCHIVADO" ? (
                            <Link
                              to={`/documents/${doc.document_id}`}
                              className="btn btn-secondary btn-sm"
                            >
                              <Eye size={14} aria-hidden="true" />
                              <span>Inspeccionar</span>
                            </Link>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={
          confirmState?.type === "delete"
            ? "Eliminar borrador"
            : "Archivar entrada publicada"
        }
        description={
          confirmState?.type === "delete"
            ? `¿Eliminar definitivamente el borrador "${confirmState.doc.title}"? Esta acción no se puede deshacer.`
            : `¿Archivar "${confirmState?.doc.title || ""}"? Dejará de estar disponible en el blog público y se notificará al webhook de despliegue.`
        }
        confirmLabel={
          confirmState?.type === "delete" ? "Sí, eliminar" : "Sí, archivar"
        }
        cancelLabel="Cancelar"
        danger={confirmState?.type === "delete"}
        isBusy={Boolean(busyDocId)}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
