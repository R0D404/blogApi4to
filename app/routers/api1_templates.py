from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Header, Query, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Template
from ..schemas import TemplateCreate, TemplateUpdate, TemplateResponse, PaginatedTemplateResponse
from ..security import get_current_admin

router = APIRouter(
    prefix="/api/v1/templates",
    tags=["Templates"],
    dependencies=[Depends(get_current_admin)],
)


@router.get("", response_model=PaginatedTemplateResponse)
@router.get("/", response_model=PaginatedTemplateResponse, include_in_schema=False)
def list_templates(
    page: int = Query(1, ge=1, description="Page number"),
    size: int = Query(10, ge=1, le=100, description="Items per page"),
    db: Session = Depends(get_db)
):
    total = db.query(Template).count()
    offset = (page - 1) * size
    templates = db.query(Template).offset(offset).limit(size).all()
    return PaginatedTemplateResponse(
        total=total,
        page=page,
        size=size,
        items=templates
    )


@router.post("", response_model=TemplateResponse, status_code=status.HTTP_201_CREATED)
@router.post("/", response_model=TemplateResponse, status_code=status.HTTP_201_CREATED, include_in_schema=False)
def create_template(
    payload: TemplateCreate,
    idempotency_key: str = Header(..., alias="Idempotency-Key"),
    db: Session = Depends(get_db)
):
    # Verify uniqueness of name
    existing_template = db.query(Template).filter(Template.name == payload.name).first()
    if existing_template:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Template with name '{payload.name}' already exists."
        )

    # If new template is marked as default, unset other defaults
    if payload.is_default:
        db.query(Template).filter(Template.is_default == True).update({"is_default": False})

    contract_data = [item.model_dump() for item in payload.metadata_contract]

    new_template = Template(
        name=payload.name,
        target_type=payload.target_type,
        is_default=payload.is_default,
        metadata_contract=contract_data,
        allow_published_edit=payload.allow_published_edit
    )

    db.add(new_template)
    db.commit()
    db.refresh(new_template)
    return new_template


@router.get("/{template_id}", response_model=TemplateResponse)
def get_template(
    template_id: str,
    db: Session = Depends(get_db)
):
    template = db.query(Template).filter(Template.template_id == template_id).first()
    if not template:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Template with ID '{template_id}' not found."
        )
    return template


@router.put("/{template_id}", response_model=TemplateResponse)
def update_template(
    template_id: str,
    payload: TemplateUpdate,
    db: Session = Depends(get_db)
):
    template = db.query(Template).filter(Template.template_id == template_id).first()
    if not template:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Template with ID '{template_id}' not found."
        )

    # Inmutable target_type check: If payload specifies target_type and it differs, conflict
    if payload.target_type is not None and payload.target_type != template.target_type:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Field 'target_type' is immutable and cannot be changed."
        )

    # Name uniqueness check if updating name
    if payload.name is not None and payload.name != template.name:
        existing_with_name = db.query(Template).filter(Template.name == payload.name).first()
        if existing_with_name:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Template with name '{payload.name}' already exists."
            )
        template.name = payload.name

    # If setting is_default=True, unset other defaults
    if payload.is_default is True and not template.is_default:
        db.query(Template).filter(Template.is_default == True).update({"is_default": False})
        template.is_default = True
    elif payload.is_default is False and template.is_default:
        template.is_default = False

    if payload.metadata_contract is not None:
        template.metadata_contract = [item.model_dump() for item in payload.metadata_contract]

    if payload.allow_published_edit is not None:
        template.allow_published_edit = payload.allow_published_edit

    db.commit()
    db.refresh(template)
    return template


@router.delete("/{template_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_template(
    template_id: str,
    db: Session = Depends(get_db)
):
    template = db.query(Template).filter(Template.template_id == template_id).first()
    if not template:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Template with ID '{template_id}' not found."
        )

    total_templates = db.query(Template).count()
    if total_templates <= 1:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete the last existing template."
        )

    if template.is_default:
        # Check if there is another template to reassign or if none exists
        other_template = db.query(Template).filter(Template.template_id != template_id).first()
        if not other_template:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot delete default template without another template available to reassign."
            )
        # Note: If there are others, we must ensure there's another default or reassign
        other_default = db.query(Template).filter(
            Template.template_id != template_id,
            Template.is_default == True
        ).first()
        if not other_default:
            # Check instruction: "Lanza 409 Conflict si es el último template existente o si is_default=True y no hay otro al cual reasignar."
            # Since is_default is True and there wasn't another default already, we can reassign or reject if no candidate.
            # But the requirement: "si is_default=True y no hay otro al cual reasignar."
            # If other_template exists, reassign default to it:
            other_template.is_default = True

    db.delete(template)
    db.commit()
    return None
