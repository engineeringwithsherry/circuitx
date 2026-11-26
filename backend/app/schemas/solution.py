"""
CIRCUITX — Unified solver result schema (Pydantic).

All 15 analysis methods return a Solution matching this schema.
"""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class Step(BaseModel):
    title: str
    explanation: str | None = None
    equations: list[str] = Field(default_factory=list)
    substitutions: list[str] = Field(default_factory=list)
    calculations: list[str] = Field(default_factory=list)
    result: str | None = None  # human-readable summary of this step's outcome


class VerificationResult(BaseModel):
    kcl_passed: bool | None = None
    kvl_passed: bool | None = None
    ohm_passed: bool | None = None
    power_balance_passed: bool | None = None
    notes: list[str] = Field(default_factory=list)
    max_residual: float | None = None


class Solution(BaseModel):
    analysis_method: str
    status: Literal["success", "error", "partial"]
    circuit_id: str | None = None
    circuit_name: str | None = None
    detected_nodes: int | None = None
    detected_branches: int | None = None
    reference_node: int | None = None
    given_values: dict[str, float] = Field(default_factory=dict)
    assumptions: list[str] = Field(default_factory=list)
    steps: list[Step] = Field(default_factory=list)
    results: dict[str, Any] = Field(default_factory=dict)
    # results typically contains:
    #   node_voltages: {node_index: volts}
    #   branch_currents: {label: amps}
    #   branch_voltages: {label: volts}
    #   branch_powers: {label: watts}
    #   equivalent_resistance: ohms (where applicable)
    #   load_current, load_voltage, load_power (theorems)
    verification: VerificationResult | None = None
    warnings: list[str] = Field(default_factory=list)
    errors: list[str] = Field(default_factory=list)
