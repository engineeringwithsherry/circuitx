"""
CIRCUITX — Solution verification.

Independent checks after solving:
  - KCL: sum of currents at each non-reference node ≈ 0
  - KVL: sum of voltage drops around each independent loop ≈ 0
  - Ohm: V = I·R for each resistor
  - Power balance: Σ P_supplied ≈ Σ P_absorbed
"""
from __future__ import annotations

from typing import Any

import numpy as np

from ..circuit.topology import CircuitGraph, build_graph, adjacency
from ..circuit.mna import MnaSolution
from ..schemas.solution import VerificationResult


TOL = 1e-6  # absolute tolerance in SI units


def verify(
    graph: CircuitGraph,
    sol: MnaSolution,
    check_kvl: bool = True,
) -> VerificationResult:
    notes: list[str] = []
    max_residual = 0.0

    # --- KCL ---
    kcl_passed: bool | None = None
    if sol.ok and graph.num_nodes() > 0:
        ref = graph.reference_node if graph.reference_node is not None else 0
        injection = {i: 0.0 for i in range(graph.num_nodes())}
        for e in graph.edges:
            i = sol.branch_currents.get(e.id, 0.0)
            # current a→b: leaves node a, enters node b
            injection[e.node_a] -= i
            injection[e.node_b] += i
        # ignore reference node
        worst = 0.0
        for ni, val in injection.items():
            if ni == ref:
                continue
            worst = max(worst, abs(val))
        max_residual = max(max_residual, worst)
        kcl_passed = worst < TOL
        if not kcl_passed:
            notes.append(f"KCL residual max = {worst:.3e} A at a non-reference node.")

    # --- Ohm's Law ---
    ohm_passed: bool | None = None
    if sol.ok:
        worst = 0.0
        for e in graph.edges:
            if e.kind != "resistor" or not e.value:
                continue
            v = sol.branch_voltages.get(e.id, 0.0)
            i = sol.branch_currents.get(e.id, 0.0)
            expected_v = i * e.value
            worst = max(worst, abs(v - expected_v))
        if worst > 0 or any(e.kind == "resistor" for e in graph.edges):
            ohm_passed = worst < TOL
            max_residual = max(max_residual, worst)
            if not ohm_passed:
                notes.append(f"Ohm's law residual max = {worst:.3e} V.")

    # --- Power balance ---
    power_passed: bool | None = None
    if sol.ok:
        supplied = 0.0
        absorbed = 0.0
        for e in graph.edges:
            p = sol.branch_powers.get(e.id, 0.0)
            if e.kind == "dc_voltage_source" or e.kind == "dc_current_source":
                # sources supply when power < 0 (passive sign convention)
                if p < 0:
                    supplied += -p
                else:
                    absorbed += p
            else:
                absorbed += p
        # net should be ~0: supplied - absorbed ≈ 0
        residual = abs(supplied - absorbed)
        max_residual = max(max_residual, residual)
        # also check pure sum of all powers = 0 (Tellegen's theorem)
        total_p = sum(sol.branch_powers.values())
        tellegen = abs(total_p)
        max_residual = max(max_residual, tellegen)
        if supplied > 0 or absorbed > 0:
            power_passed = tellegen < TOL and residual < TOL
            if not power_passed:
                notes.append(
                    f"Power balance residual = {tellegen:.3e} W "
                    f"(supplied={supplied:.4f}, absorbed={absorbed:.4f})."
                )

    # --- KVL (sample over independent loops found by DFS) ---
    kvl_passed: bool | None = None
    if check_kvl and sol.ok and graph.num_edges() > 0:
        loops = _find_loops_for_kvl(graph)
        worst = 0.0
        for loop_edges in loops:
            total = 0.0
            for e, direction in loop_edges:
                v = sol.branch_voltages.get(e.id, 0.0)
                total += v if direction else -v
            worst = max(worst, abs(total))
        if loops:
            kvl_passed = worst < TOL * 100  # KVL tolerance looser due to loop sign
            max_residual = max(max_residual, worst)
            if not kvl_passed:
                notes.append(f"KVL residual max = {worst:.3e} V around a loop.")

    return VerificationResult(
        kcl_passed=kcl_passed,
        kvl_passed=kvl_passed,
        ohm_passed=ohm_passed,
        power_balance_passed=power_passed,
        notes=notes,
        max_residual=max_residual,
    )


def _find_loops_for_kvl(graph: CircuitGraph) -> list[list[tuple[Any, bool]]]:
    """
    Find simple cycles via DFS over the node graph; each loop is a list
    of (edge, forward?) where forward means a→b.
    """
    from collections import defaultdict
    adj: dict[int, list[tuple[int, Any]]] = defaultdict(list)
    for e in graph.edges:
        adj[e.node_a].append((e.node_b, e))
        adj[e.node_b].append((e.node_a, e))

    visited: set[int] = set()
    loops: list[list[tuple[Any, bool]]] = []

    def dfs(node: int, parent: int | None, path: list[tuple[int, Any, bool]]) -> None:
        visited.add(node)
        for nxt, e in adj[node]:
            if nxt == parent:
                continue
            forward = (e.node_a == node)
            # check if nxt is in path (cycle)
            for i, (pn, pe, pf) in enumerate(path):
                if pn == nxt:
                    loop: list[tuple[Any, bool]] = []
                    for j in range(i, len(path)):
                        _, ej, fj = path[j]
                        loop.append((ej, fj))
                    loop.append((e, forward))
                    if len(loop) >= 2:
                        loops.append(loop)
                    break
            else:
                if nxt not in visited:
                    dfs(nxt, node, path + [(node, e, forward)])

    for start in range(graph.num_nodes()):
        if start not in visited:
            dfs(start, None, [])

    # cap to avoid explosion
    return loops[:20]
