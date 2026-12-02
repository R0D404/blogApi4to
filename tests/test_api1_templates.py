def test_create_template_success(client, auth_headers):
    headers = {**auth_headers, "Idempotency-Key": "test-key-1"}
    payload = {
        "name": "Article Layout",
        "target_type": "post",
        "is_default": True,
        "metadata_contract": [
            {
                "field_key": "author_bio",
                "expected_type": "string",
                "is_required": True
            },
            {
                "field_key": "read_time",
                "expected_type": "integer",
                "is_required": False
            }
        ],
        "allow_published_edit": True
    }
    response = client.post("/api/v1/templates", json=payload, headers=headers)
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "Article Layout"
    assert data["target_type"] == "post"
    assert data["is_default"] is True
    assert len(data["metadata_contract"]) == 2
    assert "template_id" in data


def test_create_template_missing_idempotency_key(client, auth_headers):
    payload = {
        "name": "Header Missing",
        "target_type": "post",
        "metadata_contract": []
    }
    response = client.post("/api/v1/templates", json=payload, headers=auth_headers)
    assert response.status_code == 422


def test_create_template_invalid_metadata_contract_422(client, auth_headers):
    headers = {**auth_headers, "Idempotency-Key": "key-inv"}
    payload = {
        "name": "Invalid Contract",
        "target_type": "post",
        "metadata_contract": [
            {
                "field_key": "missing_type",
                "is_required": True
            }
        ]
    }
    response = client.post("/api/v1/templates", json=payload, headers=headers)
    assert response.status_code == 422


def test_create_template_conflict_name_409(client, auth_headers):
    headers = {**auth_headers, "Idempotency-Key": "key-dup-1"}
    payload = {
        "name": "Duplicate Name",
        "target_type": "page",
        "metadata_contract": []
    }
    res1 = client.post("/api/v1/templates", json=payload, headers=headers)
    assert res1.status_code == 201

    headers2 = {**auth_headers, "Idempotency-Key": "key-dup-2"}
    res2 = client.post("/api/v1/templates", json=payload, headers=headers2)
    assert res2.status_code == 409
    assert "already exists" in res2.json()["detail"]


def test_get_templates_paginated(client, auth_headers):
    for i in range(15):
        client.post(
            "/api/v1/templates",
            json={"name": f"Template {i}", "target_type": "post", "metadata_contract": []},
            headers={**auth_headers, "Idempotency-Key": f"key-list-{i}"}
        )

    response = client.get("/api/v1/templates?page=1&size=10", headers=auth_headers)
    assert response.status_code == 200
    data = response.json()
    assert data["total"] == 15
    assert len(data["items"]) == 10
    assert data["page"] == 1

    response2 = client.get("/api/v1/templates?page=2&size=10", headers=auth_headers)
    assert response2.status_code == 200
    assert len(response2.json()["items"]) == 5


def test_get_template_by_id_200_and_404(client, auth_headers):
    headers = {**auth_headers, "Idempotency-Key": "key-get"}
    res = client.post(
        "/api/v1/templates",
        json={"name": "Template To Find", "target_type": "post", "metadata_contract": []},
        headers=headers
    )
    assert res.status_code == 201
    tmpl_id = res.json()["template_id"]

    res_found = client.get(f"/api/v1/templates/{tmpl_id}", headers=auth_headers)
    assert res_found.status_code == 200
    assert res_found.json()["name"] == "Template To Find"

    res_not_found = client.get("/api/v1/templates/non-existent-uuid", headers=auth_headers)
    assert res_not_found.status_code == 404


def test_update_template_success(client, auth_headers):
    headers = {**auth_headers, "Idempotency-Key": "key-update"}
    res = client.post(
        "/api/v1/templates",
        json={"name": "Initial Name", "target_type": "post", "metadata_contract": []},
        headers=headers
    )
    tmpl_id = res.json()["template_id"]

    update_payload = {
        "name": "Updated Name",
        "allow_published_edit": True
    }
    put_res = client.put(f"/api/v1/templates/{tmpl_id}", json=update_payload, headers=auth_headers)
    assert put_res.status_code == 200
    assert put_res.json()["name"] == "Updated Name"
    assert put_res.json()["allow_published_edit"] is True


def test_update_template_immutable_target_type_conflict_409(client, auth_headers):
    headers = {**auth_headers, "Idempotency-Key": "key-imm"}
    res = client.post(
        "/api/v1/templates",
        json={"name": "Immutable Test", "target_type": "post", "metadata_contract": []},
        headers=headers
    )
    tmpl_id = res.json()["template_id"]

    put_res = client.put(
        f"/api/v1/templates/{tmpl_id}",
        json={"target_type": "custom_page"},
        headers=auth_headers,
    )
    assert put_res.status_code == 409
    assert "immutable" in put_res.json()["detail"].lower()


def test_delete_template_conflict_last_remaining_409(client, auth_headers):
    headers = {**auth_headers, "Idempotency-Key": "key-last"}
    res = client.post(
        "/api/v1/templates",
        json={"name": "Only Template", "target_type": "page", "metadata_contract": []},
        headers=headers
    )
    tmpl_id = res.json()["template_id"]

    del_res = client.delete(f"/api/v1/templates/{tmpl_id}", headers=auth_headers)
    assert del_res.status_code == 409
    assert "last existing template" in del_res.json()["detail"]


def test_delete_template_success_and_default_reassignment(client, auth_headers):
    res1 = client.post(
        "/api/v1/templates",
        json={"name": "Template A (Default)", "target_type": "page", "is_default": True, "metadata_contract": []},
        headers={**auth_headers, "Idempotency-Key": "key-a"}
    )
    tmpl_id_a = res1.json()["template_id"]

    res2 = client.post(
        "/api/v1/templates",
        json={"name": "Template B", "target_type": "page", "is_default": False, "metadata_contract": []},
        headers={**auth_headers, "Idempotency-Key": "key-b"}
    )
    tmpl_id_b = res2.json()["template_id"]

    del_res = client.delete(f"/api/v1/templates/{tmpl_id_a}", headers=auth_headers)
    assert del_res.status_code == 204

    check_b = client.get(f"/api/v1/templates/{tmpl_id_b}", headers=auth_headers)
    assert check_b.status_code == 200
    assert check_b.json()["is_default"] is True
