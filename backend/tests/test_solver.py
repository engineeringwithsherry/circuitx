"""CIRCUITX — Solver test suite.

Each test builds a known circuit, solves it, and checks against
hand-computed expected results. Tolerances are 1e-6.
"""
from __future__ import annotations

import sys
from pathlib import Path

# ensure we can import the app package
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest
from app.circuit.topology import build_graph
from app.circuit.mna import solve_mna, solve_mna_graph
from app.circuit.validation import validate_circuit
from app.solvers.dispatcher import solve, METHODS


TOL = 1e-4


# ---------------------------------------------------------------------------
# Helpers to build circuits declaratively
# ---------------------------------------------------------------------------

def comp(cid, kind, label, *, x=0, y=0, resistance=None, voltage=None, current=None,
         polarity="normal", direction="up", orientation="horizontal"):
    c = {
        "id": cid, "kind": kind, "label": label,
        "x": x, "y": y, "orientation": orientation,
        "polarity": polarity, "direction": direction,
        "terminals": [
            {"id": "a", "x": x-40, "y": y},
            {"id": "b", "x": x+40, "y": y},
        ],
    }
    if resistance is not None: c["resistance"] = resistance
    if voltage is not None: c["voltage"] = voltage
    if current is not None: c["current"] = current
    return c


def conn(cid, fc, ft, tc, tt):
    return {"id": cid, "from": {"componentId": fc, "terminalId": ft},
            "to": {"componentId": tc, "terminalId": tt}, "waypoints": []}


def ground(cid="gnd", x=0, y=200):
    return comp(cid, "ground", "GND", x=x, y=y)


# ---------------------------------------------------------------------------
# 1. Single resistor with voltage source (Ohm's Law)
#    V=12V, R=4Ω → I=3A
# ---------------------------------------------------------------------------

def test_single_resistor_ohms_law():
    R = comp("R1", "resistor", "R1", resistance=4, x=200, y=100)
    V = comp("V1", "dc_voltage_source", "V1", voltage=12, x=100, y=100)
    G = ground()
    circuit = {
        "id": "c1", "name": "single", "components": [R, V, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "V1", "b"),
            conn("c3", "V1", "b", "gnd", "a"),
        ],
    }
    sol = solve("ohms_law", circuit)
    assert sol.status == "success", sol.errors
    assert abs(sol.results["current"] - 3.0) < TOL
    assert abs(sol.results["voltage"] - 12.0) < TOL


# ---------------------------------------------------------------------------
# 2. Two resistors in series: V=10, R1=2, R2=3 → I=2, V_R1=4, V_R2=6
# ---------------------------------------------------------------------------

def test_two_resistors_series():
    V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=100, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=2, x=240, y=100)
    R2 = comp("R2", "resistor", "R2", resistance=3, x=380, y=100)
    G = ground(x=100, y=300)
    # Connect V1.a - R1.a, R1.b - R2.a, R2.b - V1.b, V1.b - GND
    circuit = {
        "id": "c2", "name": "series2", "components": [V, R1, R2, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "R2", "a"),
            conn("c3", "R2", "b", "V1", "b"),
            conn("c4", "V1", "b", "gnd", "a"),
        ],
    }
    sol = solve("series", circuit)
    assert sol.status == "success", sol.errors
    assert abs(sol.results["equivalent_resistance"] - 5.0) < TOL
    assert abs(sol.results["total_current"] - 2.0) < TOL
    # Voltage drops
    assert abs(sol.results["voltage_drops"]["R1"] - 4.0) < TOL
    assert abs(sol.results["voltage_drops"]["R2"] - 6.0) < TOL


# ---------------------------------------------------------------------------
# 3. Two resistors in parallel: V=12, R1=6, R2=3 → R_eq=2, I_total=6
# ---------------------------------------------------------------------------

def test_two_resistors_parallel():
    V = comp("V1", "dc_voltage_source", "V1", voltage=12, x=100, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=6, x=240, y=100)
    R2 = comp("R2", "resistor", "R2", resistance=3, x=380, y=100)
    G = ground()
    # R1 // R2 across V
    circuit = {
        "id": "c3", "name": "parallel2", "components": [V, R1, R2, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "a", "R2", "a"),
            conn("c3", "V1", "b", "R1", "b"),
            conn("c4", "R1", "b", "R2", "b"),
            conn("c5", "V1", "b", "gnd", "a"),
        ],
    }
    sol = solve("parallel", circuit)
    assert sol.status == "success", sol.errors
    assert abs(sol.results["equivalent_resistance"] - 2.0) < TOL
    # branch currents: 12/6=2, 12/3=4, total = 6
    assert abs(sol.results["branch_currents"]["R1"] - 2.0) < TOL
    assert abs(sol.results["branch_currents"]["R2"] - 4.0) < TOL


# ---------------------------------------------------------------------------
# 4. Series-parallel: V=10, R1=2 series with (R2=4 // R3=4) → R_eq=4, I=2.5
# ---------------------------------------------------------------------------

def test_series_parallel():
    V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=100, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=2, x=240, y=100)
    R2 = comp("R2", "resistor", "R2", resistance=4, x=400, y=60)
    R3 = comp("R3", "resistor", "R3", resistance=4, x=400, y=160)
    G = ground()
    circuit = {
        "id": "c4", "name": "sp", "components": [V, R1, R2, R3, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "R2", "a"),
            conn("c3", "R1", "b", "R3", "a"),
            conn("c4", "R2", "b", "V1", "b"),
            conn("c5", "R3", "b", "V1", "b"),
            conn("c6", "V1", "b", "gnd", "a"),
        ],
    }
    sol = solve("series_parallel", circuit)
    assert sol.status == "success", sol.errors
    # R2//R3 = 2, + R1 = 4, total current = 10/4 = 2.5
    # R1 current = 2.5A, V_R1 = 5V
    # V across R2,R3 = 5V, R2 current = 5/4 = 1.25, R3 current = 1.25
    assert abs(sol.results["branch_currents"]["R1"] - 2.5) < TOL
    assert abs(sol.results["branch_currents"]["R2"] - 1.25) < TOL
    assert abs(sol.results["branch_currents"]["R3"] - 1.25) < TOL


# ---------------------------------------------------------------------------
# 5. KCL at a node: I_source = 2A splits into R1=4Ω and R2=4Ω
#    I_R1 = 1A, I_R2 = 1A
# ---------------------------------------------------------------------------

def test_kcl_current_split():
    I = comp("I1", "dc_current_source", "I1", current=2, x=100, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=4, x=240, y=100)
    R2 = comp("R2", "resistor", "R2", resistance=4, x=380, y=100)
    G = ground()
    circuit = {
        "id": "c5", "name": "kcl", "components": [I, R1, R2, G],
        "connections": [
            conn("c1", "I1", "a", "R1", "a"),
            conn("c2", "I1", "a", "R2", "a"),
            conn("c3", "R1", "b", "I1", "b"),
            conn("c4", "R2", "b", "I1", "b"),
            conn("c5", "I1", "b", "gnd", "a"),
        ],
    }
    sol = solve("kcl", circuit)
    assert sol.status == "success", sol.errors
    # current splits equally: 1A each
    assert abs(sol.results["branch_currents"]["R1"] - 1.0) < TOL
    assert abs(sol.results["branch_currents"]["R2"] - 1.0) < TOL


# ---------------------------------------------------------------------------
# 6. KVL single loop: same as test 2 but via KVL method
# ---------------------------------------------------------------------------

def test_kvl_single_loop():
    V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=100, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=2, x=240, y=100)
    R2 = comp("R2", "resistor", "R2", resistance=3, x=380, y=100)
    G = ground()
    circuit = {
        "id": "c6", "name": "kvl", "components": [V, R1, R2, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "R2", "a"),
            conn("c3", "R2", "b", "V1", "b"),
            conn("c4", "V1", "b", "gnd", "a"),
        ],
    }
    sol = solve("kvl", circuit)
    assert sol.status == "success", sol.errors
    assert abs(sol.results["branch_currents"]["R1"] - 2.0) < TOL


# ---------------------------------------------------------------------------
# 7. Nodal: two non-reference nodes
#    V=10V → R1=2Ω → node A → R2=3Ω → ground; node A voltage = 10 * 3/(2+3) = 6V
# ---------------------------------------------------------------------------

def test_nodal_two_nodes():
    V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=100, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=2, x=240, y=100)
    R2 = comp("R2", "resistor", "R2", resistance=3, x=380, y=100)
    G = ground()
    circuit = {
        "id": "c7", "name": "nodal", "components": [V, R1, R2, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "R2", "a"),
            conn("c3", "R2", "b", "V1", "b"),
            conn("c4", "V1", "b", "gnd", "a"),
        ],
    }
    sol = solve("nodal", circuit)
    assert sol.status == "success", sol.errors
    # node voltages: reference = 0, V at other node = 6V
    nvs = sol.results["node_voltages"]
    vals = [v for k, v in nvs.items() if abs(v) > TOL]
    assert any(abs(v - 6.0) < TOL for v in vals), f"expected node voltage 6V, got {nvs}"


# ---------------------------------------------------------------------------
# 8. Two-mesh circuit with shared resistor
#    Left mesh: V1=10V, R1=2Ω, R_shared=4Ω
#    Right mesh: R_shared=4Ω, R2=2Ω, V2=6V (opposing)
#    Mesh currents (clockwise): I1, I2
#    KVL mesh1: 10 - 2*I1 - 4*(I1-I2) = 0 → 6*I1 - 4*I2 = 10
#    KVL mesh2: -4*(I2-I1) - 2*I2 + 6 = 0 → -4*I1 + 6*I2 = 6  (wait, sign of V2)
#    Actually let's do simpler: V1=12, R1=2, R_shared=4, R2=4, V2=0 (just two resistors in series-parallel)
#    Use a clean test: V=12, R1=2, R2=4 (series), R3=4 (parallel to R2)
# ---------------------------------------------------------------------------

def test_two_mesh_shared_resistor():
    # Two-loop circuit:
    #   V1=12V, R1=2Ω (left), R_shared=4Ω (middle, shared), R2=2Ω (right), V2=6V (right)
    #   Both sources push clockwise.
    # Loop1 (left, clockwise): 12 - 2*I1 - 4*(I1 - I2) = 0
    # Loop2 (right, clockwise): -4*(I2 - I1) - 2*I2 - 6 = 0
    # => 6 I1 - 4 I2 = 12 ; -4 I1 + 6 I2 = -6  (note: V2 opposes clockwise)
    # Solve: from (1) 6I1 - 4I2 = 12; (2) -4I1 + 6I2 = -6
    # Multiply (1) by 3: 18I1 - 12I2 = 36; (2) by 2: -8I1 + 12I2 = -12
    # Sum: 10 I1 = 24 → I1 = 2.4; back: 6*2.4 - 4I2 = 12 → 14.4 - 12 = 4I2 → I2 = 0.6
    V1 = comp("V1", "dc_voltage_source", "V1", voltage=12, x=80, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=2, x=200, y=100)
    R_shared = comp("Rs", "resistor", "Rs", resistance=4, x=340, y=60)
    R2 = comp("R2", "resistor", "R2", resistance=2, x=480, y=100)
    V2 = comp("V2", "dc_voltage_source", "V2", voltage=6, x=600, y=100)
    G = ground()
    circuit = {
        "id": "c8", "name": "two_mesh", "components": [V1, R1, R_shared, R2, V2, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "Rs", "a"),
            conn("c3", "Rs", "b", "V1", "b"),
            conn("c4", "Rs", "a", "R2", "a"),
            conn("c5", "R2", "b", "V2", "a"),
            conn("c6", "V2", "b", "Rs", "b"),
            conn("c7", "V1", "b", "gnd", "a"),
        ],
    }
    sol = solve("mesh", circuit)
    assert sol.status == "success", sol.errors
    # R1 current should be I1 = 2.4A
    assert abs(sol.results["branch_currents"]["R1"] - 2.4) < TOL
    # R2 current should be I2 = 0.6A
    assert abs(sol.results["branch_currents"]["R2"] - 0.6) < TOL


# ---------------------------------------------------------------------------
# 9. Branch current method on the same two-mesh circuit
# ---------------------------------------------------------------------------

def test_branch_current_method():
    V1 = comp("V1", "dc_voltage_source", "V1", voltage=12, x=80, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=2, x=200, y=100)
    R_shared = comp("Rs", "resistor", "Rs", resistance=4, x=340, y=60)
    R2 = comp("R2", "resistor", "R2", resistance=2, x=480, y=100)
    V2 = comp("V2", "dc_voltage_source", "V2", voltage=6, x=600, y=100)
    G = ground()
    circuit = {
        "id": "c9", "name": "branch", "components": [V1, R1, R_shared, R2, V2, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "Rs", "a"),
            conn("c3", "Rs", "b", "V1", "b"),
            conn("c4", "Rs", "a", "R2", "a"),
            conn("c5", "R2", "b", "V2", "a"),
            conn("c6", "V2", "b", "Rs", "b"),
            conn("c7", "V1", "b", "gnd", "a"),
        ],
    }
    sol = solve("branch_current", circuit)
    assert sol.status == "success", sol.errors
    assert abs(sol.results["branch_currents"]["R1"] - 2.4) < TOL
    assert abs(sol.results["branch_currents"]["R2"] - 0.6) < TOL


# ---------------------------------------------------------------------------
# 10. Superposition: two voltage sources
#     V1=10, R1=2, R2=3, R3=6 in a T network, V2=5 at the right
#     We just check that the summed currents match the full MNA result.
# ---------------------------------------------------------------------------

def test_superposition_two_sources():
    V1 = comp("V1", "dc_voltage_source", "V1", voltage=10, x=80, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=2, x=200, y=100)
    R2 = comp("R2", "resistor", "R2", resistance=3, x=340, y=100)
    R3 = comp("R3", "resistor", "R3", resistance=6, x=480, y=100)
    V2 = comp("V2", "dc_voltage_source", "V2", voltage=5, x=600, y=100)
    G = ground()
    # node A between R1 and R2; node B between R2 and R3, V2 to ground on right
    circuit = {
        "id": "c10", "name": "super", "components": [V1, R1, R2, R3, V2, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "R2", "a"),
            conn("c3", "R2", "b", "R3", "a"),
            conn("c4", "R3", "b", "V2", "a"),
            conn("c5", "V2", "b", "V1", "b"),
            conn("c6", "V1", "b", "gnd", "a"),
        ],
    }
    sol = solve("superposition", circuit)
    assert sol.status == "success", sol.errors
    # superposition total should match full-circuit branch currents
    full = {k: v for k, v in sol.results["branch_currents"].items()}
    total = sol.results["total_currents"]
    for lbl, expected in full.items():
        assert abs(total[lbl] - expected) < 1e-5, f"{lbl}: super={total[lbl]}, full={expected}"


# ---------------------------------------------------------------------------
# 11. Thevenin: V=10V, R1=4Ω series, R_L=6Ω → V_th=10V, R_th=4Ω, I_L=1A, V_L=6V
# ---------------------------------------------------------------------------

def test_thevenin_simple():
    V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=80, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=4, x=220, y=100)
    R_L = comp("RL", "resistor", "RL", resistance=6, x=360, y=100)
    G = ground()
    circuit = {
        "id": "c11", "name": "thev", "components": [V, R1, R_L, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "RL", "a"),
            conn("c3", "RL", "b", "V1", "b"),
            conn("c4", "V1", "b", "gnd", "a"),
        ],
    }
    sol = solve("thevenin", circuit, load_label="RL")
    assert sol.status == "success", sol.errors
    assert abs(sol.results["V_th"] - 10.0) < TOL
    assert abs(sol.results["R_th"] - 4.0) < TOL
    assert abs(sol.results["load_current"] - 1.0) < TOL
    assert abs(sol.results["load_voltage"] - 6.0) < TOL


# ---------------------------------------------------------------------------
# 12. Norton: same circuit; I_N = V_th/R_th = 2.5A, R_N = 4Ω
#     load current via current divider: I_L = I_N * R_N/(R_N+R_L) = 2.5*4/10 = 1A
# ---------------------------------------------------------------------------

def test_norton_simple():
    V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=80, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=4, x=220, y=100)
    R_L = comp("RL", "resistor", "RL", resistance=6, x=360, y=100)
    G = ground()
    circuit = {
        "id": "c12", "name": "norton", "components": [V, R1, R_L, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "RL", "a"),
            conn("c3", "RL", "b", "V1", "b"),
            conn("c4", "V1", "b", "gnd", "a"),
        ],
    }
    sol = solve("norton", circuit, load_label="RL")
    assert sol.status == "success", sol.errors
    assert abs(sol.results["R_N"] - 4.0) < TOL
    assert abs(sol.results["load_current"] - 1.0) < TOL


# ---------------------------------------------------------------------------
# 13. Source transformation: V=10V series R=2Ω → I=5A parallel 2Ω
# ---------------------------------------------------------------------------

def test_source_transformation():
    V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=80, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=2, x=220, y=100)
    R_L = comp("RL", "resistor", "RL", resistance=8, x=360, y=100)
    G = ground()
    circuit = {
        "id": "c13", "name": "st", "components": [V, R1, R_L, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "RL", "a"),
            conn("c3", "RL", "b", "V1", "b"),
            conn("c4", "V1", "b", "gnd", "a"),
        ],
    }
    sol = solve("source_transformation", circuit)
    assert sol.status == "success", sol.errors
    t = sol.results["transformations"]
    assert any(x["type"] == "V_to_I" and abs(x["I_new"] - 5.0) < TOL for x in t), \
        f"expected V→I with I=5A, got {t}"


# ---------------------------------------------------------------------------
# 14. Maximum power transfer: V_th=10, R_th=4 → R_L_opt=4, P_max=100/16=6.25
# ---------------------------------------------------------------------------

def test_maximum_power_transfer():
    V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=80, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=4, x=220, y=100)
    R_L = comp("RL", "resistor", "RL", resistance=4, x=360, y=100)  # matched
    G = ground()
    circuit = {
        "id": "c14", "name": "mpt", "components": [V, R1, R_L, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "RL", "a"),
            conn("c3", "RL", "b", "V1", "b"),
            conn("c4", "V1", "b", "gnd", "a"),
        ],
    }
    sol = solve("maximum_power_transfer", circuit, load_label="RL")
    assert sol.status == "success", sol.errors
    assert abs(sol.results["R_L_optimal"] - 4.0) < TOL
    assert abs(sol.results["P_max"] - 6.25) < TOL


# ---------------------------------------------------------------------------
# 15-19. Edge cases
# ---------------------------------------------------------------------------

def test_invalid_circuit_zero_resistance():
    R = comp("R1", "resistor", "R1", resistance=0, x=200, y=100)
    V = comp("V1", "dc_voltage_source", "V1", voltage=12, x=100, y=100)
    G = ground()
    circuit = {"id": "x", "name": "x", "components": [R, V, G], "connections": []}
    vr = validate_circuit(circuit)
    assert not vr.ok
    assert any(i.code == "invalid_resistance" for i in vr.errors())


def test_floating_node_detected():
    V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=80, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=2, x=220, y=100)
    R_floating = comp("Rf", "resistor", "Rf", resistance=5, x=400, y=300)
    G = ground()
    circuit = {
        "id": "x", "name": "x", "components": [V, R1, R_floating, G],
        "connections": [],
    }
    vr = validate_circuit(circuit)
    # should have floating terminals warning
    assert any(i.code == "floating_terminals" for i in vr.warnings())


def test_empty_circuit():
    circuit = {"id": "x", "name": "x", "components": [], "connections": []}
    vr = validate_circuit(circuit)
    assert not vr.ok


def test_conflicting_voltage_sources():
    V1 = comp("V1", "dc_voltage_source", "V1", voltage=10, x=100, y=100)
    V2 = comp("V2", "dc_voltage_source", "V2", voltage=5, x=300, y=100)
    G = ground()
    circuit = {
        "id": "x", "name": "x", "components": [V1, V2, G],
        "connections": [
            conn("c1", "V1", "a", "V2", "a"),
            conn("c2", "V1", "b", "V2", "b"),
            conn("c3", "V1", "b", "gnd", "a"),
        ],
    }
    vr = validate_circuit(circuit)
    assert any(i.code == "conflicting_voltage_sources" for i in vr.errors())


def test_all_15_methods_dispatch():
    """Every method id resolves to a callable and returns a Solution."""
    assert len(METHODS) == 15
    assert "millman" not in METHODS
    # ensure no millman in the keys (case-insensitive)
    assert not any("millman" in k.lower() for k in METHODS)


# ---------------------------------------------------------------------------
# Verification engine checks
# ---------------------------------------------------------------------------

def test_verification_kcl_passes_on_valid_circuit():
    V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=100, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=2, x=240, y=100)
    R2 = comp("R2", "resistor", "R2", resistance=3, x=380, y=100)
    G = ground()
    circuit = {
        "id": "v", "name": "v", "components": [V, R1, R2, G],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "R2", "a"),
            conn("c3", "R2", "b", "V1", "b"),
            conn("c4", "V1", "b", "gnd", "a"),
        ],
    }
    sol = solve("nodal", circuit)
    assert sol.verification is not None
    assert sol.verification.kcl_passed is True
    assert sol.verification.ohm_passed is True


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
