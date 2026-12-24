"""Structured logging helpers. Secrets/URIs are never logged (spec §24.10)."""

import logging
import sys

_initialized = False


def setup_logging(level: str = "INFO") -> None:
    global _initialized
    if _initialized:
        return
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(logging.Formatter("%(asctime)s | %(levelname)-8s | %(name)s | %(message)s"))
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level.upper())
    _initialized = True


def get_logger(name: str) -> logging.Logger:
    return logging.getLogger(name)
