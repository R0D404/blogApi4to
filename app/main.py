import os
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

load_dotenv()

from .database import Base, get_db  # noqa: E402
from .models import User  # noqa: E402
from .routers import (  # noqa: E402
    api1_templates,
    api2_documents,
    api3_publishing,
    auth,
    public_blog,
)
from .security import hash_password  # noqa: E402


def _parse_cors_origins() -> list[str]:
    raw_origins = os.getenv("CORS_ORIGINS", "*").strip()
    if not raw_origins or raw_origins == "*":
        return ["*"]
    return [origin.strip() for origin in raw_origins.split(",") if origin.strip()]


@asynccontextmanager
async def lifespan(app: FastAPI):
    db_provider = app.dependency_overrides.get(get_db, get_db)
    db_gen = db_provider()
    db = next(db_gen)
    try:
        Base.metadata.create_all(bind=db.get_bind())
        admin_username = os.getenv("ADMIN_USER", "r0d404").strip()
        admin_password = os.getenv("ADMIN_PASSWORD", "admin1234")
        if admin_username and admin_password:
            existing_admin = (
                db.query(User).filter(User.username == admin_username).first()
            )
            if not existing_admin:
                admin_user = User(
                    username=admin_username,
                    password_hash=hash_password(admin_password),
                    role="admin",
                )
                db.add(admin_user)
                db.commit()
    finally:
        db_gen.close()
    yield


app = FastAPI(
    title="CMS Headless - APIs Blog",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=_parse_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include Routers
app.include_router(auth.router)
app.include_router(public_blog.router)
app.include_router(api1_templates.router)
app.include_router(api2_documents.router)
app.include_router(api3_publishing.router)


@app.get("/")
def root():
    return {"message": "CMS Headless APIs running"}


@app.get("/health")
def health():
    return {"status": "ok"}
