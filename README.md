# R0D404 — CMS Headless & Blog Jamstack

Plataforma editorial compuesta por un backend **FastAPI + SQLite + JWT**, un panel de administración en **React + Vite** (`admin-panel/`) y un blog público estático en **Astro + TypeScript** (`blog-astro/`) con despliegue automático a **GitHub Pages** mediante **GitHub Actions**.

---

## Arquitectura general

```text
+--------------------+      JWT / CRUD / Publish      +-------------------------------+
|  Admin Panel       | -----------------------------> |  Backend FastAPI (AWS EC2)    |
|  React + Vite      |                                |  SQLite + APIs 1, 2, 3 +      |
|  (Vercel :5173)    | <----------------------------- |  Public Blog API + Metrics    |
+--------------------+                                +---------------+---------------+
                                                                      |
                                       repository_dispatch            | SSG Build (GET /api/v1/public/posts)
                                       event_type: publish_post       v
+--------------------+      POST /metrics/{id}/view   +-------------------------------+
|  Lectores (Web)    | -----------------------------> |  GitHub Actions + Pages       |
|                    | <----------------------------- |  Blog Astro Estático (R0D404) |
+--------------------+        HTML/CSS/JS estático    +-------------------------------+
```

### Componentes principales

1. **Backend (`app/`)**:
   - **Auth (`/api/v1/auth/*`)**: Autenticación JWT para administradores.
   - **API 1 — Plantillas (`/api/v1/templates`)**: Contratos de metadatos (`metadata_contract`).
   - **API 2 — Documentos (`/api/v1/documents`)**: Ciclo editorial (`BORRADOR` -> `EN_REVISION` -> `PUBLICADO` -> `ARCHIVADO`) y bloques `canvas_blocks` (`HEADING`, `PARAGRAPH`, `MARKDOWN`, `CODE`, `IMAGE`).
   - **API 3 — Publicación & Métricas (`/api/v1/publish/{id}`, `/api/v1/archive/{id}`, `/api/v1/metrics/{id}/view`)**: Publica/archiva documentos, registra vistas y dispara `repository_dispatch` (`event_type: "publish_post"`) hacia GitHub.
   - **API Pública (`/api/v1/public/posts`, `/api/v1/public/posts/{slug}`)**: Endpoints de solo lectura consumidos por Astro en tiempo de compilación (SSG).
2. **Panel Administrativo (`admin-panel/`)**: SPA en React + TypeScript para gestionar plantillas, documentos, bloques y publicación.
3. **Blog Público (`blog-astro/`)**: Sitio estático minimalista (Astro + TypeScript) con búsqueda instantánea en cliente, renderizado seguro de bloques, botón de copiado y contador silencioso de vistas.
4. **CI/CD (`.github/workflows/deploy-blog.yml`)**: Compila `blog-astro/` y publica en GitHub Pages ante `push` en `main`, ejecución manual (`workflow_dispatch`) o webhooks `repository_dispatch` (`publish_post`).

---

## Ejecución en local (3 servicios)

### 1. Backend FastAPI (`:8000`)

```bash
# En la raíz del proyecto
cp .env.example .env   # Ajusta SECRET_KEY, ADMIN_USER, ADMIN_PASSWORD si aplica
venv/bin/uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### 2. Panel Administrativo React (`:5173`)

```bash
cd admin-panel
cp .env.example .env   # VITE_API_URL=http://127.0.0.1:8000
npm install
npm run dev
```

### 3. Blog Público Astro (`:4321`)

```bash
cd blog-astro
cp .env.example .env   # PUBLIC_API_URL=http://127.0.0.1:8000
npm install
npm run dev
```

---

## Despliegue en producción

### 1. Backend en AWS EC2 (`uvicorn` + proxy inverso HTTPS)

1. Configura `.env` en el servidor con credenciales seguras y orígenes permitidos:
   - `SECRET_KEY`: clave secreta aleatoria larga.
   - `CORS_ORIGINS`: URLs de producción del Admin Panel y del Blog (ej. `https://admin.tudominio.com,https://r0d404.github.io`).
   - `GITHUB_TOKEN`: Personal Access Token (fine-grained o classic) con permiso `repo` / `contents: write` para disparar `dispatches`.
   - `GITHUB_REPO`: `<usuario>/<repositorio>` (ej. `r0d404/ApisBlog`).
2. Ejecuta Uvicorn detrás de **Nginx** o **Caddy** con certificado TLS (HTTPS) apuntando al puerto interno `8000`:
   ```bash
   venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 2
   ```

### 2. Panel Administrativo en Vercel (`admin-panel/`)

1. Importa el repositorio en Vercel estableciendo `Root Directory` en `admin-panel` (el archivo `admin-panel/vercel.json` ya incluye el rewrite SPA).
2. Define la variable de entorno:
   - `VITE_API_URL`: URL HTTPS pública de tu backend en EC2 (ej. `https://api.tudominio.com`).

### 3. Blog en GitHub Pages (`blog-astro/`)

1. En **Settings -> Pages** del repositorio, selecciona **Source: GitHub Actions**.
2. En **Settings -> Secrets and variables -> Actions**, configura:
   - `PUBLIC_API_URL` (Variable o Secret): URL HTTPS pública del backend en EC2 (ej. `https://api.tudominio.com`).
   - `PUBLIC_SITE_URL` *(opcional, en Variables)*: dominio base de Pages (por defecto `https://r0d404.github.io` o el origin de Pages).
   - `PUBLIC_BASE_PATH` *(opcional, en Variables)*: `/` para dominio raíz o `/nombre-repo` si se sirve en subruta.
3. En el backend (EC2), asegúrate de tener configurados `GITHUB_TOKEN` y `GITHUB_REPO` para que cada publicación o archivado en API 3 dispare automáticamente `.github/workflows/deploy-blog.yml`.

---

## Verificación rápida

```bash
# Tests del backend
venv/bin/pytest -q

# Build estático del blog Astro
cd blog-astro && npm run build
```
