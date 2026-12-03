"""CLI entrypoint for `python -m backend.persistence_platform.db`."""

from __future__ import annotations

from .config import main

if __name__ == "__main__":
    raise SystemExit(main())
