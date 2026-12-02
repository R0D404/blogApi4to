from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Header, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Document, DocumentStatus, Metrics, User
from ..schemas import (
    DocumentMetricsResponse,
    GA4Metrics,
    GSCMetrics,
    PublishResponse,
    ArchiveResponse,
    DocumentStatusEnum
)
from ..security import get_current_admin
from ..services.github_webhook import trigger_github_dispatch

router = APIRouter(prefix="/api/v1", tags=["Publishing & Analytics"])


@router.post("/publish/{document_id}", response_model=PublishResponse)
def publish_document(
    document_id: str,
    idempotency_key: str = Header(..., alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    doc = db.query(Document).filter(Document.document_id == document_id).first()
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Document with ID '{document_id}' not found."
        )

    # Documento DEBE estar en estado EN_REVISION
    if doc.status != DocumentStatus.EN_REVISION.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Document cannot be published from status '{doc.status}'. It must be in 'EN_REVISION'."
        )

    now = datetime.now(timezone.utc)
    doc.status = DocumentStatus.PUBLICADO.value
    doc.published_at = now
    # Copia el template_id a frozen_template
    doc.frozen_template = {"template_id": doc.template_id}

    # Crea un registro en la tabla Metrics si no existe
    existing_metrics = db.query(Metrics).filter(Metrics.document_id == document_id).first()
    if not existing_metrics:
        new_metrics = Metrics(document_id=document_id, views_total=0)
        db.add(new_metrics)

    db.commit()
    db.refresh(doc)

    webhook_status = trigger_github_dispatch(
        document_id=doc.document_id,
        slug=doc.slug,
        action="publish",
    )

    return PublishResponse(
        message="Document successfully published.",
        document_id=doc.document_id,
        status=DocumentStatusEnum.PUBLICADO,
        published_at=doc.published_at,
        frozen_template=doc.frozen_template,
        webhook_status=webhook_status,
    )


@router.post("/archive/{document_id}", response_model=ArchiveResponse)
def archive_document(
    document_id: str,
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    doc = db.query(Document).filter(Document.document_id == document_id).first()
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Document with ID '{document_id}' not found."
        )

    # Lanza 409 si el documento no está PUBLICADO
    if doc.status != DocumentStatus.PUBLICADO.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Document cannot be archived from status '{doc.status}'. Only 'PUBLICADO' documents can be archived."
        )

    doc.status = DocumentStatus.ARCHIVADO.value
    db.commit()
    db.refresh(doc)

    webhook_status = trigger_github_dispatch(
        document_id=doc.document_id,
        slug=doc.slug,
        action="archive",
    )

    return ArchiveResponse(
        message="Document successfully archived.",
        document_id=doc.document_id,
        status=DocumentStatusEnum.ARCHIVADO,
        webhook_status=webhook_status,
    )


@router.get("/metrics/{document_id}", response_model=DocumentMetricsResponse)
def get_metrics(
    document_id: str,
    db: Session = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    doc = db.query(Document).filter(Document.document_id == document_id).first()
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Document with ID '{document_id}' not found."
        )

    metrics = db.query(Metrics).filter(Metrics.document_id == document_id).first()
    views_total = metrics.views_total if metrics else 0

    return DocumentMetricsResponse(
        document_id=document_id,
        views_total=views_total,
        ga4=GA4Metrics(users=0, sessions=0),
        gsc=GSCMetrics(clicks=0, impressions=0, ctr=0.0)
    )


@router.post("/metrics/{document_id}/view", status_code=status.HTTP_202_ACCEPTED)
def increment_document_views(
    document_id: str,
    db: Session = Depends(get_db)
):
    doc = db.query(Document).filter(Document.document_id == document_id).first()
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Document with ID '{document_id}' not found."
        )

    metrics = db.query(Metrics).filter(Metrics.document_id == document_id).with_for_update().first()
    if not metrics:
        metrics = Metrics(document_id=document_id, views_total=1)
        db.add(metrics)
    else:
        metrics.views_total += 1

    db.commit()
    return {"message": "View recorded", "document_id": document_id}
