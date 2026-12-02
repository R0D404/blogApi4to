from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Header, Query, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Document, DocumentStatus, Template
from ..schemas import (
    DocumentCreate,
    DocumentUpdate,
    DocumentResponse,
    DocumentStatusEnum,
)
from ..security import get_current_admin

router = APIRouter(
    prefix="/api/v1/documents",
    tags=["Documents"],
    dependencies=[Depends(get_current_admin)],
)


@router.get("", response_model=list[DocumentResponse])
@router.get("/", response_model=list[DocumentResponse], include_in_schema=False)
def list_documents(
    status: Optional[DocumentStatusEnum] = Query(None, description="Filtro opcional por status"),
    template_id: Optional[str] = Query(None, description="Filtro opcional por template_id"),
    db: Session = Depends(get_db)
):
    query = db.query(Document)
    if status is not None:
        query = query.filter(Document.status == status.value)
    if template_id is not None:
        query = query.filter(Document.template_id == template_id)
    return query.all()


@router.post("", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
@router.post("/", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED, include_in_schema=False)
def create_document(
    payload: DocumentCreate,
    idempotency_key: str = Header(..., alias="Idempotency-Key"),
    db: Session = Depends(get_db)
):
    # Validar que template_id exista en la BD (422 si no existe)
    template = db.query(Template).filter(Template.template_id == payload.template_id).first()
    if not template:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Template with template_id '{payload.template_id}' does not exist."
        )

    # Validar unicidad de slug (409 Conflict si ya existe)
    existing_doc = db.query(Document).filter(Document.slug == payload.slug).first()
    if existing_doc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Document with slug '{payload.slug}' already exists."
        )

    blocks_data = [block.model_dump() for block in payload.canvas_blocks]

    new_doc = Document(
        slug=payload.slug,
        title=payload.title,
        status=DocumentStatus.BORRADOR.value,
        template_id=payload.template_id,
        canvas_blocks=blocks_data,
        metadata_values=payload.metadata_values or {}
    )

    db.add(new_doc)
    db.commit()
    db.refresh(new_doc)
    return new_doc


@router.get("/{document_id}", response_model=DocumentResponse)
def get_document(
    document_id: str,
    db: Session = Depends(get_db)
):
    doc = db.query(Document).filter(Document.document_id == document_id).first()
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Document with ID '{document_id}' not found."
        )
    return doc


@router.put("/{document_id}", response_model=DocumentResponse)
def update_document(
    document_id: str,
    payload: DocumentUpdate,
    db: Session = Depends(get_db)
):
    doc = db.query(Document).filter(Document.document_id == document_id).first()
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Document with ID '{document_id}' not found."
        )

    # Si se actualiza el slug, validar unicidad
    if payload.slug is not None and payload.slug != doc.slug:
        existing_doc = db.query(Document).filter(Document.slug == payload.slug).first()
        if existing_doc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Document with slug '{payload.slug}' already exists."
            )
        doc.slug = payload.slug

    if payload.title is not None:
        doc.title = payload.title

    if payload.canvas_blocks is not None:
        doc.canvas_blocks = [block.model_dump() for block in payload.canvas_blocks]

    if payload.metadata_values is not None:
        doc.metadata_values = payload.metadata_values

    db.commit()
    db.refresh(doc)
    return doc


@router.post("/{document_id}/review", response_model=DocumentResponse)
def review_document(
    document_id: str,
    db: Session = Depends(get_db)
):
    doc = db.query(Document).filter(Document.document_id == document_id).first()
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Document with ID '{document_id}' not found."
        )

    # Validar campos requeridos en metadata_values según el template asociado
    template = db.query(Template).filter(Template.template_id == doc.template_id).first()
    if template and template.metadata_contract:
        missing_fields = []
        for contract_item in template.metadata_contract:
            field_key = contract_item.get("field_key")
            is_required = contract_item.get("is_required", False)
            if is_required:
                if field_key not in doc.metadata_values or doc.metadata_values[field_key] is None or doc.metadata_values[field_key] == "":
                    missing_fields.append(field_key)

        if missing_fields:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Cannot move document to EN_REVISION. Missing required metadata fields: {', '.join(missing_fields)}"
            )

    doc.status = DocumentStatus.EN_REVISION.value
    db.commit()
    db.refresh(doc)
    return doc


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(
    document_id: str,
    db: Session = Depends(get_db)
):
    doc = db.query(Document).filter(Document.document_id == document_id).first()
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Document with ID '{document_id}' not found."
        )

    if doc.status != DocumentStatus.BORRADOR.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot delete document in '{doc.status}' status. Only documents in 'BORRADOR' can be deleted."
        )

    db.delete(doc)
    db.commit()
    return None
