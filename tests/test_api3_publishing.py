import pytest


@pytest.fixture
def ready_document(client, auth_headers):
    # 1. Crear plantilla con contrato
    tmpl_res = client.post(
        "/api/v1/templates",
        json={
            "name": "Publishing Layout",
            "target_type": "article",
            "is_default": True,
            "metadata_contract": [
                {"field_key": "meta_title", "expected_type": "string", "is_required": True}
            ],
            "allow_published_edit": True
        },
        headers={**auth_headers, "Idempotency-Key": "tmpl-pub-1"}
    )
    assert tmpl_res.status_code == 201
    template_id = tmpl_res.json()["template_id"]

    # 2. Crear documento con metadata requerida
    doc_res = client.post(
        "/api/v1/documents",
        json={
            "title": "Post para Publicar",
            "slug": "post-para-publicar",
            "template_id": template_id,
            "metadata_values": {"meta_title": "Título SEO"}
        },
        headers={**auth_headers, "Idempotency-Key": "doc-pub-1"}
    )
    assert doc_res.status_code == 201
    return doc_res.json()


def test_publish_transition_en_revision_to_publicado(client, auth_headers, ready_document):
    doc_id = ready_document["document_id"]
    template_id = ready_document["template_id"]

    # Mover a EN_REVISION
    rev_res = client.post(f"/api/v1/documents/{doc_id}/review", headers=auth_headers)
    assert rev_res.status_code == 200
    assert rev_res.json()["status"] == "EN_REVISION"

    # Publicar exitosamente
    pub_res = client.post(
        f"/api/v1/publish/{doc_id}",
        headers={**auth_headers, "Idempotency-Key": "pub-key-1"},
    )
    assert pub_res.status_code == 200
    pub_data = pub_res.json()
    assert pub_data["status"] == "PUBLICADO"
    assert pub_data["published_at"] is not None
    assert pub_data["frozen_template"] == {"template_id": template_id}
    assert "webhook_status" in pub_data

    # Verificar que el documento refleje el estado PUBLICADO
    doc_get = client.get(f"/api/v1/documents/{doc_id}", headers=auth_headers)
    assert doc_get.status_code == 200
    assert doc_get.json()["status"] == "PUBLICADO"
    assert doc_get.json()["frozen_template"] == {"template_id": template_id}


def test_publish_blocked_if_status_borrador_409(client, auth_headers, ready_document):
    doc_id = ready_document["document_id"]
    # El documento está en BORRADOR
    assert ready_document["status"] == "BORRADOR"

    # Intentar publicar sin pasar por EN_REVISION debe dar 409 Conflict
    pub_res = client.post(
        f"/api/v1/publish/{doc_id}",
        headers={**auth_headers, "Idempotency-Key": "pub-key-fail"},
    )
    assert pub_res.status_code == 409
    assert "EN_REVISION" in pub_res.json()["detail"]


def test_archive_document_success_and_blocked_if_not_published(client, auth_headers, ready_document):
    doc_id = ready_document["document_id"]

    # Intentar archivar cuando está en BORRADOR debe dar 409
    arch_res_fail = client.post(f"/api/v1/archive/{doc_id}", headers=auth_headers)
    assert arch_res_fail.status_code == 409
    assert "PUBLICADO" in arch_res_fail.json()["detail"]

    # Avanzar a EN_REVISION y PUBLICADO
    client.post(f"/api/v1/documents/{doc_id}/review", headers=auth_headers)
    client.post(
        f"/api/v1/publish/{doc_id}",
        headers={**auth_headers, "Idempotency-Key": "pub-archive-key"},
    )

    # Archivar exitosamente
    arch_res_ok = client.post(f"/api/v1/archive/{doc_id}", headers=auth_headers)
    assert arch_res_ok.status_code == 200
    assert arch_res_ok.json()["status"] == "ARCHIVADO"
    assert "webhook_status" in arch_res_ok.json()

    # Verificar estado en documento
    doc_get = client.get(f"/api/v1/documents/{doc_id}", headers=auth_headers)
    assert doc_get.json()["status"] == "ARCHIVADO"


def test_increment_and_get_metrics(client, auth_headers, ready_document):
    doc_id = ready_document["document_id"]

    # Pasar a revisión y publicar para crear métricas
    client.post(f"/api/v1/documents/{doc_id}/review", headers=auth_headers)
    client.post(
        f"/api/v1/publish/{doc_id}",
        headers={**auth_headers, "Idempotency-Key": "pub-metrics-key"},
    )

    # Consultar métricas iniciales
    initial_metrics = client.get(f"/api/v1/metrics/{doc_id}", headers=auth_headers)
    assert initial_metrics.status_code == 200
    data = initial_metrics.json()
    assert data["document_id"] == doc_id
    assert data["views_total"] == 0
    assert "ga4" in data
    assert "gsc" in data
    assert data["ga4"]["users"] == 0
    assert data["gsc"]["clicks"] == 0

    # Incrementar vistas 3 veces (endpoint público sin token)
    for _ in range(3):
        view_res = client.post(f"/api/v1/metrics/{doc_id}/view")
        assert view_res.status_code == 202

    # Consultar métricas actualizadas
    updated_metrics = client.get(f"/api/v1/metrics/{doc_id}", headers=auth_headers)
    assert updated_metrics.status_code == 200
    assert updated_metrics.json()["views_total"] == 3
