"""
CIRCUITX — Practice question generator (Part 3).

Generates practice circuits for each topic, uses the REAL solver to compute
the correct answer, then wraps the result in a question. Answers are NEVER
random — they always come from the actual MNA solver.
"""
from __future__ import annotations

import random
from dataclasses import dataclass, field
from typing import Any, Literal

from ..circuit.topology import build_graph
from ..circuit.mna import solve_mna_graph
from ..solvers.dispatcher import solve


@dataclass
class PracticeQuestion:
    question_id: str
    topic: str
    difficulty: str  # "beginner" | "intermediate" | "advanced"
    prompt: str
    circuit: dict[str, Any]
    # The actual answer, computed by the solver
    answer: dict[str, float] = field(default_factory=dict)
    answer_unit: str = ""
    answer_label: str = ""
    hint: str = ""
    tolerance: float = 0.02  # 2% relative tolerance for floating comparison
    expected_method: str = ""


def _comp(cid, kind, label, *, x=0, y=0, resistance=None, voltage=None, current=None,
          polarity="normal", direction="up", orientation="horizontal"):
    c = {
        "id": cid, "kind": kind, "label": label,
        "x": x, "y": y, "orientation": orientation,
        "polarity": polarity, "direction": direction,
        "terminals": [
            {"id": "a", "x": x - 40, "y": y},
            {"id": "b", "x": x + 40, "y": y},
        ],
    }
    if resistance is not None: c["resistance"] = resistance
    if voltage is not None: c["voltage"] = voltage
    if current is not None: c["current"] = current
    return c


def _conn(cid, fc, ft, tc, tt):
    return {"id": cid, "from": {"componentId": fc, "terminalId": ft},
            "to": {"componentId": tc, "terminalId": tt}, "waypoints": []}


def _ground(cid="gnd", x=0, y=200):
    return {
        "id": cid, "kind": "ground", "label": "GND", "x": x, "y": y,
        "orientation": "horizontal", "polarity": "normal", "direction": "up",
        "terminals": [{"id": "a", "x": x, "y": y - 40}, {"id": "b", "x": x, "y": y}],
    }


# ---------------------------------------------------------------------------
# Topic generators — each returns a PracticeQuestion
# ---------------------------------------------------------------------------

def _gen_ohms_law(difficulty: str) -> PracticeQuestion:
    if difficulty == "beginner":
        V = random.choice([6, 9, 12])
        R = random.choice([2, 3, 4])
    elif difficulty == "intermediate":
        V = random.choice([10, 15, 20])
        R = random.choice([5, 7, 11])
    else:
        V = random.choice([24, 36, 48])
        R = random.choice([13, 17, 23])
    circuit = {
        "id": "pq-ohm", "name": "Ohm's Law Practice",
        "components": [
            _comp("V1", "dc_voltage_source", "V1", voltage=V, x=100, y=100),
            _comp("R1", "resistor", "R1", resistance=R, x=240, y=100),
            _ground(x=100, y=240),
        ],
        "connections": [
            _conn("c1", "V1", "a", "R1", "a"),
            _conn("c2", "R1", "b", "V1", "b"),
            _conn("c3", "V1", "b", "gnd", "a"),
        ],
        "nodes": [], "createdAt": 0, "updatedAt": 0, "savedMethods": [],
    }
    sol = solve("ohms_law", circuit)
    I = sol.results.get("current", 0)
    return PracticeQuestion(
        question_id=f"ohm-{difficulty}-{V}-{R}",
        topic="Ohm's Law",
        difficulty=difficulty,
        prompt=f"A circuit has a DC voltage source V1 = {V} V connected across a resistor R1 = {R} Ω. "
               f"Calculate the current I flowing through the resistor.",
        circuit=circuit,
        answer={"current": I},
        answer_unit="A",
        answer_label="I (current through R1)",
        hint=f"Apply Ohm's Law: I = V / R = {V} / {R}.",
        expected_method="ohms_law",
    )


def _gen_series(difficulty: str) -> PracticeQuestion:
    if difficulty == "beginner":
        V = 12; r1, r2 = 2, 4
    elif difficulty == "intermediate":
        V = random.choice([15, 20]); r1, r2 = random.choice([3, 5]), random.choice([4, 6])
    else:
        V = random.choice([24, 30]); r1, r2 = random.choice([7, 11]), random.choice([9, 13])
    circuit = {
        "id": "pq-series", "name": "Series Practice",
        "components": [
            _comp("V1", "dc_voltage_source", "V1", voltage=V, x=100, y=100),
            _comp("R1", "resistor", "R1", resistance=r1, x=240, y=100),
            _comp("R2", "resistor", "R2", resistance=r2, x=380, y=100),
            _ground(x=100, y=240),
        ],
        "connections": [
            _conn("c1", "V1", "a", "R1", "a"),
            _conn("c2", "R1", "b", "R2", "a"),
            _conn("c3", "R2", "b", "V1", "b"),
            _conn("c4", "V1", "b", "gnd", "a"),
        ],
        "nodes": [], "createdAt": 0, "updatedAt": 0, "savedMethods": [],
    }
    sol = solve("series", circuit)
    return PracticeQuestion(
        question_id=f"series-{difficulty}-{V}-{r1}-{r2}",
        topic="Series Circuits",
        difficulty=difficulty,
        prompt=f"A voltage source V1 = {V} V is in series with R1 = {r1} Ω and R2 = {r2} Ω. "
               f"Find the current I through the circuit and the voltage V_R2 across R2.",
        circuit=circuit,
        answer={
            "current": sol.results.get("total_current", 0),
            "V_R2": sol.results.get("voltage_drops", {}).get("R2", 0),
        },
        answer_unit="A",
        answer_label="I (total current)",
        hint=f"R_eq = R1 + R2 = {r1} + {r2} = {r1+r2} Ω. Then I = V / R_eq.",
        expected_method="series",
    )


def _gen_parallel(difficulty: str) -> PracticeQuestion:
    if difficulty == "beginner":
        V = 12; r1, r2 = 6, 3
    elif difficulty == "intermediate":
        V = random.choice([15, 20]); r1, r2 = random.choice([4, 8]), random.choice([6, 12])
    else:
        V = random.choice([24, 30]); r1, r2 = random.choice([5, 10]), random.choice([15, 20])
    circuit = {
        "id": "pq-parallel", "name": "Parallel Practice",
        "components": [
            _comp("V1", "dc_voltage_source", "V1", voltage=V, x=100, y=100),
            _comp("R1", "resistor", "R1", resistance=r1, x=280, y=80),
            _comp("R2", "resistor", "R2", resistance=r2, x=280, y=180),
            _ground(x=100, y=300),
        ],
        "connections": [
            _conn("c1", "V1", "a", "R1", "a"),
            _conn("c2", "V1", "a", "R2", "a"),
            _conn("c3", "V1", "b", "R1", "b"),
            _conn("c4", "V1", "b", "R2", "b"),
            _conn("c5", "V1", "b", "gnd", "a"),
        ],
        "nodes": [], "createdAt": 0, "updatedAt": 0, "savedMethods": [],
    }
    sol = solve("parallel", circuit)
    return PracticeQuestion(
        question_id=f"parallel-{difficulty}-{V}-{r1}-{r2}",
        topic="Parallel Circuits",
        difficulty=difficulty,
        prompt=f"A voltage source V1 = {V} V is connected across R1 = {r1} Ω and R2 = {r2} Ω in parallel. "
               f"Find the total current I_total supplied by the source.",
        circuit=circuit,
        answer={"I_total": sol.results.get("voltage", 0) / (r1 * r2 / (r1 + r2))},
        answer_unit="A",
        answer_label="I_total",
        hint=f"1/R_eq = 1/{r1} + 1/{r2}. Then I_total = V / R_eq.",
        expected_method="parallel",
    )


def _gen_kcl(difficulty: str) -> PracticeQuestion:
    if difficulty == "beginner":
        I = 4; r1, r2 = 4, 4
    else:
        I = random.choice([3, 6, 9]); r1, r2 = random.choice([3, 6]), random.choice([3, 6])
    circuit = {
        "id": "pq-kcl", "name": "KCL Practice",
        "components": [
            _comp("I1", "dc_current_source", "I1", current=I, x=100, y=100),
            _comp("R1", "resistor", "R1", resistance=r1, x=240, y=100),
            _comp("R2", "resistor", "R2", resistance=r2, x=380, y=100),
            _ground(x=100, y=240),
        ],
        "connections": [
            _conn("c1", "I1", "a", "R1", "a"),
            _conn("c2", "I1", "a", "R2", "a"),
            _conn("c3", "R1", "b", "I1", "b"),
            _conn("c4", "R2", "b", "I1", "b"),
            _conn("c5", "I1", "b", "gnd", "a"),
        ],
        "nodes": [], "createdAt": 0, "updatedAt": 0, "savedMethods": [],
    }
    sol = solve("kcl", circuit)
    i_r1 = sol.results.get("branch_currents", {}).get("R1", 0)
    return PracticeQuestion(
        question_id=f"kcl-{difficulty}-{I}-{r1}-{r2}",
        topic="KCL",
        difficulty=difficulty,
        prompt=f"A current source I1 = {I} A feeds two parallel resistors R1 = {r1} Ω and R2 = {r2} Ω. "
               f"Using KCL, find the current I_R1 through R1.",
        circuit=circuit,
        answer={"I_R1": i_r1},
        answer_unit="A",
        answer_label="I_R1",
        hint=f"Current splits inversely with resistance. With equal R, split is I/2 each.",
        expected_method="kcl",
    )


def _gen_kvl(difficulty: str) -> PracticeQuestion:
    V = 12
    if difficulty == "beginner":
        r1, r2 = 3, 6
    else:
        r1 = random.choice([4, 5])
        r2 = random.choice([6, 7])
    circuit = {
        "id": "pq-kvl", "name": "KVL Practice",
        "components": [
            _comp("V1", "dc_voltage_source", "V1", voltage=V, x=100, y=100),
            _comp("R1", "resistor", "R1", resistance=r1, x=240, y=100),
            _comp("R2", "resistor", "R2", resistance=r2, x=380, y=100),
            _ground(x=100, y=240),
        ],
        "connections": [
            _conn("c1", "V1", "a", "R1", "a"),
            _conn("c2", "R1", "b", "R2", "a"),
            _conn("c3", "R2", "b", "V1", "b"),
            _conn("c4", "V1", "b", "gnd", "a"),
        ],
        "nodes": [], "createdAt": 0, "updatedAt": 0, "savedMethods": [],
    }
    sol = solve("kvl", circuit)
    i = sol.results.get("branch_currents", {}).get("R1", 0)
    return PracticeQuestion(
        question_id=f"kvl-{difficulty}-{V}-{r1}-{r2}",
        topic="KVL",
        difficulty=difficulty,
        prompt=f"In a single loop: V1 = {V} V, R1 = {r1} Ω, R2 = {r2} Ω all in series. "
               f"Using KVL, find the loop current I.",
        circuit=circuit,
        answer={"I": i},
        answer_unit="A",
        answer_label="I (loop current)",
        hint=f"KVL: V1 - I·R1 - I·R2 = 0 → I = V1 / (R1 + R2).",
        expected_method="kvl",
    )


def _gen_nodal(difficulty: str) -> PracticeQuestion:
    V = 12
    if difficulty == "beginner":
        r1, r2 = 2, 4
    else:
        r1 = random.choice([3, 5])
        r2 = random.choice([4, 6])
    circuit = {
        "id": "pq-nodal", "name": "Nodal Practice",
        "components": [
            _comp("V1", "dc_voltage_source", "V1", voltage=V, x=100, y=100),
            _comp("R1", "resistor", "R1", resistance=r1, x=240, y=100),
            _comp("R2", "resistor", "R2", resistance=r2, x=380, y=100),
            _ground(x=100, y=240),
        ],
        "connections": [
            _conn("c1", "V1", "a", "R1", "a"),
            _conn("c2", "R1", "b", "R2", "a"),
            _conn("c3", "R2", "b", "V1", "b"),
            _conn("c4", "V1", "b", "gnd", "a"),
        ],
        "nodes": [], "createdAt": 0, "updatedAt": 0, "savedMethods": [],
    }
    sol = solve("nodal", circuit)
    nvs = sol.results.get("node_voltages", {})
    # Pick the non-reference, non-source node voltage
    vals = [v for v in nvs.values() if abs(v) > 1e-6 and abs(v - V) > 1e-6]
    v_node = vals[0] if vals else 0
    return PracticeQuestion(
        question_id=f"nodal-{difficulty}-{V}-{r1}-{r2}",
        topic="Nodal Analysis",
        difficulty=difficulty,
        prompt=f"A voltage source V1 = {V} V feeds R1 = {r1} Ω in series with R2 = {r2} Ω to ground. "
               f"Using nodal analysis, find the voltage V_node at the node between R1 and R2.",
        circuit=circuit,
        answer={"V_node": v_node},
        answer_unit="V",
        answer_label="V_node",
        hint=f"Voltage divider: V_node = V1 × R2 / (R1 + R2).",
        expected_method="nodal",
    )


def _gen_mesh(difficulty: str) -> PracticeQuestion:
    # Two-mesh circuit with shared resistor
    V1, V2 = 12, 6
    if difficulty == "beginner":
        r1, rs, r2 = 2, 4, 2
    else:
        r1 = random.choice([2, 3])
        rs = random.choice([3, 5])
        r2 = random.choice([2, 4])
    circuit = {
        "id": "pq-mesh", "name": "Mesh Practice",
        "components": [
            _comp("V1", "dc_voltage_source", "V1", voltage=V1, x=80, y=100),
            _comp("R1", "resistor", "R1", resistance=r1, x=220, y=100),
            _comp("RS", "resistor", "Rs", resistance=rs, x=360, y=100),
            _comp("R2", "resistor", "R2", resistance=r2, x=500, y=100),
            _comp("V2", "dc_voltage_source", "V2", voltage=V2, x=620, y=100),
            _ground(x=80, y=260),
        ],
        "connections": [
            _conn("c1", "V1", "a", "R1", "a"),
            _conn("c2", "R1", "b", "RS", "a"),
            _conn("c3", "RS", "b", "V1", "b"),
            _conn("c4", "RS", "a", "R2", "a"),
            _conn("c5", "R2", "b", "V2", "a"),
            _conn("c6", "V2", "b", "RS", "b"),
            _conn("c7", "V1", "b", "gnd", "a"),
        ],
        "nodes": [], "createdAt": 0, "updatedAt": 0, "savedMethods": [],
    }
    sol = solve("mesh", circuit)
    i_r1 = sol.results.get("branch_currents", {}).get("R1", 0)
    return PracticeQuestion(
        question_id=f"mesh-{difficulty}-{V1}-{V2}-{r1}-{rs}-{r2}",
        topic="Mesh Analysis",
        difficulty=difficulty,
        prompt=f"Two-mesh circuit: V1 = {V1} V, R1 = {r1} Ω (left), shared Rs = {rs} Ω, "
               f"R2 = {r2} Ω (right), V2 = {V2} V. Using mesh analysis, find the current I_R1 through R1.",
        circuit=circuit,
        answer={"I_R1": i_r1},
        answer_unit="A",
        answer_label="I_R1",
        hint=f"Assign clockwise mesh currents I1 (left) and I2 (right). KVL per mesh, solve.",
        expected_method="mesh",
    )


def _gen_superposition(difficulty: str) -> PracticeQuestion:
    V1, V2 = 10, 5
    r1, r2, r3 = 2, 3, 6
    circuit = {
        "id": "pq-super", "name": "Superposition Practice",
        "components": [
            _comp("V1", "dc_voltage_source", "V1", voltage=V1, x=80, y=100),
            _comp("R1", "resistor", "R1", resistance=r1, x=220, y=100),
            _comp("R2", "resistor", "R2", resistance=r2, x=360, y=100),
            _comp("R3", "resistor", "R3", resistance=r3, x=500, y=100),
            _comp("V2", "dc_voltage_source", "V2", voltage=V2, x=620, y=100),
            _ground(x=80, y=260),
        ],
        "connections": [
            _conn("c1", "V1", "a", "R1", "a"),
            _conn("c2", "R1", "b", "R2", "a"),
            _conn("c3", "R2", "b", "R3", "a"),
            _conn("c4", "R3", "b", "V2", "a"),
            _conn("c5", "V2", "b", "V1", "b"),
            _conn("c6", "V1", "b", "gnd", "a"),
        ],
        "nodes": [], "createdAt": 0, "updatedAt": 0, "savedMethods": [],
    }
    sol = solve("superposition", circuit)
    i_r2 = sol.results.get("branch_currents", {}).get("R2", 0)
    return PracticeQuestion(
        question_id=f"super-{difficulty}-{V1}-{V2}",
        topic="Superposition",
        difficulty=difficulty,
        prompt=f"Two sources in series with resistors: V1 = {V1} V, R1 = {r1} Ω, R2 = {r2} Ω, "
               f"R3 = {r3} Ω, V2 = {V2} V. Using superposition, find the current I_R2 through R2 "
               f"when both sources are active.",
        circuit=circuit,
        answer={"I_R2": i_r2},
        answer_unit="A",
        answer_label="I_R2",
        hint=f"Turn off V2 (short), solve for I_R2 from V1. Then turn off V1, solve from V2. Sum them.",
        expected_method="superposition",
    )


def _gen_thevenin(difficulty: str) -> PracticeQuestion:
    V = 10; r1 = 4; rl = 6
    circuit = {
        "id": "pq-thev", "name": "Thevenin Practice",
        "components": [
            _comp("V1", "dc_voltage_source", "V1", voltage=V, x=80, y=100),
            _comp("R1", "resistor", "R1", resistance=r1, x=220, y=100),
            _comp("RL", "resistor", "RL", resistance=rl, x=360, y=100),
            _ground(x=80, y=260),
        ],
        "connections": [
            _conn("c1", "V1", "a", "R1", "a"),
            _conn("c2", "R1", "b", "RL", "a"),
            _conn("c3", "RL", "b", "V1", "b"),
            _conn("c4", "V1", "b", "gnd", "a"),
        ],
        "nodes": [], "createdAt": 0, "updatedAt": 0, "savedMethods": [],
    }
    sol = solve("thevenin", circuit, load_label="RL")
    return PracticeQuestion(
        question_id=f"thev-{difficulty}-{V}-{r1}-{rl}",
        topic="Thevenin",
        difficulty=difficulty,
        prompt=f"A voltage source V1 = {V} V in series with R1 = {r1} Ω feeds a load RL = {rl} Ω. "
               f"Find the Thevenin equivalent voltage V_th seen from the load terminals.",
        circuit=circuit,
        answer={
            "V_th": sol.results.get("V_th", 0),
            "R_th": sol.results.get("R_th", 0),
        },
        answer_unit="V",
        answer_label="V_th",
        hint=f"V_th = V_oc (open-circuit voltage = V1 when no current flows through R1). "
             f"R_th = R1 (with V1 deactivated → short).",
        expected_method="thevenin",
    )


def _gen_norton(difficulty: str) -> PracticeQuestion:
    V = 10; r1 = 4; rl = 6
    circuit = {
        "id": "pq-norton", "name": "Norton Practice",
        "components": [
            _comp("V1", "dc_voltage_source", "V1", voltage=V, x=80, y=100),
            _comp("R1", "resistor", "R1", resistance=r1, x=220, y=100),
            _comp("RL", "resistor", "RL", resistance=rl, x=360, y=100),
            _ground(x=80, y=260),
        ],
        "connections": [
            _conn("c1", "V1", "a", "R1", "a"),
            _conn("c2", "R1", "b", "RL", "a"),
            _conn("c3", "RL", "b", "V1", "b"),
            _conn("c4", "V1", "b", "gnd", "a"),
        ],
        "nodes": [], "createdAt": 0, "updatedAt": 0, "savedMethods": [],
    }
    sol = solve("norton", circuit, load_label="RL")
    return PracticeQuestion(
        question_id=f"norton-{difficulty}-{V}-{r1}-{rl}",
        topic="Norton",
        difficulty=difficulty,
        prompt=f"For the same circuit (V1 = {V} V, R1 = {r1} Ω, RL = {rl} Ω), find the Norton current I_N.",
        circuit=circuit,
        answer={"I_N": sol.results.get("I_N", 0)},
        answer_unit="A",
        answer_label="I_N",
        hint=f"I_N = V_th / R_th. V_th = {V} V, R_th = {r1} Ω → I_N = {V}/{r1}.",
        expected_method="norton",
    )


def _gen_mpt(difficulty: str) -> PracticeQuestion:
    V = 10; r1 = 4
    circuit = {
        "id": "pq-mpt", "name": "MPT Practice",
        "components": [
            _comp("V1", "dc_voltage_source", "V1", voltage=V, x=80, y=100),
            _comp("R1", "resistor", "R1", resistance=r1, x=220, y=100),
            _comp("RL", "resistor", "RL", resistance=r1, x=360, y=100),  # matched
            _ground(x=80, y=260),
        ],
        "connections": [
            _conn("c1", "V1", "a", "R1", "a"),
            _conn("c2", "R1", "b", "RL", "a"),
            _conn("c3", "RL", "b", "V1", "b"),
            _conn("c4", "V1", "b", "gnd", "a"),
        ],
        "nodes": [], "createdAt": 0, "updatedAt": 0, "savedMethods": [],
    }
    sol = solve("maximum_power_transfer", circuit, load_label="RL")
    return PracticeQuestion(
        question_id=f"mpt-{difficulty}-{V}-{r1}",
        topic="Maximum Power Transfer",
        difficulty=difficulty,
        prompt=f"A source V1 = {V} V with internal resistance R1 = {r1} Ω feeds a load RL. "
               f"For maximum power transfer, find the optimal load resistance R_L_opt and the "
               f"maximum power P_max delivered to it.",
        circuit=circuit,
        answer={
            "R_L_opt": sol.results.get("R_L_optimal", 0),
            "P_max": sol.results.get("P_max", 0),
        },
        answer_unit="Ω",
        answer_label="R_L_optimal",
        hint=f"Maximum power transfer requires R_L = R_th = R1 = {r1} Ω. "
             f"P_max = V_th² / (4·R_th) = {V}² / (4·{r1}).",
        expected_method="maximum_power_transfer",
    )


# Topic → generator mapping
TOPIC_GENERATORS = {
    "Ohm's Law": _gen_ohms_law,
    "Series Circuits": _gen_series,
    "Parallel Circuits": _gen_parallel,
    "KCL": _gen_kcl,
    "KVL": _gen_kvl,
    "Nodal Analysis": _gen_nodal,
    "Mesh Analysis": _gen_mesh,
    "Superposition": _gen_superposition,
    "Thevenin": _gen_thevenin,
    "Norton": _gen_norton,
    "Maximum Power Transfer": _gen_mpt,
}

# Topic → list of supported difficulties
TOPIC_DIFFICULTIES = {
    "Ohm's Law": ["beginner", "intermediate", "advanced"],
    "Series Circuits": ["beginner", "intermediate", "advanced"],
    "Parallel Circuits": ["beginner", "intermediate", "advanced"],
    "KCL": ["beginner", "intermediate"],
    "KVL": ["beginner", "intermediate"],
    "Nodal Analysis": ["beginner", "intermediate"],
    "Mesh Analysis": ["beginner", "intermediate"],
    "Superposition": ["intermediate", "advanced"],
    "Thevenin": ["intermediate", "advanced"],
    "Norton": ["intermediate", "advanced"],
    "Maximum Power Transfer": ["intermediate", "advanced"],
}


def generate_question(topic: str, difficulty: str) -> PracticeQuestion:
    """Generate a practice question for the given topic and difficulty."""
    gen = TOPIC_GENERATORS.get(topic)
    if gen is None:
        raise ValueError(f"Unknown topic: {topic}")
    return gen(difficulty)


def check_answer(question: PracticeQuestion, user_answer: float) -> dict[str, Any]:
    """Check the user's answer against the solver-computed correct answer."""
    primary_key = list(question.answer.keys())[0]
    correct = question.answer[primary_key]
    if abs(correct) < 1e-9:
        rel_err = abs(user_answer - correct)
        ok = rel_err < question.tolerance
    else:
        rel_err = abs((user_answer - correct) / correct)
        ok = rel_err < question.tolerance
    return {
        "correct": ok,
        "user_answer": user_answer,
        "correct_answer": correct,
        "relative_error": rel_err,
        "primary_key": primary_key,
        "unit": question.answer_unit,
    }
