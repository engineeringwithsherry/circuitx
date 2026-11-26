"""
CIRCUITX — Circuit request schemas for the API.
"""
from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class TerminalRef(BaseModel):
    component_id: str = Field(alias="componentId")
    terminal_id: str = Field(alias="terminalId")

    model_config = {"populate_by_name": True}


class ConnectionRef(BaseModel):
    from_: TerminalRef = Field(alias="from")
    to: TerminalRef

    model_config = {"populate_by_name": True}


class CircuitRequest(BaseModel):
    """A full circuit document as sent by the frontend."""
    id: str | None = None
    name: str | None = None
    components: list[dict[str, Any]]
    connections: list[dict[str, Any]] = []
    nodes: list[dict[str, Any]] = []
    created_at: int | None = Field(default=None, alias="createdAt")
    updated_at: int | None = Field(default=None, alias="updatedAt")

    model_config = {"populate_by_name": True}


class SolveRequest(BaseModel):
    circuit: CircuitRequest
    method_id: str
    solution_style: str = "detailed"
    load_label: str | None = None


class CompareRequest(BaseModel):
    circuit: CircuitRequest
    method_ids: list[str]
    solution_style: str = "detailed"


class ImageRecognizeRequest(BaseModel):
    image_base64: str
    mime_type: str = "image/png"


class ImageConfirmRequest(BaseModel):
    circuit: CircuitRequest
