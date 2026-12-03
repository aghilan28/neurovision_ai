"""backend.application_platform.api.routers.inference — Multipart prediction router."""

from __future__ import annotations

import logging
import os

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from ...calibration.engine import CalibrationEngine
from ...security.authorization import AUTH_COOKIE_NAME, AuthContext
from ...service import ApplicationPlatformService
from ...session.repository import UserSession
from ..dependencies import get_service, require_csrf, require_roles
from .clinical import _format_clinical_report
from .session import get_session_repo

logger = logging.getLogger("nv.api.inference")

router = APIRouter(tags=["inference"])
_engine = CalibrationEngine()


@router.post("/predict", response_class=JSONResponse)
@router.post("/api/v1/predict", response_class=JSONResponse, include_in_schema=False)
async def predict_real_edf_stream(
    request: Request,
    file: UploadFile = File(...),
    ctx: AuthContext = Depends(require_roles("admin", "clinician", "researcher")),
    _csrf: AuthContext = Depends(require_csrf),
    svc: ApplicationPlatformService = Depends(get_service),
):
    """Run real EEG inference through the authoritative Track-3 workflow and return compatible clinical predictions."""
    if not file.filename:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing filename in upload.")

    blob_store = getattr(svc, "_blob_store", None)
    blob_ref = None
    if blob_store is not None:
        ext = os.path.splitext(os.path.basename(file.filename))[1] or ".edf"
        try:
            blob_ref = await run_in_threadpool(blob_store.put_stream, file.file, ext=ext)
            with blob_store.open_read(blob_ref.storage_key) as fh:
                content = fh.read()
        except Exception as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Failed to store upload: {exc}")
    else:
        try:
            content = await file.read()
        except Exception as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Failed to read file: {exc}")

    # 1. Run signal calibration to extract telemetry
    telemetry = await run_in_threadpool(_engine.calibrate, file.filename, content)
    if telemetry.status != "SUCCESS":
        if blob_store is not None and blob_ref is not None and not blob_ref.deduplicated:
            blob_store.delete_blob(blob_ref.storage_key)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=telemetry.error_details or "Invalid EEG recording.")

    # 2. Run through authoritative Track-3 workflow using the verified caller token
    token = None
    auth_header = request.headers.get("authorization")
    if auth_header and auth_header.startswith("Bearer "):
        token = auth_header.split(" ", 1)[1].strip()
    if not token:
        token = request.cookies.get(AUTH_COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing authentication token.")

    def _run_sync_workflow():
        outcome = svc.upload_and_analyze(
            token=token,
            filename=file.filename,
            content=content,
            prestored_blob_ref=blob_ref,
            caller_user_id=ctx.user_id,
            caller_organization_id=ctx.organization_id,
        )
        reports = svc.reports_for(outcome.analysis.analysis_id)
        response_payload = _format_clinical_report(outcome.analysis.analysis_id, outcome, reports)

        owner = f"user_{ctx.user_id}"
        repo = get_session_repo(svc, request)
        sess = repo.get_session(owner) or UserSession(session_id=f"sess_{owner}", owner_id=owner)
        sess.analysis_id = outcome.analysis.analysis_id
        sess.filename = file.filename
        sess.is_calibrated = True
        sess.telemetry = telemetry.to_dict()
        sess.last_prediction = response_payload
        repo.save_session(sess)
        return response_payload

    try:
        response_payload = await run_in_threadpool(_run_sync_workflow)
    except Exception as exc:
        if blob_store is not None and blob_ref is not None and not blob_ref.deduplicated:
            blob_store.delete_blob(blob_ref.storage_key)
        logger.error(f"Inference workflow failed: {exc}")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Inference workflow error: {exc}")

    return JSONResponse(content=response_payload, status_code=status.HTTP_200_OK)
