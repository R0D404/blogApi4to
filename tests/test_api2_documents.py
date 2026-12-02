import pytest


@pytest.fixture
def sample_template(client, auth_headers):
    # Template con un metadata_contract requerido
    payload = {
        "name": "Blog Template",
        "target_type": "post",
        "is_default": True,
        "metadata_contract": [
            {
                "field_key": "seo_description",
                "expected_type": "string",
                "is_required": True
            },
            {
                "field_key": "tags",
                "expected_type": "string",
                "is_required": False
            }
        ],
        "allow_published_edit": True
    }
    res = client.post(
        "/api/v1/templates",
        json=payload,
        headers={**auth_headers, "Idempotency-Key": "tmpl-key-1"},
    )
    assert res.status_code == 201
    return res.json()


def test_create_document_success(client, auth_headers, sample_template):
    template_id = sample_template["template_id"]
    payload = {
        "title": "Mi Primer Artículo",
        "slug": "mi-primer-articulo",
        "template_id": template_id,
        "canvas_blocks": [
            {
                "type": "heading",
                "content": "Introducción",
                "order": 0
            },
            {
                "type": "paragraph",
                "content": "Este es el contenido de prueba.",
                "order": 1
            }
        ],
        "metadata_values": {
            "seo_description": "Una breve descripción SEO"
        }
    }
    response = client.post(
        "/api/v1/documents",
        json=payload,
        headers={**auth_headers, "Idempotency-Key": "doc-create-1"},
    )
    assert response.status_code == 201
    data = response.json()
    assert data["title"] == "Mi Primer Artículo"
    assert data["slug"] == "mi-primer-articulo"
    assert data["status"] == "BORRADOR"
    assert data["template_id"] == template_id
    assert len(data["canvas_blocks"]) == 2
    assert "document_id" in data


def test_create_document_invalid_slug_regex_422(client, auth_headers, sample_template):
    template_id = sample_template["template_id"]
    # Slugs inválidos (mayúsculas, espacios o guiones consecutivos/al final)
    invalid_slugs = ["Mi-Slug", "mi slug", "-mi-slug", "mi-slug-", "slug--doble"]
    for slug in invalid_slugs:
        payload = {
            "title": "Slug Invalido",
            "slug": slug,
            "template_id": template_id,
            "canvas_blocks": []
        }
        res = client.post(
            "/api/v1/documents",
            json=payload,
            headers={**auth_headers, "Idempotency-Key": f"key-{slug}"},
        )
        assert res.status_code == 422, f"Expected 422 for slug '{slug}'"


def test_create_document_invalid_template_id_422(client, auth_headers):
    payload = {
        "title": "Doc Sin Template",
        "slug": "doc-sin-template",
        "template_id": "non-existent-template-uuid",
        "canvas_blocks": []
    }
    response = client.post(
        "/api/v1/documents",
        json=payload,
        headers={**auth_headers, "Idempotency-Key": "doc-bad-tmpl"},
    )
    assert response.status_code == 422
    assert "does not exist" in response.json()["detail"]


def test_create_document_conflict_duplicate_slug_409(client, auth_headers, sample_template):
    template_id = sample_template["template_id"]
    payload = {
        "title": "Slug Duplicado Original",
        "slug": "slug-unico",
        "template_id": template_id,
        "canvas_blocks": []
    }
    res1 = client.post(
        "/api/v1/documents",
        json=payload,
        headers={**auth_headers, "Idempotency-Key": "dup-key-1"},
    )
    assert res1.status_code == 201

    payload2 = {
        "title": "Slug Duplicado Copia",
        "slug": "slug-unico",
        "template_id": template_id,
        "canvas_blocks": []
    }
    res2 = client.post(
        "/api/v1/documents",
        json=payload2,
        headers={**auth_headers, "Idempotency-Key": "dup-key-2"},
    )
    assert res2.status_code == 409
    assert "already exists" in res2.json()["detail"]


def test_get_and_filter_documents(client, auth_headers, sample_template):
    template_id = sample_template["template_id"]

    for i in range(3):
        client.post(
            "/api/v1/documents",
            json={
                "title": f"Doc {i}",
                "slug": f"doc-{i}",
                "template_id": template_id,
                "canvas_blocks": []
            },
            headers={**auth_headers, "Idempotency-Key": f"filter-key-{i}"}
        )

    res_all = client.get("/api/v1/documents", headers=auth_headers)
    assert res_all.status_code == 200
    assert len(res_all.json()) == 3

    # Filtrar por status BORRADOR
    res_filter_status = client.get("/api/v1/documents?status=BORRADOR", headers=auth_headers)
    assert res_filter_status.status_code == 200
    assert len(res_filter_status.json()) == 3

    # Filtrar por status EN_REVISION (ninguno todavía)
    res_filter_rev = client.get("/api/v1/documents?status=EN_REVISION", headers=auth_headers)
    assert res_filter_rev.status_code == 200
    assert len(res_filter_rev.json()) == 0


def test_get_document_by_id(client, auth_headers, sample_template):
    template_id = sample_template["template_id"]
    res = client.post(
        "/api/v1/documents",
        json={"title": "Doc Single", "slug": "doc-single", "template_id": template_id},
        headers={**auth_headers, "Idempotency-Key": "single-key"}
    )
    doc_id = res.json()["document_id"]

    get_res = client.get(f"/api/v1/documents/{doc_id}", headers=auth_headers)
    assert get_res.status_code == 200
    assert get_res.json()["title"] == "Doc Single"

    not_found = client.get("/api/v1/documents/non-existent-id", headers=auth_headers)
    assert not_found.status_code == 404


def test_update_document(client, auth_headers, sample_template):
    template_id = sample_template["template_id"]
    res = client.post(
        "/api/v1/documents",
        json={"title": "Original Title", "slug": "original-slug", "template_id": template_id},
        headers={**auth_headers, "Idempotency-Key": "update-key-1"}
    )
    doc_id = res.json()["document_id"]

    update_payload = {
        "title": "Updated Title",
        "slug": "updated-slug",
        "canvas_blocks": [{"type": "code", "content": "print('hello')", "order": 0}],
        "metadata_values": {"seo_description": "New SEO"}
    }
    put_res = client.put(f"/api/v1/documents/{doc_id}", json=update_payload, headers=auth_headers)
    assert put_res.status_code == 200
    data = put_res.json()
    assert data["title"] == "Updated Title"
    assert data["slug"] == "updated-slug"
    assert data["metadata_values"]["seo_description"] == "New SEO"
    assert len(data["canvas_blocks"]) == 1


def test_review_document_status_update_and_missing_metadata_409(client, auth_headers, sample_template):
    template_id = sample_template["template_id"]

    # Crear documento sin el campo requerido 'seo_description'
    doc_without_meta = client.post(
        "/api/v1/documents",
        json={
            "title": "Doc Incompleto",
            "slug": "doc-incompleto",
            "template_id": template_id,
            "metadata_values": {}
        },
        headers={**auth_headers, "Idempotency-Key": "review-fail-key"}
    ).json()

    # Intentar pasar a EN_REVISION debe lanzar 409 Conflict
    review_fail = client.post(
        f"/api/v1/documents/{doc_without_meta['document_id']}/review",
        headers=auth_headers,
    )
    assert review_fail.status_code == 409
    assert "seo_description" in review_fail.json()["detail"]

    # Completar los metadatos requeridos
    client.put(
        f"/api/v1/documents/{doc_without_meta['document_id']}",
        json={"metadata_values": {"seo_description": "Listo para publicar"}},
        headers=auth_headers,
    )

    # Ahora sí debe pasar a EN_REVISION exitosamente
    review_ok = client.post(
        f"/api/v1/documents/{doc_without_meta['document_id']}/review",
        headers=auth_headers,
    )
    assert review_ok.status_code == 200
    assert review_ok.json()["status"] == "EN_REVISION"


def test_delete_document_success_in_borrador(client, auth_headers, sample_template):
    template_id = sample_template["template_id"]
    res = client.post(
        "/api/v1/documents",
        json={"title": "To Delete", "slug": "to-delete", "template_id": template_id},
        headers={**auth_headers, "Idempotency-Key": "delete-key-1"}
    )
    doc_id = res.json()["document_id"]

    del_res = client.delete(f"/api/v1/documents/{doc_id}", headers=auth_headers)
    assert del_res.status_code == 204

    get_res = client.get(f"/api/v1/documents/{doc_id}", headers=auth_headers)
    assert get_res.status_code == 404


def test_delete_document_conflict_when_in_revision_409(client, auth_headers, sample_template):
    template_id = sample_template["template_id"]
    res = client.post(
        "/api/v1/documents",
        json={
            "title": "Doc In Revision",
            "slug": "doc-in-revision",
            "template_id": template_id,
            "metadata_values": {"seo_description": "Valid metadata"}
        },
        headers={**auth_headers, "Idempotency-Key": "rev-del-key"}
    )
    doc_id = res.json()["document_id"]

    # Pasar a EN_REVISION
    review_res = client.post(f"/api/v1/documents/{doc_id}/review", headers=auth_headers)
    assert review_res.status_code == 200
    assert review_res.json()["status"] == "EN_REVISION"

    # Intentar eliminar debe dar 409 Conflict
    del_res = client.delete(f"/api/v1/documents/{doc_id}", headers=auth_headers)
    assert del_res.status_code == 409
    assert "Only documents in 'BORRADOR' can be deleted" in del_res.json()["detail"]
