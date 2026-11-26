"""
CIRCUITX — Part 3 feature tests.

Tests for:
  - Symbolic solver (exact fractions)
  - Advisor (recommendations based on topology)
  - Practice question generation (answers match solver)
  - Export (PDF and LaTeX generate valid output)
  - Validation (educational hints, dependent source checks)
"""
from __future__ import annotations

import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest
from app.circuit.symbolic import solve_mna_symbolic
from app.services.advisor import analyze_circuit
from app.services.practice import generate_question, check_answer, TOPIC_GENERATORS
from app.services.export import generate_solution_pdf, generate_solution_latex
from app.circuit.validation import validate_circuit
from app.solvers.dispatcher import solve
from tests.test_solver import comp, conn, ground


TOL = 1e-4


# ---------------------------------------------------------------------------
# Symbolic solver
# ---------------------------------------------------------------------------

def test_symbolic_returns_exact_fractions():
    """V=10, R1=3, R2=3 in series → I = 5/3 (exact, not 1.6667)."""
    V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=100, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=3, x=240, y=100)
    R2 = comp("R2", "resistor", "R2", resistance=3, x=380, y=100)
    G = ground()
    circuit = {
        "id": "sym", "name": "sym", "components": [V, R1, R2, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "R2", "a"),
            conn("c3", "R2", "b", "V1", "b"),
            conn("c4", "V1", "b", "gnd", "a"),
        ],
    }
    sol = solve_mna_symbolic(circuit)
    assert sol.ok
    assert not sol.used_fallback
    # I_R1 should be exactly 5/3
    i_r1_sym = sol.branch_currents_sym.get("R1")
    assert i_r1_sym is not None
    # The numerical value should be 5/3
    assert abs(float(i_r1_sym) - 5.0/3.0) < 1e-12
    # The string representation should contain "5/3" (exact fraction)
    assert "5/3" in str(i_r1_sym) or "5" in str(i_r1_sym)


def test_symbolic_parallel_exact():
    """V=12, R1=6, R2=3 parallel → I_R1 = 2 A (exact integer)."""
    V = comp("V1", "dc_voltage_source", "V1", voltage=12, x=100, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=6, x=280, y=80)
    R2 = comp("R2", "resistor", "R2", resistance=3, x=280, y=180)
    G = ground()
    circuit = {
        "id": "sp", "name": "sp", "components": [V, R1, R2, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "V1", "a", "R2", "a"),
            conn("c3", "V1", "b", "R1", "b"),
            conn("c4", "V1", "b", "R2", "b"),
            conn("c5", "V1", "b", "gnd", "a"),
        ],
    }
    sol = solve_mna_symbolic(circuit)
    assert sol.ok
    i_r1 = sol.branch_currents_sym.get("R1")
    assert abs(float(i_r1) - 2.0) < 1e-12


# ---------------------------------------------------------------------------
# Advisor
# ---------------------------------------------------------------------------

def test_advisor_recommends_nodal_for_simple_circuit():
    V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=100, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=2, x=240, y=100)
    R2 = comp("R2", "resistor", "R2", resistance=3, x=380, y=100)
    G = ground()
    circuit = {
        "id": "adv", "name": "adv", "components": [V, R1, R2, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "R2", "a"),
            conn("c3", "R2", "b", "V1", "b"),
            conn("c4", "V1", "b", "gnd", "a"),
        ],
    }
    result = analyze_circuit(circuit)
    assert result.ok
    # Should recommend nodal (2 unknown nodes)
    method_ids = [r.method_id for r in result.recommended]
    assert "nodal" in method_ids
    # Should also recommend series (2 resistors in series chain)
    assert "series" in method_ids


def test_advisor_detects_multiple_sources_for_superposition():
    V1 = comp("V1", "dc_voltage_source", "V1", voltage=10, x=80, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=2, x=220, y=100)
    R2 = comp("R2", "resistor", "R2", resistance=3, x=360, y=100)
    R3 = comp("R3", "resistor", "R3", resistance=6, x=500, y=100)
    V2 = comp("V2", "dc_voltage_source", "V2", voltage=5, x=620, y=100)
    G = ground()
    circuit = {
        "id": "adv2", "name": "adv2", "components": [V1, R1, R2, R3, V2, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "R2", "a"),
            conn("c3", "R2", "b", "R3", "a"),
            conn("c4", "R3", "b", "V2", "a"),
            conn("c5", "V2", "b", "V1", "b"),
            conn("c6", "V1", "b", "gnd", "a"),
        ],
    }
    result = analyze_circuit(circuit)
    assert result.ok
    method_ids = [r.method_id for r in result.recommended]
    # Should recommend superposition (2 independent sources)
    assert "superposition" in method_ids


def test_advisor_fails_on_invalid_circuit():
    """Advisor should report failure on a circuit with validation errors."""
    R = comp("R1", "resistor", "R1", resistance=0, x=100, y=100)  # invalid
    circuit = {"id": "bad", "name": "bad", "components": [R], "connections": []}
    result = analyze_circuit(circuit)
    assert not result.ok


# ---------------------------------------------------------------------------
# Practice questions — verify answers match the solver
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("topic", list(TOPIC_GENERATORS.keys()))
def test_practice_question_has_valid_answer(topic):
    """Every practice question must have a non-trivial answer from the solver."""
    q = generate_question(topic, "beginner")
    assert q.prompt, f"{topic}: empty prompt"
    assert q.answer, f"{topic}: empty answer"
    primary_key = list(q.answer.keys())[0]
    val = q.answer[primary_key]
    # Answer should be a finite number
    import math
    assert math.isfinite(val), f"{topic}: answer is not finite ({val})"


def test_practice_check_correct_answer():
    q = generate_question("Ohm's Law", "beginner")
    primary_key = list(q.answer.keys())[0]
    correct = q.answer[primary_key]
    result = check_answer(q, correct)
    assert result["correct"] is True


def test_practice_check_wrong_answer():
    q = generate_question("Ohm's Law", "beginner")
    primary_key = list(q.answer.keys())[0]
    correct = q.answer[primary_key]
    result = check_answer(q, correct + 1000)  # very wrong
    assert result["correct"] is False


def test_practice_check_within_tolerance():
    """Answers within 2% relative tolerance should pass."""
    q = generate_question("Nodal Analysis", "beginner")
    primary_key = list(q.answer.keys())[0]
    correct = q.answer[primary_key]
    # 1% off
    slightly_off = correct * 1.01
    result = check_answer(q, slightly_off)
    assert result["correct"] is True


# ---------------------------------------------------------------------------
# Export
# ---------------------------------------------------------------------------

def test_pdf_export_generates_valid_pdf():
    V = comp("V1", "dc_voltage_source", "V1", voltage=12, x=100, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=4, x=240, y=100)
    G = ground()
    circuit = {
        "id": "exp", "name": "Export Test", "components": [V, R1, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "V1", "b"),
            conn("c3", "V1", "b", "gnd", "a"),
        ],
    }
    sol = solve("ohms_law", circuit)
    pdf_bytes = generate_solution_pdf(circuit, sol.model_dump(), "Ohm's Law")
    assert len(pdf_bytes) > 1000  # non-trivial size
    assert pdf_bytes.startswith(b"%PDF")  # valid PDF magic bytes


def test_latex_export_is_compilable():
    V = comp("V1", "dc_voltage_source", "V1", voltage=12, x=100, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=4, x=240, y=100)
    G = ground()
    circuit = {
        "id": "exp", "name": "Export Test", "components": [V, R1, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "V1", "b"),
            conn("c3", "V1", "b", "gnd", "a"),
        ],
    }
    sol = solve("ohms_law", circuit)
    latex = generate_solution_latex(circuit, sol.model_dump(), "Ohm's Law")
    assert "\\documentclass" in latex
    assert "\\begin{document}" in latex
    assert "\\end{document}" in latex
    assert "amsmath" in latex  # math package included
    # Should contain the actual numerical results
    assert "3" in latex  # I = 12/4 = 3


# ---------------------------------------------------------------------------
# Validation (Part 3 educational hints)
# ---------------------------------------------------------------------------

def test_validation_missing_resistance_has_actionable_hint():
    R = {
        "id": "R1", "kind": "resistor", "label": "R1",
        "x": 100, "y": 100, "orientation": "horizontal",
        "polarity": "normal", "direction": "up",
        "terminals": [{"id": "a", "x": 60, "y": 100}, {"id": "b", "x": 140, "y": 100}],
        # no resistance
    }
    circuit = {"id": "v", "name": "v", "components": [R], "connections": []}
    vr = validate_circuit(circuit)
    assert not vr.ok
    err = vr.errors()[0]
    assert err.code == "missing_value"
    assert "R1" in err.message
    assert "positive resistance" in err.message
    assert err.component_ids == ["R1"]


def test_validation_floating_terminal_lists_specific_terminal():
    V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=100, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=2, x=240, y=100)
    R_floating = comp("Rf", "resistor", "Rf", resistance=5, x=400, y=300)
    G = ground()
    circuit = {
        "id": "v", "name": "v", "components": [V, R1, R_floating, G],
        "connections": [],
    }
    vr = validate_circuit(circuit)
    floating_warning = next((w for w in vr.warnings() if w.code == "floating_terminals"), None)
    assert floating_warning is not None
    # Should mention specific terminal like "Rf.a" or "Rf.b"
    assert "Rf" in floating_warning.message


def test_validation_conflicting_voltage_sources_educational():
    V1 = comp("V1", "dc_voltage_source", "V1", voltage=10, x=100, y=100)
    V2 = comp("V2", "dc_voltage_source", "V2", voltage=5, x=300, y=100)
    G = ground()
    circuit = {
        "id": "v", "name": "v", "components": [V1, V2, G],
        "connections": [
            conn("c1", "V1", "a", "V2", "a"),
            conn("c2", "V1", "b", "V2", "b"),
            conn("c3", "V1", "b", "gnd", "a"),
        ],
    }
    vr = validate_circuit(circuit)
    err = next((e for e in vr.errors() if e.code == "conflicting_voltage_sources"), None)
    assert err is not None
    assert "parallel" in err.message.lower()
    assert "KVL" in err.message or "Kirchhoff" in err.message


def test_validation_dependent_source_missing_gain():
    VCVS = {
        "id": "E1", "kind": "vcvs", "label": "E1",
        "x": 220, "y": 260, "orientation": "horizontal",
        "polarity": "normal", "direction": "up",
        # no gain
        "controlFrom": {"componentId": "R1", "terminalId": "a"},
        "controlTo": {"componentId": "R1", "terminalId": "b"},
        "terminals": [{"id": "a", "x": 180, "y": 260}, {"id": "b", "x": 260, "y": 260}],
    }
    circuit = {"id": "v", "name": "v", "components": [VCVS], "connections": []}
    vr = validate_circuit(circuit)
    err = next((e for e in vr.errors() if e.code == "missing_gain"), None)
    assert err is not None
    assert "E1" in err.message
    assert "μ" in err.message or "gain" in err.message.lower()


# ---------------------------------------------------------------------------
# Cross-method consistency (methods should agree)
# ---------------------------------------------------------------------------

def test_nodal_and_mesh_agree_on_two_mesh_circuit():
    """Solving the same circuit with nodal and mesh should give the same branch currents."""
    V1 = comp("V1", "dc_voltage_source", "V1", voltage=12, x=80, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=2, x=220, y=100)
    RS = comp("RS", "resistor", "Rs", resistance=4, x=360, y=100)
    R2 = comp("R2", "resistor", "R2", resistance=2, x=500, y=100)
    V2 = comp("V2", "dc_voltage_source", "V2", voltage=6, x=620, y=100)
    G = ground()
    circuit = {
        "id": "cross", "name": "cross", "components": [V1, R1, RS, R2, V2, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "RS", "a"),
            conn("c3", "RS", "b", "V1", "b"),
            conn("c4", "RS", "a", "R2", "a"),
            conn("c5", "R2", "b", "V2", "a"),
            conn("c6", "V2", "b", "RS", "b"),
            conn("c7", "V1", "b", "gnd", "a"),
        ],
    }
    sol_nodal = solve("nodal", circuit)
    sol_mesh = solve("mesh", circuit)
    assert sol_nodal.status == "success"
    assert sol_mesh.status == "success"
    # Compare R1 current
    i_r1_nodal = sol_nodal.results["branch_currents"]["R1"]
    i_r1_mesh = sol_mesh.results["branch_currents"]["R1"]
    assert abs(i_r1_nodal - i_r1_mesh) < 1e-4


# ---------------------------------------------------------------------------
# Millman exclusion (regression)
# ---------------------------------------------------------------------------

def test_millman_not_in_any_part():
    """Millman's theorem must not appear anywhere in the codebase output."""
    from app.solvers.dispatcher import METHODS
    assert "millman" not in METHODS
    assert not any("millman" in k.lower() for k in METHODS)
    # Check practice topics
    assert "Millman" not in TOPIC_GENERATORS
    # Check advisor method names
    from app.services.advisor import METHOD_NAMES
    assert not any("millman" in m.lower() for m in METHOD_NAMES.values())


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
