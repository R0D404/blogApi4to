from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from ..database import get_db
from ..models import Document, DocumentStatus
from ..schemas import PublicPostDetail, PublicPostSummary

router = APIRouter(prefix="/api/v1/public", tags=["Public Blog"])


@router.get("/posts", response_model=list[PublicPostSummary])
def list_public_posts(
    q: Optional[str] = Query(None, description="Búsqueda case-insensitive en title o slug"),
    template_id: Optional[str] = Query(None, description="Filtro opcional por template_id"),
    db: Session = Depends(get_db),
):
    query = (
        db.query(Document)
        .options(joinedload(Document.metrics))
        .filter(Document.status == DocumentStatus.PUBLICADO.value)
    )

    if q is not None and q.strip():
        search_term = f"%{q.strip()}%"
        query = query.filter(
            or_(
                Document.title.ilike(search_term),
                Document.slug.ilike(search_term),
            )
        )

    if template_id is not None:
        query = query.filter(Document.template_id == template_id)

    docs = query.order_by(Document.published_at.desc()).all()

    return [
        PublicPostSummary(
            document_id=doc.document_id,
            slug=doc.slug,
            title=doc.title,
            template_id=doc.template_id,
            metadata_values=doc.metadata_values or {},
            published_at=doc.published_at,
            views_total=doc.metrics.views_total if doc.metrics else 0,
        )
        for doc in docs
    ]


@router.get("/posts/{slug}", response_model=PublicPostDetail)
def get_public_post_by_slug(
    slug: str,
    db: Session = Depends(get_db),
):
    doc = (
        db.query(Document)
        .options(joinedload(Document.metrics))
        .filter(
            Document.slug == slug,
            Document.status == DocumentStatus.PUBLICADO.value,
        )
        .first()
    )
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Published post with slug '{slug}' not found.",
        )

    return PublicPostDetail(
        document_id=doc.document_id,
        slug=doc.slug,
        title=doc.title,
        canvas_blocks=doc.canvas_blocks or [],
        metadata_values=doc.metadata_values or {},
        frozen_template=doc.frozen_template,
        published_at=doc.published_at,
        views_total=doc.metrics.views_total if doc.metrics else 0,
    )
