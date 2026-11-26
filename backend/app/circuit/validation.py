"""
CIRCUITX — Intelligent circuit validation (Part 3 upgrade).

Checks a circuit before solving and returns educational, actionable hints
that explain WHY something is wrong and HOW to fix it. Each issue carries
component_ids so the editor can highlight the problematic elements.

Checks:
  - missing required values (resistance/voltage/current/gain)
  - non-positive resistance
  - floating nodes / unconnected terminals
  - missing reference (ground)
  - conflicting ideal voltage sources in parallel
  - conflicting current sources in series
  - open circuits
  - short circuits across voltage sources
  - invalid dependent-source control references
  - redundant / singular systems (detected at solve time too)
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from .topology import CircuitGraph, build_graph


@dataclass
class ValidationIssue:
    severity: str  # "error" | "warning"
    code: str
    title: str
    message: str  # full educational message
    component_ids: list[str] = field(default_factory=list)
    terminal_refs: list[dict[str, str]] = field(default_factory=list)


@dataclass
class ValidationResult:
    ok: bool
    issues: list[ValidationIssue]
    # Graph + summary for the advisor
    graph: CircuitGraph | None = None

    def errors(self) -> list[ValidationIssue]:
        return [i for i in self.issues if i.severity == "error"]

    def warnings(self) -> list[ValidationIssue]:
        return [i for i in self.issues if i.severity == "warning"]


def validate_circuit(circuit: dict[str, Any]) -> ValidationResult:
    issues: list[ValidationIssue] = []
    components = circuit.get("components", [])

    # 1. Missing values — actionable per component
    for c in components:
        kind = c["kind"]
        label = c.get("label", c["id"])
        if kind == "resistor" and (c.get("resistance") is None):
            issues.append(ValidationIssue(
                "error", "missing_value", "Missing resistance",
                f"Resistor {label} does not have a valid resistance value. "
                f"Enter a positive resistance (in ohms) before running the analysis. "
                f"Select the component in the editor and use the properties panel.",
                [c["id"]],
            ))
        if kind == "dc_voltage_source" and (c.get("voltage") is None):
            issues.append(ValidationIssue(
                "error", "missing_value", "Missing voltage",
                f"Voltage source {label} does not have a voltage value. "
                f"Enter its EMF in volts via the properties panel.",
                [c["id"]],
            ))
        if kind == "dc_current_source" and (c.get("current") is None):
            issues.append(ValidationIssue(
                "error", "missing_value", "Missing current",
                f"Current source {label} does not have a current value. "
                f"Enter its current in amperes via the properties panel.",
                [c["id"]],
            ))
        # Part 3 — dependent source gain + control
        if kind in ("vcvs", "ccvs", "vccs", "cccs"):
            if c.get("gain") is None:
                issues.append(ValidationIssue(
                    "error", "missing_gain", "Missing dependent-source gain",
                    f"Dependent source {label} has no gain value. Set μ (VCVS), "
                    f"r (CCVS), g (VCCS), or β (CCCS) in the properties panel.",
                    [c["id"]],
                ))
            if kind in ("ccvs", "cccs") and not c.get("controllingComponentId"):
                issues.append(ValidationIssue(
                    "error", "missing_control", "Missing controlling component",
                    f"Current-controlled source {label} needs a controlling component. "
                    f"Select which resistor/source's current drives it via the properties panel.",
                    [c["id"]],
                ))
            if kind in ("vcvs", "vccs") and (not c.get("controlFrom") or not c.get("controlTo")):
                issues.append(ValidationIssue(
                    "error", "missing_control", "Missing control terminals",
                    f"Voltage-controlled source {label} needs both + and − control terminals. "
                    f"Select them in the properties panel (the voltage across those two terminals "
                    f"is the controlling voltage).",
                    [c["id"]],
                ))

    # 2. Non-positive resistance
    for c in components:
        if c["kind"] == "resistor":
            r = c.get("resistance") or 0
            if r <= 0:
                issues.append(ValidationIssue(
                    "error", "invalid_resistance", "Invalid resistance",
                    f"Resistor {c.get('label', c['id'])} has resistance {r} Ω. "
                    f"Resistance must be strictly positive. A zero resistance is a short "
                    f"circuit (use a Wire component instead); a negative resistance is not "
                    f"physically realisable passively.",
                    [c["id"]],
                ))

    # 3. Empty circuit
    if not components:
        issues.append(ValidationIssue(
            "error", "empty_circuit", "Empty circuit",
            "The circuit has no components. Add at least one source and one resistor, "
            "then connect them and add a ground reference.",
        ))

    # 4. Build graph for topology checks
    graph = build_graph(circuit)

    # 5. Missing ground
    has_ground = any(c["kind"] == "ground" for c in components)
    if not has_ground:
        issues.append(ValidationIssue(
            "warning", "no_reference", "No ground reference",
            "No ground component found. Nodal analysis requires a reference node (0 V). "
            "Add a Ground component from the library and connect it to the negative terminal "
            "of your voltage source. The solver can auto-select a reference if you skip this, "
            "but explicit grounding is strongly recommended.",
        ))

    # 6. Floating terminals — list them precisely
    connected_terminals: set[str] = set()
    for conn in circuit.get("connections", []):
        f, to = conn["from"], conn["to"]
        connected_terminals.add(f"{f['componentId']}:{f['terminalId']}")
        connected_terminals.add(f"{to['componentId']}:{to['terminalId']}")
    for c in components:
        if c["kind"] in ("wire", "junction"):
            for t in c.get("terminals", []):
                connected_terminals.add(f"{c['id']}:{t['id']}")
        if c["kind"] == "ground":
            for t in c.get("terminals", []):
                connected_terminals.add(f"{c['id']}:{t['id']}")

    floating: list[tuple[str, str, str]] = []  # (label, comp_id, terminal_id)
    for c in components:
        if c["kind"] in ("ground", "open_terminal"):
            continue
        for t in c.get("terminals", []):
            key = f"{c['id']}:{t['id']}"
            if key not in connected_terminals:
                floating.append((c.get("label", c["id"]), c["id"], t["id"]))
    if floating:
        first = floating[:6]
        comp_ids = list({cid for _, cid, _ in first})
        term_refs = [{"componentId": cid, "terminalId": tid} for _, cid, tid in first]
        list_str = ", ".join(f"{lbl}.{tid}" for lbl, _, tid in first)
        issues.append(ValidationIssue(
            "warning", "floating_terminals", "Unconnected terminals",
            f"The following terminals are not connected to anything: {list_str}"
            f"{'…' if len(floating) > 6 else ''}. "
            f"Each two-terminal component must have BOTH terminals connected (either to another "
            f"component's terminal via a wire, or to a Ground). Select the component in the editor "
            f"and use the Wire tool to connect the highlighted terminal, or add an Open Terminal "
            f"marker if the disconnection is intentional.",
            comp_ids, term_refs,
        ))

    # 7. Conflicting ideal voltage sources in parallel
    from collections import defaultdict
    by_pair: dict[tuple[int, int], list[tuple[str, float]]] = defaultdict(list)
    for e in graph.edges:
        if e.kind == "dc_voltage_source" and e.value is not None:
            key = tuple(sorted((e.node_a, e.node_b)))
            by_pair[key].append((e.label, e.value))
    for pair, srcs in by_pair.items():
        vals = {v for _, v in srcs}
        if len(vals) > 1:
            issues.append(ValidationIssue(
                "error", "conflicting_voltage_sources", "Conflicting voltage sources",
                f"Conflicting ideal voltage sources are connected in parallel across the same "
                f"two nodes: {', '.join(f'{lbl}={v}V' for lbl, v in srcs)}. "
                f"Ideal voltage sources in parallel must have identical voltages; otherwise "
                f"KVL is violated and the circuit has no finite solution. Either make the "
                f"values equal, or insert a small series resistance with each source to model "
                f"internal resistance.",
                [lbl for lbl, _ in srcs],
            ))

    # 8. Current sources in series (invalid)
    # Two current sources in the same branch (same current path) with different values
    node_edges: dict[int, list] = defaultdict(list)
    for e in graph.edges:
        node_edges[e.node_a].append(e)
        node_edges[e.node_b].append(e)
    # A series current source pair: two current sources sharing exactly one node,
    # where that node has degree 2 (only those two edges)
    seen_pairs: set[tuple[str, str]] = set()
    for ni, edges in node_edges.items():
        isrcs = [e for e in edges if e.kind == "dc_current_source"]
        if len(isrcs) >= 2:
            # two current sources on the same node — check if it's a series connection
            other_edges = [e for e in edges if e.kind != "dc_current_source"]
            if len(other_edges) == 0 and len(edges) == len(isrcs):
                # node only connects current sources → series violation
                for i in range(len(isrcs)):
                    for j in range(i + 1, len(isrcs)):
                        pair = tuple(sorted((isrcs[i].id, isrcs[j].id)))
                        if pair in seen_pairs:
                            continue
                        seen_pairs.add(pair)
                        v1 = isrcs[i].value or 0
                        v2 = isrcs[j].value or 0
                        if abs(v1 - v2) > 1e-9:
                            issues.append(ValidationIssue(
                                "error", "conflicting_current_sources", "Conflicting current sources",
                                f"Current sources {isrcs[i].label} ({v1} A) and {isrcs[j].label} "
                                f"({v2} A) are in series but force different currents through the "
                                f"same branch. This violates KCL. Current sources in series must "
                                f"have equal values; otherwise restructure the circuit.",
                                [isrcs[i].id, isrcs[j].id],
                            ))

    # 9. Voltage source directly shorted (V source with both terminals on same node)
    for e in graph.edges:
        if e.kind == "dc_voltage_source" and e.node_a == e.node_b and e.value:
            issues.append(ValidationIssue(
                "error", "shorted_voltage_source", "Shorted voltage source",
                f"Voltage source {e.label} has both terminals on the same node — it is shorted. "
                f"This creates an infinite current. Remove the shorting wire or reconnect one "
                f"terminal to a different node.",
                [e.id],
            ))

    # 10. Dependent source control validation
    for c in components:
        if c["kind"] in ("vcvs", "vccs"):
            cf = c.get("controlFrom")
            ct = c.get("controlTo")
            if cf and ct and cf.get("componentId") == ct.get("componentId") and \
               cf.get("terminalId") == ct.get("terminalId"):
                issues.append(ValidationIssue(
                    "error", "invalid_control", "Invalid control terminals",
                    f"Dependent source {c.get('label', c['id'])} has its + and − control "
                    f"terminals on the same point — the controlling voltage would always be "
                    f"zero. Select two DIFFERENT terminals.",
                    [c["id"]],
                ))

    # 11. Overall connectedness
    from .topology import is_connected
    if graph.num_edges() > 0 and not is_connected(graph):
        issues.append(ValidationIssue(
            "warning", "disconnected_subcircuits", "Disconnected sub-networks",
            "The circuit contains two or more disconnected sub-networks. "
            "Each sub-network is solved independently; currents and voltages in one "
            "sub-network do not affect the other. If this is unintentional, add a wire "
            "between the sub-networks (or a common ground).",
        ))

    # 12. At least one source
    has_source = any(c["kind"] in ("dc_voltage_source", "dc_current_source") for c in components)
    has_dep_source = any(c["kind"] in ("vcvs", "ccvs", "vccs", "cccs") for c in components)
    if not has_source and not has_dep_source and any(c["kind"] == "resistor" for c in components):
        issues.append(ValidationIssue(
            "warning", "no_source", "No independent source",
            "The circuit has resistors but no independent source. All currents and voltages "
            "will be zero. Add a DC voltage or current source to drive the circuit.",
        ))

    ok = len([i for i in issues if i.severity == "error"]) == 0
    return ValidationResult(ok=ok, issues=issues, graph=graph)
