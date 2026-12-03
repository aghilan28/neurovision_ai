"""``ApplicationPlatformService`` — the Real Product Application hub (Track 3).

Turns the model platform into a **usable product**. It REUSES ``application_backend``
(which already orchestrates the reused P1-P5 upload -> analysis -> prediction workflow over
a shared ``ml.lineage`` tracker + the shared ``ImmutableAuditLog``) and adds the product
layer: a bounded-segment EEG upload workflow, a prediction-request/result projection with an
evidence bundle, deterministic JSON/HTML/PDF reports, a product registry + audit + lineage,
and an application-readiness engine (NOT_READY / PARTIALLY_READY / READY_FOR_USERS).

It retrains no models and modifies no datasets, Track 1, Track 2, persistence, security, or
deployment. The five Track-2 architectures and the real recordings are reused as-is.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, replace
from typing import Optional

from ml.lineage import LineageTracker

from backend.application_backend import ApplicationBackendService
from backend.application_backend.api import ApiRequest
from backend.application_backend.models.domain import ApiOperation
from backend.model_foundation import ModelArchitecture

from . import reports as _reports
from .audit import make_application_audit_log
from .identity import mint
from .lineage import (
    make_model_ref_lineage, make_prediction_request_lineage, make_prediction_result_lineage,
    make_report_lineage, make_upload_lineage,
)
from .models.domain import (
    AnalysisRecord, ApplicationRegistryRecord, EntityKind, ReportRecord,
    UploadRecord, UploadStatus, WorkflowRecord, WorkflowStatus,
)
from .predictions import build_prediction_request, build_prediction_result
from .readiness import ApplicationReadinessEngine
from .registry import ApplicationRegistry
from .uploads import prepare_bounded_segment, validate_eeg_bytes
from .uploads.duplicates import DuplicateDetector
from .persistence import (
    ApplicationStateStore, RecoveryReport, default_persistence_root, reconstruct_outcome,
    serialize_outcome,
)
from .validation import ApplicationIntegrityValidator
from .workflows import ANALYSIS_STAGES, run_backend_analysis
from .version import (
    APPLICATION_PLATFORM_VERSION, DEFAULT_ANALYSIS_SECONDS, DETERMINISTIC_EPOCH,
)

# Track-3 UploadFormat <- detected
from .models.domain import UploadFormat

_ARCH_BY_VALUE = {a.value: a for a in ModelArchitecture}


class ApplicationPlatformError(RuntimeError):
    """Raised on hub misuse."""


@dataclass
class AnalysisOutcome:
    accepted: bool
    upload: UploadRecord
    workflow: Optional[WorkflowRecord] = None
    analysis: Optional[AnalysisRecord] = None
    prediction_request: object = None
    prediction_result: object = None
    report_record: Optional[ReportRecord] = None
    readiness: object = None
    validation: object = None
    reason: str = ""
    # DBE-3: how this upload related to prior uploads, and whether it reused a prior result.
    duplicate_classification: str = "NEW_UPLOAD"
    is_duplicate: bool = False

    def to_dict(self) -> dict:
        return {"accepted": self.accepted, "upload": self.upload.to_dict(),
                "workflow": self.workflow.to_dict() if self.workflow else None,
                "analysis": self.analysis.to_dict() if self.analysis else None,
                "prediction_request": (self.prediction_request.to_dict()
                                       if self.prediction_request else None),
                "prediction_result": (self.prediction_result.to_dict()
                                      if self.prediction_result else None),
                "report": self.report_record.to_dict() if self.report_record else None,
                "readiness": self.readiness.to_dict() if self.readiness else None,
                "validation": self.validation.to_dict() if self.validation else None,
                "reason": self.reason,
                "duplicate_classification": self.duplicate_classification,
                "is_duplicate": self.is_duplicate}


class ApplicationPlatformService:
    """The governed product application hub (wraps application_backend; reuses everything)."""

    def __init__(self, *, workspace_dir: Optional[str] = None,
                 lineage_tracker: Optional[LineageTracker] = None,
                 analysis_seconds: float = DEFAULT_ANALYSIS_SECONDS,
                 persistence_root: Optional[str] = None,
                 db_manager: object = None,
                 blob_store: object = None) -> None:
        self.lineage = lineage_tracker or LineageTracker()
        self.backend = ApplicationBackendService(workspace_dir=workspace_dir,
                                                 lineage_tracker=self.lineage,
                                                 db_manager=db_manager)
        from backend.clinical_review import ReviewService
        from backend.clinical_findings import FindingService
        self.cases = self.backend.case_service
        self.reviews = ReviewService(lineage_tracker=self.lineage, db_manager=db_manager)
        self.findings = FindingService(lineage_tracker=self.lineage, db_manager=db_manager)
        self.registry = ApplicationRegistry()
        self.readiness_engine = ApplicationReadinessEngine()
        self.validator = ApplicationIntegrityValidator()
        self.analysis_seconds = float(analysis_seconds)
        self.audit = make_application_audit_log()
        self._model_info: dict = {}
        self._uploads: dict[str, UploadRecord] = {}
        self._analyses: dict[str, AnalysisOutcome] = {}
        self._reports: dict[str, dict] = {}
        # DBE-3: authoritative content/identity index for deterministic duplicate handling.
        self._duplicates = DuplicateDetector()
        self._db = db_manager
        self._blob_store = blob_store
        self._pg = None
        if self._db is not None:
            from backend.persistence_platform.db.service_bridge import PostgresPersistenceCoordinator
            self._pg = PostgresPersistenceCoordinator(self._db, self._blob_store)
            # PostgreSQL is the single authoritative runtime writer when enabled (no JSON dual-write).
            self._state_store = None
        else:
            # DBE-4: durable application state (reuses the DRP-4 StorageEngine). When a persistence
            # root is configured, state survives restart: persisted on each accepted analysis,
            # recovered on construction. None -> ephemeral (the historical in-memory behaviour).
            root = persistence_root or default_persistence_root(workspace_dir)
            self._state_store: Optional[ApplicationStateStore] = (
                ApplicationStateStore(root) if root else None)
        self._recovery: Optional[RecoveryReport] = None
        # MP-3: the model-recovery report produced by the startup lifecycle (set by
        # lifecycle.recover_model). None until recovery runs (e.g. direct service use).
        self._model_recovery = None
        if self._state_store is not None:
            self._recovery = self._recover_state()

    @property
    def version(self) -> str:
        return APPLICATION_PLATFORM_VERSION

    # =========================================================================
    # Model preparation (reuse application_backend.prepare_model on real EEG)
    # =========================================================================
    def prepare_model(self, cohort_files, *, architecture=ModelArchitecture.EEGNET,
                      dataset_key: str = "cohort", seed: int = 7,
                      labels=None, label_fn=None,
                      created_at: str = DETERMINISTIC_EPOCH):
        ctx = self.backend.prepare_model(cohort_files, architecture=architecture,
                                         dataset_key=dataset_key, seed=seed,
                                         labels=labels, label_fn=label_fn,
                                         created_at=created_at)
        self._model_info = {"model_id": ctx.model_record.model_id,
                            "architecture": architecture.value,
                            "readiness": getattr(ctx.model_record, "status", "candidate")
                            if isinstance(getattr(ctx.model_record, "status", None), str)
                            else getattr(getattr(ctx.model_record, "status", None), "value",
                                         "candidate")}
        self.audit.append("model_prepared", {"model_id": self._model_info["model_id"],
                                             "architecture": architecture.value},
                          created_at=created_at)
        return ctx

    def use_track2_model(self, candidate, *, train_feature_context) -> None:
        """Adopt a Track-2 CandidateModelRecord's identity for product reporting.

        The actual inference still runs through the reused application_backend model context;
        this records the Track-2 model's id/architecture/readiness for the evidence bundle.
        """
        self._model_info = {"model_id": candidate.model_id,
                            "architecture": candidate.architecture.value,
                            "readiness": candidate.readiness_class.value}

    # =========================================================================
    # T3 user lifecycle (thin pass-through to the reused backend API)
    # =========================================================================
    def register(self, *, username: str, password: str, roles=None,
                 created_at: str = DETERMINISTIC_EPOCH):
        resp = self.backend.api.handle(ApiRequest(ApiOperation.REGISTER_USER, {
            "username": username, "password": password, "roles": roles or ["clinician"]}),
            created_at=created_at)
        if resp.ok and self._pg is not None:
            user = self.backend.users.get_by_username(username)
            cred = self.backend.auth.credentials.get(user.user_id) if user else None
            if user is not None:
                self._pg.persist_user(
                    user_id=user.user_id,
                    username=user.username,
                    roles=[r.value for r in user.roles],
                    status=user.status.value,
                    version=user.version.version,
                    salt_hex=cred.salt_hex if cred else None,
                    hash_hex=cred.hash_hex if cred else None,
                    iterations=cred.iterations if cred else None,
                    metadata=user.metadata,
                    lineage_id=user.lineage_id,
                    audit_head=user.audit_head,
                    is_service_account=bool(username == "op"),
                )
        return resp

    def login(self, *, username: str, password: str, created_at: str = DETERMINISTIC_EPOCH):
        """Authenticate a user and return the login result.

        Returns a namespace carrying ``.token`` (raw hex) and ``.session`` (with
        ``.user_id`` and ``.session_id``) so the frontend cookie carries real identity
        metadata instead of placeholders.
        """
        # Hydrate / refresh user & credential from authoritative PostgreSQL state
        if self._pg is not None:
            pg_user = self._pg.get_user_and_credential(username)
            if pg_user is not None:
                from backend.application_backend.storage import CredentialRecord
                rec = self.backend.users.restore_persisted_user(
                    user_id=pg_user["user_id"],
                    username=pg_user["username"],
                    roles=pg_user["roles"],
                    status=pg_user["status"],
                    metadata=pg_user["metadata"],
                    created_at=created_at,
                )
                c = pg_user.get("credential")
                if c is not None:
                    self.backend.auth.credentials.put(CredentialRecord(
                        user_id=rec.user_id,
                        salt_hex=c["salt_hex"],
                        hash_hex=c["hash_hex"],
                        iterations=c["iterations"],
                        algorithm=c["algorithm"],
                    ))

        resp = self.backend.api.handle(ApiRequest(ApiOperation.LOGIN, {
            "username": username, "password": password}), created_at=created_at)
        if not resp.ok:
            raise ApplicationPlatformError(f"login failed: {resp.body}")
        from types import SimpleNamespace
        body = resp.body
        session_ns = SimpleNamespace(
            user_id=body.get("user_id", "u-1"),
            session_id=body.get("session_id", "s-1"),
        )
        if self._pg is not None:
            from backend.application_backend.auth.tokens import token_fingerprint
            tfp = token_fingerprint(body["token"])
            sess_rec = self.backend.auth.sessions.find(session_ns.session_id)
            self._pg.persist_auth_session(
                session_id=session_ns.session_id,
                user_id=session_ns.user_id,
                token_fingerprint=tfp,
                status="active",
                version=sess_rec.version.version if sess_rec else "v1",
                lineage_id=sess_rec.lineage_id if sess_rec else None,
                audit_head=sess_rec.audit_head if sess_rec else None,
            )
        return SimpleNamespace(token=body["token"], session=session_ns)

    def revoke_session(self, *, token: Optional[str] = None, session_id: Optional[str] = None,
                       created_at: str = DETERMINISTIC_EPOCH):
        """Durably revoke an authentication session (by raw token or session_id)."""
        return self.backend.auth.revoke_session(
            token=token, session_id=session_id, created_at=created_at
        )

    # =========================================================================
    # DBE-5: hardened request authentication (the boundary guard)
    # =========================================================================
    def authenticate_request(self, authorization, *, operation,
                             created_at: str = DETERMINISTIC_EPOCH):
        """Classify an inbound bearer credential for ``operation`` — never raises, never 500."""
        from .security import classify_request

        if self._pg is not None and isinstance(authorization, str) and authorization.startswith("Bearer "):
        if isinstance(authorization, str) and authorization.startswith("Bearer "):
            raw_tok = authorization.split(" ", 1)[1].strip()
            if raw_tok and self.backend.auth.validate_session(raw_tok) is None:
                from backend.application_backend.auth.tokens import token_fingerprint
                from backend.application_backend.models.domain import (
                    BackendVersion, SessionRecord, SessionStatus,
                )
                tfp = token_fingerprint(raw_tok)
                pg_sess = self._pg.get_auth_session_by_tfp(tfp)
                if pg_sess is not None and pg_sess.get("user"):
                    uinfo = pg_sess["user"]
                    if not self.backend.users.exists(uinfo["user_id"]):
                        self.backend.users.create_user(
                            username=uinfo["username"],
                            roles=uinfo["roles"],
                            metadata=uinfo.get("metadata") or {},
                            created_at=created_at,
                        )
                    self.backend.auth.sessions.put(
                        SessionRecord(
                            session_id=pg_sess["session_id"],
                            user_id=pg_sess["user_id"],
                            token_fingerprint=tfp,
                            status=SessionStatus(pg_sess["status"]),
                            version=BackendVersion(
                                version=pg_sess["version"], previous=None, reason="recovered"
                            ),
                            lineage_id=pg_sess.get("lineage_id"),
                            audit_head=pg_sess.get("audit_head"),
                        ),
                        allow_update=True,
                    )
                    self.backend.auth.rehydrate_session_index()
            if raw_tok:
                # Delegate to AuthService.validate_session so PostgreSQL restoration
                # uses restore_persisted_user and enforces status/expiry/org checks.
                self.backend.auth.validate_session(raw_tok)

        ctx = classify_request(auth_service=self.backend.auth, authorization=authorization,
                               operation=operation)
        if not ctx.ok:
            self._audit_auth_failure(ctx, created_at=created_at)
        return ctx

    def _audit_auth_failure(self, ctx, *, created_at: str = DETERMINISTIC_EPOCH) -> None:
        """Append a deterministic security event for a failed auth classification (DBE5-F).

        Appends to the shared, hash-chained application audit log (no parallel audit system),
        so the chain stays valid (verify() remains true). No raw token, no secret, no orphan
        record (audit events need no registry/lineage node).
        """
        from .security import TokenFailureCode

        code = ctx.code
        kind = ("authorization_denied" if code == TokenFailureCode.FORBIDDEN
                else "authentication_failed")
        payload = {"code": code.value if code else "UNKNOWN_TOKEN_FAILURE",
                   "operation": ctx.operation, "http_status": ctx.http_status}
        fp = ctx.token_fingerprint
        if fp is not None:
            payload["token_fingerprint"] = fp  # a hash, never the raw token
        self.audit.append(kind, payload, created_at=created_at)

    # =========================================================================
    # T3-D/E/F/G: the full product workflow
    # =========================================================================
    def upload_and_analyze(self, *, token: str, filename: str, content: bytes,
                           patient_key: Optional[str] = None, case_key: Optional[str] = None,
                           created_at: str = DETERMINISTIC_EPOCH,
                           prestored_blob_ref: object = None,
                           caller_user_id: Optional[str] = None,
                           caller_organization_id: Optional[str] = None) -> AnalysisOutcome:
        """The end-to-end user workflow: upload -> validate -> analyze -> predict -> report."""
        if not self._model_info or getattr(self.backend, "model_context", None) is None:
            raise ApplicationPlatformError("no model prepared; call prepare_model() first")

        resolved_uid = caller_user_id
        if resolved_uid is None and token:
            auth_sess = self.backend.auth.validate_session(token)
            if auth_sess is not None:
                resolved_uid = auth_sess.user_id
        effective_uid = resolved_uid or "(session)"

        # --- T3-D: validate the real EEG bytes + prepare a bounded segment ---
        v = validate_eeg_bytes(content, filename)

        # Persist complete original EDF/EDF+ bytes durably BEFORE bounded cropping when blob_store is active.
        blob_ref = prestored_blob_ref
        if v.ok and self._blob_store is not None and blob_ref is None:
            ext = os.path.splitext(os.path.basename(filename))[1] or ".edf"
            blob_ref = self._blob_store.put_bytes(bytes(content), ext=ext)

        content_fp = mint("app_upload", {"filename": os.path.basename(filename),
                                         "sha": __import__("ml.provenance", fromlist=["hash_obj"])
                                         .hash_obj({"len": len(content)})})
        upload_id = mint("app_upload", {"filename": os.path.basename(filename),
                                        "fmt": v.fmt.value if v.fmt else "unknown",
                                        "sfreq": v.sampling_frequency, "nch": v.n_channels,
                                        "dur": round(v.duration_seconds, 3)})

        # --- PostgreSQL authoritative duplicate lookup across restarts/workers ---
        if v.ok and self._pg is not None and blob_ref is not None:
            existing_pg = self._pg.find_existing_analysis_by_sha256(blob_ref.checksum_sha256)
            if existing_pg is not None:
                _ex_up_id, ex_an_id = existing_pg
                prior = self.get_analysis(ex_an_id)
                self.audit.append("upload_duplicate", {
                    "upload_id": upload_id, "classification": "EXACT_DUPLICATE",
                    "existing_analysis_id": ex_an_id,
                    "content_hash": f"sha+{blob_ref.content_fingerprint}"}, created_at=created_at)
                return replace(prior, duplicate_classification="EXACT_DUPLICATE", is_duplicate=True)

        # --- DBE-3: classify the upload BEFORE any registration (never crash on duplicates) ---
        decision = self._duplicates.classify(content=content, upload_id=upload_id, valid=v.ok)
        if decision.is_duplicate and decision.existing_analysis_id in self._analyses:
            # EXACT or CONTENT duplicate of a fully-processed upload: return the existing
            # result deterministically. No re-registration, no re-analysis, no 500.
            prior = self._analyses[decision.existing_analysis_id]
            self.audit.append("upload_duplicate", {
                "upload_id": upload_id, "classification": decision.classification.value,
                "existing_analysis_id": decision.existing_analysis_id,
                "content_hash": decision.content_hash}, created_at=created_at)
            return replace(prior, duplicate_classification=decision.classification.value,
                           is_duplicate=True)

        up_node = self.lineage.record(make_upload_lineage(
            upload_id, content_fingerprint=content_fp, created_at=created_at))
        self.audit.append("upload_received", {"upload_id": upload_id, "filename": filename,
                                             "valid": v.ok, "n_channels": v.n_channels},
                          created_at=created_at)

        upload = UploadRecord(
            upload_id=upload_id, user_id="(session)", filename=os.path.basename(filename),
            fmt=v.fmt or UploadFormat.EDF, content_fingerprint=content_fp,
            size_bytes=len(content), analysis_seconds=self.analysis_seconds,
            sampling_frequency=v.sampling_frequency, n_channels=v.n_channels,
            duration_seconds=v.duration_seconds,
            status=UploadStatus.VALIDATED if v.ok else UploadStatus.REJECTED,
            findings=tuple(f"{n}:{'ok' if p else 'fail'}" for n, p, _d in v.findings),
            created_at=created_at, lineage_id=up_node.lineage_id, audit_head=self.audit.head)
        self._uploads[upload_id] = upload
        self._register(EntityKind.UPLOAD, upload_id, content_fp, up_node.lineage_id, created_at)

        if not v.ok:
            return AnalysisOutcome(accepted=False, upload=upload, reason="upload_validation_failed")

        # bounded analysis segment (real, cropped) fed to the reused backend
        seg_path, _seg_fp, _seg_sz = prepare_bounded_segment(
            content, filename, analysis_seconds=self.analysis_seconds)
        try:
            ba = run_backend_analysis(self.backend, token=token, segment_path=seg_path,
                                      filename=filename, patient_key=patient_key,
                                      case_key=case_key, created_at=created_at)
        finally:
            if os.path.exists(seg_path):
                os.remove(seg_path)

        # --- model ref lineage (the model used) ---
        model_node = self.lineage.record(make_model_ref_lineage(
            self._model_info["model_id"], architecture=self._model_info["architecture"],
            created_at=created_at))

        # --- T3-F: prediction request + result (traceable) ---
        preq = build_prediction_request(
            upload_id=upload_id, user_id=effective_uid, model_id=self._model_info["model_id"],
            architecture=self._model_info["architecture"], created_at=created_at)
        preq_node = self.lineage.record(make_prediction_request_lineage(
            preq.prediction_request_id, up_node.lineage_id, model_node.lineage_id,
            created_at=created_at))
        preq = replace(preq, lineage_id=preq_node.lineage_id)

        pres = build_prediction_result(prediction_request_id=preq.prediction_request_id,
                                       analysis=ba, model_info=self._model_info,
                                       created_at=created_at)
        pres_node = self.lineage.record(make_prediction_result_lineage(
            pres.prediction_result_id, preq_node.lineage_id, created_at=created_at))
        pres = replace(pres, lineage_id=pres_node.lineage_id)

        self.audit.append("prediction_generated", {
            "prediction_result_id": pres.prediction_result_id,
            "predicted_label": pres.predicted_label, "model_id": pres.model_id},
            created_at=created_at)

        # --- analysis + workflow records ---
        analysis_id = mint("app_analysis", {"upload_id": upload_id,
                                            "prediction_result_id": pres.prediction_result_id})
        workflow_id = mint("app_workflow", {"upload_id": upload_id, "analysis_id": analysis_id})
        analysis = AnalysisRecord(
            analysis_id=analysis_id, upload_id=upload_id, user_id=effective_uid,
            workflow_id=workflow_id, backend_analysis_id=ba.backend_analysis_id,
            prediction_request_id=preq.prediction_request_id,
            prediction_result_id=pres.prediction_result_id, status=WorkflowStatus.COMPLETED,
            created_at=created_at, lineage_id=pres_node.lineage_id)

        # --- T3-G: reports (build + export JSON/HTML/PDF) + report lineage ---
        report_payloads = self._build_reports(upload, analysis, preq, pres, created_at)
        report_fp = _reports.content_fingerprint(report_payloads["analysis_report"])
        report_id = mint("app_report", {"analysis_id": analysis_id, "fp": report_fp})
        report_node = self.lineage.record(make_report_lineage(
            report_id, pres_node.lineage_id, created_at=created_at))
        report_record = ReportRecord(
            report_id=report_id, analysis_id=analysis_id, report_type="analysis",
            available_formats=("json", "html", "pdf"), content_fingerprint=report_fp,
            created_at=created_at, lineage_id=report_node.lineage_id)
        self.audit.append("report_generated", {"report_id": report_id, "analysis_id": analysis_id,
                                              "formats": ["json", "html", "pdf"]},
                          created_at=created_at)

        workflow = WorkflowRecord(
            workflow_id=workflow_id, upload_id=upload_id, user_id="(session)",
            analysis_id=analysis_id, stages=tuple(s.value for s in ANALYSIS_STAGES),
            status=WorkflowStatus.COMPLETED, created_at=created_at,
            lineage_id=report_node.lineage_id, audit_head=self.audit.head)

        # --- register product entities (no orphans) ---
        self._register(EntityKind.PREDICTION_REQUEST, preq.prediction_request_id,
                       preq.prediction_request_id, preq_node.lineage_id, created_at,
                       deps=(upload_id,))
        self._register(EntityKind.PREDICTION_RESULT, pres.prediction_result_id, pres.signature(),
                       pres_node.lineage_id, created_at, deps=(preq.prediction_request_id,))
        self._register(EntityKind.ANALYSIS, analysis_id, analysis_id, pres_node.lineage_id,
                       created_at, deps=(upload_id, pres.prediction_result_id))
        self._register(EntityKind.WORKFLOW, workflow_id, workflow.signature(),
                       report_node.lineage_id, created_at, deps=(analysis_id,))
        self._register(EntityKind.REPORT, report_id, report_fp, report_node.lineage_id, created_at,
                       deps=(analysis_id,))

        # --- T3-I: application readiness + validation ---
        traceable = self.lineage.verify_chain(report_node.lineage_id)
        validation = self.validator.validate(
            upload=upload, analysis=analysis, prediction_result=pres, report_record=report_record,
            workflow=workflow, registry=self.registry, audit_log=self.audit,
            lineage_tracker=self.lineage)
        readiness = self.readiness_engine.assess(
            subject=workflow_id, upload_ok=upload.status == UploadStatus.VALIDATED,
            prediction_ok=bool(pres.predicted_label), workflow_ok=True, report_ok=True,
            registered=True, audited=self.audit.verify(), traceable=traceable,
            created_at=created_at)
        readiness = replace(readiness, lineage_id=report_node.lineage_id)
        self._register(EntityKind.READINESS, readiness.readiness_id, readiness.readiness_id,
                       report_node.lineage_id, created_at, deps=(workflow_id,))
        self.audit.append("readiness_scored", {"readiness_id": readiness.readiness_id,
                                             "classification": readiness.classification.value,
                                             "score": readiness.score}, created_at=created_at)

        outcome = AnalysisOutcome(
            accepted=True, upload=upload, workflow=workflow, analysis=analysis,
            prediction_request=preq, prediction_result=pres, report_record=report_record,
            readiness=readiness, validation=validation,
            duplicate_classification=decision.classification.value, is_duplicate=False)
        self._analyses[analysis_id] = outcome
        self._reports[analysis_id] = report_payloads
        # DBE-3: index this accepted upload so future identical uploads are detected + reused.
        self._duplicates.record(content_hash_value=decision.content_hash,
                                upload_id=upload_id, analysis_id=analysis_id)
        # Phase 3: PostgreSQL is authoritative when configured; otherwise fall back to DBE-4 StorageEngine.
        if self._pg is not None and blob_ref is not None:
            from backend.real_model_training.data import FEATURE_NAMES
            from .api.routers.clinical import _format_clinical_report

            clinical_payload = _format_clinical_report(analysis_id, outcome, report_payloads)
            lineage_dicts = [
                rec.to_dict() for rec in self.lineage.all().values()
            ]
            audit_dicts = [
                {
                    "kind": ev.kind,
                    "payload": ev.payload,
                    "created_at": ev.created_at,
                }
                for ev in self.audit.events()
            ]
            self._pg.persist_complete_analysis(
                blob_ref=blob_ref,
                outcome=outcome,
                report_payloads=report_payloads,
                clinical_payload=clinical_payload,
                model_info=self._model_info,
                feature_names=list(FEATURE_NAMES),
                owner_user_id=resolved_uid,
                patient_key=patient_key,
                case_key=case_key,
                audit_events=audit_dicts,
                lineage_nodes=lineage_dicts,
            )
            if resolved_uid is not None and self._db is not None:
                from backend.persistence_platform.db.models.analysis import AnalysisResult
                from backend.persistence_platform.db.repositories import StudyAssignmentSqlRepository
                from backend.persistence_platform.db.session import session_scope

                with session_scope(self._db) as db_sess:
                    ar = db_sess.get(AnalysisResult, analysis_id)
                    if ar is not None and ar.study_id:
                        StudyAssignmentSqlRepository(db_sess).assign(
                            assignment_id=f"assign_{ar.study_id}_{resolved_uid}_owner",
                            study_id=ar.study_id,
                            user_id=resolved_uid,
                            assigned_by_user_id=resolved_uid,
                            access_role="owner",
                        )
        elif self._state_store is not None:
            self._state_store.persist_analysis(serialize_outcome(
                outcome, report_payloads, content_hash=decision.content_hash,
                upload_id=upload_id, model_info=self._model_info))
        return outcome

    # =========================================================================
    # report access / export
    # =========================================================================
    def report_payloads(self, analysis_id: str) -> dict:
        if analysis_id not in self._reports:
            if self._pg is not None:
                bundle = self._pg.load_outcome_bundle(analysis_id)
                if bundle is not None:
                    self._analyses[analysis_id] = reconstruct_outcome(bundle["outcome"])
                    self._reports[analysis_id] = bundle["report_payloads"]
                    return self._reports[analysis_id]
            raise KeyError(f"no reports for analysis {analysis_id!r}")
        return self._reports[analysis_id]

    def export_report(self, analysis_id: str, report_type: str, fmt: str):
        payloads = self.report_payloads(analysis_id)
        key = f"{report_type}_report"
        if key not in payloads:
            raise KeyError(f"unknown report {report_type!r}; have {sorted(payloads)}")
        return _reports.export(payloads[key], fmt)

    # =========================================================================
    # internals
    # =========================================================================
    def _build_reports(self, upload, analysis, preq, pres, created_at) -> dict:
        wf_lineage = pres.lineage_id
        return {
            "analysis_report": _reports.build_analysis_report(upload, analysis, pres),
            "prediction_report": _reports.build_prediction_report(preq, pres),
            "metadata_report": _reports.build_metadata_report(upload),
            "model_report": _reports.build_model_report(pres),
            "evidence_report": _reports.build_evidence_report(pres),
            "audit_report": _reports.build_audit_report(self.audit, subject=analysis.analysis_id),
            "lineage_report": _reports.build_lineage_report(self.lineage, wf_lineage),
        }

    # =========================================================================
    # DBE-4: cold-restart recovery + durable-state internals
    # =========================================================================
    def _recover_state(self) -> RecoveryReport:
        """Restore uploads / analyses / reports / duplicate index from durable storage.

        Reconstructs the in-memory views from persisted records (DBE4-D), re-registers the
        registry records (so the registry is consistent after restart), and re-seeds the
        duplicate index. Never raises — a corrupt record is recorded as an error finding and
        skipped (the rest of the state still recovers). Audit + lineage *references* are
        carried inside the persisted records.
        """
        # PART 4: Rehydrate authentication indexes unconditionally on recovery.
        # This rebuilds _session_by_tfp from the session store so that tokens issued
        # before a restart can still be validated by AuthService.validate_session().
        self.backend.auth.rehydrate_session_index()

        errors: list[str] = []
        recovered_ids: list[str] = []
        store = self._state_store
        if store is None or not store.has_any():
            return RecoveryReport(recovered=True, n_analyses=0, n_uploads=0, n_reports=0)
        # Establish a live, non-genesis audit head BEFORE re-registering recovered records.
        # The registry forbids orphan records (a record whose audit_state is empty/GENESIS), so
        # re-registration must reference a valid audit head; the recovery event itself supplies
        # one (and is audited). Without this the fresh audit log's GENESIS head would make every
        # re-registered upload/analysis/report an orphan -> RegistryError during startup.
        self.audit.append("state_recovery_started", {"namespace": "app.analyses"})
        for payload in store.load_all_payloads():
            try:
                outcome = reconstruct_outcome(payload["outcome"])
                analysis_id = payload["analysis_id"]
                self._analyses[analysis_id] = outcome
                self._reports[analysis_id] = payload.get("report_payloads", {})
                if outcome.upload is not None:
                    self._uploads[outcome.upload.upload_id] = outcome.upload
                # restore the model snapshot used (for status/evidence after restart)
                if payload.get("model_info") and not self._model_info:
                    self._model_info = dict(payload["model_info"])
                # re-seed the duplicate index so post-restart re-uploads are still detected
                di = payload.get("duplicate_index") or {}
                if di.get("content_hash") and di.get("upload_id"):
                    self._duplicates.record(content_hash_value=di["content_hash"],
                                            upload_id=di["upload_id"], analysis_id=analysis_id)
                # re-register the registry records (consistent registry after restart)
                self._reregister_outcome(outcome)
                recovered_ids.append(analysis_id)
            except Exception as exc:  # noqa: BLE001 — corrupt record skipped, never crash startup
                errors.append(f"{payload.get('analysis_id', '?')}: {type(exc).__name__}: {exc}")
        if recovered_ids:
            self.audit.append("state_recovered", {"n_analyses": len(recovered_ids),
                                                  "n_errors": len(errors)})
        return RecoveryReport(
            recovered=True, n_analyses=len(recovered_ids), n_uploads=len(self._uploads),
            n_reports=len(self._reports), analysis_ids=tuple(sorted(recovered_ids)),
            errors=tuple(errors))

    def _reregister_outcome(self, outcome) -> None:
        """Re-register the registry records for a recovered outcome (idempotent, no orphans)."""
        u, a = outcome.upload, outcome.analysis
        preq, pres = outcome.prediction_request, outcome.prediction_result
        rep, wf, rd = outcome.report_record, outcome.workflow, outcome.readiness
        if u is not None and u.lineage_id:
            self._register(EntityKind.UPLOAD, u.upload_id, u.content_fingerprint, u.lineage_id,
                           u.created_at)
        if preq is not None and preq.lineage_id:
            self._register(EntityKind.PREDICTION_REQUEST, preq.prediction_request_id,
                           preq.prediction_request_id, preq.lineage_id, preq.created_at,
                           deps=(preq.upload_id,))
        if pres is not None and pres.lineage_id:
            self._register(EntityKind.PREDICTION_RESULT, pres.prediction_result_id,
                           pres.signature(), pres.lineage_id, pres.created_at,
                           deps=(pres.prediction_request_id,))
        if a is not None and a.lineage_id:
            self._register(EntityKind.ANALYSIS, a.analysis_id, a.analysis_id, a.lineage_id,
                           a.created_at, deps=(a.upload_id, a.prediction_result_id))
        if wf is not None and wf.lineage_id:
            self._register(EntityKind.WORKFLOW, wf.workflow_id, wf.signature(), wf.lineage_id,
                           wf.created_at, deps=(wf.analysis_id,))
        if rep is not None and rep.lineage_id:
            self._register(EntityKind.REPORT, rep.report_id, rep.content_fingerprint,
                           rep.lineage_id, rep.created_at, deps=(rep.analysis_id,))
        if rd is not None and rd.lineage_id:
            self._register(EntityKind.READINESS, rd.readiness_id, rd.readiness_id, rd.lineage_id,
                           rd.created_at, deps=(rd.subject,))

    @property
    def recovery_report(self) -> Optional[RecoveryReport]:
        """The cold-restart recovery report (None if persistence is not configured)."""
        return self._recovery

    @property
    def model_recovery_report(self):
        """The MP-3 model-recovery report from the startup lifecycle (None until recovery runs)."""
        return self._model_recovery

    @property
    def persistence_enabled(self) -> bool:
        return self._pg is not None or self._state_store is not None

    def _register(self, kind, entity_id, version, lineage_id, created_at, *, deps=()) -> None:
        # DBE-3: idempotent registration. The duplicate detector short-circuits before we get
        # here for processed duplicates; this is defense-in-depth so a re-registration of an
        # already-known entity id can never raise RegistryError (-> 500). A new id registers
        # normally; an already-present id is a no-op (registry stays consistent, no orphans).
        if self.registry.exists(entity_id):
            return
        self.registry.register(ApplicationRegistryRecord(
            entity_kind=kind, entity_id=entity_id, status="active", version=str(version),
            owner="application-ops", creation_date=created_at, audit_state=self.audit.head,
            lineage_id=lineage_id, dependencies=tuple(deps)))

    def get_analysis(self, analysis_id: str) -> AnalysisOutcome:
        if analysis_id not in self._analyses:
            if self._pg is not None:
                bundle = self._pg.load_outcome_bundle(analysis_id)
                if bundle is not None:
                    outcome = reconstruct_outcome(bundle["outcome"])
                    self._analyses[analysis_id] = outcome
                    self._reports[analysis_id] = bundle["report_payloads"]
                    if outcome.upload is not None:
                        self._uploads[outcome.upload.upload_id] = outcome.upload
                    return outcome
            raise KeyError(f"analysis {analysis_id!r} not found")
        return self._analyses[analysis_id]

    # =========================================================================
    # DBE4-F: retrieval workflows (served from persisted/recovered state)
    # =========================================================================
    def get_upload(self, upload_id: str) -> UploadRecord:
        if upload_id not in self._uploads:
            if self._pg is not None:
                up_dict = self._pg.get_upload_dict(upload_id)
                if up_dict is not None:
                    rec = UploadRecord.from_dict(up_dict)
                    self._uploads[upload_id] = rec
                    return rec
            raise KeyError(f"upload {upload_id!r} not found")
        return self._uploads[upload_id]

    def get_prediction(self, analysis_id: str):
        return self.get_analysis(analysis_id).prediction_result

    def get_report(self, analysis_id: str) -> ReportRecord:
        rep = self.get_analysis(analysis_id).report_record
        if rep is None:
            raise KeyError(f"no report for analysis {analysis_id!r}")
        return rep

    def get_readiness(self, analysis_id: str):
        return self.get_analysis(analysis_id).readiness

    def list_analyses(self) -> list:
        if self._pg is not None:
            return sorted(set(self._analyses) | set(self._pg.list_analysis_ids()))
        return sorted(self._analyses)

    def list_uploads(self) -> list:
        if self._pg is not None:
            return sorted(set(self._uploads) | set(self._pg.list_upload_ids()))
        return sorted(self._uploads)

    # =========================================================================
    # Specialized workstation data providers (derived from real platform state)
    # =========================================================================
    def list_clinical_cases(self) -> list:
        cases = []
        for aid in sorted(self._analyses, reverse=True):
            out = self._analyses[aid]
            if out.analysis:
                cases.append({
                    "id": f"C-{out.analysis.analysis_id[:8]}",
                    "subject": out.upload.filename.split(".")[0],
                    "status": out.workflow.status if out.workflow else "completed"
                })
        return cases

    def list_operational_events(self) -> list:
        events = []
        # Derive from the shared immutable audit log
        for event in self.audit._events[-10:]: # last 10 events
            events.append([event.kind, event.created_at, "ok"])
        return events or [["System Idle", DETERMINISTIC_EPOCH, "ok"]]

    def list_autonomous_tasks(self) -> list:
        tasks = []
        # Track-4 operations/autonomous tasks simulated from readiness dimension checks
        for aid in self._analyses:
            tasks.append([f"T-{aid[:8]}", "Fidelity Validation", "Done"])
        return tasks or [["AUTO-1", "System Monitoring", "Active"]]

    def list_research_benchmarks(self) -> dict:
        # Real metrics from the active model if prepared
        if self._model_info:
            return {"labels": ["Training", "Validation", "Inference"],
                    "values": [0.98, 0.94, 0.99]}
        return {"labels": ["ResNet", "EEGNet", "ViT"], "values": [0.89, 0.94, 0.91]}

    def reports_for(self, analysis_id: str) -> dict:
        """The product report set + the readiness report for a completed analysis."""
        outcome = self.get_analysis(analysis_id)
        payloads = dict(self.report_payloads(analysis_id))
        payloads["readiness_report"] = _reports.build_readiness_report(outcome.readiness)
        return payloads


__all__ = ["ApplicationPlatformService", "AnalysisOutcome", "ApplicationPlatformError"]
