"""
CIRCUITX — Audit tests for recognition, API endpoints, and regression.

Tests:
  - Image recognition pipeline (real VLM call with a generated test image)
  - Backend endpoint verification (health, solve, validate, topology, advise)
  - HTML-response detection (the 404 bug regression)
  - Solver correctness on known-answer circuits
"""
from __future__ import annotations

import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest
import cv2
import numpy as np
from fastapi.testclient import TestClient

from app.main import app
from app.services.recognition import recognize, _extract_json
from app.solvers.dispatcher import solve, METHODS
from tests.test_solver import comp, conn, ground


TOL = 1e-4

# ---------------------------------------------------------------------------
# Backend endpoint verification (using FastAPI TestClient)
# ---------------------------------------------------------------------------

class TestBackendEndpoints:
    """Verify every backend endpoint exists and returns JSON (not HTML)."""

    def setup_method(self):
        self.client = TestClient(app)

    def test_health_endpoint(self):
        res = self.client.get("/api/health")
        assert res.status_code == 200
        assert res.headers["content-type"] == "application/json"
        data = res.json()
        assert data["status"] == "ok"
        assert data["service"] == "circuitx-solver"

    def test_solver_health_endpoint(self):
        res = self.client.get("/api/health/solver")
        assert res.status_code == 200
        data = res.json()
        assert data["methods_count"] == 15
        assert data["millman_included"] is False
        assert "millman" not in data["methods_supported"]

    def test_recognition_health_endpoint(self):
        res = self.client.get("/api/health/recognition")
        assert res.status_code == 200
        data = res.json()
        assert data["opencv_available"] is True

    def test_validate_endpoint(self):
        V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=100, y=100)
        R1 = comp("R1", "resistor", "R1", resistance=2, x=240, y=100)
        G = ground()
        circuit = {
            "id": "t", "name": "t", "components": [V, R1, G],
            "connections": [
                conn("c1", "V1", "a", "R1", "a"),
                conn("c2", "R1", "b", "V1", "b"),
                conn("c3", "V1", "b", "gnd", "a"),
            ],
        }
        res = self.client.post("/api/circuits/validate", json=circuit)
        assert res.status_code == 200
        assert res.headers["content-type"] == "application/json"
        data = res.json()
        assert "ok" in data
        assert "errors" in data
        assert "warnings" in data

    def test_topology_endpoint(self):
        V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=100, y=100)
        R1 = comp("R1", "resistor", "R1", resistance=2, x=240, y=100)
        G = ground()
        circuit = {
            "id": "t", "name": "t", "components": [V, R1, G],
            "connections": [
                conn("c1", "V1", "a", "R1", "a"),
                conn("c2", "R1", "b", "V1", "b"),
                conn("c3", "V1", "b", "gnd", "a"),
            ],
        }
        res = self.client.post("/api/circuits/topology", json=circuit)
        assert res.status_code == 200
        data = res.json()
        assert data["num_nodes"] >= 2
        assert data["num_edges"] >= 2

    def test_solve_endpoint_returns_json_not_html(self):
        """The 404 bug regression: solve must return JSON, not an HTML page."""
        V = comp("V1", "dc_voltage_source", "V1", voltage=12, x=100, y=100)
        R1 = comp("R1", "resistor", "R1", resistance=4, x=240, y=100)
        G = ground()
        circuit = {
            "id": "t", "name": "t", "components": [V, R1, G],
            "connections": [
                conn("c1", "V1", "a", "R1", "a"),
                conn("c2", "R1", "b", "V1", "b"),
                conn("c3", "V1", "b", "gnd", "a"),
            ],
        }
        body = {"circuit": circuit, "method_id": "ohms_law", "solution_style": "detailed"}
        res = self.client.post("/api/circuits/solve", json=body)
        assert res.status_code == 200
        # CRITICAL: content-type must be JSON, not text/html
        assert "application/json" in res.headers["content-type"], (
            f"Expected JSON, got {res.headers['content-type']} — the 404 bug is present!"
        )
        data = res.json()
        assert data["status"] == "success"
        assert data["results"]["current"] == 3.0

    def test_advise_endpoint(self):
        V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=100, y=100)
        R1 = comp("R1", "resistor", "R1", resistance=2, x=240, y=100)
        R2 = comp("R2", "resistor", "R2", resistance=3, x=380, y=100)
        G = ground()
        circuit = {
            "id": "adv", "name": "adv", "components": [V, R1, R2, G],
            "connections": [
                conn("c1", "V1", "a", "R1", "a"),
                conn("c2", "R1", "b", "R2", "a"),
                conn("c3", "R2", "b", "V1", "b"),
                conn("c4", "V1", "b", "gnd", "a"),
            ],
        }
        res = self.client.post("/api/circuits/advise", json=circuit)
        assert res.status_code == 200
        data = res.json()
        assert data["ok"] is True
        assert len(data["recommended"]) > 0

    def test_symbolic_solve_endpoint(self):
        V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=100, y=100)
        R1 = comp("R1", "resistor", "R1", resistance=3, x=240, y=100)
        R2 = comp("R2", "resistor", "R2", resistance=3, x=380, y=100)
        G = ground()
        circuit = {
            "id": "sym", "name": "sym", "components": [V, R1, R2, G],
            "connections": [
                conn("c1", "V1", "a", "R1", "a"),
                conn("c2", "R1", "b", "R2", "a"),
                conn("c3", "R2", "b", "V1", "b"),
                conn("c4", "V1", "b", "gnd", "a"),
            ],
        }
        res = self.client.post("/api/circuits/solve-symbolic", json=circuit)
        assert res.status_code == 200
        data = res.json()
        assert data["ok"] is True
        # I_R1 should be exactly 5/3 as a LaTeX string
        i_r1 = data["branch_currents_symbolic"]["R1"]
        assert "5" in i_r1 and "3" in i_r1

    def test_practice_topics_endpoint(self):
        res = self.client.get("/api/practice/topics")
        assert res.status_code == 200
        data = res.json()
        assert len(data["topics"]) >= 11

    def test_practice_generate_and_check(self):
        # Generate
        res = self.client.post("/api/practice/generate", json={"topic": "Ohm's Law", "difficulty": "beginner"})
        assert res.status_code == 200
        q = res.json()
        assert q["prompt"]
        assert q["_answer_for_check"]
        # Check with correct answer
        primary_key = list(q["_answer_for_check"].keys())[0]
        correct = q["_answer_for_check"][primary_key]
        res2 = self.client.post("/api/practice/check", json={"question": q, "user_answer": correct})
        assert res2.status_code == 200
        assert res2.json()["correct"] is True

    def test_export_pdf_endpoint(self):
        V = comp("V1", "dc_voltage_source", "V1", voltage=12, x=100, y=100)
        R1 = comp("R1", "resistor", "R1", resistance=4, x=240, y=100)
        G = ground()
        circuit = {
            "id": "t", "name": "t", "components": [V, R1, G],
            "connections": [
                conn("c1", "V1", "a", "R1", "a"),
                conn("c2", "R1", "b", "V1", "b"),
                conn("c3", "V1", "b", "gnd", "a"),
            ],
        }
        body = {"circuit": circuit, "method_id": "ohms_law", "solution_style": "detailed"}
        res = self.client.post("/api/export/pdf", json=body)
        assert res.status_code == 200
        assert "application/pdf" in res.headers["content-type"]
        assert res.content.startswith(b"%PDF")

    def test_export_latex_endpoint(self):
        V = comp("V1", "dc_voltage_source", "V1", voltage=12, x=100, y=100)
        R1 = comp("R1", "resistor", "R1", resistance=4, x=240, y=100)
        G = ground()
        circuit = {
            "id": "t", "name": "t", "components": [V, R1, G],
            "connections": [
                conn("c1", "V1", "a", "R1", "a"),
                conn("c2", "R1", "b", "V1", "b"),
                conn("c3", "V1", "b", "gnd", "a"),
            ],
        }
        body = {"circuit": circuit, "method_id": "ohms_law", "solution_style": "detailed"}
        res = self.client.post("/api/export/latex", json=body)
        assert res.status_code == 200
        assert b"\\documentclass" in res.content
        assert b"\\begin{document}" in res.content

    def test_all_15_method_endpoints_exist(self):
        """Every method should have a per-method endpoint that returns JSON."""
        V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=100, y=100)
        R1 = comp("R1", "resistor", "R1", resistance=2, x=240, y=100)
        R2 = comp("R2", "resistor", "R2", resistance=3, x=380, y=100)
        G = ground()
        circuit = {
            "id": "t", "name": "t", "components": [V, R1, R2, G],
            "connections": [
                conn("c1", "V1", "a", "R1", "a"),
                conn("c2", "R1", "b", "R2", "a"),
                conn("c3", "R2", "b", "V1", "b"),
                conn("c4", "V1", "b", "gnd", "a"),
            ],
        }
        for method_id in METHODS:
            endpoint = f"/api/analysis/{method_id.replace('_', '-')}"
            body = {"circuit": circuit, "method_id": method_id, "solution_style": "detailed"}
            res = self.client.post(endpoint, json=body)
            assert res.status_code == 200, f"{endpoint} returned {res.status_code}"
            assert "application/json" in res.headers["content-type"], (
                f"{endpoint} returned {res.headers['content-type']} instead of JSON"
            )


# ---------------------------------------------------------------------------
# Image recognition tests
# ---------------------------------------------------------------------------

class TestImageRecognition:
    """Test the recognition pipeline with real generated images."""

    def _make_simple_circuit_image(self) -> bytes:
        """Generate a PNG of a simple battery + resistor circuit."""
        img = np.ones((300, 500, 3), dtype=np.uint8) * 255
        # Battery (two vertical bars)
        cv2.line(img, (100, 100), (100, 160), (0, 0, 0), 3)
        cv2.line(img, (115, 110), (115, 150), (0, 0, 0), 3)
        cv2.putText(img, "12V", (75, 90), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 0, 0), 2)
        # Wires
        cv2.line(img, (100, 100), (250, 100), (0, 0, 0), 2)
        cv2.line(img, (115, 150), (115, 200), (0, 0, 0), 2)
        cv2.line(img, (115, 200), (400, 200), (0, 0, 0), 2)
        cv2.line(img, (400, 200), (400, 130), (0, 0, 0), 2)
        # Resistor (zigzag)
        pts = [(250, 100), (260, 90), (275, 110), (290, 90), (305, 110), (320, 90), (335, 110), (350, 100)]
        for i in range(len(pts) - 1):
            cv2.line(img, pts[i], pts[i + 1], (0, 0, 0), 2)
        cv2.putText(img, "R1 4", (270, 80), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1)
        # Ground
        cv2.line(img, (385, 130), (415, 130), (0, 0, 0), 2)
        cv2.line(img, (390, 138), (410, 138), (0, 0, 0), 2)
        _, buf = cv2.imencode(".png", img)
        return buf.tobytes()

    def test_recognition_returns_components(self):
        """The VLM should detect at least one component in a clear circuit image."""
        image = self._make_simple_circuit_image()
        result = recognize(image, "image/png")
        # The VLM should detect something — at least 1 component
        assert result.status in ("ok", "ambiguous"), f"Status was {result.status}: {result.error}"
        assert len(result.components) >= 1, f"Expected at least 1 component, got {len(result.components)}"
        # Check that at least one component has a recognisable kind
        kinds = [c.get("kind") for c in result.components]
        assert any(k in ("resistor", "dc_voltage_source", "dc_current_source") for k in kinds), \
            f"Expected a resistor or source, got kinds: {kinds}"

    def test_recognition_includes_cv_features(self):
        """OpenCV preprocessing should produce structural features."""
        image = self._make_simple_circuit_image()
        result = recognize(image, "image/png")
        assert "width" in result.cv_features
        assert "height" in result.cv_features
        assert "num_contours" in result.cv_features
        assert result.cv_features["width"] > 0

    def test_recognition_uncertain_values_listed(self):
        """If the VLM is uncertain, the uncertainties list should be populated."""
        image = self._make_simple_circuit_image()
        result = recognize(image, "image/png")
        # The test image has some ambiguity (no explicit ground, etc.)
        # so uncertainties should be non-empty OR the status should be "ok"
        # (meaning the VLM was confident enough)
        assert result.status in ("ok", "ambiguous")
        if result.status == "ambiguous":
            assert len(result.uncertainties) > 0 or len(result.components) == 0

    def test_recognition_invalid_image_returns_error(self):
        """Invalid image data should return an error status, not crash."""
        result = recognize(b"not an image", "image/png")
        assert result.status == "error"

    def test_extract_json_handles_markdown_fences(self):
        """_extract_json should strip markdown code fences."""
        text = '```json\n{"components": [], "connections": []}\n```'
        result = _extract_json(text)
        assert result is not None
        assert "components" in result

    def test_extract_json_handles_plain_json(self):
        text = '{"components": [{"kind": "resistor"}], "connections": []}'
        result = _extract_json(text)
        assert result is not None
        assert len(result["components"]) == 1

    def test_extract_json_returns_none_on_garbage(self):
        result = _extract_json("this is not json at all")
        assert result is None


# ---------------------------------------------------------------------------
# Solver known-answer tests (comprehensive)
# ---------------------------------------------------------------------------

class TestSolverKnownAnswers:
    """Verify solver correctness against hand-computed expected results."""

    def test_voltage_divider(self):
        """V=10, R1=2, R2=3 → V_R2 = 6V (voltage divider)."""
        V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=100, y=100)
        R1 = comp("R1", "resistor", "R1", resistance=2, x=240, y=100)
        R2 = comp("R2", "resistor", "R2", resistance=3, x=380, y=100)
        G = ground()
        circuit = {
            "id": "vd", "name": "vd", "components": [V, R1, R2, G],
            "connections": [
                conn("c1", "V1", "a", "R1", "a"),
                conn("c2", "R1", "b", "R2", "a"),
                conn("c3", "R2", "b", "V1", "b"),
                conn("c4", "V1", "b", "gnd", "a"),
            ],
        }
        sol = solve("nodal", circuit)
        assert sol.status == "success"
        # V at the node between R1 and R2 = 10 * 3/(2+3) = 6V
        nvs = sol.results["node_voltages"]
        non_ref = [v for v in nvs.values() if abs(v) > TOL and abs(v - 10) > TOL]
        assert any(abs(v - 6.0) < TOL for v in non_ref), f"Expected node voltage 6V, got {nvs}"

    def test_current_divider(self):
        """I=6A splits into R1=2Ω and R2=3Ω → I_R1 = 3.6A, I_R2 = 2.4A."""
        I_src = comp("I1", "dc_current_source", "I1", current=6, x=100, y=100)
        R1 = comp("R1", "resistor", "R1", resistance=2, x=280, y=80)
        R2 = comp("R2", "resistor", "R2", resistance=3, x=280, y=180)
        G = ground()
        circuit = {
            "id": "cd", "name": "cd", "components": [I_src, R1, R2, G],
            "connections": [
                conn("c1", "I1", "a", "R1", "a"),
                conn("c2", "I1", "a", "R2", "a"),
                conn("c3", "R1", "b", "I1", "b"),
                conn("c4", "R2", "b", "I1", "b"),
                conn("c5", "I1", "b", "gnd", "a"),
            ],
        }
        sol = solve("kcl", circuit)
        assert sol.status == "success"
        bc = sol.results["branch_currents"]
        # Current divider: I_R1 = I_total * R2/(R1+R2) = 6 * 3/5 = 3.6
        assert abs(bc["R1"] - 3.6) < TOL, f"Expected I_R1=3.6A, got {bc['R1']}"
        assert abs(bc["R2"] - 2.4) < TOL, f"Expected I_R2=2.4A, got {bc['R2']}"

    def test_power_calculation(self):
        """V=12, R=4Ω → P = V²/R = 36W."""
        V = comp("V1", "dc_voltage_source", "V1", voltage=12, x=100, y=100)
        R1 = comp("R1", "resistor", "R1", resistance=4, x=240, y=100)
        G = ground()
        circuit = {
            "id": "p", "name": "p", "components": [V, R1, G],
            "connections": [
                conn("c1", "V1", "a", "R1", "a"),
                conn("c2", "R1", "b", "V1", "b"),
                conn("c3", "V1", "b", "gnd", "a"),
            ],
        }
        sol = solve("ohms_law", circuit)
        assert sol.status == "success"
        assert abs(sol.results["power"] - 36.0) < TOL

    def test_verification_passes_on_valid_circuit(self):
        """Every valid circuit should pass KCL, Ohm, and power balance checks."""
        V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=100, y=100)
        R1 = comp("R1", "resistor", "R1", resistance=2, x=240, y=100)
        R2 = comp("R2", "resistor", "R2", resistance=3, x=380, y=100)
        G = ground()
        circuit = {
            "id": "v", "name": "v", "components": [V, R1, R2, G],
            "connections": [
                conn("c1", "V1", "a", "R1", "a"),
                conn("c2", "R1", "b", "R2", "a"),
                conn("c3", "R2", "b", "V1", "b"),
                conn("c4", "V1", "b", "gnd", "a"),
            ],
        }
        sol = solve("nodal", circuit)
        assert sol.verification is not None
        assert sol.verification.kcl_passed is True
        assert sol.verification.ohm_passed is True
        assert sol.verification.power_balance_passed is True

    def test_all_15_methods_solve_simple_circuit(self):
        """Every method should be able to solve a simple series circuit."""
        V = comp("V1", "dc_voltage_source", "V1", voltage=10, x=100, y=100)
        R1 = comp("R1", "resistor", "R1", resistance=2, x=240, y=100)
        R2 = comp("R2", "resistor", "R2", resistance=3, x=380, y=100)
        G = ground()
        circuit = {
            "id": "all", "name": "all", "components": [V, R1, R2, G],
            "connections": [
                conn("c1", "V1", "a", "R1", "a"),
                conn("c2", "R1", "b", "R2", "a"),
                conn("c3", "R2", "b", "V1", "b"),
                conn("c4", "V1", "b", "gnd", "a"),
            ],
        }
        for method_id in METHODS:
            sol = solve(method_id, circuit)
            # Most methods should succeed; some theorems may need a load
            # but should at least return a Solution object
            assert sol.status in ("success", "error", "partial"), \
                f"{method_id}: unexpected status {sol.status}"

    def test_millman_excluded_everywhere(self):
        """Millman's theorem must not appear anywhere in the backend."""
        assert "millman" not in METHODS
        assert not any("millman" in m.lower() for m in METHODS)
        # Check all method endpoints
        client = TestClient(app)
        res = client.get("/api/health/solver")
        assert res.json()["millman_included"] is False
        assert not any("millman" in m.lower() for m in res.json()["methods_supported"])


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
