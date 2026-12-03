"""CaseService — the governed orchestration hub for the Clinical Case Foundation.

Ties together identity, lifecycle, registry, audit, and lineage into the use cases
that create and evolve a Case, and that link a Case's Study to a registered V1
inference run (integration with the V1 inference/artifact/lineage systems).

Every mutation is: validated → audited (immutable) → lineage-extended →
version-bumped → registry-synced. Nothing happens outside this governed path.
"""

from __future__ import annotations

import os
from typing import Optional

from ml.provenance import content_id, read_json  # allowed: backend -> ml
from ml.lineage import LineageTracker, LineageRecord

from .version import CLINICAL_CASES_VERSION, CASE_REGISTRY_VERSION, DETERMINISTIC_EPOCH
from .identity import mint_identity
from .models.domain import (
    CaseStatus, PatientIdentity, CaseIdentity, StudyIdentity, CaseMetadata,
    CaseState, CaseVersion, CaseRegistryRecord, Case,
)
from .lifecycle import CaseLifecycle
from .audit import ImmutableAuditLog
from .lineage import make_patient_lineage, make_case_lineage, make_study_lineage
from .registry import CaseRegistry
from .validation import CaseValidator
from .reports import (
    build_case_summary_report, build_case_audit_report, build_case_lineage_report,
    build_case_lifecycle_report, build_case_validation_report,
)

_REVIEW_STATE = {
    CaseStatus.CREATED: "not_started", CaseStatus.INGESTED: "not_started",
    CaseStatus.PROCESSING: "not_started", CaseStatus.READY_FOR_REVIEW: "ready",
    CaseStatus.UNDER_REVIEW: "in_review", CaseStatus.REVIEWED: "reviewed",
    CaseStatus.CLOSED: "closed", CaseStatus.ARCHIVED: "archived",
}


class CaseService:
    """Stateful service holding the registry, a shared lineage tracker, and per-case audit logs."""

    def __init__(self, lineage_tracker: Optional[LineageTracker] = None,
                 registry: Optional[CaseRegistry] = None,
                 db_manager: object = None):
        self.registry = registry or CaseRegistry()
        self.lineage = lineage_tracker or LineageTracker()
        self.lifecycle = CaseLifecycle()
        self.validator = CaseValidator()
        self._audit_logs: dict[str, ImmutableAuditLog] = {}
        self.db_manager = db_manager
        self._persisted_audit_seqs: dict[str, int] = {}

    # --- accessors ------------------------------------------------------------
    def audit_log_for(self, case_id: str) -> ImmutableAuditLog:
        return self._audit_logs[case_id]

    # --- create ---------------------------------------------------------------
    def create_case(self, *, patient_key: str, case_key: str,
                    metadata: Optional[CaseMetadata] = None, owner: str = "clinical-ops",
                    created_at: str = DETERMINISTIC_EPOCH,
                    caller: Optional[object] = None) -> Case:
        if caller is not None:
            from backend.application_platform.security.authorization import check_study_access
            check_study_access(self.db_manager, caller=caller, required_action="case_write")
            owner = getattr(caller, "user_id", owner)
        self._active_caller = caller
        patient = mint_identity("patient", {"patient_key": patient_key})
        case = mint_identity("case", {"patient_id": patient.id, "case_key": case_key})

        # lineage: patient node -> case node
        patient_node = self.lineage.record(make_patient_lineage(patient.id, created_at=created_at))
        case_node = self.lineage.record(make_case_lineage(
            case.id, patient.id, patient_node.lineage_id, created_at=created_at))

        # audit log (per case), immutable + tamper-evident
        log = ImmutableAuditLog()
        self._audit_logs[case.id] = log
        log.append("case_created", {"case_id": case.id, "patient_id": patient.id,
                                    "case_lineage_id": case_node.lineage_id}, created_at=created_at)

        aggregate = Case(
            identity=CaseIdentity(case.id, patient.id, case.identity_version),
            patient=PatientIdentity(patient.id, patient.identity_version),
            metadata=metadata or CaseMetadata(),
            state=CaseState(CaseStatus.CREATED, entered_at=created_at, transition_count=0),
            version=CaseVersion(version="", previous=None, reason="created", created_at=created_at),
            owner=owner, created_at=created_at, studies=(),
            lineage_id=case_node.lineage_id, audit_head=log.head,
        )
        self._finalize(aggregate, reason="created", created_at=created_at)
        return aggregate

    # --- attach a V1 inference as a Study -------------------------------------
    def attach_inference(self, case: Case, *, inference_id: str, inference_lineage_id: str,
                         dataset_version: Optional[str], artifact_refs: dict,
                         lineage_records: Optional[dict] = None, study_key: Optional[str] = None,
                         created_at: str = DETERMINISTIC_EPOCH) -> Case:
        """Link a registered V1 inference run to this case as a Study (with lineage)."""
        # import the V1 inference lineage nodes into the shared graph (integration)
        if lineage_records:
            self._import_lineage_records(lineage_records)

        study_key = study_key or inference_id
        study = mint_identity("study", {"case_id": case.case_id, "study_key": study_key})
        study_identity = StudyIdentity(
            study_id=study.id, case_id=case.case_id, identity_version=study.identity_version,
            inference_id=inference_id, inference_lineage_id=inference_lineage_id,
            dataset_version=dataset_version, artifact_refs=dict(artifact_refs))

        # lineage: study node (parents: current case head + inference node), then a new case head
        study_node = self.lineage.record(make_study_lineage(
            study.id, case.case_id, case.lineage_id, inference_id=inference_id,
            inference_lineage_id=inference_lineage_id, dataset_version=dataset_version,
            created_at=created_at))
        new_case_node = self.lineage.record(self._advance_case_node(
            case, parents=(case.lineage_id, study_node.lineage_id), created_at=created_at))

        log = self._audit_logs[case.case_id]
        log.append("study_attached", {"study_id": study.id, "inference_id": inference_id,
                                      "inference_lineage_id": inference_lineage_id}, created_at=created_at)
        log.append("lineage_changed", {"lineage_id": new_case_node.lineage_id,
                                       "study_node": study_node.lineage_id}, created_at=created_at)

        case.studies = case.studies + (study_identity,)
        case.lineage_id = new_case_node.lineage_id
        case.audit_head = log.head
        self._finalize(case, reason=f"attach_study:{study.id}", created_at=created_at)
        return case

    def attach_inference_run(self, case: Case, run_dir: str,
                             created_at: str = DETERMINISTIC_EPOCH) -> Case:
        """Attach a V1 offline-inference run directory (reads its registered artifacts)."""
        index = read_json(os.path.join(run_dir, "inference_index.json"))
        manifest_path = os.path.join(run_dir, "_manifest.json")
        manifest = read_json(manifest_path) if os.path.exists(manifest_path) else {"artifacts": {}}
        lineage_path = os.path.join(run_dir, "registries", "lineage.json")
        lineage_records = read_json(lineage_path).get("records") if os.path.exists(lineage_path) else None
        return self.attach_inference(
            case, inference_id=index["inference_id"],
            inference_lineage_id=index["lineage_id"],
            dataset_version=index.get("version_bundle", {}).get("dataset_version"),
            artifact_refs=manifest.get("artifacts", {}), lineage_records=lineage_records,
            created_at=created_at)

    # --- lifecycle transition -------------------------------------------------
    def transition(self, case: Case, target: CaseStatus, reason: str = "",
                   created_at: str = DETERMINISTIC_EPOCH) -> Case:
        record = self.lifecycle.transition(case.state.status, target, reason=reason, created_at=created_at)
        log = self._audit_logs[case.case_id]
        log.append("state_change", record.to_dict(), created_at=created_at)

        new_case_node = self.lineage.record(self._advance_case_node(
            case, parents=(case.lineage_id,), created_at=created_at,
            extra={"transition": record.to_dict()}))

        case.state = CaseState(status=target, entered_at=created_at,
                               transition_count=case.state.transition_count + 1)
        case.lineage_id = new_case_node.lineage_id
        case.audit_head = log.head
        self._finalize(case, reason=f"transition:{record.from_state}->{record.to_state}",
                       created_at=created_at)
        return case

    # --- validation + reports -------------------------------------------------
    def validate(self, case: Case):
        return self.validator.validate(case=case, registry=self.registry,
                                       audit_log=self._audit_logs[case.case_id],
                                       lineage_tracker=self.lineage)

    def reports(self, case: Case) -> dict:
        log = self._audit_logs[case.case_id]
        validation = self.validate(case).to_dict()
        return {
            "case_summary_report": build_case_summary_report(case),
            "case_audit_report": build_case_audit_report(case, log),
            "case_lineage_report": build_case_lineage_report(case, self.lineage),
            "case_lifecycle_report": build_case_lifecycle_report(case, log),
            "case_validation_report": build_case_validation_report(case, validation),
        }

    # --- internals ------------------------------------------------------------
    def _advance_case_node(self, case: Case, *, parents: tuple, created_at: str,
                           extra: Optional[dict] = None) -> LineageRecord:
        from .lineage import make_lineage_record, clinical_version_bundle
        outputs = {"case_id": case.case_id, "status": case.state.status.value}
        if extra:
            outputs.update(extra)
        return make_lineage_record(
            kind="case", versions=clinical_version_bundle(),
            inputs={"case_id": case.case_id, "patient_id": case.patient_id},
            outputs=outputs, parents=parents, created_at=created_at)

    def _finalize(self, case: Case, *, reason: str, created_at: str) -> None:
        """Bump the case version (chained: state + previous), then sync registry."""
        previous = case.version.version or None
        new_version = CaseVersion.compute(case.state_signature(), previous)
        case.version = CaseVersion(version=new_version, previous=previous,
                                   reason=reason, created_at=created_at)
        log = self._audit_logs[case.case_id]
        log.append("version_changed", {"version": new_version, "reason": reason}, created_at=created_at)
        case.audit_head = log.head
        self._sync_registry(case, created_at=created_at)

    def _sync_registry(self, case: Case, *, created_at: str) -> None:
        record = CaseRegistryRecord(
            case_id=case.case_id, patient_id=case.patient_id, study_ids=case.study_ids,
            status=case.state.status, version=case.version.version, owner=case.owner,
            creation_date=case.created_at, review_state=_REVIEW_STATE[case.state.status],
            audit_state=case.audit_head, dependencies=case.dependencies,
            lineage_id=case.lineage_id, case_registry_version=CASE_REGISTRY_VERSION)
        self.registry.register(record)
        if self.db_manager is not None:
            self._persist_case_to_db(case)

    def _persist_case_to_db(self, case: Case) -> None:
        from ml.provenance import hash_obj
        from backend.persistence_platform.db.session import session_scope
        from backend.persistence_platform.db.repositories import (
            AuditSqlRepository, ClinicalCaseSqlRepository, ClinicalStudySqlRepository,
            DEFAULT_ORG_ID, LineageSqlRepository, PatientSqlRepository,
        )

        caller = getattr(self, "_active_caller", None)
        org_id = getattr(caller, "organization_id", DEFAULT_ORG_ID) if caller is not None else DEFAULT_ORG_ID
        owner_uid = getattr(caller, "user_id", None) if caller is not None else None

        with session_scope(self.db_manager) as session:
            PatientSqlRepository(session).upsert(
                patient_id=case.patient_id,
                external_patient_key_hash=hash_obj({"patient_id": case.patient_id}),
                identity_version=case.patient.identity_version,
                organization_id=org_id,
                lineage_id=case.lineage_id,
            )
            ClinicalCaseSqlRepository(session).upsert(
                case_id=case.case_id,
                patient_id=case.patient_id,
                organization_id=org_id,
                owner_user_id=owner_uid,
                version=case.version.version,
                status=case.state.status.value,
                title=case.metadata.title,
                modality=case.metadata.modality,
                priority=case.metadata.priority,
                metadata=case.metadata.to_dict(),
                transition_count=case.state.transition_count,
                lineage_id=case.lineage_id,
                audit_head=case.audit_head,
            )
            study_repo = ClinicalStudySqlRepository(session)
            for st in case.studies:
                study_repo.upsert(
                    study_id=st.study_id,
                    case_id=case.case_id,
                    patient_id=case.patient_id,
                    organization_id=org_id,
                    owner_user_id=owner_uid,
                    identity_version=st.identity_version,
                    inference_id=st.inference_id,
                    inference_lineage_id=st.inference_lineage_id,
                    dataset_version=st.dataset_version,
                    artifact_refs=st.artifact_refs,
                )
            if case.lineage_id and self.lineage.exists(case.lineage_id):
                lin_repo = LineageSqlRepository(session)
                for rec in self.lineage.chain(case.lineage_id):
                    lin_repo.record_node(
                        lineage_id=rec.lineage_id, kind=rec.kind,
                        lineage_version=rec.lineage_version, versions=rec.versions,
                        inputs=rec.inputs, outputs=rec.outputs, parents=rec.parents,
                    )
            log = self._audit_logs.get(case.case_id)
            if log is not None:
                aud_repo = AuditSqlRepository(session)
                last_seq = self._persisted_audit_seqs.get(case.case_id, -1)
                for ev in log.events():
                    if ev.seq > last_seq:
                        aud_repo.append(
                            stream_key=f"case:{case.case_id}",
                            kind=ev.kind,
                            payload=ev.payload,
                            actor_label=case.owner,
                            created_at_str=ev.created_at,
                        )
                        last_seq = ev.seq
                self._persisted_audit_seqs[case.case_id] = last_seq

    def get_case(self, case_id: str, *, caller: Optional[object] = None) -> Case:
        """Retrieve a Case from PostgreSQL (preserving Patient + StudyIdentity semantics)."""
        if caller is not None:
            from backend.application_platform.security.authorization import check_study_access
            check_study_access(self.db_manager, caller=caller, case_id=case_id, required_action="read")
        if self.db_manager is None:
            raise KeyError(f"Case {case_id!r} requires db_manager for cold retrieval.")
        from backend.persistence_platform.db.session import session_scope
        from backend.persistence_platform.db.repositories import (
            ClinicalCaseSqlRepository, ClinicalStudySqlRepository, PatientSqlRepository,
        )

        with session_scope(self.db_manager) as session:
            row = ClinicalCaseSqlRepository(session).get(case_id)
            if row is None:
                raise KeyError(f"Case {case_id!r} not found.")
            pat = PatientSqlRepository(session).get(row.patient_id)
            studies_rows = ClinicalStudySqlRepository(session).list_for_case(case_id)
            studies = tuple(
                StudyIdentity(
                    study_id=s.study_id, case_id=s.case_id, identity_version=s.identity_version,
                    inference_id=s.inference_id, inference_lineage_id=s.inference_lineage_id,
                    dataset_version=s.dataset_version, artifact_refs=dict(s.artifact_refs_json),
                )
                for s in studies_rows
            )
            meta_d = dict(row.metadata_json or {})
            return Case(
                identity=CaseIdentity(row.case_id, row.patient_id, "1.0.0"),
                patient=PatientIdentity(row.patient_id, pat.identity_version if pat else "1.0.0"),
                metadata=CaseMetadata(
                    title=meta_d.get("title", row.title),
                    modality=meta_d.get("modality", row.modality),
                    priority=meta_d.get("priority", row.priority),
                    tags=tuple(meta_d.get("tags", ())),
                    notes=meta_d.get("notes", ""),
                    deidentified=bool(meta_d.get("deidentified", True)),
                ),
                state=CaseState(CaseStatus(row.status), transition_count=row.transition_count),
                version=CaseVersion(version=row.version, previous=None, reason="recovered"),
                owner=row.owner_user_id or "clinical-ops",
                studies=studies,
                lineage_id=row.lineage_id,
                audit_head=row.audit_head,
            )

    def _import_lineage_records(self, records: dict) -> None:
        """Record V1 lineage nodes into the shared tracker so chains verify across V1+V2."""
        for lid, rec in records.items():
            if self.lineage.exists(lid):
                continue
            self.lineage.record(LineageRecord(
                lineage_id=rec["lineage_id"], kind=rec["kind"], versions=rec.get("versions", {}),
                inputs=rec.get("inputs", {}), outputs=rec.get("outputs", {}),
                parents=tuple(rec.get("parents", [])), created_at=rec.get("created_at", DETERMINISTIC_EPOCH),
                lineage_version=rec.get("lineage_version", "lineage@1.0.0")))
