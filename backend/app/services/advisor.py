"""
CIRCUITX — Circuit Analysis Advisor (Part 3).

A deterministic rule-based recommender that inspects the circuit topology
and recommends the most suitable analysis methods. The decisions come from
fixed rules based on circuit structure, NOT from an AI model.

Factors considered:
  - number of independent nodes (non-reference)
  - number of independent loops / meshes
  - number of voltage vs current sources
  - presence of shared resistors
  - presence of dependent sources
  - circuit planarity
  - availability of a load terminal (for theorems)
  - circuit complexity (node + edge count)
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from ..circuit.topology import CircuitGraph, build_graph, find_parallel_pairs, find_series_pairs
from ..circuit.validation import validate_circuit


@dataclass
class MethodRecommendation:
    method_id: str
    method_name: str
    suitability: str  # "high" | "medium" | "low"
    reason: str
    advantages: list[str] = field(default_factory=list)
    limitations: list[str] = field(default_factory=list)
    estimated_equations: int | None = None


@dataclass
class AdvisorResult:
    ok: bool
    circuit_summary: dict[str, Any]
    recommended: list[MethodRecommendation]
    alternatives: list[MethodRecommendation]
    notes: list[str] = field(default_factory=list)


# Method display names (must match frontend ANALYSIS_METHODS)
METHOD_NAMES = {
    "ohms_law": "Ohm's Law",
    "series": "Series Circuits",
    "parallel": "Parallel Circuits",
    "series_parallel": "Series-Parallel Circuits",
    "kcl": "KCL",
    "kvl": "KVL",
    "nodal": "Nodal Analysis",
    "mesh": "Mesh Analysis",
    "loop": "Loop Analysis",
    "branch_current": "Branch Current Method",
    "superposition": "Superposition Theorem",
    "thevenin": "Thevenin's Theorem",
    "norton": "Norton's Theorem",
    "source_transformation": "Source Transformation",
    "maximum_power_transfer": "Maximum Power Transfer Theorem",
}


def analyze_circuit(circuit: dict[str, Any]) -> AdvisorResult:
    """Inspect the circuit and recommend analysis methods."""
    vr = validate_circuit(circuit)
    if not vr.ok or vr.graph is None:
        return AdvisorResult(
            ok=False,
            circuit_summary={"error": "Circuit has validation errors — fix them first."},
            recommended=[],
            alternatives=[],
            notes=[i.message for i in vr.errors()[:3]],
        )

    graph = vr.graph
    n_nodes = graph.num_nodes()
    n_branches = graph.num_edges()
    # non-reference nodes
    ref = graph.reference_node if graph.reference_node is not None else 0
    n_unknown_nodes = max(0, n_nodes - 1)

    # Count source types
    vsrc = [e for e in graph.edges if e.kind == "dc_voltage_source"]
    isrc = [e for e in graph.edges if e.kind == "dc_current_source"]
    resistors = [e for e in graph.edges if e.kind == "resistor"]
    dsrc = [e for e in graph.edges if e.kind in ("vcvs", "ccvs", "vccs", "cccs")]

    # Series/parallel pairs
    series_pairs = find_series_pairs(graph)
    parallel_pairs = find_parallel_pairs(graph)

    # Planarity heuristic: a circuit with ≤4 nodes is almost always planar
    # For larger circuits, use edge count: planar graphs satisfy m ≤ 3n - 6
    likely_planar = n_nodes <= 4 or n_branches <= 3 * n_nodes - 6

    # Estimate independent loops: b - n + 1 (for a connected graph)
    n_independent_loops = max(0, n_branches - n_nodes + 1)

    # Has a load? A "load" is any resistor that could be removed to reveal
    # a Thevenin equivalent — we treat the last resistor as a candidate load
    # if there are ≥2 resistors.
    has_load_candidate = len(resistors) >= 2

    summary = {
        "nodes": n_nodes,
        "unknown_nodes": n_unknown_nodes,
        "branches": n_branches,
        "resistors": len(resistors),
        "voltage_sources": len(vsrc),
        "current_sources": len(isrc),
        "dependent_sources": len(dsrc),
        "independent_loops": n_independent_loops,
        "series_pairs": len(series_pairs),
        "parallel_pairs": len(parallel_pairs),
        "likely_planar": likely_planar,
        "has_load_candidate": has_load_candidate,
        "reference_node": ref,
    }

    recommended: list[MethodRecommendation] = []
    alternatives: list[MethodRecommendation] = []
    notes: list[str] = []

    # --- Ohm's Law: only for a single resistor with a source ---
    if len(resistors) == 1 and (len(vsrc) + len(isrc)) >= 1:
        recommended.append(MethodRecommendation(
            method_id="ohms_law",
            method_name=METHOD_NAMES["ohms_law"],
            suitability="high",
            reason="The circuit has a single resistor — Ohm's Law (V=IR) gives the answer directly.",
            advantages=["Direct formula application", "No system of equations needed"],
            limitations=["Only applies to single-resistor circuits"],
            estimated_equations=1,
        ))

    # --- Series: all resistors in a single chain ---
    if len(resistors) >= 2 and len(series_pairs) >= len(resistors) - 1 and len(parallel_pairs) == 0:
        recommended.append(MethodRecommendation(
            method_id="series",
            method_name=METHOD_NAMES["series"],
            suitability="high",
            reason=f"All {len(resistors)} resistors form a series chain (each internal node has degree 2). "
                   f"R_eq = ΣR gives the total, then I = V/R_eq.",
            advantages=["Single equivalent resistance", "Same current through all elements"],
            limitations=["Only for single-loop circuits"],
            estimated_equations=1,
        ))

    # --- Parallel: all resistors share the same two nodes ---
    if len(resistors) >= 2 and len(parallel_pairs) >= 1 and len(series_pairs) == 0:
        recommended.append(MethodRecommendation(
            method_id="parallel",
            method_name=METHOD_NAMES["parallel"],
            suitability="high",
            reason="Resistors share the same two nodes (parallel). 1/R_eq = Σ(1/R), then I_total = V/R_eq.",
            advantages=["Same voltage across all branches", "Simple current divider"],
            limitations=["Only for two-node circuits"],
            estimated_equations=1,
        ))

    # --- Series-Parallel: mixed reducible groups ---
    if len(resistors) >= 3 and (len(series_pairs) >= 1 or len(parallel_pairs) >= 1) and n_independent_loops <= 2:
        if not any(r.method_id == "series" for r in recommended) and not any(r.method_id == "parallel" for r in recommended):
            recommended.append(MethodRecommendation(
                method_id="series_parallel",
                method_name=METHOD_NAMES["series_parallel"],
                suitability="medium" if len(resistors) > 5 else "high",
                reason="The circuit has reducible series and/or parallel groups that can be collapsed step by step.",
                advantages=["No linear algebra required", "Intuitive reduction"],
                limitations=["Doesn't work for bridge/non-reducible circuits"],
                estimated_equations=len(resistors),
            ))

    # --- Nodal Analysis: good when few non-reference nodes ---
    if n_unknown_nodes >= 1 and n_unknown_nodes <= 4:
        suit = "high" if n_unknown_nodes <= 2 else "medium"
        recommended.append(MethodRecommendation(
            method_id="nodal",
            method_name=METHOD_NAMES["nodal"],
            suitability=suit,
            reason=f"Circuit has {n_unknown_nodes} unknown non-reference node(s). "
                   f"Nodal analysis writes one KCL equation per unknown node.",
            advantages=[
                "Compact equation count (one per unknown node)",
                "Handles current sources naturally",
                "Works for non-planar circuits",
            ],
            limitations=[
                "Voltage sources require MNA (extra unknowns)",
                "Less intuitive than mesh for voltage-source-heavy circuits",
            ],
            estimated_equations=n_unknown_nodes + len(vsrc),
        ))
    elif n_unknown_nodes > 4:
        alternatives.append(MethodRecommendation(
            method_id="nodal",
            method_name=METHOD_NAMES["nodal"],
            suitability="low",
            reason=f"Many unknown nodes ({n_unknown_nodes}) — nodal works but yields a large system. "
                   f"Consider mesh if the circuit is planar with fewer loops.",
            estimated_equations=n_unknown_nodes + len(vsrc),
        ))

    # --- Mesh Analysis: good for planar circuits with few meshes ---
    if likely_planar and n_independent_loops >= 1 and n_independent_loops <= 4:
        suit = "high" if n_independent_loops <= 2 else "medium"
        recommended.append(MethodRecommendation(
            method_id="mesh",
            method_name=METHOD_NAMES["mesh"],
            suitability=suit,
            reason=f"Circuit is planar with {n_independent_loops} independent mesh(es). "
                   f"Mesh analysis writes one KVL equation per mesh.",
            advantages=[
                "Compact equation count (one per mesh)",
                "Handles voltage sources naturally",
                "Intuitive current direction",
            ],
            limitations=[
                "Requires planar topology",
                "Current sources need supermesh handling",
            ],
            estimated_equations=n_independent_loops,
        ))
    elif not likely_planar:
        alternatives.append(MethodRecommendation(
            method_id="loop",
            method_name=METHOD_NAMES["loop"],
            suitability="medium",
            reason="Circuit may be non-planar — Loop Analysis generalises mesh to arbitrary independent loops.",
            advantages=["Works for non-planar circuits"],
            limitations=["Loop selection is less intuitive than meshes"],
            estimated_equations=n_independent_loops,
        ))

    # --- KCL/KVL: always available as foundational methods ---
    if n_unknown_nodes >= 1:
        alternatives.append(MethodRecommendation(
            method_id="kcl",
            method_name=METHOD_NAMES["kcl"],
            suitability="medium",
            reason="KCL is the foundation of nodal analysis — apply directly at each node to relate branch currents.",
            advantages=["Universally applicable", "Builds physical intuition"],
            limitations=["Tedious for large circuits"],
        ))
    if n_independent_loops >= 1:
        alternatives.append(MethodRecommendation(
            method_id="kvl",
            method_name=METHOD_NAMES["kvl"],
            suitability="medium",
            reason="KVL is the foundation of mesh/loop analysis — apply directly around each independent loop.",
            advantages=["Universally applicable", "Builds physical intuition"],
            limitations=["Tedious for large circuits"],
        ))

    # --- Branch Current: small circuits ---
    if n_branches <= 6 and n_independent_loops >= 1:
        alternatives.append(MethodRecommendation(
            method_id="branch_current",
            method_name=METHOD_NAMES["branch_current"],
            suitability="medium" if n_branches <= 4 else "low",
            reason=f"Small circuit ({n_branches} branches) — branch current method assigns a current to every branch.",
            advantages=["Direct physical interpretation", "Good for small circuits"],
            limitations=["Equation count grows with branch count"],
            estimated_equations=n_branches,
        ))

    # --- Superposition: multiple independent sources ---
    if (len(vsrc) + len(isrc)) >= 2:
        suit = "high" if (len(vsrc) + len(isrc)) == 2 else "medium"
        recommended.append(MethodRecommendation(
            method_id="superposition",
            method_name=METHOD_NAMES["superposition"],
            suitability=suit,
            reason=f"Circuit has {len(vsrc) + len(isrc)} independent sources. "
                   f"Superposition decomposes the problem into one sub-circuit per source.",
            advantages=[
                "Each sub-circuit is simpler",
                "Reveals each source's contribution",
                "Works with dependent sources (they stay active)",
            ],
            limitations=[
                "Only valid for linear circuits",
                "Doesn't apply to power directly",
                "Equation count multiplies by source count",
            ],
            estimated_equations=(len(vsrc) + len(isrc)) * max(1, n_unknown_nodes),
        ))

    # --- Thevenin / Norton: when there's a load candidate ---
    if has_load_candidate and (len(vsrc) + len(isrc) + len(dsrc)) >= 1:
        alternatives.append(MethodRecommendation(
            method_id="thevenin",
            method_name=METHOD_NAMES["thevenin"],
            suitability="medium",
            reason="A load resistor can be isolated — Thevenin reduces the rest of the circuit to V_th + R_th.",
            advantages=["Simplifies load analysis", "Useful for maximum-power-transfer"],
            limitations=["Requires computing V_oc and R_th separately"],
        ))
        alternatives.append(MethodRecommendation(
            method_id="norton",
            method_name=METHOD_NAMES["norton"],
            suitability="medium",
            reason="Norton is the current-source dual of Thevenin — useful when current-divider form is convenient.",
            advantages=["Current-source equivalent", "R_N = R_th (same computation)"],
            limitations=["Same R_th computation as Thevenin"],
        ))

    # --- Source Transformation: V-R series ↔ I-R parallel ---
    if (len(vsrc) >= 1 and len(resistors) >= 1) or (len(isrc) >= 1 and len(resistors) >= 1):
        alternatives.append(MethodRecommendation(
            method_id="source_transformation",
            method_name=METHOD_NAMES["source_transformation"],
            suitability="low",
            reason="Source transformation can simplify a circuit by converting V-R series to I-R parallel (or vice versa).",
            advantages=["Reduces source count", "Simplifies nodal/mesh"],
            limitations=["Only valid when the R is genuinely in series/parallel with the source"],
        ))

    # --- Maximum Power Transfer ---
    if has_load_candidate and (len(vsrc) + len(isrc)) >= 1:
        alternatives.append(MethodRecommendation(
            method_id="maximum_power_transfer",
            method_name=METHOD_NAMES["maximum_power_transfer"],
            suitability="low",
            reason="If the goal is to maximise load power, the MPT theorem gives R_L = R_th directly.",
            advantages=["Direct answer for optimal R_L", "Closed-form P_max"],
            limitations=["Only relevant for power-optimisation problems"],
        ))

    # --- Notes ---
    if dsrc:
        notes.append(
            f"Circuit contains {len(dsrc)} dependent source(s). They remain ACTIVE during "
            f"superposition, Thevenin, and Norton calculations. For R_th with dependent sources, "
            f"a test-source method is used (not simple source deactivation)."
        )
    if not likely_planar:
        notes.append("Circuit topology may be non-planar — ordinary mesh analysis is not applicable; use Loop or Nodal instead.")
    if n_unknown_nodes > 6:
        notes.append(f"Large circuit ({n_unknown_nodes} unknown nodes). Consider whether all components are necessary, or use MNA directly.")

    # Sort recommended by suitability (high → medium → low)
    order = {"high": 0, "medium": 1, "low": 2}
    recommended.sort(key=lambda r: order.get(r.suitability, 3))

    return AdvisorResult(
        ok=True,
        circuit_summary=summary,
        recommended=recommended,
        alternatives=alternatives,
        notes=notes,
    )
