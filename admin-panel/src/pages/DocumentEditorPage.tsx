import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Code2,
  Eye,
  FileCode2,
  Heading,
  Image as ImageIcon,
  Lock,
  Pilcrow,
  Save,
  Send,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { ApiError } from "../api/client";
import { documentsApi, publishingApi, templatesApi } from "../api/endpoints";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { MarkdownPreview } from "../components/MarkdownPreview";
import { StatusBadge } from "../components/StatusBadge";
import { useToast } from "../context/ToastContext";
import type {
  CanvasBlock,
  CanvasBlockType,
  Document,
  DocumentStatus,
  Template,
} from "../types/cms";
import { extractBlockText, generateSlug, isValidSlug } from "../utils/slug";

interface EditorBlock {
  uid: string;
  type: CanvasBlockType;
  content: string;
}

const BLOCK_TYPES: Array<{
  type: CanvasBlockType;
  label: string;
  icon: typeof Heading;
}> = [
  { type: "HEADING", label: "Encabezado", icon: Heading },
  { type: "PARAGRAPH", label: "Párrafo", icon: Pilcrow },
  { type: "MARKDOWN", label: "Markdown", icon: FileCode2 },
  { type: "CODE", label: "Código", icon: Code2 },
  { type: "IMAGE", label: "Imagen", icon: ImageIcon },
];

function normalizeBlockType(rawType: string): CanvasBlockType {
  const upper = rawType.toUpperCase();
  if (
    upper === "HEADING" ||
    upper === "PARAGRAPH" ||
    upper === "MARKDOWN" ||
    upper === "CODE" ||
    upper === "IMAGE"
  ) {
    return upper;
  }
  return "PARAGRAPH";
}

function makeUid(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function DocumentEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id || id === "new";
  const navigate = useNavigate();
  const { showToast, showWebhookToast } = useToast();

  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [docId, setDocId] = useState<string | null>(isNew ? null : id || null);
  const [status, setStatus] = useState<DocumentStatus>("BORRADOR");
  const [publishedAt, setPublishedAt] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [metadataValues, setMetadataValues] = useState<Record<string, unknown>>(
    {},
  );
  const [blocks, setBlocks] = useState<EditorBlock[]>([]);

  const [saving, setSaving] = useState(false);
  const [workflowBusy, setWorkflowBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);

  const hydrateFromDoc = useCallback((doc: Document) => {
    setDocId(doc.document_id);
    setStatus(doc.status);
    setPublishedAt(doc.published_at || null);
    setTitle(doc.title);
    setSlug(doc.slug);
    setTemplateId(doc.template_id);
    setMetadataValues(doc.metadata_values || {});
    const sorted = [...(doc.canvas_blocks || [])].sort(
      (a, b) => a.order - b.order,
    );
    setBlocks(
      sorted.map((block) => ({
        uid: makeUid(),
        type: normalizeBlockType(block.type),
        content: extractBlockText(block.content),
      })),
    );
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      setLoading(true);
      setLoadError(null);
      try {
        const tmplRes = await templatesApi.list(1, 100);
        if (cancelled) return;
        setTemplates(tmplRes.items);

        if (!isNew && id) {
          const doc = await documentsApi.getById(id);
          if (cancelled) return;
          hydrateFromDoc(doc);
        } else {
          const defaultTmpl =
            tmplRes.items.find((t) => t.is_default) || tmplRes.items[0];
          if (defaultTmpl) {
            setTemplateId(defaultTmpl.template_id);
          }
          setDocId(null);
          setStatus("BORRADOR");
          setPublishedAt(null);
          setTitle("");
          setSlug("");
          setMetadataValues({});
          setBlocks([
            { uid: makeUid(), type: "HEADING", content: "" },
            { uid: makeUid(), type: "MARKDOWN", content: "" },
          ]);
        }
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof ApiError
            ? err.message
            : "No se pudo cargar la información del editor.";
        setLoadError(msg);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadInitial();
    return () => {
      cancelled = true;
    };
  }, [id, isNew, hydrateFromDoc]);

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.template_id === templateId) || null,
    [templates, templateId],
  );

  const isArchived = status === "ARCHIVADO";
  const isEditingExisting = Boolean(docId);

  function addBlock(type: CanvasBlockType) {
    setBlocks((prev) => [...prev, { uid: makeUid(), type, content: "" }]);
  }

  function updateBlockContent(uid: string, content: string) {
    setBlocks((prev) =>
      prev.map((block) => (block.uid === uid ? { ...block, content } : block)),
    );
  }

  function moveBlock(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= blocks.length) return;
    setBlocks((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
  }

  function removeBlock(uid: string) {
    setBlocks((prev) => prev.filter((block) => block.uid !== uid));
  }

  function handleAutoSlug() {
    const generated = generateSlug(title);
    if (!generated) {
      showToast(
        "Escribe un título con letras o números para autogenerar el slug.",
        "warning",
      );
      return;
    }
    setSlug(generated);
  }

  function handleMetadataChange(fieldKey: string, value: unknown) {
    setMetadataValues((prev) => ({
      ...prev,
      [fieldKey]: value,
    }));
  }

  function buildCanvasBlocksPayload(): CanvasBlock[] {
    return blocks.map((block, index) => ({
      type: block.type,
      content: block.content,
      order: index,
    }));
  }

  function validateBaseFields(): boolean {
    if (!title.trim()) {
      setFormError("El título es obligatorio.");
      return false;
    }
    const cleanSlug = slug.trim();
    if (!cleanSlug) {
      setFormError("El slug es obligatorio.");
      return false;
    }
    if (!isValidSlug(cleanSlug)) {
      setFormError(
        "El slug solo puede contener minúsculas, números y guiones simples (ej. mi-primer-post).",
      );
      return false;
    }
    if (!templateId) {
      setFormError("Debes seleccionar una plantilla.");
      return false;
    }
    return true;
  }

  async function saveDocumentInternal(): Promise<Document | null> {
    setFormError(null);
    if (!validateBaseFields()) return null;

    const canvasPayload = buildCanvasBlocksPayload();

    if (!docId) {
      const created = await documentsApi.create({
        title: title.trim(),
        slug: slug.trim(),
        template_id: templateId,
        canvas_blocks: canvasPayload,
        metadata_values: metadataValues,
      });
      hydrateFromDoc(created);
      navigate(`/documents/${created.document_id}`, { replace: true });
      return created;
    }

    const updated = await documentsApi.update(docId, {
      title: title.trim(),
      slug: slug.trim(),
      canvas_blocks: canvasPayload,
      metadata_values: metadataValues,
    });
    hydrateFromDoc(updated);
    return updated;
  }

  async function handleSave() {
    setSaving(true);
    try {
      const saved = await saveDocumentInternal();
      if (saved) {
        showToast(
          saved.status === "BORRADOR"
            ? "Borrador guardado correctamente."
            : "Cambios guardados correctamente.",
          "success",
        );
      }
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : "No se pudo guardar la entrada.";
      setFormError(msg);
      showToast(msg, "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleSendToReview() {
    setWorkflowBusy(true);
    setFormError(null);
    try {
      const saved = await saveDocumentInternal();
      if (!saved) return;
      const reviewed = await documentsApi.sendToReview(saved.document_id);
      hydrateFromDoc(reviewed);
      showToast(
        "Entrada enviada a revisión (estado: EN_REVISION).",
        "success",
      );
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : "No se pudo enviar a revisión.";
      setFormError(msg);
      showToast(msg, "error");
    } finally {
      setWorkflowBusy(false);
    }
  }

  async function handlePublish() {
    if (!docId) return;
    setWorkflowBusy(true);
    setFormError(null);
    try {
      const saved = await saveDocumentInternal();
      if (!saved) return;
      const res = await publishingApi.publish(saved.document_id);
      setStatus(res.status);
      setPublishedAt(res.published_at);
      showWebhookToast("Entrada publicada", res.webhook_status);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : "No se pudo publicar la entrada.";
      setFormError(msg);
      showToast(msg, "error");
    } finally {
      setWorkflowBusy(false);
    }
  }

  async function handleArchive() {
    if (!docId) return;
    setWorkflowBusy(true);
    setFormError(null);
    try {
      const res = await publishingApi.archive(docId);
      setStatus(res.status);
      setArchiveConfirmOpen(false);
      showWebhookToast("Entrada archivada", res.webhook_status);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : "No se pudo archivar la entrada.";
      setFormError(msg);
      showToast(msg, "error");
      setArchiveConfirmOpen(false);
    } finally {
      setWorkflowBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="page-container">
        <div className="empty-state">Cargando editor...</div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="page-container">
        <div className="alert alert-error" role="alert">
          <AlertCircle size={17} aria-hidden="true" />
          <span>{loadError}</span>
        </div>
        <Link to="/documents" className="btn btn-secondary">
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Volver a Entradas</span>
        </Link>
      </div>
    );
  }

  const slugValid = slug.trim() === "" || isValidSlug(slug.trim());

  return (
    <div className="page-container editor-page">
      <div className="editor-topbar">
        <div className="editor-topbar-left">
          <Link to="/documents" className="btn btn-ghost btn-sm">
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Entradas</span>
          </Link>
          <div className="editor-heading-group">
            <h1 className="editor-title">
              {isEditingExisting ? title || "Editar entrada" : "Nueva entrada"}
            </h1>
            <StatusBadge status={status} />
          </div>
        </div>

        <div className="editor-workflow-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={saving || workflowBusy || isArchived}
            onClick={handleSave}
          >
            <Save size={16} aria-hidden="true" />
            <span>
              {saving
                ? "Guardando..."
                : status === "BORRADOR"
                  ? "Guardar Borrador"
                  : "Guardar Cambios"}
            </span>
          </button>

          <button
            type="button"
            className="btn btn-sky"
            disabled={
              saving || workflowBusy || status !== "BORRADOR"
            }
            onClick={handleSendToReview}
            title={
              status !== "BORRADOR"
                ? "Disponible únicamente cuando la entrada está en BORRADOR"
                : "Validar metadatos y pasar a EN_REVISION"
            }
          >
            <Send size={16} aria-hidden="true" />
            <span>Enviar a Revisión</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            disabled={
              saving || workflowBusy || status !== "EN_REVISION"
            }
            onClick={handlePublish}
            title={
              status !== "EN_REVISION"
                ? "La entrada debe estar EN_REVISION para publicarse"
                : "Publicar entrada y disparar webhook"
            }
          >
            <UploadCloud size={16} aria-hidden="true" />
            <span>Publicar</span>
          </button>

          <button
            type="button"
            className="btn btn-ghost-danger"
            disabled={
              saving || workflowBusy || status !== "PUBLICADO"
            }
            onClick={() => setArchiveConfirmOpen(true)}
            title={
              status !== "PUBLICADO"
                ? "Solo entradas PUBLICADAS pueden archivarse"
                : "Archivar entrada"
            }
          >
            <Archive size={16} aria-hidden="true" />
            <span>Archivar</span>
          </button>
        </div>
      </div>

      {isArchived ? (
        <div className="alert alert-info" role="status">
          <Eye size={16} aria-hidden="true" />
          <span>
            Esta entrada está <strong>ARCHIVADA</strong>. Modo inspección
            activado: el contenido y metadatos se muestran en solo lectura.
          </span>
        </div>
      ) : null}

      {formError ? (
        <div className="alert alert-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{formError}</span>
        </div>
      ) : null}

      <div className="split-editor">
        {/* COLUMNA IZQUIERDA: EDITOR */}
        <section className="editor-pane" aria-label="Editor de contenido">
          <div className="panel stack-form">
            <h2 className="section-label">Datos generales</h2>

            <div className="field">
              <label htmlFor="doc-title">
                Título <span aria-hidden="true">*</span>
              </label>
              <input
                id="doc-title"
                type="text"
                maxLength={255}
                placeholder="Ej. Arquitectura Headless con FastAPI y React"
                value={title}
                disabled={isArchived}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="doc-slug">
                Slug <span aria-hidden="true">*</span>
              </label>
              <div className="slug-input-row">
                <input
                  id="doc-slug"
                  type="text"
                  placeholder="arquitectura-headless-fastapi-react"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={slug}
                  disabled={isArchived}
                  aria-invalid={!slugValid}
                  aria-describedby="slug-help"
                  onChange={(e) => setSlug(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={isArchived}
                  onClick={handleAutoSlug}
                >
                  <Sparkles size={14} aria-hidden="true" />
                  <span>Autogenerar</span>
                </button>
              </div>
              <span
                id="slug-help"
                className={`field-hint ${!slugValid ? "field-error-text" : ""}`}
              >
                {!slugValid
                  ? "Formato inválido: usa solo minúsculas, números y guiones simples (^[a-z0-9]+(?:-[a-z0-9]+)*$)."
                  : "URL amigable: minúsculas, números y guiones simples."}
              </span>
            </div>

            <div className="field">
              <label htmlFor="doc-template">
                Plantilla <span aria-hidden="true">*</span>
              </label>
              <select
                id="doc-template"
                value={templateId}
                disabled={isEditingExisting || isArchived}
                onChange={(e) => setTemplateId(e.target.value)}
              >
                {templates.length === 0 ? (
                  <option value="">No hay plantillas disponibles</option>
                ) : (
                  templates.map((t) => (
                    <option key={t.template_id} value={t.template_id}>
                      {t.name} ({t.target_type})
                      {t.is_default ? " · Por defecto" : ""}
                    </option>
                  ))
                )}
              </select>
              {isEditingExisting ? (
                <span className="field-hint immutable-note">
                  <Lock size={12} aria-hidden="true" /> La plantilla queda
                  vinculada al documento tras su creación.
                </span>
              ) : null}
            </div>
          </div>

          <div className="panel stack-form">
            <div className="section-header-row">
              <div>
                <h2 className="section-label">Metadatos de la plantilla</h2>
                <p className="field-hint">
                  Los campos marcados con <strong className="req-star">*</strong>{" "}
                  son obligatorios para enviar a revisión.
                </p>
              </div>
            </div>

            {!selectedTemplate ||
            selectedTemplate.metadata_contract.length === 0 ? (
              <p className="contract-empty">
                Esta plantilla no define campos adicionales en{" "}
                <code>metadata_contract</code>.
              </p>
            ) : (
              <div className="metadata-fields-grid">
                {selectedTemplate.metadata_contract.map((item) => {
                  const rawValue = metadataValues[item.field_key];
                  const inputId = `meta-${item.field_key}`;
                  const expected = item.expected_type.toLowerCase();

                  if (expected === "boolean") {
                    return (
                      <label key={item.field_key} className="checkbox-inline">
                        <input
                          id={inputId}
                          type="checkbox"
                          disabled={isArchived}
                          checked={Boolean(rawValue)}
                          onChange={(e) =>
                            handleMetadataChange(
                              item.field_key,
                              e.target.checked,
                            )
                          }
                        />
                        <span>
                          {item.field_key}
                          {item.is_required ? (
                            <span className="req-star" aria-hidden="true">
                              {" "}
                              *
                            </span>
                          ) : null}
                        </span>
                      </label>
                    );
                  }

                  const inputType =
                    expected === "number" || expected === "integer"
                      ? "number"
                      : expected === "date"
                        ? "date"
                        : expected === "url"
                          ? "url"
                          : "text";

                  return (
                    <div key={item.field_key} className="field">
                      <label htmlFor={inputId}>
                        <span>{item.field_key}</span>
                        {item.is_required ? (
                          <span className="req-star" title="Obligatorio">
                            {" "}
                            *
                          </span>
                        ) : null}
                        <span className="meta-type-tag">
                          {item.expected_type}
                        </span>
                      </label>
                      <input
                        id={inputId}
                        type={inputType}
                        disabled={isArchived}
                        placeholder={`Valor (${item.expected_type})`}
                        value={
                          rawValue === undefined || rawValue === null
                            ? ""
                            : String(rawValue)
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (
                            (expected === "number" || expected === "integer") &&
                            val !== ""
                          ) {
                            const num = Number(val);
                            handleMetadataChange(
                              item.field_key,
                              Number.isNaN(num) ? val : num,
                            );
                          } else {
                            handleMetadataChange(item.field_key, val);
                          }
                        }}
                        required={item.is_required}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="panel stack-form">
            <div className="section-header-row">
              <div>
                <h2 className="section-label">
                  Bloques de contenido (`canvas_blocks`)
                </h2>
                <p className="field-hint">
                  Construye y reordena los bloques del artículo.
                </p>
              </div>
            </div>

            {!isArchived ? (
              <div className="add-block-bar">
                {BLOCK_TYPES.map((bt) => {
                  const Icon = bt.icon;
                  return (
                    <button
                      key={bt.type}
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => addBlock(bt.type)}
                    >
                      <Icon size={14} aria-hidden="true" />
                      <span>+ {bt.label}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            {blocks.length === 0 ? (
              <div className="contract-empty">
                No hay bloques aún. Agrega un encabezado, párrafo, markdown,
                código o imagen.
              </div>
            ) : (
              <div className="blocks-list">
                {blocks.map((block, index) => (
                  <div key={block.uid} className="block-card">
                    <div className="block-card-header">
                      <div className="block-card-title">
                        <span className="block-order-pill">#{index + 1}</span>
                        <span className="block-type-pill">{block.type}</span>
                      </div>

                      {!isArchived ? (
                        <div className="block-card-controls">
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            disabled={index === 0}
                            onClick={() => moveBlock(index, -1)}
                            aria-label={`Subir bloque ${index + 1}`}
                          >
                            <ArrowUp size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            disabled={index === blocks.length - 1}
                            onClick={() => moveBlock(index, 1)}
                            aria-label={`Bajar bloque ${index + 1}`}
                          >
                            <ArrowDown size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost-danger btn-xs"
                            onClick={() => removeBlock(block.uid)}
                            aria-label={`Eliminar bloque ${index + 1}`}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </div>
                      ) : null}
                    </div>

                    {block.type === "HEADING" ? (
                      <input
                        type="text"
                        disabled={isArchived}
                        placeholder="Escribe el subtítulo de la sección..."
                        value={block.content}
                        onChange={(e) =>
                          updateBlockContent(block.uid, e.target.value)
                        }
                      />
                    ) : null}

                    {block.type === "PARAGRAPH" ? (
                      <textarea
                        rows={4}
                        disabled={isArchived}
                        placeholder="Escribe un párrafo editorial..."
                        value={block.content}
                        onChange={(e) =>
                          updateBlockContent(block.uid, e.target.value)
                        }
                      />
                    ) : null}

                    {block.type === "MARKDOWN" ? (
                      <textarea
                        rows={6}
                        className="textarea-mono"
                        disabled={isArchived}
                        placeholder="## Subtítulo en Markdown&#10;Escribe con **negritas**, listas o enlaces..."
                        value={block.content}
                        onChange={(e) =>
                          updateBlockContent(block.uid, e.target.value)
                        }
                      />
                    ) : null}

                    {block.type === "CODE" ? (
                      <textarea
                        rows={6}
                        className="textarea-mono textarea-code"
                        spellCheck={false}
                        disabled={isArchived}
                        placeholder="// Pega aquí tu snippet de código"
                        value={block.content}
                        onChange={(e) =>
                          updateBlockContent(block.uid, e.target.value)
                        }
                      />
                    ) : null}

                    {block.type === "IMAGE" ? (
                      <div className="image-block-input">
                        <input
                          type="url"
                          disabled={isArchived}
                          placeholder="https://cdn.ejemplo.com/imagen.webp"
                          value={block.content}
                          onChange={(e) =>
                            updateBlockContent(block.uid, e.target.value)
                          }
                        />
                        {block.content.trim() ? (
                          <div className="image-thumb-wrap">
                            <img
                              src={block.content.trim()}
                              alt={`Vista previa bloque ${index + 1}`}
                              className="image-thumb"
                              onError={(e) => {
                                e.currentTarget.style.display = "none";
                              }}
                              onLoad={(e) => {
                                e.currentTarget.style.display = "block";
                              }}
                            />
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* COLUMNA DERECHA: VISTA PREVIA EN VIVO */}
        <aside className="preview-pane" aria-label="Vista previa en vivo">
          <div className="preview-shell">
            <div className="preview-chrome">
              <div className="preview-chrome-left">
                <span className="preview-badge-live">Vista previa en vivo</span>
                <span className="preview-url">
                  r0d404.dev/blog/{slug.trim() || "slug-del-articulo"}
                </span>
              </div>
              {selectedTemplate ? (
                <span className="chip">{selectedTemplate.target_type}</span>
              ) : null}
            </div>

            <article className="preview-article">
              <header className="preview-article-header">
                <div className="preview-eyebrow">
                  <span>{selectedTemplate?.name || "Artículo"}</span>
                  {publishedAt ? (
                    <span>
                      ·{" "}
                      {new Date(publishedAt).toLocaleDateString("es-MX", {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </span>
                  ) : null}
                </div>
                <h1 className="preview-article-title">
                  {title.trim() || "Título de la entrada sin definir"}
                </h1>

                {Object.entries(metadataValues).some(
                  ([, val]) =>
                    val !== undefined && val !== null && val !== "",
                ) ? (
                  <div className="preview-meta-pills">
                    {Object.entries(metadataValues)
                      .filter(
                        ([, val]) =>
                          val !== undefined && val !== null && val !== "",
                      )
                      .map(([key, val]) => (
                        <span key={key} className="preview-meta-pill">
                          <strong>{key}:</strong> {String(val)}
                        </span>
                      ))}
                  </div>
                ) : null}
              </header>

              <div className="preview-article-body">
                {blocks.length === 0 ? (
                  <p className="preview-empty-block">
                    Agrega bloques en el panel izquierdo para previsualizar el
                    contenido del artículo.
                  </p>
                ) : (
                  blocks.map((block) => {
                    if (block.type === "HEADING") {
                      return (
                        <h2 key={block.uid} className="preview-heading">
                          {block.content || "Encabezado vacío"}
                        </h2>
                      );
                    }
                    if (block.type === "PARAGRAPH") {
                      return (
                        <p key={block.uid} className="preview-paragraph">
                          {block.content || "Párrafo vacío..."}
                        </p>
                      );
                    }
                    if (block.type === "MARKDOWN") {
                      return (
                        <MarkdownPreview
                          key={block.uid}
                          content={block.content}
                        />
                      );
                    }
                    if (block.type === "CODE") {
                      return (
                        <pre key={block.uid} className="preview-code">
                          <code>
                            {block.content || "// Bloque de código vacío"}
                          </code>
                        </pre>
                      );
                    }
                    if (block.type === "IMAGE") {
                      return block.content.trim() ? (
                        <figure key={block.uid} className="preview-figure">
                          <img
                            src={block.content.trim()}
                            alt={title || "Imagen del artículo"}
                            className="preview-image"
                          />
                        </figure>
                      ) : (
                        <div key={block.uid} className="preview-image-placeholder">
                          Ingresa una URL de imagen para previsualizarla
                        </div>
                      );
                    }
                    return null;
                  })
                )}
              </div>
            </article>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={archiveConfirmOpen}
        title="Archivar entrada"
        description={`¿Deseas archivar "${title}"? Pasará a estado ARCHIVADO y se enviará la señal al webhook de despliegue.`}
        confirmLabel="Sí, archivar"
        cancelLabel="Cancelar"
        isBusy={workflowBusy}
        onConfirm={handleArchive}
        onCancel={() => setArchiveConfirmOpen(false)}
      />
    </div>
  );
}
