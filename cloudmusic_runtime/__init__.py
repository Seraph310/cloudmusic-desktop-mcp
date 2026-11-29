"""Packaged, fixed scripts used to inspect the official client runtime."""

from importlib.resources import files

RUNTIME_SCRIPT = files(__package__).joinpath("client_runtime.js").read_text(encoding="utf-8")
