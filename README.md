# NeuroVision AI — Clinical EEG Analysis & Decision-Support Platform

NeuroVision is an AI-powered EEG analysis and clinician decision-support platform featuring a Track-3 FastAPI backend (`backend/`), ML/EEG processing pipelines (`preprocessing/`, `datasets/`, `ml/`, `evaluation/`), PostgreSQL + SQLAlchemy 2.x + Alembic persistence, and a React 19 + TypeScript + Vite + Express frontend (`frontend/web/`).

---

## 1. Architecture & Repository Structure

```text
neurovision_ai/
├── backend/                        # FastAPI platform, clinical domain, auth/SSO, persistence
│   ├── application_backend/        # Core auth (PBKDF2, opaque tokens, OIDC/SAML SSO), users, API
│   ├── application_platform/       # Production FastAPI app, routers (/v1, /api/v1), BFF cookies, CSRF
│   ├── clinical_cases/             # Patient & clinical case lifecycle
│   ├── clinical_review/            # Review assignment, sessions & append-only sign-off
│   ├── clinical_findings/          # Structured observations, evidence & interpretations
│   └── persistence_platform/       # PostgreSQL ORM models, Alembic migrations, repositories, blob store
├── frontend/
│   ├── application_frontend/       # Python frontend modules (preserved separately)
│   ├── autonomous_operations_workstation/
│   ├── clinical_workstation/
│   ├── offline_research_app/
│   ├── operational_workstation/
│   ├── design_system.py
│   └── web/                        # React 19 + TypeScript + Vite + Express frontend
├── preprocessing/                  # EEG signal preprocessing
├── datasets/                       # Dataset loaders & cohort splits
├── ml/                             # Models, provenance, lineage
├── evaluation/                     # Calibration, conformal & clinical evaluation
├── tests/                          # Pytest unit, integration, boundary & security suites
├── scripts/                        # Launchers (serve_neurovision.py) & migration utilities
├── operations/                     # Environment templates, backup/restore, runbook
├── deployment/                     # Optional local Keycloak dev IdP (docker-compose)
├── docs/                           # Phase 4 SSO & deployment documentation
├── alembic.ini                     # Alembic migration configuration
├── .env.example                    # Safe local environment template (copy to .env)
└── pyproject.toml                  # Python dependencies & pytest configuration
```

---

## 2. Python Backend Setup

Requires **Python >= 3.10** (developed/tested on Python 3.11.9).

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
```

---

## 3. React Frontend Setup (`frontend/web/`)

Requires **Node.js 20+** and **npm**.

```powershell
cd frontend/web
npm install
```

- `npm run dev` — starts the Express + Vite development proxy server (`tsx server.ts`) on port `3000`.
- `npm run lint` — runs TypeScript type checking (`tsc --noEmit`).
- `npm run build` — builds production static assets into `frontend/web/dist/`.
- `npm run start` — runs the Express server via `tsx server.ts`.

---

## 4. Environment Variable Setup

Copy `.env.example` to `.env` (gitignored) and fill in your local PostgreSQL passwords:

```powershell
copy .env.example .env
```

Additional environment templates are in `operations/environments/`:
- `development.env.template`
- `testing.env.template`
- `production.env.template`

Never commit real `.env` files, database passwords, OAuth client secrets, or private keys.

---

## 5. PostgreSQL Setup & Alembic Migrations

NeuroVision uses **PostgreSQL 17** with separate development and test databases:
- Development database: `neurovision_dev` (role: `neurovision_app`)
- Test database: `neurovision_test` (role: `neurovision_test_app`)

Run migrations against your target database:

```powershell
# Example for local development database
$env:NV_ENV = "development"
$env:NV_DATABASE_URL = "postgresql+psycopg://neurovision_app:<PASSWORD>@localhost:5432/neurovision_dev"
.\.venv\Scripts\alembic.exe upgrade head
```

Migrations live in `backend/persistence_platform/db/migrations/versions/`:
- `0001_initial_schema.py` — core identity, clinical, EEG storage, analysis, review, and append-only audit triggers.
- `0002_sso_and_security.py` — `identity_providers`, `external_identities`, `sso_auth_states`, `saml_assertion_replays`, `rate_limit_entries`, and `auth_sessions` security columns.

---

## 6. Running Tests

### Backend Tests
```powershell
# Focused Phase 3 + Phase 4 + architecture boundary suite
.\.venv\Scripts\python.exe -m pytest tests/test_phase3_db_config.py tests/test_phase3_models_and_migrations.py tests/test_phase3_blob_storage.py tests/test_phase3_repositories_and_integration.py tests/test_phase3_migration_and_backup.py tests/test_phase4_sso_oidc_saml.py tests/test_phase4_authorization_and_security.py tests/test_boundaries.py -v

# Full backend suite
.\.venv\Scripts\python.exe -m pytest -q
```

To run the live PostgreSQL Alembic upgrade/downgrade test against `neurovision_test` (never `neurovision_dev`):
```powershell
$env:NV_ENV = "testing"
$env:NV_TEST_DATABASE_URL = "postgresql+psycopg://neurovision_test_app:<PASSWORD>@localhost:5432/neurovision_test"
.\.venv\Scripts\python.exe -m pytest tests/test_phase3_models_and_migrations.py -k test_live_postgres_alembic_upgrade_downgrade -v
```

### Frontend Checks
```powershell
cd frontend/web
npm run lint
npm run build
```

---

## 7. Starting the Application

**Backend API (Track-3 FastAPI):**
```powershell
.\.venv\Scripts\python.exe scripts/serve_neurovision.py
# Or directly via uvicorn:
.\.venv\Scripts\uvicorn.exe backend.application_platform.server.app:app --host 127.0.0.1 --port 8000
```

**Frontend Dev Server (`frontend/web/`):**
```powershell
cd frontend/web
npm run dev
```

In development, `frontend/web/server.ts` proxies `/api/auth/*`, `/api/v1/*`, and `/v1/*` to `VITE_BACKEND_URL` (default `http://127.0.0.1:8000`).

---

## 8. ML Models & EEG Dataset Expectations

- Small synthetic EEG test fixtures are tracked under `tests/fixtures/eeg/` (`*.edf`, `*.bdf`, `*.fif`, `*.set`).
- Real clinical EEG recordings and CHB-MIT datasets (`chb_test/`, `data/`, `datasets/`, `workspace/raw/`, `*.edf`) are excluded via `.gitignore` and must never be committed to Git.
- On startup, `NV_PROVISION_MODEL=1` (default) prepares a baseline model from available fixtures/pipeline; raw uploaded EDF/EDF+ binaries are stored in durable filesystem storage (`NV_EEG_STORAGE_DIR`), while metadata and SHA-256 checksums are persisted in PostgreSQL.

---

## 9. Current Implementation Status & Known Limitations

- **Completed & Verified (Offline/SQLite + Unit/Integration):**
  - Phase 3 PostgreSQL schema, Alembic migrations (`0001`, `0002`), durable EEG blob storage, repositories, cold-start persistence, and clinical case/review/sign-off/finding persistence.
  - Phase 4 backend authentication (`AuthService`), BFF `HttpOnly` session cookies (`nv_auth_session`), CSRF protection (`nv_csrf` / `X-CSRF-Token`), strict CORS, PostgreSQL-backed rate limiting, OIDC (PKCE S256 + JWKS + key rotation via `joserfc`), SAML 2.0 (SP-initiated XML signature verification via `signxml` + hardened `lxml` + replay protection), RBAC, and study-level `StudyAssignment` authorization.
- **Known Limitations / Unfinished Integrations:**
  - **React UI mock data:** Several React views under `frontend/web/src/components/` (`UsersRolesPage`, `AuditLogPage`, `SystemHealthPage`, `PatientHub`, `StudiesHub`) still use mock datasets from `frontend/web/src/data/` and are not yet wired to backend clinical/admin CRUD endpoints.
  - **Live Hospital IdP:** OIDC and SAML adapters are verified against signed test fixtures; end-to-end testing against a live hospital IdP (e.g., Microsoft Entra ID, Okta, or local Keycloak via `deployment/keycloak/docker-compose.keycloak.yml`) has not yet been executed.
  - **Clinical validation:** This software has not undergone clinical validation or regulatory clearance.

---

## 10. Notes for the Next Developer

1. **Preserve import boundaries:** `tests/test_boundaries.py` enforces strict AST import-DAG rules (`backend/` must never import `frontend/`, `tests/`, or `scripts/`).
2. **Never commit secrets or real patient EDFs:** Always use `.env` (gitignored) and `NV_SECRETS_FILE`.
3. **Production deployment:** See `docs/PHASE4_SSO_DEPLOYMENT_RUNBOOK.md` and `operations/docs/RUNBOOK.md` for required production environment variables (`NV_SESSION_SECRET`, `NV_CORS_ORIGINS`, `NV_COOKIE_SECURE`, `NV_REQUIRE_DATABASE`).
