import os
from unittest.mock import MagicMock
import httpx


def _create_template(client, auth_headers, name="Public Blog Template", key="pub-tmpl"):
    res = client.post(
        "/api/v1/templates",
        json={
            "name": name,
            "target_type": "post",
            "is_default": True,
            "metadata_contract": [
                {"field_key": "summary", "expected_type": "string", "is_required": True}
            ],
            "allow_published_edit": True,
        },
        headers={**auth_headers, "Idempotency-Key": key},
    )
    assert res.status_code == 201
    return res.json()["template_id"]


def _create_document(
    client,
    auth_headers,
    template_id: str,
    title: str,
    slug: str,
    summary: str = "Resumen",
    canvas_blocks=None,
    key: str = "doc-key",
):
    payload = {
        "title": title,
        "slug": slug,
        "template_id": template_id,
        "canvas_blocks": canvas_blocks or [],
        "metadata_values": {"summary": summary},
    }
    res = client.post(
        "/api/v1/documents",
        json=payload,
        headers={**auth_headers, "Idempotency-Key": key},
    )
    assert res.status_code == 201
    return res.json()


def test_health_endpoint_is_public(client):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_login_valid_and_invalid(client):
    username = os.getenv("ADMIN_USER", "r0d404")
    password = os.getenv("ADMIN_PASSWORD", "admin1234")

    ok_res = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert ok_res.status_code == 200
    data = ok_res.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"
    assert data["username"] == username
    assert data["role"] == "admin"

    bad_pass = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": "wrong-password"},
    )
    assert bad_pass.status_code == 401

    bad_user = client.post(
        "/api/v1/auth/login",
        json={"username": "unknown-user", "password": password},
    )
    assert bad_user.status_code == 401


def test_auth_me_with_and_without_token(client, auth_headers):
    no_token = client.get("/api/v1/auth/me")
    assert no_token.status_code in (401, 403)

    invalid_token = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer invalid.jwt.token"},
    )
    assert invalid_token.status_code == 401

    ok_res = client.get("/api/v1/auth/me", headers=auth_headers)
    assert ok_res.status_code == 200
    data = ok_res.json()
    assert data["username"] == os.getenv("ADMIN_USER", "r0d404")
    assert data["role"] == "admin"
    assert "id" in data


def test_protected_routes_blocked_without_token(client):
    # API 1 (/api/v1/templates)
    assert client.get("/api/v1/templates").status_code in (401, 403)
    assert client.post(
        "/api/v1/templates",
        json={"name": "NoAuth", "target_type": "post", "metadata_contract": []},
        headers={"Idempotency-Key": "noauth-1"},
    ).status_code in (401, 403)
    assert client.get("/api/v1/templates/some-id").status_code in (401, 403)
    assert client.put("/api/v1/templates/some-id", json={"name": "X"}).status_code in (401, 403)
    assert client.delete("/api/v1/templates/some-id").status_code in (401, 403)

    # API 2 (/api/v1/documents)
    assert client.get("/api/v1/documents").status_code in (401, 403)
    assert client.post(
        "/api/v1/documents",
        json={"title": "NoAuth", "slug": "no-auth", "template_id": "t1"},
        headers={"Idempotency-Key": "noauth-2"},
    ).status_code in (401, 403)
    assert client.get("/api/v1/documents/some-id").status_code in (401, 403)
    assert client.put("/api/v1/documents/some-id", json={"title": "X"}).status_code in (401, 403)
    assert client.post("/api/v1/documents/some-id/review").status_code in (401, 403)
    assert client.delete("/api/v1/documents/some-id").status_code in (401, 403)

    # API 3 private endpoints
    assert client.post(
        "/api/v1/publish/some-id",
        headers={"Idempotency-Key": "noauth-3"},
    ).status_code in (401, 403)
    assert client.post("/api/v1/archive/some-id").status_code in (401, 403)
    assert client.get("/api/v1/metrics/some-id").status_code in (401, 403)


def test_public_posts_only_returns_published_and_supports_filters(client, auth_headers):
    tmpl_1 = _create_template(client, auth_headers, name="Tech Post", key="t-1")
    tmpl_2 = _create_template(client, auth_headers, name="Note Post", key="t-2")

    # 1. BORRADOR
    draft = _create_document(
        client, auth_headers, tmpl_1, "Borrador Secreto", "borrador-secreto", key="d-1"
    )
    # 2. EN_REVISION
    in_rev = _create_document(
        client, auth_headers, tmpl_1, "En Revision", "en-revision", key="d-2"
    )
    client.post(f"/api/v1/documents/{in_rev['document_id']}/review", headers=auth_headers)

    # 3. ARCHIVADO
    archived = _create_document(
        client, auth_headers, tmpl_1, "Post Archivado", "post-archivado", key="d-3"
    )
    client.post(f"/api/v1/documents/{archived['document_id']}/review", headers=auth_headers)
    client.post(
        f"/api/v1/publish/{archived['document_id']}",
        headers={**auth_headers, "Idempotency-Key": "pub-arch"},
    )
    client.post(f"/api/v1/archive/{archived['document_id']}", headers=auth_headers)

    # 4. PUBLICADO #1 (older)
    pub_1 = _create_document(
        client,
        auth_headers,
        tmpl_1,
        "Guia FastAPI",
        "guia-fastapi",
        summary="Aprende FastAPI",
        canvas_blocks=[
            {"type": "HEADING", "content": "Intro", "order": 0},
            {"type": "PARAGRAPH", "content": "Texto", "order": 1},
            {"type": "CODE", "content": "print('ok')", "order": 2},
            {"type": "MARKDOWN", "content": "**Negrita**", "order": 3},
            {"type": "IMAGE", "content": {"url": "https://example.com/img.png"}, "order": 4},
        ],
        key="d-4",
    )
    client.post(f"/api/v1/documents/{pub_1['document_id']}/review", headers=auth_headers)
    client.post(
        f"/api/v1/publish/{pub_1['document_id']}",
        headers={**auth_headers, "Idempotency-Key": "pub-1"},
    )

    # 5. PUBLICADO #2 (newer)
    pub_2 = _create_document(
        client,
        auth_headers,
        tmpl_2,
        "Astro Static Blog",
        "astro-static-blog",
        summary="Blog en Astro",
        key="d-5",
    )
    client.post(f"/api/v1/documents/{pub_2['document_id']}/review", headers=auth_headers)
    client.post(
        f"/api/v1/publish/{pub_2['document_id']}",
        headers={**auth_headers, "Idempotency-Key": "pub-2"},
    )

    # Public list without token: only the 2 PUBLICADO posts, newest first
    list_res = client.get("/api/v1/public/posts")
    assert list_res.status_code == 200
    posts = list_res.json()
    assert len(posts) == 2
    assert [p["slug"] for p in posts] == ["astro-static-blog", "guia-fastapi"]
    assert set(posts[0].keys()) == {
        "document_id",
        "slug",
        "title",
        "template_id",
        "metadata_values",
        "published_at",
        "views_total",
    }

    # Filter q (case-insensitive on title or slug)
    q_res = client.get("/api/v1/public/posts?q=FASTAPI")
    assert q_res.status_code == 200
    assert len(q_res.json()) == 1
    assert q_res.json()[0]["slug"] == "guia-fastapi"

    # Filter template_id
    tmpl_res = client.get(f"/api/v1/public/posts?template_id={tmpl_2}")
    assert tmpl_res.status_code == 200
    assert len(tmpl_res.json()) == 1
    assert tmpl_res.json()[0]["slug"] == "astro-static-blog"

    # Detail of PUBLICADO post
    detail_res = client.get("/api/v1/public/posts/guia-fastapi")
    assert detail_res.status_code == 200
    detail = detail_res.json()
    assert detail["document_id"] == pub_1["document_id"]
    assert detail["slug"] == "guia-fastapi"
    assert detail["title"] == "Guia FastAPI"
    assert len(detail["canvas_blocks"]) == 5
    assert [b["type"] for b in detail["canvas_blocks"]] == [
        "HEADING",
        "PARAGRAPH",
        "CODE",
        "MARKDOWN",
        "IMAGE",
    ]
    assert detail["frozen_template"] == {"template_id": tmpl_1}
    assert detail["views_total"] == 0

    # 404 for BORRADOR, EN_REVISION, ARCHIVADO, and non-existent slug
    for hidden_slug in [
        draft["slug"],
        in_rev["slug"],
        archived["slug"],
        "slug-que-no-existe",
    ]:
        res = client.get(f"/api/v1/public/posts/{hidden_slug}")
        assert res.status_code == 404


def test_public_metrics_view_without_token(client, auth_headers):
    tmpl_id = _create_template(client, auth_headers, name="View Template", key="vt-1")
    doc = _create_document(
        client, auth_headers, tmpl_id, "Post Visitas", "post-visitas", key="vd-1"
    )
    doc_id = doc["document_id"]
    client.post(f"/api/v1/documents/{doc_id}/review", headers=auth_headers)
    client.post(
        f"/api/v1/publish/{doc_id}",
        headers={**auth_headers, "Idempotency-Key": "pub-view"},
    )

    # Public POST without Authorization header
    view_res = client.post(f"/api/v1/metrics/{doc_id}/view")
    assert view_res.status_code == 202

    # Check updated views_total on public post detail
    detail_res = client.get("/api/v1/public/posts/post-visitas")
    assert detail_res.status_code == 200
    assert detail_res.json()["views_total"] == 1


def test_github_webhook_skipped_and_dispatched_and_failed(
    client, auth_headers, monkeypatch
):
    tmpl_id = _create_template(client, auth_headers, name="Webhook Template", key="wt-1")

    # 1. Without GITHUB_TOKEN / GITHUB_REPO -> skipped_no_config
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    monkeypatch.delenv("GITHUB_REPO", raising=False)

    doc1 = _create_document(
        client, auth_headers, tmpl_id, "Post Skip", "post-skip", key="wd-1"
    )
    client.post(f"/api/v1/documents/{doc1['document_id']}/review", headers=auth_headers)
    pub_skip = client.post(
        f"/api/v1/publish/{doc1['document_id']}",
        headers={**auth_headers, "Idempotency-Key": "w-pub-1"},
    )
    assert pub_skip.status_code == 200
    assert pub_skip.json()["webhook_status"] == "skipped_no_config"

    arch_skip = client.post(
        f"/api/v1/archive/{doc1['document_id']}",
        headers=auth_headers,
    )
    assert arch_skip.status_code == 200
    assert arch_skip.json()["webhook_status"] == "skipped_no_config"

    # 2. With GITHUB_TOKEN & GITHUB_REPO + mock httpx.post -> dispatched
    monkeypatch.setenv("GITHUB_TOKEN", "ghp_test_token")
    monkeypatch.setenv("GITHUB_REPO", "r0d404/my-astro-blog")

    mock_response = MagicMock()
    mock_response.status_code = 204
    calls = []

    def fake_post(url, headers=None, json=None, timeout=None):
        calls.append({"url": url, "headers": headers, "json": json, "timeout": timeout})
        return mock_response

    monkeypatch.setattr(httpx, "post", fake_post)

    doc2 = _create_document(
        client, auth_headers, tmpl_id, "Post Dispatch", "post-dispatch", key="wd-2"
    )
    client.post(f"/api/v1/documents/{doc2['document_id']}/review", headers=auth_headers)
    pub_disp = client.post(
        f"/api/v1/publish/{doc2['document_id']}",
        headers={**auth_headers, "Idempotency-Key": "w-pub-2"},
    )
    assert pub_disp.status_code == 200
    assert pub_disp.json()["webhook_status"] == "dispatched"
    assert len(calls) == 1
    assert calls[0]["url"] == "https://api.github.com/repos/r0d404/my-astro-blog/dispatches"
    assert calls[0]["headers"]["Authorization"] == "Bearer ghp_test_token"
    assert calls[0]["headers"]["Accept"] == "application/vnd.github+json"
    assert calls[0]["timeout"] == 5.0
    assert calls[0]["json"] == {
        "event_type": "publish_post",
        "client_payload": {
            "document_id": doc2["document_id"],
            "slug": "post-dispatch",
            "action": "publish",
        },
    }

    # 3. GitHub failure / timeout does NOT break archive or publish
    def failing_post(*args, **kwargs):
        raise httpx.TimeoutException("Request timed out")

    monkeypatch.setattr(httpx, "post", failing_post)
    arch_fail = client.post(
        f"/api/v1/archive/{doc2['document_id']}",
        headers=auth_headers,
    )
    assert arch_fail.status_code == 200
    assert arch_fail.json()["status"] == "ARCHIVADO"
    assert arch_fail.json()["webhook_status"] == "failed"
