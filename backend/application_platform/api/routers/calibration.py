"""backend.application_platform.api.routers.calibration — Calibration endpoint router."""

from __future__ import annotations

import logging
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import JSONResponse

from ...calibration.engine import CalibrationEngine
from ...security.authorization import AuthContext
from ...service import ApplicationPlatformService
from ..dependencies import require_csrf, require_roles

logger = logging.getLogger("nv.api.calibration")

router = APIRouter(tags=["calibration"])
_engine = CalibrationEngine()


@router.post("/calibrate", response_class=JSONResponse)
@router.post("/api/v1/calibrate", response_class=JSONResponse, include_in_schema=False)
async def calibrate_signal(
    file: UploadFile = File(...),
    _ctx: AuthContext = Depends(require_roles("admin", "clinician", "researcher")),
    _csrf: AuthContext = Depends(require_csrf),
):
    """Calibrate uploaded EEG recording bytes and return clinical signal telemetry."""
    if not file.filename:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing filename in upload.")

    try:
        content = await file.read()
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Failed to read file: {exc}")

    telemetry = _engine.calibrate(file.filename, content)
    payload = telemetry.to_dict()

    http_status = status.HTTP_200_OK if payload["status"] == "SUCCESS" else status.HTTP_400_BAD_REQUEST
    return JSONResponse(content=payload, status_code=http_status)
