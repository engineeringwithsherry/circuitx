"""
CIRCUITX — FastAPI backend entrypoint.

Run:  uvicorn app.main:app --host 0.0.0.0 --port 8001
"""
from __future__ import annotations

import base64
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

from .schemas.requests import (
    CircuitRequest, SolveRequest, CompareRequest,
    ImageRecognizeRequest, ImageConfirmRequest,
)
from .schemas.solution import Solution
from .circuit.topology import build_graph
from .circuit.validation import validate_circuit
from .solvers.dispatcher import solve, METHODS
from .circuit.symbolic import solve_mna_symbolic, format_symbolic, format_symbolic_plain
from .services.recognition import recognize
from .services.advisor import analyze_circuit
from .services.export import generate_solution_pdf, generate_solution_latex
from .services.practice import (
    generate_question, check_answer, TOPIC_GENERATORS, TOPIC_DIFFICULTIES,
    PracticeQuestion,
)

app = FastAPI(
    title="CIRCUITX Solver API",
    version="2.0.0",
    description="Mathematical circuit analysis engine for CIRCUITX. 15 methods, MNA-based, with verification. Millman's Theorem is intentionally excluded.",
)

import os

# CORS: allow all origins by default (student project).
# Set CORS_ORIGINS env var (comma-separated) to restrict in production.
_cors_env = os.environ.get("CORS_ORIGINS", "").strip()
_cors_origins = [o.strip() for o in _cors_env.split(",") if o.strip()] if _cors_env else ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _to_dict(c: CircuitRequest) -> dict[str, Any]:
    return c.model_dump(by_alias=True)


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health() -> dict[str, Any]:
    return {"status": "ok", "service": "circuitx-solver", "version": "2.0.0"}


@app.get("/api/health/solver")
def health_solver() -> dict[str, Any]:
    return {
        "status": "ok",
        "methods_supported": sorted(METHODS.keys()),
        "methods_count": len(METHODS),
        "millman_included": False,
    }


@app.get("/api/health/recognition")
def health_recognition() -> dict[str, Any]:
    import os
    provider = os.environ.get("RECOGNITION_PROVIDER", "zai")
    return {
        "status": "ok",
        "provider": provider,
        "opencv_available": True,
    }


# ---------------------------------------------------------------------------
# Circuit APIs
# ---------------------------------------------------------------------------

@app.post("/api/circuits/validate")
def api_validate(req: CircuitRequest) -> dict[str, Any]:
    vr = validate_circuit(_to_dict(req))
    return {
        "ok": vr.ok,
        "errors": [
            {
                "code": i.code, "title": i.title, "message": i.message,
                "component_ids": i.component_ids, "terminal_refs": i.terminal_refs,
            }
            for i in vr.errors()
        ],
        "warnings": [
            {
                "code": i.code, "title": i.title, "message": i.message,
                "component_ids": i.component_ids, "terminal_refs": i.terminal_refs,
            }
            for i in vr.warnings()
        ],
    }


@app.post("/api/circuits/topology")
def api_topology(req: CircuitRequest) -> dict[str, Any]:
    graph = build_graph(_to_dict(req))
    return {
        "num_nodes": graph.num_nodes(),
        "num_edges": graph.num_edges(),
        "reference_node": graph.reference_node,
        "nodes": [
            {
                "index": i,
                "members": [{"componentId": t.component_id, "terminalId": t.terminal_id} for t in members],
            }
            for i, members in enumerate(graph.nodes)
        ],
        "edges": [
            {
                "id": e.id, "label": e.label, "kind": e.kind,
                "node_a": e.node_a, "node_b": e.node_b,
                "value": e.value, "polarity": e.polarity, "direction": e.direction,
            }
            for e in graph.edges
        ],
    }


@app.post("/api/circuits/solve")
def api_solve(req: SolveRequest) -> Solution:
    circuit_dict = _to_dict(req.circuit)
    kwargs: dict[str, Any] = {}
    if req.load_label and req.method_id in ("thevenin", "norton", "maximum_power_transfer"):
        kwargs["load_label"] = req.load_label
    sol = solve(req.method_id, circuit_dict, **kwargs)
    return sol


@app.post("/api/circuits/solve-symbolic")
def api_solve_symbolic(req: CircuitRequest) -> dict[str, Any]:
    """Solve a circuit symbolically using SymPy. Returns exact fractions."""
    circuit_dict = _to_dict(req)
    sol = solve_mna_symbolic(circuit_dict)
    return {
        "ok": sol.ok,
        "mode": sol.mode,
        "used_fallback": sol.used_fallback,
        "error": sol.error,
        "node_voltages_symbolic": {str(k): format_symbolic(v) for k, v in sol.node_voltages_sym.items()},
        "node_voltages_numeric": {str(k): v for k, v in sol.node_voltages_num.items()},
        "branch_currents_symbolic": {k: format_symbolic(v) for k, v in sol.branch_currents_sym.items()},
        "branch_currents_numeric": {k: v for k, v in sol.branch_currents_num.items()},
        "branch_voltages_symbolic": {k: format_symbolic(v) for k, v in sol.branch_voltages_sym.items()},
        "branch_voltages_numeric": {k: v for k, v in sol.branch_voltages_num.items()},
        "branch_powers_symbolic": {k: format_symbolic(v) for k, v in sol.branch_powers_sym.items()},
        "branch_powers_numeric": {k: v for k, v in sol.branch_powers_num.items()},
    }


@app.post("/api/circuits/advise")
def api_advise(req: CircuitRequest) -> dict[str, Any]:
    """Deterministic method recommendation based on circuit topology."""
    circuit_dict = _to_dict(req)
    result = analyze_circuit(circuit_dict)
    return {
        "ok": result.ok,
        "circuit_summary": result.circuit_summary,
        "recommended": [
            {
                "method_id": r.method_id,
                "method_name": r.method_name,
                "suitability": r.suitability,
                "reason": r.reason,
                "advantages": r.advantages,
                "limitations": r.limitations,
                "estimated_equations": r.estimated_equations,
            }
            for r in result.recommended
        ],
        "alternatives": [
            {
                "method_id": r.method_id,
                "method_name": r.method_name,
                "suitability": r.suitability,
                "reason": r.reason,
                "advantages": r.advantages,
                "limitations": r.limitations,
                "estimated_equations": r.estimated_equations,
            }
            for r in result.alternatives
        ],
        "notes": result.notes,
    }


@app.post("/api/analysis/compare")
def api_compare(req: CompareRequest) -> dict[str, Any]:
    circuit_dict = _to_dict(req.circuit)
    results: dict[str, Any] = {}
    for mid in req.method_ids:
        try:
            results[mid] = solve(mid, circuit_dict).model_dump()
        except Exception as exc:
            results[mid] = {"analysis_method": mid, "status": "error", "errors": [str(exc)]}
    return {"results": results}


# ---------------------------------------------------------------------------
# Export APIs (Part 3)
# ---------------------------------------------------------------------------

class ExportRequest(SolveRequest):
    """Same as SolveRequest — used for export endpoints."""
    pass


@app.post("/api/export/pdf")
def api_export_pdf(req: ExportRequest) -> Response:
    circuit_dict = _to_dict(req.circuit)
    kwargs: dict[str, Any] = {}
    if req.load_label and req.method_id in ("thevenin", "norton", "maximum_power_transfer"):
        kwargs["load_label"] = req.load_label
    sol = solve(req.method_id, circuit_dict, **kwargs)
    method_name = sol.analysis_method
    pdf_bytes = generate_solution_pdf(circuit_dict, sol.model_dump(), method_name)
    filename = f"circuitx_{req.method_id}_{req.circuit.name or 'circuit'}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.post("/api/export/latex")
def api_export_latex(req: ExportRequest) -> Response:
    circuit_dict = _to_dict(req.circuit)
    kwargs: dict[str, Any] = {}
    if req.load_label and req.method_id in ("thevenin", "norton", "maximum_power_transfer"):
        kwargs["load_label"] = req.load_label
    sol = solve(req.method_id, circuit_dict, **kwargs)
    method_name = sol.analysis_method
    latex_str = generate_solution_latex(circuit_dict, sol.model_dump(), method_name)
    filename = f"circuitx_{req.method_id}_{req.circuit.name or 'circuit'}.tex"
    return Response(
        content=latex_str,
        media_type="application/x-tex",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ---------------------------------------------------------------------------
# Practice APIs (Part 3)
# ---------------------------------------------------------------------------

class PracticeRequest(BaseModel):
    topic: str
    difficulty: str = "beginner"


class PracticeCheckRequest(BaseModel):
    question: dict[str, Any]
    user_answer: float


@app.get("/api/practice/topics")
def api_practice_topics() -> dict[str, Any]:
    return {
        "topics": [
            {"name": t, "difficulties": TOPIC_DIFFICULTIES.get(t, ["beginner"])}
            for t in TOPIC_GENERATORS.keys()
        ],
    }


@app.post("/api/practice/generate")
def api_practice_generate(req: PracticeRequest) -> dict[str, Any]:
    q = generate_question(req.topic, req.difficulty)
    # Return the question WITHOUT revealing the answer
    return {
        "question_id": q.question_id,
        "topic": q.topic,
        "difficulty": q.difficulty,
        "prompt": q.prompt,
        "circuit": q.circuit,
        "answer_label": q.answer_label,
        "answer_unit": q.answer_unit,
        "hint": q.hint,
        "expected_method": q.expected_method,
        "answer_keys": list(q.answer.keys()),
        # Include the answer ONLY for the check endpoint; the frontend
        # never receives it until the user submits.
        "_answer_for_check": q.answer,
        "tolerance": q.tolerance,
    }


@app.post("/api/practice/check")
def api_practice_check(req: PracticeCheckRequest) -> dict[str, Any]:
    # Reconstruct a PracticeQuestion from the stored question dict
    q_dict = req.question
    q = PracticeQuestion(
        question_id=q_dict.get("question_id", ""),
        topic=q_dict.get("topic", ""),
        difficulty=q_dict.get("difficulty", ""),
        prompt=q_dict.get("prompt", ""),
        circuit=q_dict.get("circuit", {}),
        answer=q_dict.get("_answer_for_check", {}),
        answer_unit=q_dict.get("answer_unit", ""),
        answer_label=q_dict.get("answer_label", ""),
        hint=q_dict.get("hint", ""),
        tolerance=q_dict.get("tolerance", 0.02),
        expected_method=q_dict.get("expected_method", ""),
    )
    result = check_answer(q, req.user_answer)
    return result


# ---------------------------------------------------------------------------
# Per-method endpoints (convenience)
# ---------------------------------------------------------------------------

def _make_method_endpoint(method_id: str):
    def endpoint(req: SolveRequest) -> Solution:
        if req.method_id != method_id:
            raise HTTPException(400, f"Endpoint mismatch: expected {method_id}, got {req.method_id}")
        circuit_dict = _to_dict(req.circuit)
        kwargs: dict[str, Any] = {}
        if req.load_label and method_id in ("thevenin", "norton", "maximum_power_transfer"):
            kwargs["load_label"] = req.load_label
        return solve(method_id, circuit_dict, **kwargs)
    return endpoint


for mid in METHODS:
    app.add_api_route(
        f"/api/analysis/{mid.replace('_', '-')}",
        _make_method_endpoint(mid),
        methods=["POST"],
        name=f"analyze_{mid}",
    )


# ---------------------------------------------------------------------------
# Image APIs
# ---------------------------------------------------------------------------

@app.post("/api/image/recognize")
def api_image_recognize(req: ImageRecognizeRequest) -> dict[str, Any]:
    try:
        raw = base64.b64decode(req.image_base64)
    except Exception:
        raise HTTPException(400, "Invalid base64 image data")
    if len(raw) > 10 * 1024 * 1024:
        raise HTTPException(413, "Image too large (max 10 MB)")
    res = recognize(raw, req.mime_type)
    return {
        "status": res.status,
        "components": res.components,
        "connections": res.connections,
        "uncertainties": res.uncertainties,
        "confidence": res.confidence,
        "cv_features": res.cv_features,
        "needs_confirmation": res.status != "ok",
        "error": res.error,
    }


@app.post("/api/image/confirm")
def api_image_confirm(req: ImageConfirmRequest) -> dict[str, Any]:
    """User confirms the recognised circuit. We just validate it and echo back."""
    vr = validate_circuit(_to_dict(req.circuit))
    return {
        "ok": vr.ok,
        "errors": [i.message for i in vr.errors()],
        "warnings": [i.message for i in vr.warnings()],
        "circuit": _to_dict(req.circuit),
    }


# ---------------------------------------------------------------------------
# Root
# ---------------------------------------------------------------------------

@app.get("/")
def root() -> dict[str, str]:
    return {"service": "CIRCUITX Solver API", "version": "2.0.0", "docs": "/docs"}
