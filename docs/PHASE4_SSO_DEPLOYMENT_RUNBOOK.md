# NeuroVision Phase 4: Hospital SSO, Authorization & Security Deployment Guide

## 1. Environment Variables

### Required in Production (`NV_ENV=production`)
- `NV_SESSION_SECRET`: Cryptographically random secret (>= 32 chars). Startup fails closed if missing or set to a known dev default.
- `NV_CORS_ORIGINS`: Comma-separated trusted frontend origins (e.g. `https://neurovision.hospital.org`). Wildcard `*` is forbidden in production.
- `NV_COOKIE_SECURE`: `1` (default `true` in production; requires HTTPS).
- `NV_DATABASE_URL`: PostgreSQL 17 connection URL (`postgresql+psycopg://neurovision_app:<pw>@localhost:5432/neurovision_prod`).
- `NV_REQUIRE_DATABASE`: `1`.

### Production Auth Policies (Fail-Closed Defaults)
- `NV_ENABLE_LOCAL_REGISTER`: `0` (public self-registration disabled in production).
- `NV_ENABLE_LOCAL_LOGIN`: `0` (local password login disabled in production; Hospital SSO is used).
- `NV_ENABLE_BREAK_GLASS_LOGIN`: `0` (set `1` only for tightly restricted break-glass admin accounts with `metadata_json={"break_glass": true}`).
- `NV_SESSION_TTL_SECONDS`: `28800` (8 hours).

### Development (`NV_ENV=development`)
- `NV_CORS_ORIGINS`: defaults to `http://localhost:5173,http://127.0.0.1:5173`.
- `NV_COOKIE_SECURE`: defaults to `0` for `http://localhost`.
- `NV_ENABLE_LOCAL_LOGIN` / `NV_ENABLE_LOCAL_REGISTER`: default to `1` in `development`.

## 2. Hospital Identity Provider Configuration (`identity_providers`)

Configure each hospital tenant in PostgreSQL (`organizations` + `identity_providers`):
- **OIDC**:
  - `protocol = 'oidc'`, `issuer = 'https://login.microsoftonline.com/<tenant>/v2.0'` (or Okta/Keycloak realm URL)
  - `config_json`: `{"client_id": "...", "discovery_url": "...", "scopes": "openid profile email", "groups_claim": "groups", "allowed_redirect_targets": ["/dashboard"]}`
  - `secret_ref`: environment variable name holding the OIDC client secret (e.g. `NV_OIDC_SECRET_HOSP_A`). Never store raw secrets in `config_json`.
- **SAML 2.0**:
  - `protocol = 'saml'`, `issuer = '<IdP EntityID>'`
  - `config_json`: `{"sp_entity_id": "https://neurovision.hospital.org/v1/auth/sso/saml/metadata", "idp_sso_url": "...", "idp_certs_pem": ["-----BEGIN CERTIFICATE-----..."], "groups_attribute": "groups"}`
  - SP Metadata endpoint: `GET /v1/auth/sso/saml/metadata`
  - ACS URL: `POST /v1/auth/sso/saml/acs` (SP-initiated only; unsolicited IdP-initiated assertions are rejected).
- **JIT Provisioning & Group Mapping**:
  - `allow_jit_provisioning`: `false` by default (never links by email alone; resolves by `(organization_id, issuer, external_subject)`).
  - `group_role_map_json`: explicit map from IdP group names to NeuroVision roles (`admin`, `clinician`, `researcher`, `viewer`).

## 3. Optional Local Keycloak Development IdP

Start Keycloak (supports both OIDC and SAML 2.0) with:
```powershell
docker compose -f deployment/keycloak/docker-compose.keycloak.yml up -d
```
Access Keycloak at `http://localhost:8081` (dev only; never use dev Keycloak credentials in production).
