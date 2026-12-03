# Operations Runbook (Productization P8)

Operational procedures for deploying and running NeuroVision. All commands are
repository-native and require no vendor services.

## 1. Configure an environment

Copy the template and inject real secrets out-of-band (never commit them):

```bash
cp operations/environments/production.env.template ./prod.env   # then edit / inject secrets
# OR mount a secrets file and point NV_SECRETS_FILE at it
python -m operations.cli config --environment production         # validate (secrets redacted)
```

## 2. Build the images

```bash
docker build -f operations/deployment/docker/Dockerfile.frontend -t neurovision-frontend .
docker build -f operations/deployment/docker/Dockerfile.backend  -t neurovision-backend  .
```

(Where a `docker compose` provider exists: `docker compose -f
operations/deployment/compose/docker-compose.yml up --build`.)

## 3. Health & readiness probes

```bash
python -m operations.cli live                       # liveness (container HEALTHCHECK)
python -m operations.cli ready  --environment production
python -m operations.cli health --environment production
```

## 4. Backup (PostgreSQL + Durable EEG Blobs)

```bash
python -m operations.cli backup --dest /var/lib/neurovision/backups/$(date +%s) \
    --environment production
```

When `NV_DATABASE_URL` is configured, this writes a custom-format `pg_dump` (`neurovision.dump`, using ephemeral `PGPASSFILE` so passwords never appear in CLI arguments), copies `NV_EEG_STORAGE_DIR/blobs`, and records a SHA-256 `manifest.json`.

## 5. Restore & Verify Recovery (Isolated Target DB)

```bash
NV_ENV=testing NV_TEST_DATABASE_URL=... python -m operations.cli restore --dest /var/lib/neurovision/backups/<id>
```

Restore verifies every component and EEG blob SHA-256 against `manifest.json`, runs `pg_restore` into an isolated target database (refusing `neurovision_dev`), checks `alembic_version`, validates FK integrity, verifies `audit_events` hash chains, verifies `lineage_nodes` DAG reachability, and reconciles every `eeg_blobs` row against restored files on disk.

## 6. CI / release gate

```bash
python -m scripts.verify_productization_p8          # 15 operational criteria
python -m pytest -q                                 # full suite
```

The CI pipeline (`operations.ci.CiPipeline`) runs build/lint/test verification with a
quality gate; `ReleaseValidator` combines the gate + operations validation into a release
decision.

## 7. Operations report

```bash
python -m operations.cli report --environment production
```

Emits the Operations Readiness verdict over every operational dimension.
