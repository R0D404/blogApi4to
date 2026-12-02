import enum
import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, String, Boolean, JSON, ForeignKey, Integer, DateTime
from sqlalchemy.orm import relationship
from .database import Base


class DocumentStatus(str, enum.Enum):
    BORRADOR = "BORRADOR"
    EN_REVISION = "EN_REVISION"
    PUBLICADO = "PUBLICADO"
    ARCHIVADO = "ARCHIVADO"


class Template(Base):
    __tablename__ = "templates"

    template_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()), index=True)
    name = Column(String(255), unique=True, nullable=False, index=True)
    target_type = Column(String(100), nullable=False)
    is_default = Column(Boolean, default=False, nullable=False)
    metadata_contract = Column(JSON, nullable=False, default=list)
    allow_published_edit = Column(Boolean, default=False, nullable=False)

    documents = relationship("Document", back_populates="template", cascade="all, delete-orphan")


class Document(Base):
    __tablename__ = "documents"

    document_id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()), index=True)
    slug = Column(String(255), unique=True, nullable=False, index=True)
    title = Column(String(255), nullable=False)
    status = Column(String(50), default=DocumentStatus.BORRADOR.value, nullable=False)
    template_id = Column(String(36), ForeignKey("templates.template_id"), nullable=False)
    canvas_blocks = Column(JSON, nullable=False, default=list)
    metadata_values = Column(JSON, nullable=False, default=dict)
    frozen_template = Column(JSON, nullable=True)
    published_at = Column(DateTime, nullable=True)

    template = relationship("Template", back_populates="documents")
    metrics = relationship("Metrics", back_populates="document", uselist=False, cascade="all, delete-orphan")


class Metrics(Base):
    __tablename__ = "metrics"

    id = Column(Integer, primary_key=True, autoincrement=True)
    document_id = Column(String(36), ForeignKey("documents.document_id"), unique=True, nullable=False)
    views_total = Column(Integer, default=0, nullable=False)

    document = relationship("Document", back_populates="metrics")


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, autoincrement=True)
    username = Column(String(100), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(50), default="admin", nullable=False)
