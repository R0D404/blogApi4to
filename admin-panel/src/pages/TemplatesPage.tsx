import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Layers,
  Lock,
  Plus,
  Save,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { ApiError } from "../api/client";
import { templatesApi } from "../api/endpoints";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useToast } from "../context/ToastContext";
import type { MetadataContractItem, Template } from "../types/cms";

const EXPECTED_TYPES = ["string", "number", "boolean", "date", "url"] as const;
const PAGE_SIZE = 10;

interface TemplateFormState {
  name: string;
  target_type: string;
  is_default: boolean;
  allow_published_edit: boolean;
  metadata_contract: MetadataContractItem[];
}

const EMPTY_FORM: TemplateFormState = {
  name: "",
  target_type: "post",
  is_default: false,
  allow_published_edit: false,
  metadata_contract: [],
};

export function TemplatesPage() {
  const { showToast } = useToast();

  const [templates, setTemplates] = useState<Template[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [editingTemplate, setEditingTemplate] = useState<Template | null>(null);
  const [form, setForm] = useState<TemplateFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Template | null>(null);
  const [deleting, setDeleting] = useState(false);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const loadTemplates = useCallback(
    async (targetPage: number) => {
      setLoading(true);
      setListError(null);
      try {
        const res = await templatesApi.list(targetPage, PAGE_SIZE);
        setTemplates(res.items);
        setTotal(res.total);
        setPage(res.page);
      } catch (err) {
        const msg =
          err instanceof ApiError
            ? err.message
            : "Error al cargar las plantillas.";
        setListError(msg);
        showToast(msg, "error");
      } finally {
        setLoading(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    loadTemplates(page);
  }, [loadTemplates, page]);

  function startCreate() {
    setEditingTemplate(null);
    setForm(EMPTY_FORM);
    setFormError(null);
  }

  function startEdit(template: Template) {
    setEditingTemplate(template);
    setForm({
      name: template.name,
      target_type: template.target_type,
      is_default: template.is_default,
      allow_published_edit: template.allow_published_edit,
      metadata_contract: template.metadata_contract.map((item) => ({ ...item })),
    });
    setFormError(null);
  }

  function addContractRow() {
    setForm((prev) => ({
      ...prev,
      metadata_contract: [
        ...prev.metadata_contract,
        { field_key: "", expected_type: "string", is_required: false },
      ],
    }));
  }

  function updateContractRow(
    index: number,
    patch: Partial<MetadataContractItem>,
  ) {
    setForm((prev) => ({
      ...prev,
      metadata_contract: prev.metadata_contract.map((row, idx) =>
        idx === index ? { ...row, ...patch } : row,
      ),
    }));
  }

  function removeContractRow(index: number) {
    setForm((prev) => ({
      ...prev,
      metadata_contract: prev.metadata_contract.filter((_, idx) => idx !== index),
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const trimmedName = form.name.trim();
    const trimmedTargetType = form.target_type.trim();
    if (!trimmedName) {
      setFormError("El nombre de la plantilla es obligatorio.");
      return;
    }
    if (!editingTemplate && !trimmedTargetType) {
      setFormError("El campo target_type es obligatorio al crear.");
      return;
    }

    const cleanedContract: MetadataContractItem[] = [];
    const seenKeys = new Set<string>();
    for (const item of form.metadata_contract) {
      const key = item.field_key.trim();
      if (!key) {
        setFormError(
          "Todos los campos del contrato de metadatos deben tener un field_key.",
        );
        return;
      }
      if (seenKeys.has(key)) {
        setFormError(`El field_key "${key}" está duplicado en el contrato.`);
        return;
      }
      seenKeys.add(key);
      cleanedContract.push({
        field_key: key,
        expected_type: item.expected_type.trim() || "string",
        is_required: Boolean(item.is_required),
      });
    }

    setSaving(true);
    try {
      if (editingTemplate) {
        await templatesApi.update(editingTemplate.template_id, {
          name: trimmedName,
          is_default: form.is_default,
          allow_published_edit: form.allow_published_edit,
          metadata_contract: cleanedContract,
        });
        showToast(
          `Plantilla "${trimmedName}" actualizada correctamente.`,
          "success",
        );
      } else {
        await templatesApi.create({
          name: trimmedName,
          target_type: trimmedTargetType,
          is_default: form.is_default,
          allow_published_edit: form.allow_published_edit,
          metadata_contract: cleanedContract,
        });
        showToast(
          `Plantilla "${trimmedName}" creada correctamente.`,
          "success",
        );
      }

      startCreate();
      await loadTemplates(page);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : "No se pudo guardar la plantilla.";
      setFormError(msg);
      showToast(msg, "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setListError(null);
    try {
      await templatesApi.remove(deleteTarget.template_id);
      showToast(
        `Plantilla "${deleteTarget.name}" eliminada.`,
        "success",
      );
      if (editingTemplate?.template_id === deleteTarget.template_id) {
        startCreate();
      }
      setDeleteTarget(null);
      const nextPage =
        templates.length === 1 && page > 1 ? page - 1 : page;
      await loadTemplates(nextPage);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : "No se pudo eliminar la plantilla.";
      setListError(msg);
      showToast(msg, "error");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Gestor de Plantillas</h1>
          <p className="page-subtitle">
            Define contratos de metadatos obligatorios y opcionales para tus
            entradas.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={startCreate}
          >
            <Plus size={16} aria-hidden="true" />
            <span>Nueva plantilla</span>
          </button>
        </div>
      </div>

      {listError ? (
        <div className="alert alert-error" role="alert">
          <AlertCircle size={17} aria-hidden="true" />
          <span>{listError}</span>
        </div>
      ) : null}

      <div className="templates-layout">
        <section className="panel" aria-labelledby="templates-list-heading">
          <div className="panel-header">
            <div>
              <h2 id="templates-list-heading" className="panel-title">
                Plantillas registradas ({total})
              </h2>
              <p className="panel-subtitle">
                Página {page} de {totalPages}
              </p>
            </div>
            <Layers size={19} className="panel-icon" aria-hidden="true" />
          </div>

          {loading ? (
            <div className="empty-state">Cargando plantillas...</div>
          ) : templates.length === 0 ? (
            <div className="empty-state">
              <p>No hay plantillas creadas todavía.</p>
            </div>
          ) : (
            <>
              <div className="template-list">
                {templates.map((tmpl) => {
                  const isSelected =
                    editingTemplate?.template_id === tmpl.template_id;
                  return (
                    <article
                      key={tmpl.template_id}
                      className={`template-card ${
                        isSelected ? "template-card-active" : ""
                      }`}
                    >
                      <div className="template-card-main">
                        <div className="template-title-row">
                          <h3 className="template-name">{tmpl.name}</h3>
                          {tmpl.is_default ? (
                            <span className="default-badge">
                              <Star size={12} aria-hidden="true" />
                              Por defecto
                            </span>
                          ) : null}
                        </div>

                        <div className="template-meta-row">
                          <span className="chip">
                            target_type: <strong>{tmpl.target_type}</strong>
                          </span>
                          <span className="chip">
                            {tmpl.metadata_contract.length}{" "}
                            {tmpl.metadata_contract.length === 1
                              ? "campo"
                              : "campos"}{" "}
                            en contrato
                          </span>
                          <span className="chip">
                            {tmpl.allow_published_edit
                              ? "Edición publicada permitida"
                              : "Bloqueada tras publicar"}
                          </span>
                        </div>

                        {tmpl.metadata_contract.length > 0 ? (
                          <div className="contract-preview-pills">
                            {tmpl.metadata_contract.map((item) => (
                              <span
                                key={item.field_key}
                                className="contract-pill"
                              >
                                <code>{item.field_key}</code> ({item.expected_type})
                                {item.is_required ? " *" : ""}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>

                      <div className="template-card-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => startEdit(tmpl)}
                        >
                          <Edit3 size={14} aria-hidden="true" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost-danger btn-sm"
                          onClick={() => setDeleteTarget(tmpl)}
                          aria-label={`Eliminar plantilla ${tmpl.name}`}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              {totalPages > 1 ? (
                <div className="pagination-bar">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={15} aria-hidden="true" />
                    <span>Anterior</span>
                  </button>
                  <span className="pagination-info">
                    Página {page} de {totalPages}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    <span>Siguiente</span>
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                </div>
              ) : null}
            </>
          )}
        </section>

        <section className="panel" aria-labelledby="template-form-heading">
          <div className="panel-header">
            <div>
              <h2 id="template-form-heading" className="panel-title">
                {editingTemplate
                  ? `Editar: ${editingTemplate.name}`
                  : "Crear nueva plantilla"}
              </h2>
              <p className="panel-subtitle">
                {editingTemplate
                  ? "Actualiza nombre, configuración y contrato de metadatos."
                  : "Define una nueva plantilla para tus documentos."}
              </p>
            </div>
            {editingTemplate ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={startCreate}
              >
                <X size={15} aria-hidden="true" />
                <span>Cancelar edición</span>
              </button>
            ) : null}
          </div>

          {formError ? (
            <div className="alert alert-error" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{formError}</span>
            </div>
          ) : null}

          <form
            onSubmit={handleSubmit}
            className="stack-form"
            aria-labelledby="template-form-heading"
          >
            <div className="field">
              <label htmlFor="tmpl-name">
                Nombre <span aria-hidden="true">*</span>
              </label>
              <input
                id="tmpl-name"
                name="name"
                type="text"
                maxLength={255}
                placeholder="Ej. Artículo Técnico"
                value={form.name}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, name: e.target.value }))
                }
                required
              />
            </div>

            <div className="field">
              <label htmlFor="tmpl-target-type">
                target_type <span aria-hidden="true">*</span>
              </label>
              <input
                id="tmpl-target-type"
                name="target_type"
                type="text"
                maxLength={100}
                placeholder="post"
                value={form.target_type}
                disabled={Boolean(editingTemplate)}
                aria-describedby="tmpl-target-note"
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, target_type: e.target.value }))
                }
                required
              />
              <span id="tmpl-target-note" className="field-hint">
                {editingTemplate ? (
                  <span className="immutable-note">
                    <Lock size={12} aria-hidden="true" /> Inmutable tras creación
                    (protegido contra error 409)
                  </span>
                ) : (
                  "Identificador de tipo destino (ej. post, guide, page)."
                )}
              </span>
            </div>

            <div className="checkbox-group">
              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={form.is_default}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      is_default: e.target.checked,
                    }))
                  }
                />
                <span>Establecer como plantilla por defecto (`is_default`)</span>
              </label>

              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={form.allow_published_edit}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      allow_published_edit: e.target.checked,
                    }))
                  }
                />
                <span>
                  Permitir edición tras publicar (`allow_published_edit`)
                </span>
              </label>
            </div>

            <div className="contract-builder">
              <div className="contract-builder-header">
                <div>
                  <h3 className="contract-title">Contrato de Metadatos</h3>
                  <p className="field-hint">
                    Define los campos dinámicos de <code>metadata_values</code>.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={addContractRow}
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>Añadir campo</span>
                </button>
              </div>

              {form.metadata_contract.length === 0 ? (
                <div className="contract-empty">
                  Sin campos en el contrato. Haz clic en “Añadir campo” si
                  deseas exigir o estructurar metadatos.
                </div>
              ) : (
                <div className="contract-rows">
                  {form.metadata_contract.map((row, index) => {
                    const hasCustomType =
                      !EXPECTED_TYPES.includes(
                        row.expected_type as (typeof EXPECTED_TYPES)[number],
                      ) && row.expected_type.trim() !== "";
                    return (
                      <div key={index} className="contract-row">
                        <div className="contract-col-key">
                          <label htmlFor={`ckey-${index}`} className="mini-label">
                            field_key
                          </label>
                          <input
                            id={`ckey-${index}`}
                            type="text"
                            placeholder="seo_description"
                            value={row.field_key}
                            onChange={(e) =>
                              updateContractRow(index, {
                                field_key: e.target.value,
                              })
                            }
                            required
                          />
                        </div>

                        <div className="contract-col-type">
                          <label htmlFor={`ctype-${index}`} className="mini-label">
                            expected_type
                          </label>
                          <select
                            id={`ctype-${index}`}
                            value={row.expected_type}
                            onChange={(e) =>
                              updateContractRow(index, {
                                expected_type: e.target.value,
                              })
                            }
                          >
                            {EXPECTED_TYPES.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                            {hasCustomType ? (
                              <option value={row.expected_type}>
                                {row.expected_type}
                              </option>
                            ) : null}
                          </select>
                        </div>

                        <label className="contract-col-req">
                          <input
                            type="checkbox"
                            checked={row.is_required}
                            onChange={(e) =>
                              updateContractRow(index, {
                                is_required: e.target.checked,
                              })
                            }
                          />
                          <span>Requerido</span>
                        </label>

                        <button
                          type="button"
                          className="btn btn-ghost-danger btn-sm contract-remove-btn"
                          onClick={() => removeContractRow(index)}
                          aria-label={`Quitar campo ${row.field_key || index + 1}`}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="form-submit-row">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={saving}
              >
                <Save size={16} aria-hidden="true" />
                <span>
                  {saving
                    ? "Guardando..."
                    : editingTemplate
                      ? "Guardar cambios"
                      : "Crear plantilla"}
                </span>
              </button>
            </div>
          </form>
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar plantilla"
        description={`¿Estás seguro de eliminar la plantilla "${deleteTarget?.name || ""}"? El backend rechazará con 409 Conflict si es la última plantilla o la plantilla por defecto sin reemplazo.`}
        confirmLabel="Sí, eliminar"
        cancelLabel="Cancelar"
        danger
        isBusy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
