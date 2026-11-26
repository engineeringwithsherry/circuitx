"""
CIRCUITX — Symbolic MNA solver.

Solves the same Modified Nodal Analysis system as `mna.py` but using SymPy
Rationals so results are exact (e.g. 1/3 instead of 0.3333...).

Falls back to numerical solving automatically when:
  - the circuit contains irrational component values (rare in DC analysis)
  - the symbolic system is too large (>50 unknowns)
  - SymPy's linear_solve fails

The caller can request mode = "numerical" | "symbolic" | "both".
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal

import sympy as sp
from sympy import Rational, Matrix, simplify, nsimplify

from .topology import CircuitGraph, build_graph, Edge
from .mna import solve_mna_graph, MnaSolution


@dataclass
class SymbolicSolution:
    ok: bool
    mode: str  # "symbolic" | "numerical" | "both"
    node_voltages_sym: dict[int, sp.Expr] = field(default_factory=dict)
    node_voltages_num: dict[int, float] = field(default_factory=dict)
    branch_currents_sym: dict[str, sp.Expr] = field(default_factory=dict)
    branch_currents_num: dict[str, float] = field(default_factory=dict)
    branch_voltages_sym: dict[str, sp.Expr] = field(default_factory=dict)
    branch_voltages_num: dict[str, float] = field(default_factory=dict)
    branch_powers_sym: dict[str, sp.Expr] = field(default_factory=dict)
    branch_powers_num: dict[str, float] = field(default_factory=dict)
    error: str | None = None
    used_fallback: bool = False  # True if symbolic failed and we fell back to numerical


def _to_rational(v: float | int | None) -> Rational | None:
    if v is None:
        return None
    try:
        # nsimplify handles floats that are actually fractions (e.g. 0.5 → 1/2)
        # and tolerates tiny floating point noise.
        r = nsimplify(float(v), rational=True, tolerance=1e-10)
        return Rational(r)
    except Exception:
        return None


def solve_mna_symbolic(circuit: dict[str, Any], max_size: int = 50) -> SymbolicSolution:
    graph = build_graph(circuit)
    return solve_mna_symbolic_graph(graph, max_size=max_size)


def solve_mna_symbolic_graph(graph: CircuitGraph, max_size: int = 50) -> SymbolicSolution:
    n = graph.num_nodes()
    if n == 0:
        return SymbolicSolution(ok=True, mode="symbolic")

    ref = graph.reference_node if graph.reference_node is not None else 0
    unknown_nodes = [i for i in range(n) if i != ref]
    idx_of = {ni: k for k, ni in enumerate(unknown_nodes)}
    nv = len(unknown_nodes)

    vsrc = [e for e in graph.edges if e.kind == "dc_voltage_source"]
    nV = len(vsrc)
    isrc = [e for e in graph.edges if e.kind == "dc_current_source"]
    dsrc = [e for e in graph.edges if e.kind in ("vcvs", "ccvs", "vccs", "cccs")]
    nDv = sum(1 for e in dsrc if e.kind in ("vcvs", "ccvs"))
    ctrl_current_comps: list[str] = []
    for e in dsrc:
        if e.kind in ("ccvs", "cccs") and e.controlling_component_id:
            if e.controlling_component_id not in ctrl_current_comps:
                ctrl_current_comps.append(e.controlling_component_id)
    nCtrl = len(ctrl_current_comps)

    size = nv + nV + nDv + nCtrl
    size = max(size, nv)

    if size > max_size:
        # Too big for symbolic; fall back to numerical
        num = solve_mna_graph(graph)
        return _fallback_to_numerical(graph, num, "symbolic system too large")

    # Build symbolic matrix
    A = sp.zeros(size, size)
    z = sp.zeros(size, 1)

    # Resistors
    for e in graph.edges:
        if e.kind != "resistor" or e.value is None or e.value == 0:
            continue
        g = Rational(1) / _to_rational(e.value) or Rational(1, int(e.value))
        a, b = e.node_a, e.node_b
        if a != ref:
            A[idx_of[a], idx_of[a]] += g
        if b != ref:
            A[idx_of[b], idx_of[b]] += g
        if a != ref and b != ref:
            A[idx_of[a], idx_of[b]] -= g
            A[idx_of[b], idx_of[a]] -= g

    # Current sources
    for e in isrc:
        if e.value is None:
            continue
        I = _to_rational(e.value) or Rational(int(e.value))
        if e.direction in ("down", "left"):
            I = -I
        a, b = e.node_a, e.node_b
        if a != ref:
            z[idx_of[a]] += I
        if b != ref:
            z[idx_of[b]] -= I

    # Independent V sources
    for k, e in enumerate(vsrc):
        row_v = nv + k
        V = _to_rational(e.value) or Rational(int(e.value or 0))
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

    # Dependent sources (symbolic version of mna.py)
    dep_v_row = nv + nV
    ctrl_row_start = dep_v_row + nDv
    dep_v_idx = 0
    for e in dsrc:
        a, b = e.node_a, e.node_b
        gain = _to_rational(e.gain) or Rational(int(e.gain or 0))
        if e.polarity == "reversed":
            gain = -gain
        if e.kind == "vcvs":
            row_v = dep_v_row + dep_v_idx
            dep_v_idx += 1
            if a != ref:
                A[idx_of[a], row_v] += 1
                A[row_v, idx_of[a]] += 1
            if b != ref:
                A[idx_of[b], row_v] -= 1
                A[row_v, idx_of[b]] -= 1
            ca, cb = e.control_node_a, e.control_node_b
            if ca is not None and ca != ref:
                A[row_v, idx_of[ca]] -= gain
            if cb is not None and cb != ref:
                A[row_v, idx_of[cb]] += gain
        elif e.kind == "ccvs":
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
            A[row_v, row_ctrl] -= gain
        elif e.kind == "vccs":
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
            ctrl_idx = ctrl_current_comps.index(e.controlling_component_id)
            row_ctrl = ctrl_row_start + ctrl_idx
            if a != ref:
                A[idx_of[a], row_ctrl] -= gain
            if b != ref:
                A[idx_of[b], row_ctrl] += gain

    # Controlling current equations
    for ci, comp_id in enumerate(ctrl_current_comps):
        row_ctrl = ctrl_row_start + ci
        ctrl_edge = next((e for e in graph.edges if e.id == comp_id), None)
        if ctrl_edge is None:
            continue
        ce = ctrl_edge
        if ce.kind == "resistor" and ce.value:
            R = _to_rational(ce.value) or Rational(int(ce.value))
            A[row_ctrl, row_ctrl] += 1
            if ce.node_a != ref:
                A[row_ctrl, idx_of[ce.node_a]] -= 1 / R
            if ce.node_b != ref:
                A[row_ctrl, idx_of[ce.node_b]] += 1 / R
        elif ce.kind == "dc_voltage_source":
            vs_idx = vsrc.index(ce)
            vs_row = nv + vs_idx
            A[row_ctrl, vs_row] += 1
            A[vs_row, row_ctrl] += 1
        elif ce.kind == "dc_current_source":
            I = _to_rational(ce.value) or Rational(int(ce.value or 0))
            if ce.direction in ("down", "left"):
                I = -I
            A[row_ctrl, row_ctrl] += 1
            z[row_ctrl] = I

    # Solve symbolically
    try:
        x = A.solve(z)
        if x is None:
            raise ValueError("Symbolic solve returned None")
    except Exception as exc:
        # Fall back to numerical
        num = solve_mna_graph(graph)
        return _fallback_to_numerical(graph, num, f"symbolic solve failed: {exc}")

    # Extract symbolic node voltages
    node_voltages_sym: dict[int, sp.Expr] = {ref: sp.Integer(0)}
    for ni in unknown_nodes:
        node_voltages_sym[ni] = simplify(x[idx_of[ni]])

    # Extract source currents
    dep_v_currents: dict[str, sp.Expr] = {}
    dep_v_idx = 0
    for e in dsrc:
        if e.kind in ("vcvs", "ccvs"):
            dep_v_currents[e.label] = simplify(x[dep_v_row + dep_v_idx])
            dep_v_idx += 1
    ctrl_currents: dict[str, sp.Expr] = {}
    for ci, comp_id in enumerate(ctrl_current_comps):
        ctrl_currents[comp_id] = simplify(x[ctrl_row_start + ci])

    source_currents_sym: dict[str, sp.Expr] = {}
    for k, e in enumerate(vsrc):
        source_currents_sym[e.label] = simplify(x[nv + k])

    # Branch voltages and currents
    branch_voltages_sym: dict[str, sp.Expr] = {}
    branch_currents_sym: dict[str, sp.Expr] = {}
    branch_powers_sym: dict[str, sp.Expr] = {}
    for e in graph.edges:
        va = node_voltages_sym.get(e.node_a, sp.Integer(0))
        vb = node_voltages_sym.get(e.node_b, sp.Integer(0))
        vd = simplify(va - vb)
        branch_voltages_sym[e.id] = vd
        if e.kind == "resistor" and e.value:
            R = _to_rational(e.value) or Rational(int(e.value))
            i = simplify(vd / R)
        elif e.kind == "dc_voltage_source":
            i = source_currents_sym.get(e.label, sp.Integer(0))
        elif e.kind == "dc_current_source":
            I = _to_rational(e.value) or Rational(int(e.value or 0))
            if e.direction in ("down", "left"):
                I = -I
            i = I
        elif e.kind in ("vcvs", "ccvs"):
            i = dep_v_currents.get(e.label, sp.Integer(0))
        elif e.kind in ("vccs", "cccs"):
            gain = _to_rational(e.gain) or Rational(int(e.gain or 0))
            if e.polarity == "reversed":
                gain = -gain
            if e.kind == "vccs":
                ca, cb = e.control_node_a, e.control_node_b
                v_ctrl = node_voltages_sym.get(ca, sp.Integer(0)) - node_voltages_sym.get(cb, sp.Integer(0))
                i = simplify(gain * v_ctrl)
            else:
                I_ctrl = ctrl_currents.get(e.controlling_component_id or "", sp.Integer(0))
                i = simplify(gain * I_ctrl)
        else:
            i = sp.Integer(0)
        branch_currents_sym[e.id] = i
        branch_powers_sym[e.id] = simplify(vd * i)

    # Also compute numerical approximations for convenience
    node_voltages_num: dict[int, float] = {k: float(v) for k, v in node_voltages_sym.items()}
    branch_currents_num: dict[str, float] = {k: float(v) for k, v in branch_currents_sym.items()}
    branch_voltages_num: dict[str, float] = {k: float(v) for k, v in branch_voltages_sym.items()}
    branch_powers_num: dict[str, float] = {k: float(v) for k, v in branch_powers_sym.items()}

    return SymbolicSolution(
        ok=True,
        mode="symbolic",
        node_voltages_sym=node_voltages_sym,
        node_voltages_num=node_voltages_num,
        branch_currents_sym=branch_currents_sym,
        branch_currents_num=branch_currents_num,
        branch_voltages_sym=branch_voltages_sym,
        branch_voltages_num=branch_voltages_num,
        branch_powers_sym=branch_powers_sym,
        branch_powers_num=branch_powers_num,
    )


def _fallback_to_numerical(graph: CircuitGraph, num: MnaSolution, reason: str) -> SymbolicSolution:
    return SymbolicSolution(
        ok=num.ok,
        mode="symbolic",
        node_voltages_num=num.node_voltages,
        branch_currents_num=num.branch_currents,
        branch_voltages_num=num.branch_voltages,
        branch_powers_num=num.branch_powers,
        error=num.error or f"Symbolic solve fell back to numerical ({reason})",
        used_fallback=True,
    )


def format_symbolic(expr: sp.Expr) -> str:
    """Format a SymPy expression for display (LaTeX)."""
    return sp.latex(expr)


def format_symbolic_plain(expr: sp.Expr) -> str:
    """Format a SymPy expression as plain text."""
    return str(expr)
