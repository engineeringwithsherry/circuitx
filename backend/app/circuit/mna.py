"""
CIRCUITX — Modified Nodal Analysis (MNA) solver.

Builds and solves the MNA system:
    [ G  B ] [ v ]   [ I ]
    [ C  D ] [ j ] = [ V ]

where:
  G  = conductance matrix (n_nodes × n_nodes, excluding reference)
  B/C = incidence for voltage sources
  D   = zero (or 1 for current-source companions)
  v   = node voltages (unknowns)
  j   = currents through voltage sources (unknowns)

Handles:
  - resistors (G = 1/R)
  - independent DC voltage sources (V)
  - independent DC current sources (I)
  - ground as reference node

Returns node voltages, source currents, and per-branch currents/voltages.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import numpy as np

from .topology import CircuitGraph, build_graph, Edge


@dataclass
class BranchResult:
    """Per-branch (per-edge) results."""
    edge_id: str
    label: str
    kind: str
    node_a: int
    node_b: int
    voltage_a: float
    voltage_b: float
    voltage_drop: float  # V_a - V_b (node voltages)
    current: float  # amps, from a to b through the branch
    power: float  # watts

@dataclass
class MnaSolution:
    ok: bool
    node_voltages: dict[int, float]  # node index -> voltage (V), reference = 0
    source_currents: dict[str, float]  # voltage source label -> current (A)
    branch_currents: dict[str, float]  # edge id -> current (A), a→b
    branch_voltages: dict[str, float]  # edge id -> V_a - V_b
    branch_powers: dict[str, float]  # edge id -> power (W)
    branches: list[BranchResult] = field(default_factory=list)
    error: str | None = None
    singular: bool = False


def solve_mna(circuit: dict[str, Any]) -> MnaSolution:
    graph = build_graph(circuit)
    return solve_mna_graph(graph)


def solve_mna_graph(graph: CircuitGraph) -> MnaSolution:
    n = graph.num_nodes()
    if n == 0:
        return MnaSolution(
            ok=True,
            node_voltages={},
            source_currents={},
            branch_currents={},
            branch_voltages={},
            branch_powers={},
        )

    # Pick reference: explicit ground, else node 0
    ref = graph.reference_node if graph.reference_node is not None else 0
    unknown_nodes = [i for i in range(n) if i != ref]
    idx_of = {ni: k for k, ni in enumerate(unknown_nodes)}
    nv = len(unknown_nodes)

    # voltage source edges (independent)
    vsrc = [e for e in graph.edges if e.kind == "dc_voltage_source"]
    nV = len(vsrc)
    # current source edges (independent)
    isrc = [e for e in graph.edges if e.kind == "dc_current_source"]
    # Part 3 — dependent sources
    dsrc = [e for e in graph.edges if e.kind in ("vcvs", "ccvs", "vccs", "cccs")]
    # CCVS and CCCS need the controlling component's current as an extra unknown.
    # Each current-controlled source adds one extra unknown (the controlling current).
    # Each VCVS/VCCS/CCVS/CCCS that is itself a voltage source (VCVS, CCVS) adds one
    # extra unknown (its own current), same as independent V sources.
    nDv = sum(1 for e in dsrc if e.kind in ("vcvs", "ccvs"))  # dependent V sources
    nDi = sum(1 for e in dsrc if e.kind in ("vccs", "cccs"))  # dependent I sources
    # For current-controlled sources, we need extra unknowns for the controlling currents.
    # Each unique controlling component adds one extra unknown.
    ctrl_current_comps: list[str] = []
    for e in dsrc:
        if e.kind in ("ccvs", "cccs") and e.controlling_component_id:
            if e.controlling_component_id not in ctrl_current_comps:
                ctrl_current_comps.append(e.controlling_component_id)
    nCtrl = len(ctrl_current_comps)

    size = nv + nV + nDv + nCtrl
    if size == 0 and not dsrc:
        # only resistors with reference node; everything at 0 V
        node_voltages = {i: 0.0 for i in range(n)}
        return _assemble_solution(graph, node_voltages, {}, {})

    # If only dependent current sources (no V sources, no controlling currents needed),
    # we still need at least the node block.
    size = max(size, nv)
    A = np.zeros((size, size), dtype=float)
    z = np.zeros(size, dtype=float)

    # conductance stamp for resistors
    for e in graph.edges:
        if e.kind != "resistor" or e.value is None or e.value == 0:
            continue
        g = 1.0 / e.value
        a, b = e.node_a, e.node_b
        if a != ref:
            A[idx_of[a], idx_of[a]] += g
        if b != ref:
            A[idx_of[b], idx_of[b]] += g
        if a != ref and b != ref:
            A[idx_of[a], idx_of[b]] -= g
            A[idx_of[b], idx_of[a]] -= g

    # current source injection
    for e in isrc:
        if e.value is None:
            continue
        # direction 'up'/'right' = current flows a→b by default
        # current source pushes current out of terminal b, into a (default).
        # i.e., injects +I into node a, -I into node b.
        # We treat direction 'normal' (default) as: current enters node_a from outside.
        I = float(e.value)
        # polarity of current source direction: if 'reversed' we flip.
        # For simplicity, default direction = current flows from a to b externally,
        # i.e., current source pulls I from b to a internally.
        # Net injection: +I into a, -I into b.
        a, b = e.node_a, e.node_b
        # Allow direction attribute to flip if needed:
        # 'up'/'right' → current a→b externally → inject +I to a, -I to b
        # 'down'/'left' → reverse
        if e.direction in ("down", "left"):
            I = -I
        if a != ref:
            z[idx_of[a]] += I
        if b != ref:
            z[idx_of[b]] -= I

    # voltage source stamps (independent)
    for k, e in enumerate(vsrc):
        row_v = nv + k
        V = float(e.value or 0)
        if e.polarity == "reversed":
            V = -V
        a, b = e.node_a, e.node_b
        if a != ref:
            A[idx_of[a], row_v] += 1
            A[row_v, idx_of[a]] += 1
        if b != ref:
            A[idx_of[b], row_v] -= 1
            A[row_v, idx_of[b]] -= 1
        z[row_v] = V

    # Part 3 — Dependent source stamps
    # VCVS: V_a - V_b = μ * (V_ctrl+ - V_ctrl-)
    #   extra unknown = current through the VCVS (row_v)
    # CCVS: V_a - V_b = r * I_ctrl  (I_ctrl is an extra unknown)
    #   extra unknowns: current through CCVS (row_v) + controlling current (row_ctrl)
    # VCCS: injects g * (V_ctrl+ - V_ctrl-) into node a, out of node b (no extra unknown)
    # CCCS: injects β * I_ctrl into node a, out of node b (I_ctrl is an extra unknown)
    dep_v_row = nv + nV  # start of dependent V source current unknowns
    ctrl_row_start = dep_v_row + nDv  # start of controlling-current unknowns
    dep_v_idx = 0
    for e in dsrc:
        a, b = e.node_a, e.node_b
        gain = float(e.gain or 0)
        if e.polarity == "reversed":
            gain = -gain
        if e.kind == "vcvs":
            # V_a - V_b - μ*(V_ca - V_cb) = 0
            row_v = dep_v_row + dep_v_idx
            dep_v_idx += 1
            if a != ref:
                A[idx_of[a], row_v] += 1
                A[row_v, idx_of[a]] += 1
            if b != ref:
                A[idx_of[b], row_v] -= 1
                A[row_v, idx_of[b]] -= 1
            # control voltage terms: -μ*V_ca + μ*V_cb on the V-source row
            ca, cb = e.control_node_a, e.control_node_b
            if ca is not None and ca != ref:
                A[row_v, idx_of[ca]] -= gain
            if cb is not None and cb != ref:
                A[row_v, idx_of[cb]] += gain
            z[row_v] = 0
        elif e.kind == "ccvs":
            # V_a - V_b - r*I_ctrl = 0; I_ctrl is an extra unknown at row_ctrl
            row_v = dep_v_row + dep_v_idx
            dep_v_idx += 1
            ctrl_idx = ctrl_current_comps.index(e.controlling_component_id)
            row_ctrl = ctrl_row_start + ctrl_idx
            if a != ref:
                A[idx_of[a], row_v] += 1
                A[row_v, idx_of[a]] += 1
            if b != ref:
                A[idx_of[b], row_v] -= 1
                A[row_v, idx_of[b]] -= 1
            # -r*I_ctrl on the V-source row
            A[row_v, row_ctrl] -= gain
            # The controlling current equation is stamped once per controlling component below.
            z[row_v] = 0
        elif e.kind == "vccs":
            # VCCS outputs gain*(V_ca - V_cb) flowing from a to b externally.
            # That means current ENTERS node a from external (injection -gain*V_ctrl into a)
            # and LEAVES node b (injection +gain*V_ctrl into b).
            # KCL at node a: +gain*V_ctrl enters (so subtract from leaving sum)
            # → A[idx_of[a], idx_of[ca]] -= gain; A[idx_of[a], idx_of[cb]] += gain
            ca, cb = e.control_node_a, e.control_node_b
            if a != ref:
                if ca is not None and ca != ref:
                    A[idx_of[a], idx_of[ca]] -= gain
                if cb is not None and cb != ref:
                    A[idx_of[a], idx_of[cb]] += gain
            if b != ref:
                if ca is not None and ca != ref:
                    A[idx_of[b], idx_of[ca]] += gain
                if cb is not None and cb != ref:
                    A[idx_of[b], idx_of[cb]] -= gain
        elif e.kind == "cccs":
            # CCCS outputs gain*I_ctrl flowing from a to b externally.
            # Current enters a (injection -gain*I_ctrl), leaves b (injection +gain*I_ctrl).
            ctrl_idx = ctrl_current_comps.index(e.controlling_component_id)
            row_ctrl = ctrl_row_start + ctrl_idx
            if a != ref:
                A[idx_of[a], row_ctrl] -= gain
            if b != ref:
                A[idx_of[b], row_ctrl] += gain

    # Stamp the controlling-current equations for current-controlled sources.
    # For a controlling component that is a resistor: I_ctrl = (V_a - V_b) / R
    # For a controlling component that is a voltage source: I_ctrl is already an unknown.
    # For a controlling component that is a current source: I_ctrl = the source value (known).
    for ci, comp_id in enumerate(ctrl_current_comps):
        row_ctrl = ctrl_row_start + ci
        ctrl_edge = next((e for e in graph.edges if e.id == comp_id), None)
        if ctrl_edge is None:
            continue
        ce = ctrl_edge
        if ce.kind == "resistor" and ce.value:
            # I_ctrl - (V_a - V_b)/R = 0  →  I_ctrl*1 - V_a/R + V_b/R = 0
            A[row_ctrl, row_ctrl] += 1
            if ce.node_a != ref:
                A[row_ctrl, idx_of[ce.node_a]] -= 1.0 / ce.value
            if ce.node_b != ref:
                A[row_ctrl, idx_of[ce.node_b]] += 1.0 / ce.value
            z[row_ctrl] = 0
        elif ce.kind == "dc_voltage_source":
            # find the voltage source's unknown row and link
            vs_idx = vsrc.index(ce)
            vs_row = nv + vs_idx
            A[row_ctrl, vs_row] += 1  # I_ctrl = current through that V source
            A[vs_row, row_ctrl] += 1  # symmetry (already stamped, but harmless)
        elif ce.kind == "dc_current_source":
            I = float(ce.value or 0)
            if ce.direction in ("down", "left"):
                I = -I
            A[row_ctrl, row_ctrl] += 1
            z[row_ctrl] = I

    # solve
    try:
        # Use lstsq fallback when the system is rank-deficient (which can
        # happen legitimately with dependent sources during Thevenin R calc).
        # First try direct solve; if singular, fall back to least-squares.
        try:
            x = np.linalg.solve(A, z)
        except np.linalg.LinAlgError:
            # Check rank to distinguish "really singular" from "just ill-conditioned"
            rank = np.linalg.matrix_rank(A)
            if rank < size:
                return MnaSolution(
                    ok=False, node_voltages={}, source_currents={},
                    branch_currents={}, branch_voltages={}, branch_powers={},
                    error="Singular system: the circuit equations are inconsistent or under-determined "
                          "(e.g., a floating voltage source, an open circuit, or conflicting sources).",
                    singular=True,
                )
            x, _, _, _ = np.linalg.lstsq(A, z, rcond=None)
    except Exception as exc:
        return MnaSolution(
            ok=False, node_voltages={}, source_currents={},
            branch_currents={}, branch_voltages={}, branch_powers={},
            error=f"Linear algebra error: {exc}",
            singular=True,
        )

    # extract node voltages
    node_voltages: dict[int, float] = {ref: 0.0}
    for ni in unknown_nodes:
        node_voltages[ni] = float(x[idx_of[ni]])

    # extract source currents (current through each V source, a→b externally)
    source_currents: dict[str, float] = {}
    for k, e in enumerate(vsrc):
        source_currents[e.label] = float(x[nv + k])

    # Part 3 — extract dependent V source currents and controlling currents
    dep_v_currents: dict[str, float] = {}
    dep_v_idx = 0
    for e in dsrc:
        if e.kind in ("vcvs", "ccvs"):
            dep_v_currents[e.label] = float(x[dep_v_row + dep_v_idx])
            dep_v_idx += 1
    ctrl_currents: dict[str, float] = {}
    for ci, comp_id in enumerate(ctrl_current_comps):
        ctrl_currents[comp_id] = float(x[ctrl_row_start + ci])

    # branch voltages and currents
    branch_voltages: dict[str, float] = {}
    branch_currents: dict[str, float] = {}
    branch_powers: dict[str, float] = {}
    for e in graph.edges:
        va = node_voltages[e.node_a]
        vb = node_voltages[e.node_b]
        vd = va - vb
        branch_voltages[e.id] = vd
        if e.kind == "resistor" and e.value:
            i = vd / e.value
        elif e.kind == "dc_voltage_source":
            i = source_currents.get(e.label, 0.0)
        elif e.kind == "dc_current_source":
            I = float(e.value or 0)
            if e.direction in ("down", "left"):
                I = -I
            i = I
        elif e.kind in ("vcvs", "ccvs"):
            i = dep_v_currents.get(e.label, 0.0)
        elif e.kind in ("vccs", "cccs"):
            gain = float(e.gain or 0)
            if e.polarity == "reversed":
                gain = -gain
            if e.kind == "vccs":
                ca, cb = e.control_node_a, e.control_node_b
                v_ctrl = (node_voltages.get(ca, 0.0) if ca is not None else 0.0) - \
                         (node_voltages.get(cb, 0.0) if cb is not None else 0.0)
                # VCCS outputs gain*v_ctrl from a to b externally
                i = gain * v_ctrl
            else:  # cccs
                I_ctrl = ctrl_currents.get(e.controlling_component_id or "", 0.0)
                i = gain * I_ctrl
        else:
            i = 0.0
        branch_currents[e.id] = i
        branch_powers[e.id] = vd * i

    branches: list[BranchResult] = []
    for e in graph.edges:
        branches.append(BranchResult(
            edge_id=e.id, label=e.label, kind=e.kind,
            node_a=e.node_a, node_b=e.node_b,
            voltage_a=node_voltages[e.node_a],
            voltage_b=node_voltages[e.node_b],
            voltage_drop=branch_voltages[e.id],
            current=branch_currents[e.id],
            power=branch_powers[e.id],
        ))

    return MnaSolution(
        ok=True,
        node_voltages=node_voltages,
        source_currents=source_currents,
        branch_currents=branch_currents,
        branch_voltages=branch_voltages,
        branch_powers=branch_powers,
        branches=branches,
    )


def _assemble_solution(
    graph: CircuitGraph,
    node_voltages: dict[int, float],
    source_currents: dict[str, float],
    branch_currents: dict[str, float],
) -> MnaSolution:
    branch_voltages: dict[str, float] = {}
    branch_powers: dict[str, float] = {}
    for e in graph.edges:
        vd = node_voltages.get(e.node_a, 0.0) - node_voltages.get(e.node_b, 0.0)
        branch_voltages[e.id] = vd
        i = branch_currents.get(e.id, 0.0)
        branch_powers[e.id] = vd * i
    branches = [
        BranchResult(
            edge_id=e.id, label=e.label, kind=e.kind,
            node_a=e.node_a, node_b=e.node_b,
            voltage_a=node_voltages.get(e.node_a, 0.0),
            voltage_b=node_voltages.get(e.node_b, 0.0),
            voltage_drop=branch_voltages[e.id],
            current=branch_currents.get(e.id, 0.0),
            power=branch_powers[e.id],
        ) for e in graph.edges
    ]
    return MnaSolution(
        ok=True,
        node_voltages=node_voltages,
        source_currents=source_currents,
        branch_currents=branch_currents,
        branch_voltages=branch_voltages,
        branch_powers=branch_powers,
        branches=branches,
    )
