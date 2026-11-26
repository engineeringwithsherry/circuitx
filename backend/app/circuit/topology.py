"""
CIRCUITX — Circuit topology engine.

Converts the editor's component + connection data into a graph-based
electrical network representation using union-find to identify
electrically common terminals (nodes).

Only actual terminal connections (wires, junctions, explicit connections)
determine connectivity — never visual proximity.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import numpy as np


# ---------------------------------------------------------------------------
# Data models
# ---------------------------------------------------------------------------

@dataclass
class Terminal:
    component_id: str
    terminal_id: str  # "a" or "b"

    def key(self) -> str:
        return f"{self.component_id}:{self.terminal_id}"


@dataclass
class Component:
    id: str
    kind: str  # resistor | dc_voltage_source | dc_current_source | ground | wire | junction | open_terminal | vcvs | ccvs | vccs | cccs
    label: str
    x: float
    y: float
    orientation: str
    resistance: float | None = None
    voltage: float | None = None
    current: float | None = None
    polarity: str = "normal"
    direction: str = "up"
    terminals: list[Terminal] = field(default_factory=list)
    note: str | None = None
    # Part 3 — dependent-source fields
    gain: float | None = None
    controlling_component_id: str | None = None
    control_from: tuple[str, str] | None = None  # (component_id, terminal_id)
    control_to: tuple[str, str] | None = None


@dataclass
class Edge:
    """A branch in the circuit graph: a component connecting two nodes."""
    id: str
    component_id: str
    kind: str
    label: str
    node_a: int  # node index
    node_b: int
    value: float | None  # resistance / voltage / current
    polarity: str = "normal"
    direction: str = "up"
    # Part 3 — dependent-source fields
    gain: float | None = None
    controlling_component_id: str | None = None  # for CCVS/CCCS: which component's current controls this source
    control_node_a: int | None = None  # for VCVS/VCCS: node of + control terminal
    control_node_b: int | None = None  # for VCVS/VCCS: node of - control terminal


@dataclass
class CircuitGraph:
    """Graph representation: nodes (sets of common terminals) + edges (branches)."""
    nodes: list[list[Terminal]]  # node_index -> list of terminals on that node
    edges: list[Edge]
    # mapping: terminal key -> node index
    terminal_to_node: dict[str, int]
    reference_node: int | None = None

    def num_nodes(self) -> int:
        return len(self.nodes)

    def num_edges(self) -> int:
        return len(self.edges)


# ---------------------------------------------------------------------------
# Union-Find
# ---------------------------------------------------------------------------

class UnionFind:
    def __init__(self) -> None:
        self.parent: dict[str, str] = {}
        self.rank: dict[str, int] = {}

    def add(self, key: str) -> None:
        if key not in self.parent:
            self.parent[key] = key
            self.rank[key] = 0

    def find(self, key: str) -> str:
        self.add(key)
        root = key
        while self.parent[root] != root:
            root = self.parent[root]
        # path compression
        while self.parent[key] != root:
            nxt = self.parent[key]
            self.parent[key] = root
            key = nxt
        return root

    def union(self, a: str, b: str) -> None:
        ra, rb = self.find(a), self.find(b)
        if ra == rb:
            return
        if self.rank[ra] < self.rank[rb]:
            ra, rb = rb, ra
        self.parent[rb] = ra
        if self.rank[ra] == self.rank[rb]:
            self.rank[ra] += 1

    def groups(self) -> dict[str, list[str]]:
        out: dict[str, list[str]] = {}
        for k in list(self.parent.keys()):
            root = self.find(k)
            out.setdefault(root, []).append(k)
        return out


# ---------------------------------------------------------------------------
# Build graph from editor data
# ---------------------------------------------------------------------------

def _parse_terminal(t: dict[str, str], fallback_component_id: str | None = None) -> Terminal:
    """Parse a terminal dict.

    Two formats are supported:
      - connection-style: {componentId, terminalId}
      - component-style:  {id, x, y}  (terminal local to a component;
        the component id must be passed via fallback_component_id)
    """
    if "componentId" in t and "terminalId" in t:
        return Terminal(component_id=t["componentId"], terminal_id=t["terminalId"])
    # component-local: {id: "a", x, y}
    return Terminal(
        component_id=fallback_component_id or t.get("componentId") or "",
        terminal_id=t.get("id") or t.get("terminalId") or "",
    )


def build_graph(circuit: dict[str, Any]) -> CircuitGraph:
    """
    Build a CircuitGraph from a CIRCUITX circuit dict.

    Rules:
      - Every component terminal is a distinct electrical point initially.
      - Wires and junctions are zero-resistance links that UNION their
        connected terminals into a single electrical node.
      - Explicit connections (from the editor's connection list) also union
        terminals.
      - Ground components force their connected terminal onto the reference
        node.
    """
    components_data = circuit.get("components", [])
    connections_data = circuit.get("connections", [])

    # Parse components
    components: dict[str, Component] = {}
    for c in components_data:
        # Ground and open_terminal are single-electrical-terminal components:
        # the editor draws them with 2 terminals (a + a decorative symbol end),
        # but only terminal "a" is electrically meaningful.
        if c["kind"] == "ground":
            terminals = [
                _parse_terminal(t, fallback_component_id=c["id"])
                for t in c.get("terminals", [])
                if t.get("id") == "a"
            ]
        elif c["kind"] == "open_terminal":
            terminals = [
                _parse_terminal(t, fallback_component_id=c["id"])
                for t in c.get("terminals", [])
                if t.get("id") == "a"
            ]
        else:
            terminals = [_parse_terminal(t, fallback_component_id=c["id"]) for t in c.get("terminals", [])]
        # Ensure two terminals for two-terminal components
        if len(terminals) != 2 and c["kind"] in (
            "resistor", "dc_voltage_source", "dc_current_source", "wire",
            "vcvs", "ccvs", "vccs", "cccs",
        ):
            # fallback: skip; validation will catch this elsewhere
            continue
        # Parse dependent-source control fields
        gain = c.get("gain")
        ctrl_comp = c.get("controllingComponentId") or c.get("controlling_component_id")
        cfrom = c.get("controlFrom") or c.get("control_from")
        cto = c.get("controlTo") or c.get("control_to")
        control_from = None
        control_to = None
        if isinstance(cfrom, dict):
            control_from = (cfrom.get("componentId", ""), cfrom.get("terminalId", ""))
        if isinstance(cto, dict):
            control_to = (cto.get("componentId", ""), cto.get("terminalId", ""))
        comp = Component(
            id=c["id"],
            kind=c["kind"],
            label=c.get("label", c["id"]),
            x=c.get("x", 0),
            y=c.get("y", 0),
            orientation=c.get("orientation", "horizontal"),
            resistance=c.get("resistance"),
            voltage=c.get("voltage"),
            current=c.get("current"),
            polarity=c.get("polarity", "normal"),
            direction=c.get("direction", "up"),
            terminals=terminals,
            note=c.get("note"),
            gain=float(gain) if gain is not None else None,
            controlling_component_id=ctrl_comp,
            control_from=control_from,
            control_to=control_to,
        )
        components[comp.id] = comp

    # Union-Find over terminal keys
    uf = UnionFind()
    for comp in components.values():
        for t in comp.terminals:
            uf.add(t.key())

    # Helper to resolve terminal by componentId+terminalId
    def find_terminal(comp_id: str, term_id: str) -> Terminal | None:
        c = components.get(comp_id)
        if not c:
            return None
        for t in c.terminals:
            if t.terminal_id == term_id:
                return t
        return None

    # Apply explicit connections
    for conn in connections_data:
        f = conn["from"]
        to = conn["to"]
        tf = find_terminal(f["componentId"], f["terminalId"])
        tt = find_terminal(to["componentId"], to["terminalId"])
        if tf and tt:
            uf.union(tf.key(), tt.key())

    # Wire and junction components union their own two terminals
    # (they are ideal conductors)
    for comp in components.values():
        if comp.kind in ("wire", "junction"):
            if len(comp.terminals) == 2:
                uf.union(comp.terminals[0].key(), comp.terminals[1].key())

    # All ground terminals are electrically common (they all represent the
    # same reference node, 0V). Union them together so multiple ground
    # components collapse into a single reference node.
    ground_terminals: list[str] = []
    for comp in components.values():
        if comp.kind == "ground":
            for t in comp.terminals:
                ground_terminals.append(t.key())
    for i in range(1, len(ground_terminals)):
        uf.union(ground_terminals[0], ground_terminals[i])

    # Group terminals into nodes
    groups = uf.groups()
    # Build node list (sorted for determinism)
    node_list: list[list[Terminal]] = []
    key_to_node: dict[str, int] = {}
    for root, members in sorted(groups.items(), key=lambda kv: kv[0]):
        idx = len(node_list)
        node_list.append([Terminal(component_id=k.split(":")[0], terminal_id=k.split(":")[1]) for k in members])
        for k in members:
            key_to_node[k] = idx

    # Reference node: any node containing a ground terminal
    reference_node = None
    for i, node in enumerate(node_list):
        for term in node:
            comp = components.get(term.component_id)
            if comp and comp.kind == "ground":
                reference_node = i
                break
        if reference_node is not None:
            break

    # Build edges: every two-terminal component (except wire/junction/ground/open_terminal)
    # becomes an edge between the nodes of its two terminals.
    edges: list[Edge] = []
    for comp in components.values():
        if comp.kind in ("wire", "junction", "ground", "open_terminal"):
            continue
        if len(comp.terminals) != 2:
            continue
        ta, tb = comp.terminals
        na = key_to_node.get(ta.key())
        nb = key_to_node.get(tb.key())
        if na is None or nb is None:
            continue
        value = None
        if comp.kind == "resistor":
            value = comp.resistance
        elif comp.kind == "dc_voltage_source":
            value = comp.voltage
        elif comp.kind == "dc_current_source":
            value = comp.current
        elif comp.kind in ("vcvs", "ccvs", "vccs", "cccs"):
            value = comp.gain  # the gain (μ, r, g, β)
        # Resolve control nodes/controlling component for dependent sources
        ctrl_node_a = None
        ctrl_node_b = None
        if comp.kind in ("vcvs", "vccs") and comp.control_from and comp.control_to:
            cf_key = f"{comp.control_from[0]}:{comp.control_from[1]}"
            ct_key = f"{comp.control_to[0]}:{comp.control_to[1]}"
            ctrl_node_a = key_to_node.get(cf_key)
            ctrl_node_b = key_to_node.get(ct_key)
        edges.append(Edge(
            id=comp.id,
            component_id=comp.id,
            kind=comp.kind,
            label=comp.label,
            node_a=na,
            node_b=nb,
            value=value,
            polarity=comp.polarity,
            direction=comp.direction,
            gain=comp.gain,
            controlling_component_id=comp.controlling_component_id,
            control_node_a=ctrl_node_a,
            control_node_b=ctrl_node_b,
        ))

    return CircuitGraph(
        nodes=node_list,
        edges=edges,
        terminal_to_node=key_to_node,
        reference_node=reference_node,
    )


# ---------------------------------------------------------------------------
# Topology queries
# ---------------------------------------------------------------------------

def find_series_pairs(graph: CircuitGraph) -> list[tuple[str, str]]:
    """
    Find pairs of two-terminal components in series: a node connecting
    exactly two non-source edges, where neither edge is a source short.
    Used by series-parallel reduction heuristics.
    """
    from collections import defaultdict
    node_edges: dict[int, list[Edge]] = defaultdict(list)
    for e in graph.edges:
        node_edges[e.node_a].append(e)
        node_edges[e.node_b].append(e)

    pairs: list[tuple[str, str]] = []
    for n, edges in node_edges.items():
        # node connects exactly 2 edges, both resistors, not reference
        unique = list({e.id for e in edges})
        if len(unique) == 2 and all(
            graph_edge(graph, eid).kind == "resistor" for eid in unique
        ):
            pairs.append((unique[0], unique[1]))
    return pairs


def graph_edge(graph: CircuitGraph, eid: str) -> Edge:
    for e in graph.edges:
        if e.id == eid:
            return e
    raise KeyError(eid)


def find_parallel_pairs(graph: CircuitGraph) -> list[tuple[str, str]]:
    """Find resistor pairs sharing the same two nodes."""
    by_pair: dict[tuple[int, int], list[str]] = {}
    for e in graph.edges:
        if e.kind != "resistor":
            continue
        key = tuple(sorted((e.node_a, e.node_b)))
        by_pair.setdefault(key, []).append(e.id)
    pairs: list[tuple[str, str]] = []
    for ids in by_pair.values():
        if len(ids) >= 2:
            for i in range(len(ids)):
                for j in range(i + 1, len(ids)):
                    pairs.append((ids[i], ids[j]))
    return pairs


def adjacency(graph: CircuitGraph) -> dict[int, list[int]]:
    adj: dict[int, list[int]] = {i: [] for i in range(graph.num_nodes())}
    for e in graph.edges:
        adj[e.node_a].append(e.node_b)
        adj[e.node_b].append(e.node_a)
    return adj


def independent_loops(graph: CircuitGraph) -> list[list[int]]:
    """
    Identify independent loops (cycle basis) using DFS.
    Returns list of node-index sequences describing each loop.
    """
    adj = adjacency(graph)
    visited: set[int] = set()
    loops: list[list[int]] = []

    def dfs(node: int, parent: int, path: list[int]) -> None:
        visited.add(node)
        for nxt in adj[node]:
            if nxt == parent:
                continue
            if nxt in path:
                # found a cycle: slice from first occurrence
                start = path.index(nxt)
                cycle = path[start:] + [node]
                # normalize: rotate to smallest index first, dedupe direction
                if len(cycle) >= 3 and cycle not in loops:
                    # also store reversed-normalized
                    rev = list(reversed(cycle))
                    norm = min(cycle, rev)
                    if norm not in loops:
                        loops.append(norm)
            elif nxt not in visited:
                dfs(nxt, node, path + [node])

    for start in range(graph.num_nodes()):
        if start not in visited:
            dfs(start, -1, [])

    return loops


def is_connected(graph: CircuitGraph) -> bool:
    """True if every node with at least one edge is reachable from any other."""
    if graph.num_nodes() == 0:
        return True
    adj = adjacency(graph)
    # start from any node that has edges
    start = next((i for i, ns in adj.items() if ns), None)
    if start is None:
        return True
    seen: set[int] = {start}
    stack = [start]
    while stack:
        n = stack.pop()
        for nxt in adj[n]:
            if nxt not in seen:
                seen.add(nxt)
                stack.append(nxt)
    # every node that has at least one edge must be in seen
    for i, ns in adj.items():
        if ns and i not in seen:
            return False
    return True
