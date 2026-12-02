import enum
from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field


class DocumentStatusEnum(str, enum.Enum):
    BORRADOR = "BORRADOR"
    EN_REVISION = "EN_REVISION"
    PUBLICADO = "PUBLICADO"
    ARCHIVADO = "ARCHIVADO"


class MetadataContractItem(BaseModel):
    field_key: str = Field(..., min_length=1, description="Unique key for the metadata field")
    expected_type: str = Field(..., min_length=1, description="Expected type like string, integer, boolean, etc.")
    is_required: bool = Field(..., description="Whether this metadata field is required")

    model_config = ConfigDict(extra="forbid")


class TemplateBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    target_type: str = Field(..., min_length=1, max_length=100)
    is_default: bool = False
    metadata_contract: List[MetadataContractItem] = Field(default_factory=list)
    allow_published_edit: bool = False


class TemplateCreate(TemplateBase):
    pass


class TemplateUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    target_type: Optional[str] = Field(default=None, min_length=1, max_length=100)
    is_default: Optional[bool] = None
    metadata_contract: Optional[List[MetadataContractItem]] = None
    allow_published_edit: Optional[bool] = None

    model_config = ConfigDict(extra="forbid")


class TemplateResponse(BaseModel):
    template_id: str
    name: str
    target_type: str
    is_default: bool
    metadata_contract: List[MetadataContractItem]
    allow_published_edit: bool

    model_config = ConfigDict(from_attributes=True)


class PaginatedTemplateResponse(BaseModel):
    total: int
    page: int
    size: int
    items: List[TemplateResponse]


# ----------------- Document Schemas -----------------

class CanvasBlock(BaseModel):
    type: str = Field(
        ...,
        min_length=1,
        description="Type of block: PARAGRAPH, HEADING, CODE, MARKDOWN, IMAGE (also accepts lowercase)",
    )
    content: Any = Field(..., description="Content of the canvas block (text, json or object)")
    order: int = Field(..., ge=0, description="Display order sequence index")


class DocumentBase(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    slug: str = Field(..., pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    template_id: str = Field(..., min_length=1, max_length=36)
    canvas_blocks: List[CanvasBlock] = Field(default_factory=list)
    metadata_values: Dict[str, Any] = Field(default_factory=dict)


class DocumentCreate(DocumentBase):
    pass


class DocumentUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    slug: Optional[str] = Field(default=None, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    canvas_blocks: Optional[List[CanvasBlock]] = None
    metadata_values: Optional[Dict[str, Any]] = None

    model_config = ConfigDict(extra="forbid")


class DocumentResponse(BaseModel):
    document_id: str
    slug: str
    title: str
    status: DocumentStatusEnum
    template_id: str
    canvas_blocks: List[CanvasBlock]
    metadata_values: Dict[str, Any]
    frozen_template: Optional[Any] = None
    published_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class PaginatedDocumentResponse(BaseModel):
    total: int
    page: int
    size: int
    items: List[DocumentResponse]


# ----------------- Metrics & Publishing Schemas -----------------

class GA4Metrics(BaseModel):
    users: Optional[int] = 0
    sessions: Optional[int] = 0


class GSCMetrics(BaseModel):
    clicks: Optional[int] = 0
    impressions: Optional[int] = 0
    ctr: Optional[float] = 0.0


class DocumentMetricsResponse(BaseModel):
    document_id: str
    views_total: int
    ga4: Optional[GA4Metrics] = Field(default_factory=GA4Metrics)
    gsc: Optional[GSCMetrics] = Field(default_factory=GSCMetrics)

    model_config = ConfigDict(from_attributes=True)


class PublishResponse(BaseModel):
    message: str
    document_id: str
    status: DocumentStatusEnum
    published_at: datetime
    frozen_template: Any
    webhook_status: str

    model_config = ConfigDict(from_attributes=True)


class ArchiveResponse(BaseModel):
    message: str
    document_id: str
    status: DocumentStatusEnum
    webhook_status: str

    model_config = ConfigDict(from_attributes=True)


# ----------------- Auth Schemas -----------------

class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1)
    password: str = Field(..., min_length=1)


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    username: str
    role: str


class UserMeResponse(BaseModel):
    id: int
    username: str
    role: str

    model_config = ConfigDict(from_attributes=True)


# ----------------- Public Blog Schemas -----------------

class PublicPostSummary(BaseModel):
    document_id: str
    slug: str
    title: str
    template_id: str
    metadata_values: Dict[str, Any]
    published_at: Optional[datetime] = None
    views_total: int = 0

    model_config = ConfigDict(from_attributes=True)


class PublicPostDetail(BaseModel):
    document_id: str
    slug: str
    title: str
    canvas_blocks: List[CanvasBlock]
    metadata_values: Dict[str, Any]
    frozen_template: Optional[Any] = None
    published_at: Optional[datetime] = None
    views_total: int = 0

    model_config = ConfigDict(from_attributes=True)
