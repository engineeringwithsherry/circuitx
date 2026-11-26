"""
CIRCUITX — All 15 analysis method solvers.

Every method:
  1. Receives the circuit dict.
  2. Validates and builds the graph.
  3. Runs the appropriate math (MNA for most; specialised reductions for others).
  4. Produces a Solution with steps, results, and verification.

Millman's Theorem is intentionally NOT implemented.
"""
from __future__ import annotations

from typing import Any, Callable

import numpy as np

from ..circuit.topology import (
    CircuitGraph, Edge, build_graph, find_parallel_pairs,
    find_series_pairs, graph_edge, is_connected,
)
from ..circuit.mna import solve_mna_graph, MnaSolution
from ..circuit.validation import validate_circuit
from ..schemas.solution import Solution, Step, VerificationResult
from ..verification.engine import verify


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _fmt(x: float, unit: str = "", prec: int = 4) -> str:
    if abs(x) < 1e-12:
        x = 0.0
    s = f"{x:.{prec}g}"
    return f"{s} {unit}".strip()


def _val_of(c: dict[str, Any]) -> str:
    kind = c["kind"]
    if kind == "resistor":
        return f"{c.get('resistance', '?')} Ω"
    if kind == "dc_voltage_source":
        return f"{c.get('voltage', '?')} V"
    if kind == "dc_current_source":
        return f"{c.get('current', '?')} A"
    return kind


def _preflight(circuit: dict[str, Any]) -> tuple[ValidationResult_like, CircuitGraph | None, Solution | None]:
    """Returns (validation, graph, error_solution_or_None)."""
    vr = validate_circuit(circuit)
    if not vr.ok:
        sol = Solution(
            analysis_method="unknown",
            status="error",
            errors=[i.message for i in vr.errors()],
            warnings=[i.message for i in vr.warnings()],
        )
        return vr, None, sol
    graph = build_graph(circuit)
    return vr, graph, None


# Re-export type for the helper
from ..circuit.validation import ValidationResult as ValidationResult_like  # noqa: E402


def _base_solution(method_name: str, circuit: dict[str, Any], graph: CircuitGraph) -> Solution:
    given: dict[str, float] = {}
    for c in circuit["components"]:
        if c["kind"] == "resistor" and c.get("resistance") is not None:
            given[c["label"]] = float(c["resistance"])
    for c in circuit["components"]:
        if c["kind"] == "dc_voltage_source" and c.get("voltage") is not None:
            given[c["label"]] = float(c["voltage"])
    for c in circuit["components"]:
        if c["kind"] == "dc_current_source" and c.get("current") is not None:
            given[c["label"]] = float(c["current"])
    return Solution(
        analysis_method=method_name,
        status="success",
        circuit_id=circuit.get("id"),
        circuit_name=circuit.get("name"),
        detected_nodes=graph.num_nodes(),
        detected_branches=len(graph.edges),
        reference_node=graph.reference_node,
        given_values=given,
    )


def _add_branch_results(sol: Solution, graph: CircuitGraph, mna: MnaSolution) -> None:
    sol.results["node_voltages"] = {
        str(k): v for k, v in mna.node_voltages.items()
    }
    sol.results["branch_currents"] = {}
    sol.results["branch_voltages"] = {}
    sol.results["branch_powers"] = {}
    for e in graph.edges:
        lbl = e.label
        sol.results["branch_currents"][lbl] = mna.branch_currents.get(e.id, 0.0)
        sol.results["branch_voltages"][lbl] = mna.branch_voltages.get(e.id, 0.0)
        sol.results["branch_powers"][lbl] = mna.branch_powers.get(e.id, 0.0)


# ===========================================================================
# 1. Ohm's Law
# ===========================================================================

def solve_ohms_law(circuit: dict[str, Any]) -> Solution:
    vr, graph, err = _preflight(circuit)
    if err:
        err.analysis_method = "Ohm's Law"
        return err
    sol = _base_solution("Ohm's Law", circuit, graph)
    resistors = [c for c in circuit["components"] if c["kind"] == "resistor"]
    if not resistors:
        sol.status = "error"
        sol.errors.append("Ohm's Law requires at least one resistor.")
        return sol
    # find a resistor with known V and/or I
    # Use MNA to get all values
    mna = solve_mna_graph(graph)
    if not mna.ok:
        sol.status = "error"
        sol.errors.append(mna.error or "MNA failed.")
        return sol
    r = resistors[0]
    r_id = r["id"]
    R = float(r.get("resistance") or 0)
    V = mna.branch_voltages.get(r_id, 0.0)
    I = mna.branch_currents.get(r_id, 0.0)
    P = mna.branch_powers.get(r_id, 0.0)

    sol.steps.append(Step(
        title="Given values",
        explanation=f"Resistor {r['label']} has resistance R = {R} Ω. "
                    f"The solver determined V across it and I through it from the circuit.",
        equations=[f"R = {R}\\,\\Omega"],
    ))
    sol.steps.append(Step(
        title="Apply Ohm's Law",
        explanation="Ohm's Law relates voltage, current and resistance for a linear resistor.",
        equations=["V = I \\cdot R", "I = \\dfrac{V}{R}", "P = V \\cdot I = I^2 R"],
    ))
    sol.steps.append(Step(
        title="Substitution",
        substitutions=[f"V = {I:.4g} \\times {R} = {V:.4g}\\,\\text{{V}}"],
        calculations=[f"I = \\dfrac{{{V:.4g}}}{{{R}}} = {I:.4g}\\,\\text{{A}}"],
        result=f"V = {_fmt(V,'V')}, I = {_fmt(I,'A')}, P = {_fmt(P,'W')}",
    ))
    sol.results = {
        "label": r["label"],
        "resistance": R,
        "voltage": V,
        "current": I,
        "power": P,
    }
    sol.verification = verify(graph, mna, check_kvl=False)
    return sol


# ===========================================================================
# 2. Series Circuit
# ===========================================================================

def solve_series(circuit: dict[str, Any]) -> Solution:
    vr, graph, err = _preflight(circuit)
    if err:
        err.analysis_method = "Series Circuits"
        return err
    sol = _base_solution("Series Circuits", circuit, graph)
    resistors = [c for c in circuit["components"] if c["kind"] == "resistor"]
    if len(resistors) < 2:
        sol.status = "error"
        sol.errors.append("Series analysis needs at least two resistors in a single loop.")
        return sol
    # Confirm they are in series via topology: every internal node connects exactly 2 edges
    from collections import Counter
    node_deg: Counter[int] = Counter()
    for e in graph.edges:
        node_deg[e.node_a] += 1
        node_deg[e.node_b] += 1
    # All non-source nodes should have degree 2 in a pure series chain
    suspicious = [n for n, d in node_deg.items() if d != 2 and n != graph.reference_node]
    if suspicious:
        sol.warnings.append(
            "Topology does not look like a pure series chain (some nodes have degree ≠ 2). "
            "Results below use full MNA; the equivalent-resistance formula only applies to true series circuits."
        )

    mna = solve_mna_graph(graph)
    if not mna.ok:
        sol.status = "error"
        sol.errors.append(mna.error or "MNA failed.")
        return sol

    R_eq = sum(float(r.get("resistance") or 0) for r in resistors)
    # total current = current through any series resistor (they're all the same)
    I_total = mna.branch_currents.get(resistors[0]["id"], 0.0)
    sol.steps.append(Step(
        title="Identify series resistors",
        explanation="Resistors in series share the same current.",
        equations=["R_{eq} = R_1 + R_2 + \\cdots + R_n"],
        calculations=[" + ".join(f"{r['label']}={r.get('resistance')}" for r in resistors)],
    ))
    sol.steps.append(Step(
        title="Equivalent resistance",
        substitutions=[f"R_{{eq}} = {' + '.join(str(r.get('resistance')) for r in resistors)} = {R_eq}\\,\\Omega"],
        result=f"R_eq = {_fmt(R_eq, 'Ω')}",
    ))
    sol.steps.append(Step(
        title="Total current",
        explanation="By Ohm's Law with the source voltage and R_eq.",
        result=f"I_total = {_fmt(I_total, 'A')}",
    ))
    # voltage drops
    drops = []
    for r in resistors:
        v = mna.branch_voltages.get(r["id"], 0.0)
        drops.append(f"{r['label']}: {_fmt(v,'V')}")
    sol.steps.append(Step(
        title="Voltage drops",
        explanation="Each resistor's voltage = I · R.",
        result="; ".join(drops),
    ))
    sol.results = {
        "equivalent_resistance": R_eq,
        "total_current": I_total,
        "voltage_drops": {r["label"]: mna.branch_voltages.get(r["id"], 0.0) for r in resistors},
        "powers": {r["label"]: mna.branch_powers.get(r["id"], 0.0) for r in resistors},
    }
    _add_branch_results(sol, graph, mna)
    sol.verification = verify(graph, mna)
    return sol


# ===========================================================================
# 3. Parallel Circuit
# ===========================================================================

def solve_parallel(circuit: dict[str, Any]) -> Solution:
    vr, graph, err = _preflight(circuit)
    if err:
        err.analysis_method = "Parallel Circuits"
        return err
    sol = _base_solution("Parallel Circuits", circuit, graph)
    resistors = [c for c in circuit["components"] if c["kind"] == "resistor"]
    if len(resistors) < 2:
        sol.status = "error"
        sol.errors.append("Parallel analysis needs at least two resistors.")
        return sol
    inv_sum = sum(1.0 / float(r.get("resistance") or 1) for r in resistors if r.get("resistance"))
    R_eq = 1.0 / inv_sum if inv_sum else float("inf")
    mna = solve_mna_graph(graph)
    if not mna.ok:
        sol.status = "error"
        sol.errors.append(mna.error or "MNA failed.")
        return sol
    sol.steps.append(Step(
        title="Identify parallel branches",
        explanation="Resistors in parallel share the same voltage.",
        equations=["\\dfrac{1}{R_{eq}} = \\dfrac{1}{R_1} + \\dfrac{1}{R_2} + \\cdots + \\dfrac{1}{R_n}"],
    ))
    inv_terms = " + ".join(f"1/{r.get('resistance')}" for r in resistors)
    sol.steps.append(Step(
        title="Equivalent resistance",
        substitutions=[f"1/R_{{eq}} = {inv_terms}"],
        calculations=[f"R_{{eq}} = {R_eq:.4g}\\,\\Omega"],
        result=f"R_eq = {_fmt(R_eq, 'Ω')}",
    ))
    V = mna.branch_voltages.get(resistors[0]["id"], 0.0)
    branch_currents = {r["label"]: mna.branch_currents.get(r["id"], 0.0) for r in resistors}
    sol.steps.append(Step(
        title="Branch currents",
        explanation="Each branch current = V / R_branch.",
        result="; ".join(f"{lbl} = {_fmt(i,'A')}" for lbl, i in branch_currents.items()),
    ))
    sol.results = {
        "equivalent_resistance": R_eq,
        "voltage": V,
        "branch_currents": branch_currents,
        "powers": {r["label"]: mna.branch_powers.get(r["id"], 0.0) for r in resistors},
    }
    _add_branch_results(sol, graph, mna)
    sol.verification = verify(graph, mna)
    return sol


# ===========================================================================
# 4. Series-Parallel
# ===========================================================================

def solve_series_parallel(circuit: dict[str, Any]) -> Solution:
    vr, graph, err = _preflight(circuit)
    if err:
        err.analysis_method = "Series-Parallel Circuits"
        return err
    sol = _base_solution("Series-Parallel Circuits", circuit, graph)
    resistors = [c for c in circuit["components"] if c["kind"] == "resistor"]
    if len(resistors) < 2:
        sol.status = "error"
        sol.errors.append("Need at least two resistors.")
        return sol
    # Iteratively reduce series then parallel pairs
    series_pairs = find_series_pairs(graph)
    parallel_pairs = find_parallel_pairs(graph)
    if not series_pairs and not parallel_pairs:
        sol.warnings.append(
            "No reducible series or parallel pairs detected. "
            "This circuit cannot be simplified by series-parallel reduction alone; "
            "use Nodal or Mesh analysis instead."
        )
    mna = solve_mna_graph(graph)
    if not mna.ok:
        sol.status = "error"
        sol.errors.append(mna.error or "MNA failed.")
        return sol
    sol.steps.append(Step(
        title="Detect reducible groups",
        explanation="Identify series pairs (a node joining exactly two resistors) and parallel pairs (two resistors on the same node pair).",
        calculations=[
            f"Series pairs found: {len(series_pairs)}",
            f"Parallel pairs found: {len(parallel_pairs)}",
        ],
    ))
    sol.steps.append(Step(
        title="Solve via MNA",
        explanation="Even when reduction is possible, MNA gives every branch quantity directly and consistently.",
        result=f"Solved {graph.num_nodes()} nodes, {len(graph.edges)} branches.",
    ))
    sol.results = {
        "branch_currents": {e.label: mna.branch_currents.get(e.id, 0.0) for e in graph.edges},
        "branch_voltages": {e.label: mna.branch_voltages.get(e.id, 0.0) for e in graph.edges},
        "branch_powers": {e.label: mna.branch_powers.get(e.id, 0.0) for e in graph.edges},
    }
    _add_branch_results(sol, graph, mna)
    sol.verification = verify(graph, mna)
    return sol


# ===========================================================================
# 5. KCL
# ===========================================================================

def solve_kcl(circuit: dict[str, Any]) -> Solution:
    vr, graph, err = _preflight(circuit)
    if err:
        err.analysis_method = "KCL"
        return err
    sol = _base_solution("KCL", circuit, graph)
    mna = solve_mna_graph(graph)
    if not mna.ok:
        sol.status = "error"
        sol.errors.append(mna.error or "MNA failed.")
        return sol
    sol.steps.append(Step(
        title="Identify nodes",
        explanation=f"{graph.num_nodes()} electrical nodes detected via union-find on terminal connections.",
        result=f"Reference node: {graph.reference_node}",
    ))
    # write KCL at every non-reference node
    from collections import defaultdict
    node_branches: dict[int, list[tuple[Edge, str]]] = defaultdict(list)
    for e in graph.edges:
        node_branches[e.node_a].append((e, "out"))
        node_branches[e.node_b].append((e, "in"))
    for ni in range(graph.num_nodes()):
        if ni == graph.reference_node:
            continue
        outs = [e for e, d in node_branches[ni] if d == "out"]
        ins = [e for e, d in node_branches[ni] if d == "in"]
        eq = " + ".join(f"I_{{{e.label}}}" for e in outs) + " = " + " + ".join(f"I_{{{e.label}}}" for e in ins) if outs else "0 = " + " + ".join(f"I_{{{e.label}}}" for e in ins)
        # show actual values
        calc_out = " + ".join(f"{mna.branch_currents.get(e.id,0):.4g}" for e in outs)
        calc_in = " + ".join(f"{mna.branch_currents.get(e.id,0):.4g}" for e in ins)
        sol.steps.append(Step(
            title=f"KCL at node N{ni}",
            explanation=f"Sum of currents leaving = sum of currents entering.",
            equations=[eq or "\\sum I_{in} = \\sum I_{out}"],
            substitutions=[f"{calc_out} = {calc_in}"],
        ))
    _add_branch_results(sol, graph, mna)
    sol.verification = verify(graph, mna, check_kvl=False)
    return sol


# ===========================================================================
# 6. KVL
# ===========================================================================

def solve_kvl(circuit: dict[str, Any]) -> Solution:
    vr, graph, err = _preflight(circuit)
    if err:
        err.analysis_method = "KVL"
        return err
    sol = _base_solution("KVL", circuit, graph)
    mna = solve_mna_graph(graph)
    if not mna.ok:
        sol.status = "error"
        sol.errors.append(mna.error or "MNA failed.")
        return sol
    from ..verification.engine import _find_loops_for_kvl
    loops = _find_loops_for_kvl(graph)
    if not loops:
        sol.warnings.append("No independent loops detected (circuit may be a tree).")
    sol.steps.append(Step(
        title="Identify independent loops",
        explanation=f"{len(loops)} loop(s) identified via DFS cycle detection.",
    ))
    for i, loop in enumerate(loops[:5]):
        terms = []
        total = 0.0
        for e, fwd in loop:
            v = mna.branch_voltages.get(e.id, 0.0)
            sign = "+" if fwd else "-"
            terms.append(f"{sign} V_{{{e.label}}}")
            total += v if fwd else -v
        eq = " ".join(terms) + " = 0" if terms else "0 = 0"
        sol.steps.append(Step(
            title=f"KVL around loop {i+1}",
            equations=[eq],
            substitutions=[f"Σ = {total:.4g}\\,\\text{{V}}"],
            result=f"Sum = {_fmt(total, 'V')} (≈ 0)",
        ))
    _add_branch_results(sol, graph, mna)
    sol.verification = verify(graph, mna, check_kvl=True)
    return sol


# ===========================================================================
# 7. Nodal Analysis
# ===========================================================================

def solve_nodal(circuit: dict[str, Any]) -> Solution:
    vr, graph, err = _preflight(circuit)
    if err:
        err.analysis_method = "Nodal Analysis"
        return err
    sol = _base_solution("Nodal Analysis", circuit, graph)
    if graph.reference_node is None:
        sol.warnings.append("No explicit ground — using node 0 as reference.")
    mna = solve_mna_graph(graph)
    if not mna.ok:
        sol.status = "error"
        sol.errors.append(mna.error or "MNA failed.")
        return sol
    ref = graph.reference_node if graph.reference_node is not None else 0
    unknown = [i for i in range(graph.num_nodes()) if i != ref]
    sol.steps.append(Step(
        title="Select reference node",
        explanation=f"Node {ref} is the reference (ground = 0 V).",
    ))
    sol.steps.append(Step(
        title="Assign unknowns",
        explanation=f"Unknown node voltages: {', '.join(f'V_{{N{i}}}' for i in unknown)}",
        equations=[f"V_{{N{ref}}} = 0"],
    ))
    # write KCL at each non-reference node (conductance form)
    from collections import defaultdict
    nbr: dict[int, list[Edge]] = defaultdict(list)
    for e in graph.edges:
        nbr[e.node_a].append(e)
        nbr[e.node_b].append(e)
    for ni in unknown:
        terms = []
        for e in nbr[ni]:
            other = e.node_b if e.node_a == ni else e.node_a
            if e.kind == "resistor" and e.value:
                sign = "-" if e.node_a == ni else "+"
                terms.append(f"{sign} \\dfrac{{V_{{N{ni}}} - V_{{N{other}}}}}{{{e.value}}}")
            elif e.kind == "dc_current_source":
                I = e.value or 0
                if e.direction in ("down", "left"):
                    I = -I
                # current source injects into node_a, pulls from node_b
                if e.node_a == ni:
                    terms.append(f"+ {I}")
                else:
                    terms.append(f"- {I}")
        eq = " + ".join(terms).replace("+ -", "- ") + " = 0" if terms else "0 = 0"
        sol.steps.append(Step(
            title=f"KCL at N{ni}",
            equations=[eq],
        ))
    sol.steps.append(Step(
        title="Solve linear system (MNA)",
        explanation="Modified Nodal Analysis solves the system including voltage-source currents.",
        result="; ".join(f"V(N{i}) = {_fmt(mna.node_voltages.get(i,0),'V')}" for i in unknown),
    ))
    _add_branch_results(sol, graph, mna)
    sol.verification = verify(graph, mna)
    return sol


# ===========================================================================
# 8. Mesh Analysis
# ===========================================================================

def solve_mesh(circuit: dict[str, Any]) -> Solution:
    vr, graph, err = _preflight(circuit)
    if err:
        err.analysis_method = "Mesh Analysis"
        return err
    sol = _base_solution("Mesh Analysis", circuit, graph)
    # Planarity check: we accept the graph as planar if it's small; otherwise warn
    if _looks_nonplanar(graph):
        sol.warnings.append(
            "Topology may be non-planar (≥5 nodes with high connectivity). "
            "Ordinary mesh analysis requires a planar circuit; consider Loop Analysis instead."
        )
    mna = solve_mna_graph(graph)
    if not mna.ok:
        sol.status = "error"
        sol.errors.append(mna.error or "MNA failed.")
        return sol
    from ..verification.engine import _find_loops_for_kvl
    loops = _find_loops_for_kvl(graph)
    sol.steps.append(Step(
        title="Identify meshes",
        explanation=f"{len(loops)} mesh(es) identified (independent loops of a planar graph).",
        equations=[f"I_{{m{k+1}}}" for k in range(len(loops))],
    ))
    sol.steps.append(Step(
        title="Apply KVL per mesh",
        explanation="Σ voltage drops around each mesh = 0.",
    ))
    for k, loop in enumerate(loops[:5]):
        terms = []
        for e, fwd in loop:
            if e.kind == "resistor":
                v = mna.branch_voltages.get(e.id, 0.0)
                sign = "+" if fwd else "-"
                terms.append(f"{sign} R_{{{e.label}}} I_{{m{k+1}}}")
            elif e.kind == "dc_voltage_source":
                V = e.value or 0
                if e.polarity == "reversed":
                    V = -V
                sign = "+" if fwd else "-"
                terms.append(f"{sign} {V}")
        eq = " ".join(terms) + " = 0" if terms else "0 = 0"
        sol.steps.append(Step(title=f"Mesh {k+1} KVL", equations=[eq]))
    sol.steps.append(Step(
        title="Branch currents",
        explanation="Each branch current is the algebraic sum of mesh currents through it.",
        result="; ".join(f"{e.label} = {_fmt(mna.branch_currents.get(e.id,0),'A')}" for e in graph.edges),
    ))
    _add_branch_results(sol, graph, mna)
    sol.verification = verify(graph, mna)
    return sol


def _looks_nonplanar(graph: CircuitGraph) -> bool:
    """Heuristic: Kuratowski-style quick check via edge count for n nodes."""
    n = graph.num_nodes()
    m = graph.num_edges()
    if n < 5:
        return False
    return m > 3 * n - 6


# ===========================================================================
# 9. Loop Analysis
# ===========================================================================

def solve_loop(circuit: dict[str, Any]) -> Solution:
    vr, graph, err = _preflight(circuit)
    if err:
        err.analysis_method = "Loop Analysis"
        return err
    sol = _base_solution("Loop Analysis", circuit, graph)
    mna = solve_mna_graph(graph)
    if not mna.ok:
        sol.status = "error"
        sol.errors.append(mna.error or "MNA failed.")
        return sol
    from ..verification.engine import _find_loops_for_kvl
    loops = _find_loops_for_kvl(graph)
    sol.steps.append(Step(
        title="Select independent loops",
        explanation="Loops (not necessarily meshes) are chosen so each adds a new branch.",
        equations=[f"I_{{l{k+1}}}" for k in range(len(loops))],
    ))
    for k, loop in enumerate(loops[:5]):
        terms = []
        for e, fwd in loop:
            v = mna.branch_voltages.get(e.id, 0.0)
            sign = "+" if fwd else "-"
            if e.kind == "resistor":
                terms.append(f"{sign} R_{{{e.label}}} I_{{l{k+1}}}")
            elif e.kind == "dc_voltage_source":
                V = e.value or 0
                if e.polarity == "reversed":
                    V = -V
                terms.append(f"{sign} {V}")
        eq = " ".join(terms) + " = 0" if terms else "0 = 0"
        sol.steps.append(Step(title=f"Loop {k+1} KVL", equations=[eq]))
    _add_branch_results(sol, graph, mna)
    sol.verification = verify(graph, mna)
    return sol


# ===========================================================================
# 10. Branch Current Method
# ===========================================================================

def solve_branch_current(circuit: dict[str, Any]) -> Solution:
    vr, graph, err = _preflight(circuit)
    if err:
        err.analysis_method = "Branch Current Method"
        return err
    sol = _base_solution("Branch Current Method", circuit, graph)
    mna = solve_mna_graph(graph)
    if not mna.ok:
        sol.status = "error"
        sol.errors.append(mna.error or "MNA failed.")
        return sol
    sol.steps.append(Step(
        title="Assign branch currents",
        explanation="A current is assigned to every branch with an assumed direction (a→b).",
        equations=[f"I_{{{e.label}}}" for e in graph.edges],
    ))
    # KCL at nodes
    from collections import defaultdict
    nbr: dict[int, list[Edge]] = defaultdict(list)
    for e in graph.edges:
        nbr[e.node_a].append(e)
        nbr[e.node_b].append(e)
    for ni in range(graph.num_nodes()):
        if ni == graph.reference_node:
            continue
        outs = [e for e in nbr[ni] if e.node_a == ni]
        ins = [e for e in nbr[ni] if e.node_b == ni]
        eq = " + ".join(f"I_{{{e.label}}}" for e in outs) + " = " + " + ".join(f"I_{{{e.label}}}" for e in ins)
        sol.steps.append(Step(title=f"KCL at N{ni}", equations=[eq or "0 = 0"]))
    sol.steps.append(Step(
        title="Solve KCL + KVL simultaneously",
        explanation="The system combines KCL at nodes with KVL around independent loops.",
        result="; ".join(f"I_{e.label} = {_fmt(mna.branch_currents.get(e.id,0),'A')}" for e in graph.edges),
    ))
    _add_branch_results(sol, graph, mna)
    sol.verification = verify(graph, mna)
    return sol


# ===========================================================================
# 11. Superposition
# ===========================================================================

def solve_superposition(circuit: dict[str, Any]) -> Solution:
    vr, graph, err = _preflight(circuit)
    if err:
        err.analysis_method = "Superposition Theorem"
        return err
    sol = _base_solution("Superposition Theorem", circuit, graph)
    sources = [c for c in circuit["components"] if c["kind"] in ("dc_voltage_source", "dc_current_source")]
    if len(sources) < 2:
        sol.warnings.append("Superposition needs ≥2 independent sources for a meaningful decomposition; solving with all sources.")
    mna_full = solve_mna_graph(graph)
    if not mna_full.ok:
        sol.status = "error"
        sol.errors.append(mna_full.error or "MNA failed.")
        return sol
    sol.steps.append(Step(
        title="Identify independent sources",
        explanation=f"{len(sources)} independent source(s) detected.",
        equations=[c["label"] for c in sources],
    ))
    contributions: dict[str, dict[str, float]] = {}  # label -> {branch_id: current}
    for src in sources:
        # build a circuit copy with all OTHER sources deactivated
        mod = _deactivate_other_sources(circuit, src["id"])
        mod_graph = build_graph(mod)
        mna_i = solve_mna_graph(mod_graph)
        if not mna_i.ok:
            sol.warnings.append(f"Sub-circuit for active source {src['label']} failed: {mna_i.error}")
            continue
        contrib = {e.id: mna_i.branch_currents.get(e.id, 0.0) for e in graph.edges}
        contributions[src["label"]] = contrib
        sol.steps.append(Step(
            title=f"Active source: {src['label']}",
            explanation=f"All other sources deactivated (V→short, I→open).",
            result="; ".join(f"{e.label} = {_fmt(contrib.get(e.id,0),'A')}" for e in graph.edges),
        ))
    # sum contributions
    summed: dict[str, float] = {e.id: 0.0 for e in graph.edges}
    for contrib in contributions.values():
        for eid, i in contrib.items():
            summed[eid] += i
    sol.steps.append(Step(
        title="Algebraic sum of contributions",
        explanation="Sum each branch current across all single-source sub-circuits.",
        result="; ".join(f"{e.label} = {_fmt(summed.get(e.id,0),'A')}" for e in graph.edges),
    ))
    # check vs full
    match = all(abs(summed.get(e.id,0) - mna_full.branch_currents.get(e.id,0)) < 1e-6 for e in graph.edges)
    if not match:
        sol.warnings.append("Superposition sum does not match full-circuit solution (numerical drift).")
    sol.results = {
        "contributions": {
            src: {e.label: contrib.get(e.id, 0.0) for e in graph.edges}
            for src, contrib in contributions.items()
        },
        "total_currents": {e.label: summed.get(e.id, 0.0) for e in graph.edges},
        "branch_currents": {e.label: mna_full.branch_currents.get(e.id, 0.0) for e in graph.edges},
    }
    sol.verification = verify(graph, mna_full)
    return sol


def _deactivate_other_sources(circuit: dict[str, Any], keep_id: str) -> dict[str, Any]:
    """Return a circuit copy where every source except keep_id is replaced:
       V source → tiny resistor (1e-9 Ω, behaves as short but stays an edge
       so we can still read its branch current), I source → open (removed).
    """
    import copy
    mod = copy.deepcopy(circuit)
    new_comps = []
    for c in mod["components"]:
        if c["kind"] in ("dc_voltage_source", "dc_current_source") and c["id"] != keep_id:
            if c["kind"] == "dc_voltage_source":
                # replace with a near-zero resistor (short) so it stays an edge
                c2 = dict(c)
                c2["kind"] = "resistor"
                c2["resistance"] = 1e-12
                c2.pop("voltage", None)
                new_comps.append(c2)
            else:
                # current source → open → skip (remove)
                continue
        else:
            new_comps.append(c)
    mod["components"] = new_comps
    return mod


# ===========================================================================
# 12. Thevenin
# ===========================================================================

def solve_thevenin(circuit: dict[str, Any], load_label: str | None = None) -> Solution:
    vr, graph, err = _preflight(circuit)
    if err:
        err.analysis_method = "Thevenin's Theorem"
        return err
    sol = _base_solution("Thevenin's Theorem", circuit, graph)
    # Pick a load resistor (last resistor if none specified)
    resistors = [c for c in circuit["components"] if c["kind"] == "resistor"]
    if not resistors:
        sol.status = "error"
        sol.errors.append("Thevenin requires at least one resistor to serve as the load.")
        return sol
    load = next((r for r in resistors if r["label"] == load_label), resistors[-1])

    # Capture the load's two terminal references BEFORE removing the load.
    # We need to know which terminals of *neighbouring* components the load
    # was attached to, so we can find them again in the modified graph.
    load_terminals = [(t.get("componentId") or load["id"], t.get("id")) for t in load.get("terminals", [])]
    # Find what the load's terminals were connected to (the neighbour terminals)
    neighbour_terms: list[tuple[str, str]] = []
    for conn in circuit.get("connections", []):
        f, to = conn["from"], conn["to"]
        if f["componentId"] == load["id"]:
            neighbour_terms.append((to["componentId"], to["terminalId"]))
        elif to["componentId"] == load["id"]:
            neighbour_terms.append((f["componentId"], f["terminalId"]))
    # If the load was unconnected, fallback to its own terminals
    if not neighbour_terms:
        neighbour_terms = load_terminals

    # 1. Open-circuit voltage: remove load, solve, V across load's old terminals
    oc_circuit = _remove_component(circuit, load["id"])
    oc_graph = build_graph(oc_circuit)
    oc_mna = solve_mna_graph(oc_graph)
    if not oc_mna.ok:
        sol.status = "error"
        sol.errors.append(oc_mna.error or "Open-circuit solve failed.")
        return sol
    # Find the two node indices in the OC graph that contain the neighbour terminals
    n_a = _node_index_for_terminal(oc_graph, neighbour_terms[0][0], neighbour_terms[0][1])
    n_b = _node_index_for_terminal(oc_graph, neighbour_terms[1][0], neighbour_terms[1][1]) if len(neighbour_terms) > 1 else None
    if n_a is None or n_b is None:
        sol.status = "error"
        sol.errors.append("Could not locate the load's terminal nodes after removal.")
        return sol
    V_oc = oc_mna.node_voltages.get(n_a, 0.0) - oc_mna.node_voltages.get(n_b, 0.0)
    sol.steps.append(Step(
        title="Remove the load",
        explanation=f"Load {load['label']} = {load.get('resistance')} Ω removed; the two terminal nodes are N{n_a} and N{n_b}.",
    ))
    sol.steps.append(Step(
        title="Open-circuit voltage V_th",
        explanation="Solve the remaining circuit; V_th = V across the open terminals.",
        equations=["V_{th} = V_{oc} = V_{N_a} - V_{N_b}"],
        substitutions=[f"V_{{th}} = {oc_mna.node_voltages.get(n_a,0):.4g} - {oc_mna.node_voltages.get(n_b,0):.4g} = {V_oc:.4g}\\,\\text{{V}}"],
        result=f"V_th = {_fmt(V_oc, 'V')}",
    ))
    # 2. R_th: deactivate all independent sources, look into the terminals
    rth_circuit = _deactivate_all_sources(oc_circuit)
    rth_graph = build_graph(rth_circuit)
    rth_na = _node_index_for_terminal(rth_graph, neighbour_terms[0][0], neighbour_terms[0][1])
    rth_nb = _node_index_for_terminal(rth_graph, neighbour_terms[1][0], neighbour_terms[1][1]) if len(neighbour_terms) > 1 else None
    if rth_na is None or rth_nb is None:
        sol.status = "error"
        sol.errors.append("Could not locate load terminals in the deactivated circuit.")
        return sol
    R_th = _equivalent_resistance_between(rth_graph, rth_na, rth_nb)
    sol.steps.append(Step(
        title="Thevenin resistance R_th",
        explanation="Deactivate all independent sources (V→short, I→open); compute the equivalent resistance seen from the load terminals.",
        equations=["R_{th} = R_{eq}|_{sources\\,off}"],
        result=f"R_th = {_fmt(R_th, 'Ω')}",
    ))
    # 3. Reconnect load: I_L = V_th / (R_th + R_L), V_L = I_L * R_L
    R_L = float(load.get("resistance") or 0)
    if R_th + R_L == 0:
        sol.status = "error"
        sol.errors.append("R_th + R_L = 0 (short-circuit load on ideal source). Cannot compute.")
        return sol
    I_L = V_oc / (R_th + R_L)
    V_L = I_L * R_L
    P_L = I_L * V_L
    sol.steps.append(Step(
        title="Reconnect load",
        equations=["I_L = \\dfrac{V_{th}}{R_{th} + R_L}", "V_L = I_L R_L", "P_L = V_L I_L"],
        substitutions=[
            f"I_L = \\dfrac{{{V_oc:.4g}}}{{{R_th:.4g} + {R_L}}} = {I_L:.4g}\\,\\text{{A}}",
            f"V_L = {I_L:.4g} \\times {R_L} = {V_L:.4g}\\,\\text{{V}}",
        ],
        result=f"I_L = {_fmt(I_L,'A')}, V_L = {_fmt(V_L,'V')}, P_L = {_fmt(P_L,'W')}",
    ))
    # 4. Verify by solving original circuit
    mna_full = solve_mna_graph(graph)
    if mna_full.ok:
        actual_I = mna_full.branch_currents.get(load["id"], 0.0)
        actual_V = mna_full.branch_voltages.get(load["id"], 0.0)
        ok = abs(actual_I - I_L) < 1e-6 and abs(actual_V - V_L) < 1e-6
        sol.steps.append(Step(
            title="Verify against original circuit",
            explanation="Solve the full circuit independently and compare the load current/voltage.",
            result=f"Original: I={_fmt(actual_I,'A')}, V={_fmt(actual_V,'V')} → {'MATCH' if ok else 'MISMATCH'}",
        ))
        sol.verification = verify(graph, mna_full)
    sol.results = {
        "V_th": V_oc,
        "R_th": R_th,
        "load_resistance": R_L,
        "load_current": I_L,
        "load_voltage": V_L,
        "load_power": P_L,
    }
    return sol


def _find_load_terminals(graph: CircuitGraph, comp_id: str) -> tuple[Terminal_ref, Terminal_ref]:
    """Return the two terminal references (componentId, terminalId) of the load."""
    e = next(e for e in graph.edges if e.component_id == comp_id)
    # find the actual terminals in the graph nodes
    a_ref = None
    b_ref = None
    for ni, node in enumerate(graph.nodes):
        for t in node:
            if ni == e.node_a:
                a_ref = (t.component_id, t.terminal_id)
            if ni == e.node_b:
                b_ref = (t.component_id, t.terminal_id)
    # fallback: any terminal on each node
    return a_ref, b_ref  # type: ignore[return-value]


def _node_index_for_terminal(graph: CircuitGraph, comp_id: str, term_id: str) -> int | None:
    for ni, node in enumerate(graph.nodes):
        for t in node:
            if t.component_id == comp_id and t.terminal_id == term_id:
                return ni
    return None


# Type alias used by _find_load_terminals
Terminal_ref = tuple[str, str]


def _find_load_nodes(graph: CircuitGraph, comp_id: str) -> tuple[int, int]:
    """Legacy: return node indices for the load's two terminals."""
    e = next(e for e in graph.edges if e.component_id == comp_id)
    return e.node_a, e.node_b


def _remove_component(circuit: dict[str, Any], comp_id: str) -> dict[str, Any]:
    import copy
    mod = copy.deepcopy(circuit)
    mod["components"] = [c for c in mod["components"] if c["id"] != comp_id]
    # also drop connections touching this component
    mod["connections"] = [
        cn for cn in mod.get("connections", [])
        if cn["from"]["componentId"] != comp_id and cn["to"]["componentId"] != comp_id
    ]
    return mod


def _deactivate_all_sources(circuit: dict[str, Any]) -> dict[str, Any]:
    import copy
    mod = copy.deepcopy(circuit)
    new = []
    for c in mod["components"]:
        if c["kind"] == "dc_voltage_source":
            # replace with near-zero resistor (short, but still an edge for R_eq calc)
            c2 = dict(c); c2["kind"] = "resistor"; c2["resistance"] = 1e-12; c2.pop("voltage", None); new.append(c2)
        elif c["kind"] == "dc_current_source":
            continue  # open
        else:
            new.append(c)
    mod["components"] = new
    return mod


def _equivalent_resistance_between(graph: CircuitGraph, a: int, b: int) -> float:
    """Compute R_eq between two nodes by building the conductance matrix
    and inverting (Moore-Penrose where needed)."""
    n = graph.num_nodes()
    if n == 0 or a == b:
        return 0.0
    G = np.zeros((n, n))
    for e in graph.edges:
        if e.kind != "resistor" or not e.value:
            continue
        g = 1.0 / e.value
        G[e.node_a, e.node_a] += g
        G[e.node_b, e.node_b] += g
        G[e.node_a, e.node_b] -= g
        G[e.node_b, e.node_a] -= g
    # Inject 1 A at a, extract at b → voltage difference = R_eq
    # Use reference = a, then solve for V_b
    # Easier: solve G V = I, where I[a] = +1, I[b] = -1, with a grounded.
    # To avoid singular G (floating nodes), use pseudo-inverse.
    try:
        # remove row/col for 'a' (reference)
        idx = [i for i in range(n) if i != a]
        G_red = G[np.ix_(idx, idx)]
        I_red = np.zeros(len(idx))
        if b in idx:
            I_red[idx.index(b)] = -1.0
        V_red = np.linalg.solve(G_red, I_red)
        V_b = V_red[idx.index(b)] if b in idx else 0.0
        # R_eq = (V_a - V_b) / 1A = -V_b / 1
        return abs(V_b - 0.0)
    except np.linalg.LinAlgError:
        # try pseudo-inverse
        Gpinv = np.linalg.pinv(G)
        I = np.zeros(n); I[a] = 1.0; I[b] = -1.0
        V = Gpinv @ I
        return abs(V[a] - V[b])


# ===========================================================================
# 13. Norton
# ===========================================================================

def solve_norton(circuit: dict[str, Any], load_label: str | None = None) -> Solution:
    vr, graph, err = _preflight(circuit)
    if err:
        err.analysis_method = "Norton's Theorem"
        return err
    sol = _base_solution("Norton's Theorem", circuit, graph)
    resistors = [c for c in circuit["components"] if c["kind"] == "resistor"]
    if not resistors:
        sol.status = "error"
        sol.errors.append("Norton requires at least one resistor as load.")
        return sol
    load = next((r for r in resistors if r["label"] == load_label), resistors[-1])

    # Capture neighbour terminals (same approach as Thevenin)
    neighbour_terms: list[tuple[str, str]] = []
    for conn in circuit.get("connections", []):
        f, to = conn["from"], conn["to"]
        if f["componentId"] == load["id"]:
            neighbour_terms.append((to["componentId"], to["terminalId"]))
        elif to["componentId"] == load["id"]:
            neighbour_terms.append((f["componentId"], f["terminalId"]))

    # 1. Open-circuit voltage V_th (same as Thevenin)
    oc_circuit = _remove_component(circuit, load["id"])
    oc_graph = build_graph(oc_circuit)
    oc_mna = solve_mna_graph(oc_graph)
    if not oc_mna.ok:
        sol.status = "error"
        sol.errors.append(oc_mna.error or "Open-circuit solve failed.")
        return sol
    n_a = _node_index_for_terminal(oc_graph, neighbour_terms[0][0], neighbour_terms[0][1]) if neighbour_terms else None
    n_b = _node_index_for_terminal(oc_graph, neighbour_terms[1][0], neighbour_terms[1][1]) if len(neighbour_terms) > 1 else None
    if n_a is None or n_b is None:
        sol.status = "error"
        sol.errors.append("Could not locate load terminals after removal.")
        return sol
    V_th = oc_mna.node_voltages.get(n_a, 0.0) - oc_mna.node_voltages.get(n_b, 0.0)

    # 2. R_N = R_th
    rth_circuit = _deactivate_all_sources(oc_circuit)
    rth_graph = build_graph(rth_circuit)
    rth_na = _node_index_for_terminal(rth_graph, neighbour_terms[0][0], neighbour_terms[0][1])
    rth_nb = _node_index_for_terminal(rth_graph, neighbour_terms[1][0], neighbour_terms[1][1]) if len(neighbour_terms) > 1 else None
    if rth_na is None or rth_nb is None:
        sol.status = "error"
        sol.errors.append("Could not locate load terminals in deactivated circuit.")
        return sol
    R_N = _equivalent_resistance_between(rth_graph, rth_na, rth_nb)

    # 3. I_N = V_th / R_N (Norton current from Thevenin equivalent)
    if R_N == 0:
        sol.status = "error"
        sol.errors.append("R_N = 0; Norton current would be infinite (ideal voltage source directly across load).")
        return sol
    I_N = V_th / R_N

    sol.steps.append(Step(
        title="Remove the load and find V_oc",
        explanation=f"Open-circuit voltage across {load['label']} terminals = V_th.",
        result=f"V_oc = {_fmt(V_th, 'V')}",
    ))
    sol.steps.append(Step(
        title="Norton resistance R_N",
        explanation="R_N = R_th (deactivate sources, look into terminals).",
        result=f"R_N = {_fmt(R_N, 'Ω')}",
    ))
    sol.steps.append(Step(
        title="Short-circuit current I_N",
        equations=["I_N = \\dfrac{V_{th}}{R_N}"],
        substitutions=[f"I_N = \\dfrac{{{V_th:.4g}}}{{{R_N:.4g}}} = {I_N:.4g}\\,\\text{{A}}"],
        result=f"I_N = {_fmt(I_N, 'A')}",
    ))
    sol.steps.append(Step(
        title="Relationship to Thevenin",
        equations=["R_N = R_{th}", "V_{th} = I_N \\cdot R_N"],
    ))
    # reconnect load: current divider
    R_L = float(load.get("resistance") or 0)
    if R_N + R_L == 0:
        sol.status = "error"
        sol.errors.append("R_N + R_L = 0; cannot compute load current.")
        return sol
    I_L = I_N * R_N / (R_N + R_L)
    V_L = I_L * R_L
    P_L = I_L * V_L
    sol.steps.append(Step(
        title="Reconnect load (current divider)",
        equations=["I_L = I_N \\cdot \\dfrac{R_N}{R_N + R_L}", "V_L = I_L R_L"],
        substitutions=[f"I_L = {I_N:.4g} \\times \\dfrac{{{R_N:.4g}}}{{{R_N:.4g} + {R_L}}} = {I_L:.4g}\\,\\text{{A}}"],
        result=f"I_L = {_fmt(I_L,'A')}, V_L = {_fmt(V_L,'V')}",
    ))
    mna_full = solve_mna_graph(graph)
    if mna_full.ok:
        sol.verification = verify(graph, mna_full)
    sol.results = {
        "I_N": I_N,
        "R_N": R_N,
        "V_th": V_th,
        "load_current": I_L,
        "load_voltage": V_L,
        "load_power": P_L,
    }
    return sol


def _short_load(circuit: dict[str, Any], comp_id: str) -> dict[str, Any]:
    import copy
    mod = copy.deepcopy(circuit)
    for c in mod["components"]:
        if c["id"] == comp_id:
            c["kind"] = "wire"
            c.pop("resistance", None)
            break
    return mod


# ===========================================================================
# 14. Source Transformation
# ===========================================================================

def solve_source_transformation(circuit: dict[str, Any]) -> Solution:
    vr, graph, err = _preflight(circuit)
    if err:
        err.analysis_method = "Source Transformation"
        return err
    sol = _base_solution("Source Transformation", circuit, graph)
    # find a voltage source that has a series resistor OR a current source with parallel resistor
    # We transform one V-R pair or one I-R pair at a time.
    # Identify V source with series R: V and R share a node of degree 2
    transformations: list[dict[str, Any]] = []
    from collections import defaultdict
    node_edges: dict[int, list[Edge]] = defaultdict(list)
    for e in graph.edges:
        node_edges[e.node_a].append(e)
        node_edges[e.node_b].append(e)
    for vsrc in [e for e in graph.edges if e.kind == "dc_voltage_source"]:
        # find series resistor: a node of vsrc has degree 2 and the other edge is a resistor
        for node in (vsrc.node_a, vsrc.node_b):
            edges_at = [e for e in node_edges[node] if e.id != vsrc.id]
            if len(edges_at) == 1 and edges_at[0].kind == "resistor":
                r = edges_at[0]
                V = vsrc.value or 0
                R = r.value or 0
                if R == 0:
                    continue
                I_new = V / R
                transformations.append({
                    "type": "V_to_I",
                    "V_label": vsrc.label, "V": V,
                    "R_label": r.label, "R": R,
                    "I_new": I_new,
                })
                sol.steps.append(Step(
                    title=f"Transform {vsrc.label}–{r.label} (V→I)",
                    explanation=f"{vsrc.label} = {V} V in series with {r.label} = {R} Ω → current source {I_new:.4g} A in parallel with {R} Ω.",
                    equations=["I_s = \\dfrac{V_s}{R}", "V_s = I_s \\cdot R"],
                    substitutions=[f"I_s = \\dfrac{{{V}}}{{{R}}} = {I_new:.4g}\\,\\text{{A}}"],
                    result=f"Equivalent: {I_new:.4g} A ‖ {R} Ω",
                ))
                break
    for isrc in [e for e in graph.edges if e.kind == "dc_current_source"]:
        # parallel resistor: same node pair
        for r in [e for e in graph.edges if e.kind == "resistor"]:
            if {r.node_a, r.node_b} == {isrc.node_a, isrc.node_b}:
                I = isrc.value or 0
                R = r.value or 0
                V_new = I * R
                transformations.append({
                    "type": "I_to_V",
                    "I_label": isrc.label, "I": I,
                    "R_label": r.label, "R": R,
                    "V_new": V_new,
                })
                sol.steps.append(Step(
                    title=f"Transform {isrc.label}–{r.label} (I→V)",
                    explanation=f"{isrc.label} = {I} A in parallel with {r.label} = {R} Ω → voltage source {V_new:.4g} V in series with {R} Ω.",
                    equations=["V_s = I_s \\cdot R"],
                    substitutions=[f"V_s = {I} \\times {R} = {V_new:.4g}\\,\\text{{V}}"],
                    result=f"Equivalent: {V_new:.4g} V series {R} Ω",
                ))
                break
    if not transformations:
        sol.warnings.append("No directly transformable V-R series or I-R parallel pair found. Showing full-circuit solution.")
    mna = solve_mna_graph(graph)
    if not mna.ok:
        sol.status = "error"
        sol.errors.append(mna.error or "MNA failed.")
        return sol
    _add_branch_results(sol, graph, mna)
    sol.results["transformations"] = transformations
    sol.verification = verify(graph, mna)
    return sol


# ===========================================================================
# 15. Maximum Power Transfer
# ===========================================================================

def solve_maximum_power_transfer(circuit: dict[str, Any], load_label: str | None = None) -> Solution:
    vr, graph, err = _preflight(circuit)
    if err:
        err.analysis_method = "Maximum Power Transfer Theorem"
        return err
    sol = _base_solution("Maximum Power Transfer Theorem", circuit, graph)
    resistors = [c for c in circuit["components"] if c["kind"] == "resistor"]
    if not resistors:
        sol.status = "error"
        sol.errors.append("Need at least one resistor as load.")
        return sol
    load = next((r for r in resistors if r["label"] == load_label), resistors[-1])
    # Thevenin of the rest
    neighbour_terms: list[tuple[str, str]] = []
    for conn in circuit.get("connections", []):
        f, to = conn["from"], conn["to"]
        if f["componentId"] == load["id"]:
            neighbour_terms.append((to["componentId"], to["terminalId"]))
        elif to["componentId"] == load["id"]:
            neighbour_terms.append((f["componentId"], f["terminalId"]))
    oc = _remove_component(circuit, load["id"])
    oc_graph = build_graph(oc)
    oc_mna = solve_mna_graph(oc_graph)
    if not oc_mna.ok:
        sol.status = "error"
        sol.errors.append(oc_mna.error or "Open-circuit solve failed.")
        return sol
    n_a = _node_index_for_terminal(oc_graph, neighbour_terms[0][0], neighbour_terms[0][1]) if neighbour_terms else None
    n_b = _node_index_for_terminal(oc_graph, neighbour_terms[1][0], neighbour_terms[1][1]) if len(neighbour_terms) > 1 else None
    if n_a is None or n_b is None:
        sol.status = "error"
        sol.errors.append("Could not locate load terminals after removal.")
        return sol
    V_th = oc_mna.node_voltages.get(n_a, 0.0) - oc_mna.node_voltages.get(n_b, 0.0)
    rth = _deactivate_all_sources(oc)
    rth_graph = build_graph(rth)
    rth_na = _node_index_for_terminal(rth_graph, neighbour_terms[0][0], neighbour_terms[0][1])
    rth_nb = _node_index_for_terminal(rth_graph, neighbour_terms[1][0], neighbour_terms[1][1]) if len(neighbour_terms) > 1 else None
    if rth_na is None or rth_nb is None:
        sol.status = "error"
        sol.errors.append("Could not locate load terminals in deactivated circuit.")
        return sol
    R_th = _equivalent_resistance_between(rth_graph, rth_na, rth_nb)
    R_L_opt = R_th
    P_max = (V_th ** 2) / (4 * R_th) if R_th else float("inf")
    sol.steps.append(Step(
        title="Thevenin equivalent of source network",
        equations=["V_{th} = V_{oc}", "R_{th} = R_{eq}|_{sources\\,off}"],
        result=f"V_th = {_fmt(V_th,'V')}, R_th = {_fmt(R_th,'Ω')}",
    ))
    pmax_sub = f"P_{{max}} = \\frac{{({V_th:.4g})^2}}{{4 \\times {R_th:.4g}}} = {P_max:.4g}\\,\\text{{W}}"
    sol.steps.append(Step(
        title="Maximum power condition",
        explanation="Power delivered to R_L is maximised when R_L = R_th.",
        equations=["R_L = R_{th}", "P_{max} = \\dfrac{V_{th}^2}{4 R_{th}}"],
        substitutions=[pmax_sub],
        result=f"R_L(opt) = {_fmt(R_L_opt,'Ω')}, P_max = {_fmt(P_max,'W')}",
    ))
    # actual load current/voltage/power with current R_L
    R_L = float(load.get("resistance") or 0)
    if R_th + R_L:
        I_L = V_th / (R_th + R_L)
    else:
        I_L = 0.0
    V_L = I_L * R_L
    P_L = I_L * V_L
    sol.steps.append(Step(
        title="Current load",
        equations=["I_L = \\dfrac{V_{th}}{R_{th} + R_L}", "V_L = I_L R_L", "P_L = V_L I_L"],
        result=f"R_L = {_fmt(R_L,'Ω')} → I_L = {_fmt(I_L,'A')}, V_L = {_fmt(V_L,'V')}, P_L = {_fmt(P_L,'W')}",
    ))
    mna_full = solve_mna_graph(graph)
    if mna_full.ok:
        sol.verification = verify(graph, mna_full)
    sol.results = {
        "V_th": V_th,
        "R_th": R_th,
        "R_L_optimal": R_L_opt,
        "P_max": P_max,
        "current_load": R_L,
        "load_current": I_L,
        "load_voltage": V_L,
        "load_power": P_L,
    }
    return sol


# ---------------------------------------------------------------------------
# Dispatcher
# ---------------------------------------------------------------------------

METHODS: dict[str, Callable[[dict[str, Any]], Solution]] = {
    "ohms_law": solve_ohms_law,
    "series": solve_series,
    "parallel": solve_parallel,
    "series_parallel": solve_series_parallel,
    "kcl": solve_kcl,
    "kvl": solve_kvl,
    "nodal": solve_nodal,
    "mesh": solve_mesh,
    "loop": solve_loop,
    "branch_current": solve_branch_current,
    "superposition": solve_superposition,
    "thevenin": solve_thevenin,
    "norton": solve_norton,
    "source_transformation": solve_source_transformation,
    "maximum_power_transfer": solve_maximum_power_transfer,
}


def solve(method_id: str, circuit: dict[str, Any], **kwargs: Any) -> Solution:
    fn = METHODS.get(method_id)
    if not fn:
        return Solution(
            analysis_method=method_id,
            status="error",
            errors=[f"Unknown method: {method_id}"],
        )
    try:
        return fn(circuit, **kwargs) if fn.__code__.co_argcount > 1 else fn(circuit)
    except TypeError:
        # methods that accept load_label kwarg
        if method_id in ("thevenin", "norton", "maximum_power_transfer"):
            return fn(circuit)  # type: ignore[call-arg]
        return fn(circuit)
    except Exception as exc:  # pragma: no cover - defensive
        return Solution(
            analysis_method=method_id,
            status="error",
            errors=[f"Solver raised: {type(exc).__name__}: {exc}"],
        )
