"""``backend/application_platform/server/config.py`` — startup configuration (DBE1-D).

A single, typed, validated, deterministic source of server-startup configuration. All values
are read from ``NV_*`` environment variables with documented defaults — **no hidden
configuration**. Nothing here touches datasets / models / inference / security / persistence /
operations; it only parameterizes how the existing Track-3 FastAPI app is *served*.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from enum import Enum
from typing import Optional


class ServerEnvironment(str, Enum):
    DEVELOPMENT = "development"
    PRODUCTION = "production"


class LogLevel(str, Enum):
    CRITICAL = "critical"
    ERROR = "error"
    WARNING = "warning"
    INFO = "info"
    DEBUG = "debug"
    TRACE = "trace"


_TRUE = {"1", "true", "yes", "on"}


class StartupConfigError(ValueError):
    """Raised when the startup configuration is invalid."""


@dataclass(frozen=True)
class ServerConfig:
    """Validated server-startup configuration (host / port / environment / log level / mode).

    Environment variables (all optional; documented defaults):

    * ``NV_HOST``            — bind host (default ``127.0.0.1``).
    * ``NV_PORT``            — bind port (default ``8000``; 1..65535).
    * ``NV_ENV``             — ``development`` | ``production`` (default ``production``).
    * ``NV_LOG_LEVEL``       — uvicorn log level (default ``info``).
    * ``NV_RELOAD``          — auto-reload (dev only; default off; forced off in production).
    * ``NV_WORKSPACE_DIR``   — workspace dir passed to the application service (optional).
    * ``NV_ANALYSIS_SECONDS``— bounded analysis window in seconds (default platform default).
    * ``NV_PROVISION_MODEL`` — provision a model on startup (default ``on``; set ``0``/``false``
      to disable, e.g. when an external model context is injected before serving).
    """

    host: str = "127.0.0.1"
    port: int = 8000
    environment: ServerEnvironment = ServerEnvironment.PRODUCTION
    log_level: LogLevel = LogLevel.INFO
    reload: bool = False
    workspace_dir: Optional[str] = None
    analysis_seconds: Optional[float] = None
    # MP-1: provision a model on startup so a fresh deploy reaches ready=true and uploads work.
    # On by default (the whole point of MP-1); operators can disable via NV_PROVISION_MODEL=0.
    provision_model: bool = True
    eeg_storage_dir: Optional[str] = None
    require_database: bool = False
    cors_origins: tuple[str, ...] = ()
    cookie_secure: bool = True
    session_secret: Optional[str] = None
    enable_local_register: bool = False
    enable_local_login: bool = False
    enable_break_glass_login: bool = False
    session_ttl_seconds: int = 28800
    strict_production_security: bool = False

    def __post_init__(self) -> None:
        if not isinstance(self.host, str) or not self.host:
            raise StartupConfigError("host must be a non-empty string")
        if not (1 <= int(self.port) <= 65535):
            raise StartupConfigError(f"port must be in 1..65535, got {self.port}")
        if self.analysis_seconds is not None and self.analysis_seconds <= 0:
            raise StartupConfigError("analysis_seconds must be positive when set")
        if int(self.session_ttl_seconds) <= 0:
            raise StartupConfigError("session_ttl_seconds must be positive")
        if self.is_production and "*" in self.cors_origins:
            raise StartupConfigError("Wildcard CORS origin '*' is forbidden in production")
        if self.strict_production_security and self.is_production:
            validate_production_security(self)

    @property
    def is_production(self) -> bool:
        return self.environment == ServerEnvironment.PRODUCTION

    def to_dict(self) -> dict:
        return {"host": self.host, "port": self.port, "environment": self.environment.value,
                "log_level": self.log_level.value, "reload": self.reload,
                "workspace_dir": self.workspace_dir, "analysis_seconds": self.analysis_seconds,
                "provision_model": self.provision_model,
                "eeg_storage_dir": self.eeg_storage_dir,
                "require_database": self.require_database,
                "cors_origins": list(self.cors_origins),
                "cookie_secure": self.cookie_secure,
                "enable_local_register": self.enable_local_register,
                "enable_local_login": self.enable_local_login,
                "enable_break_glass_login": self.enable_break_glass_login,
                "session_ttl_seconds": self.session_ttl_seconds}


_DEV_DEFAULT_SECRETS = {
    "neurovision-development-session-secret-key-32b",
    "neurovision-deployment-secret-key",
    "changeme",
    "secret",
}


def validate_production_security(config: ServerConfig) -> None:
    """Fail closed when production security secrets or origins are missing/unsafe."""
    if not config.is_production:
        return
    sec = config.session_secret or ""
    if len(sec) < 32 or sec in _DEV_DEFAULT_SECRETS:
        raise StartupConfigError(
            "NV_SESSION_SECRET (>= 32 chars, non-default) is required in production"
        )
    if "*" in config.cors_origins:
        raise StartupConfigError("Wildcard CORS '*' is forbidden in production")


def _env(name: str, default: Optional[str] = None) -> Optional[str]:
    val = os.environ.get(name)
    return val if (val is not None and val != "") else default


def load_config(overrides: Optional[dict] = None) -> ServerConfig:
    """Build a :class:`ServerConfig` from ``NV_*`` env vars + optional explicit overrides.

    Overrides (a plain dict) take precedence over the environment — used by tests + the CLI.
    Deterministic: the same environment + overrides always yield the same config.
    """
    overrides = dict(overrides or {})

    def pick(key, env_name, transform=lambda x: x):
        if key in overrides and overrides[key] is not None:
            return overrides[key]
        raw = _env(env_name)
        return transform(raw) if raw is not None else None

    host = pick("host", "NV_HOST") or _env("HOST") or "127.0.0.1"
    port_val = pick("port", "NV_PORT", int)
    if port_val is None:
        raw_port = _env("PORT")
        port_val = int(raw_port) if raw_port is not None else None
    port = int(port_val) if port_val is not None else 8000

    env_raw = pick("environment", "NV_ENV")
    if isinstance(env_raw, ServerEnvironment):
        environment = env_raw
    elif env_raw is not None:
        try:
            environment = ServerEnvironment(str(env_raw).lower())
        except ValueError as exc:
            raise StartupConfigError(
                f"NV_ENV must be one of {[e.value for e in ServerEnvironment]}, got {env_raw!r}"
            ) from exc
    else:
        environment = ServerEnvironment.PRODUCTION

    level_raw = pick("log_level", "NV_LOG_LEVEL")
    if isinstance(level_raw, LogLevel):
        log_level = level_raw
    elif level_raw is not None:
        try:
            log_level = LogLevel(str(level_raw).lower())
        except ValueError as exc:
            raise StartupConfigError(
                f"NV_LOG_LEVEL must be one of {[lvl.value for lvl in LogLevel]}, got {level_raw!r}"
            ) from exc
    else:
        log_level = LogLevel.INFO

    if "reload" in overrides and overrides["reload"] is not None:
        reload = bool(overrides["reload"])
    else:
        reload = (_env("NV_RELOAD", "") or "").lower() in _TRUE

    workspace_dir = pick("workspace_dir", "NV_WORKSPACE_DIR")
    eeg_storage_dir = pick("eeg_storage_dir", "NV_EEG_STORAGE_DIR")
    analysis_raw = pick("analysis_seconds", "NV_ANALYSIS_SECONDS", float)
    analysis_seconds = float(analysis_raw) if analysis_raw is not None else None

    if "require_database" in overrides and overrides["require_database"] is not None:
        require_database = bool(overrides["require_database"])
    else:
        raw_req_db = _env("NV_REQUIRE_DATABASE")
        require_database = (raw_req_db.lower() in _TRUE) if raw_req_db is not None else False

    if "provision_model" in overrides and overrides["provision_model"] is not None:
        provision_model = bool(overrides["provision_model"])
    else:
        raw = _env("NV_PROVISION_MODEL")
        # default ON; only an explicit falsey value disables provisioning.
        provision_model = True if raw is None else (raw.lower() in _TRUE)

    # Production never auto-reloads (a single authoritative, stable process).
    if environment == ServerEnvironment.PRODUCTION:
        reload = False

    is_dev = environment == ServerEnvironment.DEVELOPMENT
    raw_cors = pick("cors_origins", "NV_CORS_ORIGINS")
    if isinstance(raw_cors, (list, tuple)):
        cors_origins = tuple(str(x).strip() for x in raw_cors if str(x).strip())
    elif raw_cors:
        cors_origins = tuple(x.strip() for x in str(raw_cors).split(",") if x.strip())
    else:
        cors_origins = ("http://localhost:5173", "http://127.0.0.1:5173") if is_dev else ()

    if "cookie_secure" in overrides and overrides["cookie_secure"] is not None:
        cookie_secure = bool(overrides["cookie_secure"])
    else:
        raw_cs = _env("NV_COOKIE_SECURE")
        cookie_secure = (raw_cs.lower() in _TRUE) if raw_cs is not None else (not is_dev)

    session_secret = pick("session_secret", "NV_SESSION_SECRET")
    if "enable_local_register" in overrides and overrides["enable_local_register"] is not None:
        enable_local_register = bool(overrides["enable_local_register"])
    else:
        raw_reg = _env("NV_ENABLE_LOCAL_REGISTER")
        enable_local_register = (raw_reg.lower() in _TRUE) if raw_reg is not None else is_dev

    if "enable_local_login" in overrides and overrides["enable_local_login"] is not None:
        enable_local_login = bool(overrides["enable_local_login"])
    else:
        raw_ll = _env("NV_ENABLE_LOCAL_LOGIN")
        enable_local_login = (raw_ll.lower() in _TRUE) if raw_ll is not None else is_dev

    if "enable_break_glass_login" in overrides and overrides["enable_break_glass_login"] is not None:
        enable_break_glass_login = bool(overrides["enable_break_glass_login"])
    else:
        raw_bg = _env("NV_ENABLE_BREAK_GLASS_LOGIN")
        enable_break_glass_login = (raw_bg.lower() in _TRUE) if raw_bg is not None else False

    ttl_raw = pick("session_ttl_seconds", "NV_SESSION_TTL_SECONDS", int)
    session_ttl_seconds = int(ttl_raw) if ttl_raw is not None else 28800

    if "strict_production_security" in overrides and overrides["strict_production_security"] is not None:
        strict_production_security = bool(overrides["strict_production_security"])
    else:
        raw_sp = _env("NV_STRICT_PRODUCTION")
        strict_production_security = (raw_sp.lower() in _TRUE) if raw_sp is not None else False

    return ServerConfig(host=host, port=port, environment=environment, log_level=log_level,
                        reload=reload, workspace_dir=workspace_dir,
                        analysis_seconds=analysis_seconds, provision_model=provision_model,
                        eeg_storage_dir=eeg_storage_dir, require_database=require_database,
                        cors_origins=cors_origins, cookie_secure=cookie_secure,
                        session_secret=session_secret,
                        enable_local_register=enable_local_register,
                        enable_local_login=enable_local_login,
                        enable_break_glass_login=enable_break_glass_login,
                        session_ttl_seconds=session_ttl_seconds,
                        strict_production_security=strict_production_security)


__all__ = [
    "ServerEnvironment",
    "LogLevel",
    "ServerConfig",
    "StartupConfigError",
    "load_config",
    "validate_production_security",
]
