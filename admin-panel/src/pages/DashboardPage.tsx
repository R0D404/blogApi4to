import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Activity,
  BarChart3,
  Eye,
  FileCheck2,
  FileClock,
  FileEdit,
  Files,
  Globe,
  RefreshCw,
  Search,
} from "lucide-react";
import { ApiError } from "../api/client";
import { documentsApi, publishingApi, templatesApi } from "../api/endpoints";
import { StatusBadge } from "../components/StatusBadge";
import { useToast } from "../context/ToastContext";
import type {
  Document,
  DocumentMetricsResponse,
  PublicPostSummary,
  Template,
} from "../types/cms";

function formatMetricNumber(val: number | null | undefined): string {
  if (val === null || val === undefined) return "Sin datos (null)";
  return val.toLocaleString("es-MX");
}

export function DashboardPage() {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [documents, setDocuments] = useState<Document[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [publicPosts, setPublicPosts] = useState<PublicPostSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedDocId, setSelectedDocId] = useState<string>(
    () => searchParams.get("metrics") || "",
  );
  const [metrics, setMetrics] = useState<DocumentMetricsResponse | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [docsRes, templatesRes, publicRes] = await Promise.all([
        documentsApi.list(),
        templatesApi.list(1, 100),
        publishingApi.listPublicPosts(),
      ]);
      setDocuments(docsRes);
      setTemplates(templatesRes.items);
      setPublicPosts(publicRes);

      const queryTarget = searchParams.get("metrics");
      if (queryTarget && docsRes.some((d) => d.document_id === queryTarget)) {
        setSelectedDocId(queryTarget);
      } else {
        const firstPublished = docsRes.find((d) => d.status === "PUBLICADO");
        setSelectedDocId((prev) => {
          if (prev && docsRes.some((d) => d.document_id === prev)) return prev;
          return firstPublished?.document_id || docsRes[0]?.document_id || "";
        });
      }
    } catch (err) {
      showToast(
        err instanceof ApiError
          ? err.message
          : "No se pudo cargar el resumen del dashboard.",
        "error",
      );
    } finally {
      setLoading(false);
    }
  }, [searchParams, showToast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const fetchMetrics = useCallback(
    async (docId: string) => {
      if (!docId) {
        setMetrics(null);
        return;
      }
      setMetricsLoading(true);
      try {
        const data = await publishingApi.getMetrics(docId);
        setMetrics(data);
      } catch (err) {
        setMetrics(null);
        showToast(
          err instanceof ApiError
            ? err.message
            : "Error al consultar métricas del artículo.",
          "error",
        );
      } finally {
        setMetricsLoading(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    if (selectedDocId) {
      fetchMetrics(selectedDocId);
    } else {
      setMetrics(null);
    }
  }, [selectedDocId, fetchMetrics]);

  const templateNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of templates) {
      map.set(t.template_id, t.name);
    }
    return map;
  }, [templates]);

  const kpis = useMemo(() => {
    let published = 0;
    let inReview = 0;
    let drafts = 0;
    for (const doc of documents) {
      if (doc.status === "PUBLICADO") published += 1;
      else if (doc.status === "EN_REVISION") inReview += 1;
      else if (doc.status === "BORRADOR") drafts += 1;
    }
    const totalLocalViews = publicPosts.reduce(
      (sum, post) => sum + (post.views_total || 0),
      0,
    );
    return {
      total: documents.length,
      published,
      inReview,
      drafts,
      totalLocalViews,
    };
  }, [documents, publicPosts]);

  const recentDocuments = useMemo(() => {
    return [...documents]
      .sort((a, b) => {
        if (a.published_at && b.published_at) {
          return b.published_at.localeCompare(a.published_at);
        }
        if (a.published_at) return -1;
        if (b.published_at) return 1;
        return a.title.localeCompare(b.title);
      })
      .slice(0, 6);
  }, [documents]);

  const publishedDocs = useMemo(
    () => documents.filter((d) => d.status === "PUBLICADO"),
    [documents],
  );

  const selectedDoc = useMemo(
    () => documents.find((d) => d.document_id === selectedDocId) || null,
    [documents, selectedDocId],
  );

  const ga4Pending =
    !metrics?.ga4 ||
    ((metrics.ga4.users ?? 0) === 0 && (metrics.ga4.sessions ?? 0) === 0);
  const gscPending =
    !metrics?.gsc ||
    ((metrics.gsc.clicks ?? 0) === 0 &&
      (metrics.gsc.impressions ?? 0) === 0 &&
      (metrics.gsc.ctr ?? 0) === 0);

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard Editorial</h1>
          <p className="page-subtitle">
            Resumen operativo de entradas, flujo de publicación y métricas de
            lectura.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={loadDashboard}
            disabled={loading}
          >
            <RefreshCw size={16} aria-hidden="true" />
            <span>Actualizar</span>
          </button>
          <Link to="/documents/new" className="btn btn-primary">
            Nueva entrada
          </Link>
        </div>
      </div>

      <section className="kpi-grid" aria-label="Indicadores clave">
        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Total de entradas</span>
            <Files size={18} className="kpi-icon" aria-hidden="true" />
          </div>
          <strong className="kpi-value">{loading ? "—" : kpis.total}</strong>
          <span className="kpi-hint">En todos los estados</span>
        </article>

        <article className="kpi-card kpi-accent">
          <div className="kpi-top">
            <span className="kpi-label">Publicadas</span>
            <FileCheck2 size={18} className="kpi-icon" aria-hidden="true" />
          </div>
          <strong className="kpi-value">
            {loading ? "—" : kpis.published}
          </strong>
          <span className="kpi-hint">Visibles en el blog público</span>
        </article>

        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">En Revisión</span>
            <FileClock size={18} className="kpi-icon" aria-hidden="true" />
          </div>
          <strong className="kpi-value">{loading ? "—" : kpis.inReview}</strong>
          <span className="kpi-hint">Listas para publicar</span>
        </article>

        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Borradores</span>
            <FileEdit size={18} className="kpi-icon" aria-hidden="true" />
          </div>
          <strong className="kpi-value">{loading ? "—" : kpis.drafts}</strong>
          <span className="kpi-hint">En edición</span>
        </article>

        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Vistas locales totales</span>
            <Eye size={18} className="kpi-icon" aria-hidden="true" />
          </div>
          <strong className="kpi-value">
            {loading ? "—" : kpis.totalLocalViews.toLocaleString("es-MX")}
          </strong>
          <span className="kpi-hint">Suma en artículos publicados</span>
        </article>
      </section>

      <div className="dashboard-grid">
        <section className="panel" aria-labelledby="recent-heading">
          <div className="panel-header">
            <div>
              <h2 id="recent-heading" className="panel-title">
                Entradas recientes
              </h2>
              <p className="panel-subtitle">
                Acceso directo para editar o continuar el flujo editorial.
              </p>
            </div>
            <Link to="/documents" className="link-action">
              Ver todas
            </Link>
          </div>

          {loading ? (
            <div className="empty-state">Cargando entradas...</div>
          ) : recentDocuments.length === 0 ? (
            <div className="empty-state">
              <p>Aún no hay entradas registradas en el CMS.</p>
              <Link to="/documents/new" className="btn btn-primary btn-sm">
                Crear primera entrada
              </Link>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Título</th>
                    <th>Plantilla</th>
                    <th>Estado</th>
                    <th className="col-actions">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {recentDocuments.map((doc) => (
                    <tr key={doc.document_id}>
                      <td>
                        <div className="cell-primary">{doc.title}</div>
                        <div className="cell-secondary">/{doc.slug}</div>
                      </td>
                      <td>
                        <span className="chip">
                          {templateNameById.get(doc.template_id) || "Plantilla"}
                        </span>
                      </td>
                      <td>
                        <StatusBadge status={doc.status} />
                      </td>
                      <td className="col-actions">
                        <Link
                          to={`/documents/${doc.document_id}`}
                          className="btn btn-secondary btn-sm"
                        >
                          Editar
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel" aria-labelledby="metrics-heading">
          <div className="panel-header">
            <div>
              <h2 id="metrics-heading" className="panel-title">
                Métricas por Artículo
              </h2>
              <p className="panel-subtitle">
                Consulta local + bloques preparados para GA4 y Search Console.
              </p>
            </div>
            <BarChart3 size={20} className="panel-icon" aria-hidden="true" />
          </div>

          <div className="metrics-selector-row">
            <label htmlFor="metrics-article-select" className="sr-only">
              Seleccionar artículo
            </label>
            <select
              id="metrics-article-select"
              value={selectedDocId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedDocId(nextId);
                if (nextId) {
                  setSearchParams({ metrics: nextId }, { replace: true });
                } else {
                  setSearchParams({}, { replace: true });
                }
              }}
              disabled={documents.length === 0}
            >
              {documents.length === 0 ? (
                <option value="">No hay artículos disponibles</option>
              ) : (
                <>
                  {publishedDocs.length > 0 ? (
                    <optgroup label="Publicados">
                      {publishedDocs.map((doc) => (
                        <option key={doc.document_id} value={doc.document_id}>
                          {doc.title} (/{doc.slug})
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                  {documents.some((d) => d.status !== "PUBLICADO") ? (
                    <optgroup label="Otros estados">
                      {documents
                        .filter((d) => d.status !== "PUBLICADO")
                        .map((doc) => (
                          <option key={doc.document_id} value={doc.document_id}>
                            [{doc.status}] {doc.title}
                          </option>
                        ))}
                    </optgroup>
                  ) : null}
                </>
              )}
            </select>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => fetchMetrics(selectedDocId)}
              disabled={!selectedDocId || metricsLoading}
            >
              <RefreshCw size={15} aria-hidden="true" />
              <span>Consultar</span>
            </button>
          </div>

          {metricsLoading ? (
            <div className="empty-state">Consultando métricas...</div>
          ) : !metrics ? (
            <div className="empty-state">
              Selecciona un artículo para consultar <code>/api/v1/metrics/</code>.
            </div>
          ) : (
            <div className="metrics-stack">
              <div className="metric-highlight">
                <div>
                  <span className="metric-kicker">
                    Vistas locales registradas
                  </span>
                  <div className="metric-big-number">
                    {metrics.views_total.toLocaleString("es-MX")}
                  </div>
                </div>
                {selectedDoc ? (
                  <div className="metric-doc-meta">
                    <StatusBadge status={selectedDoc.status} />
                    <span className="cell-secondary">/{selectedDoc.slug}</span>
                  </div>
                ) : null}
              </div>

              <div className="integration-card">
                <div className="integration-header">
                  <div className="integration-title">
                    <Activity size={16} aria-hidden="true" />
                    <span>Google Analytics 4 (GA4)</span>
                  </div>
                  <span
                    className={`integration-pill ${
                      ga4Pending ? "pill-pending" : "pill-active"
                    }`}
                  >
                    {ga4Pending ? "Pendiente / en 0" : "Sincronizado"}
                  </span>
                </div>
                <div className="integration-grid">
                  <div className="integration-stat">
                    <span>Usuarios</span>
                    <strong>{formatMetricNumber(metrics.ga4?.users)}</strong>
                  </div>
                  <div className="integration-stat">
                    <span>Sesiones</span>
                    <strong>{formatMetricNumber(metrics.ga4?.sessions)}</strong>
                  </div>
                </div>
                {ga4Pending ? (
                  <p className="integration-note">
                    Sin datos externos aún (valores en 0 o null). Bloque listo
                    para conectar credenciales GA4 en el backend.
                  </p>
                ) : null}
              </div>

              <div className="integration-card">
                <div className="integration-header">
                  <div className="integration-title">
                    <Search size={16} aria-hidden="true" />
                    <span>Google Search Console (GSC)</span>
                  </div>
                  <span
                    className={`integration-pill ${
                      gscPending ? "pill-pending" : "pill-active"
                    }`}
                  >
                    {gscPending ? "Pendiente / en 0" : "Sincronizado"}
                  </span>
                </div>
                <div className="integration-grid integration-grid-3">
                  <div className="integration-stat">
                    <span>Clics</span>
                    <strong>{formatMetricNumber(metrics.gsc?.clicks)}</strong>
                  </div>
                  <div className="integration-stat">
                    <span>Impresiones</span>
                    <strong>
                      {formatMetricNumber(metrics.gsc?.impressions)}
                    </strong>
                  </div>
                  <div className="integration-stat">
                    <span>CTR</span>
                    <strong>
                      {metrics.gsc?.ctr === null ||
                      metrics.gsc?.ctr === undefined
                        ? "Sin datos (null)"
                        : `${(metrics.gsc.ctr * 100).toFixed(2)}%`}
                    </strong>
                  </div>
                </div>
                {gscPending ? (
                  <p className="integration-note">
                    Sin métricas externas de búsqueda aún (0 o null). Bloque
                    preparado para Search Console API.
                  </p>
                ) : null}
              </div>

              <div className="metrics-footer-note">
                <Globe size={14} aria-hidden="true" />
                <span>
                  ID del documento: <code>{metrics.document_id}</code>
                </span>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
