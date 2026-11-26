"""
CIRCUITX — Part 3 dependent source tests.

Verifies all four dependent source types (VCVS, CCVS, VCCS, CCCS) solve
correctly against hand-computed expected results.
"""
from __future__ import annotations

import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest
from app.solvers.dispatcher import solve
from tests.test_solver import comp, conn, ground

TOL = 1e-4


# ---------------------------------------------------------------------------
# 1. VCVS: V_s=10V, R1=2Ω in series, VCVS gain=2 controlled by V_R1
#    V_R1 = 10 * 2/(2+R_load)... let's make it simpler:
#    Voltage divider V_s=10, R1=2, R2=3 in series. VCVS (gain μ=2) controlled
#    by V_R2 (the voltage across R2). Output across R_load=10Ω.
#    V_R2 = 10 * 3/5 = 6V. VCVS output = 2 * 6 = 12V across R_load=10Ω → I_load = 1.2A
# ---------------------------------------------------------------------------

def test_vcvs():
    # Build: V1=10V → R1=2Ω → R2=3Ω → back to V1. VCVS controlled by R2 voltage,
    # output to R_load=10Ω which is separate (its own loop with the VCVS).
    V1 = comp("V1", "dc_voltage_source", "V1", voltage=10, x=80, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=2, x=220, y=100)
    R2 = comp("R2", "resistor", "R2", resistance=3, x=360, y=100)
    G1 = ground(x=80, y=300)
    # VCVS: output 12V, controlled by R2's voltage (a=positive output, b=negative output)
    # controlFrom = R2.a (positive), controlTo = R2.b (negative)
    VCVS = {
        "id": "E1", "kind": "vcvs", "label": "E1", "x": 220, "y": 260,
        "orientation": "horizontal", "polarity": "normal", "direction": "up",
        "gain": 2,
        "controlFrom": {"componentId": "R2", "terminalId": "a"},
        "controlTo": {"componentId": "R2", "terminalId": "b"},
        "controllingComponentId": None,
        "terminals": [
            {"id": "a", "x": 180, "y": 260},
            {"id": "b", "x": 260, "y": 260},
        ],
    }
    RL = comp("RL", "resistor", "RL", resistance=10, x=360, y=260)
    G2 = ground(cid="gnd2", x=360, y=380)
    circuit = {
        "id": "vcvs", "name": "vcvs", "components": [V1, R1, R2, VCVS, RL, G1, G2],
        "connections": [
            # Left loop: V1-R1-R2-V1
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "R2", "a"),
            conn("c3", "R2", "b", "V1", "b"),
            conn("c4", "V1", "b", "gnd", "a"),
            # Right loop: VCVS.a → RL → VCVS.b
            conn("c5", "E1", "a", "RL", "a"),
            conn("c6", "RL", "b", "E1", "b"),
            conn("c7", "E1", "b", "gnd2", "a"),
        ],
    }
    sol = solve("nodal", circuit)
    assert sol.status == "success", sol.errors
    # V_R2 = 6V, VCVS output = 12V, I_RL = 12/10 = 1.2A
    i_rl = sol.results["branch_currents"]["RL"]
    assert abs(i_rl - 1.2) < TOL, f"expected I_RL=1.2A, got {i_rl}"


# ---------------------------------------------------------------------------
# 2. VCCS: injects g * V_ctrl. V_ctrl from a voltage divider.
#    V_s=10V, R1=2Ω, R2=3Ω → V_R2 = 6V. VCCS g=0.5 (Siemens) → I_out = 3A
#    This 3A flows through R_load=4Ω → V_load = 12V
# ---------------------------------------------------------------------------

def test_vccs():
    V1 = comp("V1", "dc_voltage_source", "V1", voltage=10, x=80, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=2, x=220, y=100)
    R2 = comp("R2", "resistor", "R2", resistance=3, x=360, y=100)
    G1 = ground(x=80, y=300)
    VCCS = {
        "id": "G1d", "kind": "vccs", "label": "Gd", "x": 220, "y": 260,
        "orientation": "horizontal", "polarity": "normal", "direction": "up",
        "gain": 0.5,
        "controlFrom": {"componentId": "R2", "terminalId": "a"},
        "controlTo": {"componentId": "R2", "terminalId": "b"},
        "terminals": [
            {"id": "a", "x": 180, "y": 260},
            {"id": "b", "x": 260, "y": 260},
        ],
    }
    RL = comp("RL", "resistor", "RL", resistance=4, x=360, y=260)
    G2 = ground(cid="gnd2", x=360, y=380)
    circuit = {
        "id": "vccs", "name": "vccs", "components": [V1, R1, R2, VCCS, RL, G1, G2],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "R2", "a"),
            conn("c3", "R2", "b", "V1", "b"),
            conn("c4", "V1", "b", "gnd", "a"),
            conn("c5", "G1d", "a", "RL", "a"),
            conn("c6", "RL", "b", "G1d", "b"),
            conn("c7", "G1d", "b", "gnd2", "a"),
        ],
    }
    sol = solve("nodal", circuit)
    assert sol.status == "success", sol.errors
    # V_R2 = 6V, VCCS = 0.5*6 = 3A, through RL=4Ω → V_RL = 12V
    v_rl = sol.results["branch_voltages"]["RL"]
    assert abs(v_rl - 12.0) < TOL, f"expected V_RL=12V, got {v_rl}"


# ---------------------------------------------------------------------------
# 3. CCVS: V_out = r * I_ctrl. I_ctrl through R1.
#    V_s=10V, R1=2Ω → I_R1 = 5A. CCVS r=2Ω → V_out = 10V across R_load=5Ω → I_load=2A
# ---------------------------------------------------------------------------

def test_ccvs():
    V1 = comp("V1", "dc_voltage_source", "V1", voltage=10, x=80, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=2, x=220, y=100)
    G1 = ground(x=80, y=300)
    CCVS = {
        "id": "H1", "kind": "ccvs", "label": "H1", "x": 220, "y": 260,
        "orientation": "horizontal", "polarity": "normal", "direction": "up",
        "gain": 2,
        "controllingComponentId": "R1",
        "controlFrom": None, "controlTo": None,
        "terminals": [
            {"id": "a", "x": 180, "y": 260},
            {"id": "b", "x": 260, "y": 260},
        ],
    }
    RL = comp("RL", "resistor", "RL", resistance=5, x=360, y=260)
    G2 = ground(cid="gnd2", x=360, y=380)
    circuit = {
        "id": "ccvs", "name": "ccvs", "components": [V1, R1, CCVS, RL, G1, G2],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "V1", "b"),
            conn("c3", "V1", "b", "gnd", "a"),
            conn("c4", "H1", "a", "RL", "a"),
            conn("c5", "RL", "b", "H1", "b"),
            conn("c6", "H1", "b", "gnd2", "a"),
        ],
    }
    sol = solve("nodal", circuit)
    assert sol.status == "success", sol.errors
    # I_R1 = 10/2 = 5A, CCVS = 2*5 = 10V, I_RL = 10/5 = 2A
    i_rl = sol.results["branch_currents"]["RL"]
    assert abs(i_rl - 2.0) < TOL, f"expected I_RL=2A, got {i_rl}"


# ---------------------------------------------------------------------------
# 4. CCCS: I_out = β * I_ctrl. I_ctrl through R1.
#    V_s=10V, R1=2Ω → I_R1 = 5A. CCCS β=0.4 → I_out = 2A through R_load=3Ω → V_load=6V
# ---------------------------------------------------------------------------

def test_cccs():
    V1 = comp("V1", "dc_voltage_source", "V1", voltage=10, x=80, y=100)
    R1 = comp("R1", "resistor", "R1", resistance=2, x=220, y=100)
    G1 = ground(x=80, y=300)
    CCCS = {
        "id": "F1", "kind": "cccs", "label": "F1", "x": 220, "y": 260,
        "orientation": "horizontal", "polarity": "normal", "direction": "up",
        "gain": 0.4,
        "controllingComponentId": "R1",
        "controlFrom": None, "controlTo": None,
        "terminals": [
            {"id": "a", "x": 180, "y": 260},
            {"id": "b", "x": 260, "y": 260},
        ],
    }
    RL = comp("RL", "resistor", "RL", resistance=3, x=360, y=260)
    G2 = ground(cid="gnd2", x=360, y=380)
    circuit = {
        "id": "cccs", "name": "cccs", "components": [V1, R1, CCCS, RL, G1, G2],
        "connections": [
            conn("c1", "V1", "a", "R1", "a"),
            conn("c2", "R1", "b", "V1", "b"),
            conn("c3", "V1", "b", "gnd", "a"),
            conn("c4", "F1", "a", "RL", "a"),
            conn("c5", "RL", "b", "F1", "b"),
            conn("c6", "F1", "b", "gnd2", "a"),
        ],
    }
    sol = solve("nodal", circuit)
    assert sol.status == "success", sol.errors
    # I_R1 = 5A, CCCS = 0.4*5 = 2A, V_RL = 2*3 = 6V
    v_rl = sol.results["branch_voltages"]["RL"]
    assert abs(v_rl - 6.0) < TOL, f"expected V_RL=6V, got {v_rl}"


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
