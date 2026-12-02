import os
import httpx


def trigger_github_dispatch(document_id: str, slug: str, action: str) -> str:
    github_token = os.getenv("GITHUB_TOKEN", "").strip()
    github_repo = os.getenv("GITHUB_REPO", "").strip()

    if not github_token or not github_repo:
        return "skipped_no_config"

    url = f"https://api.github.com/repos/{github_repo}/dispatches"
    headers = {
        "Authorization": f"Bearer {github_token}",
        "Accept": "application/vnd.github+json",
    }
    payload = {
        "event_type": "publish_post",
        "client_payload": {
            "document_id": document_id,
            "slug": slug,
            "action": action,
        },
    }

    try:
        response = httpx.post(url, headers=headers, json=payload, timeout=5.0)
        if 200 <= response.status_code < 300:
            return "dispatched"
        return "failed"
    except Exception:
        return "failed"
