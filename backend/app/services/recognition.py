"""
CIRCUITX — Recognition service.

Two-tier strategy:
  1. CV preprocessing with OpenCV (denoise, threshold, contour detection)
     to extract structural features and confidence hints.
  2. A vision-language model (VLM) call that returns a structured circuit
     JSON. The provider can be replaced via the RECOGNITION_PROVIDER env var
     without changing this module's interface.

The service NEVER fabricates components. If the VLM fails or returns
ambiguous output, the response carries `needs_confirmation=True` and a
list of uncertainties so the user must confirm or correct.
"""
from __future__ import annotations

import base64
import io
import json
import os
from dataclasses import dataclass, field
from typing import Any

import cv2
import numpy as np


@dataclass
class RecognitionResult:
    status: str  # "ok" | "ambiguous" | "error"
    components: list[dict[str, Any]] = field(default_factory=list)
    connections: list[dict[str, Any]] = field(default_factory=list)
    uncertainties: list[str] = field(default_factory=list)
    confidence: float = 0.0
    cv_features: dict[str, Any] = field(default_factory=dict)
    raw_vlm_output: str | None = None
    error: str | None = None


# ---------------------------------------------------------------------------
# CV preprocessing
# ---------------------------------------------------------------------------

def preprocess_image(image_bytes: bytes) -> dict[str, Any]:
    """Run OpenCV preprocessing and return structural features."""
    arr = np.frombuffer(image_bytes, np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Could not decode image")
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape
    blk = cv2.adaptiveThreshold(
        gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
        cv2.THRESH_BINARY_INV, 25, 10,
    )
    contours, _ = cv2.findContours(blk, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    edges = cv2.Canny(gray, 50, 150)
    lines = cv2.HoughLinesP(edges, 1, np.pi / 180, 60, minLineLength=20, maxLineGap=8)
    n_lines = 0 if lines is None else len(lines)
    circles = cv2.HoughCircles(
        gray, cv2.HOUGH_GRADIENT, dp=1.2, minDist=40,
        param1=50, param2=30, minRadius=8, maxRadius=40,
    )
    n_circles = 0 if circles is None else len(circles)
    return {
        "width": int(w),
        "height": int(h),
        "num_contours": len(contours),
        "num_lines": n_lines,
        "num_circles": n_circles,
        "complexity": "low" if len(contours) < 15 else "medium" if len(contours) < 40 else "high",
    }


# ---------------------------------------------------------------------------
# VLM call (pluggable)
# ---------------------------------------------------------------------------

VLM_PROMPT = """You are an electrical circuit diagram analyzer.
Examine the schematic image and extract its components and connections.
Return ONLY a JSON object with this exact schema:
{
  "components": [
    {"kind": "resistor|dc_voltage_source|dc_current_source|ground|wire|junction|open_terminal",
     "label": "R1", "resistance": 1000, "voltage": null, "current": null,
     "polarity": "normal|reversed", "direction": "up|down|left|right",
     "note": "any uncertainty about this component"}
  ],
  "connections": [
    {"from": {"componentId": "R1", "terminalId": "a"},
     "to":     {"componentId": "V1", "terminalId": "b"}}
  ],
  "uncertainties": ["list anything ambiguous: unknown value, unclear junction, etc."],
  "confidence": 0.0 to 1.0
}
Rules:
- Use null for any value you cannot read clearly.
- If a resistor value is unreadable, set resistance=null and add an uncertainty note.
- If you cannot tell whether two crossing wires connect, list it as an uncertainty.
- Do NOT invent values. Do NOT invent components that are not in the image.
- Millman's theorem is not supported; do not label anything as a Millman source.
"""


def _vlm_analyze(image_bytes: bytes, mime_type: str) -> dict[str, Any] | None:
    provider = os.environ.get("RECOGNITION_PROVIDER", "zai").lower()
    if provider == "none":
        return None
    try:
        if provider == "zai":
            return _vlm_zai(image_bytes, mime_type)
        return None
    except Exception:
        return None


def _vlm_zai(image_bytes: bytes, mime_type: str) -> dict[str, Any] | None:
    """Call the z-ai vision CLI to analyse a circuit schematic.

    The `z-ai vision` command takes a --prompt and an --image (file path),
    so we write the image to a temp file, invoke the CLI, and parse the
    JSON circuit from the response.
    """
    import subprocess
    import tempfile
    import os as _os

    ext = ".png" if "png" in mime_type else ".jpg"
    with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tmp:
        tmp.write(image_bytes)
        tmp_path = tmp.name

    try:
        result = subprocess.run(
            [
                "z-ai", "vision",
                "--prompt", VLM_PROMPT,
                "--image", tmp_path,
            ],
            capture_output=True, text=True, timeout=120,
        )
        if result.returncode != 0:
            return None
        # The CLI prints initialization messages (🚀 ...) before the JSON
        # response. Find the first '{' and parse from there.
        stdout = result.stdout
        # Find the JSON wrapper: {"choices": [...], ...}
        json_start = stdout.find("{")
        if json_start < 0:
            return None
        json_text = stdout[json_start:]
        try:
            wrapper = json.loads(json_text)
        except json.JSONDecodeError:
            # Try to find a balanced JSON object
            extracted = _extract_json(json_text)
            if extracted and "components" in extracted:
                return extracted
            return None
        # Extract the content from the chat-completion wrapper
        if isinstance(wrapper, dict):
            if "choices" in wrapper:
                content = wrapper["choices"][0].get("message", {}).get("content", "")
            elif "content" in wrapper:
                content = wrapper["content"]
            elif "response" in wrapper:
                content = wrapper["response"]
            else:
                content = str(wrapper)
            # The content itself may be JSON (possibly wrapped in markdown fences)
            return _extract_json(content) if content else None
        return None
    finally:
        try:
            _os.unlink(tmp_path)
        except OSError:
            pass


def _extract_json(text: str) -> dict[str, Any] | None:
    """Extract a JSON object from text that may contain markdown fences
    or other surrounding prose."""
    if not text:
        return None
    # Strip markdown code fences: ```json\n...\n``` → ...
    import re
    fence_match = re.search(r"```(?:json)?\s*\n?(.*?)\n?```", text, re.DOTALL)
    if fence_match:
        text = fence_match.group(1)
    s = text.find("{")
    e = text.rfind("}")
    if s < 0 or e < 0 or e <= s:
        return None
    try:
        return json.loads(text[s:e+1])
    except json.JSONDecodeError:
        # Try progressively smaller substrings (balance braces)
        depth = 0
        start = s
        for i in range(s, e + 1):
            if text[i] == "{":
                depth += 1
            elif text[i] == "}":
                depth -= 1
                if depth == 0:
                    try:
                        return json.loads(text[start:i+1])
                    except json.JSONDecodeError:
                        start = i + 1
                        if start < len(text) and text[start] == "{":
                            pass  # try next block
        return None


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def recognize(image_bytes: bytes, mime_type: str = "image/png") -> RecognitionResult:
    try:
        cv_features = preprocess_image(image_bytes)
    except Exception as exc:
        return RecognitionResult(status="error", error=f"CV preprocessing failed: {exc}")

    vlm = _vlm_analyze(image_bytes, mime_type)
    if vlm is None:
        return RecognitionResult(
            status="ambiguous",
            cv_features=cv_features,
            uncertainties=[
                "Vision model unavailable or returned no parseable result. "
                "Please draw the circuit manually in the editor; this recognition is in fallback mode."
            ],
            confidence=0.0,
        )

    components = vlm.get("components", [])
    connections = vlm.get("connections", [])
    uncertainties = vlm.get("uncertainties", [])
    confidence = float(vlm.get("confidence", 0.0) or 0.0)

    cleaned_comps = []
    for i, c in enumerate(components):
        kind = c.get("kind", "resistor")
        cid = c.get("id") or f"{kind}_{i+1}"
        label = c.get("label") or _auto_label(kind, i+1)
        cleaned_comps.append({
            "id": cid,
            "kind": kind,
            "label": label,
            "resistance": c.get("resistance"),
            "voltage": c.get("voltage"),
            "current": c.get("current"),
            "polarity": c.get("polarity", "normal"),
            "direction": c.get("direction", "up"),
            "x": 120 + (i % 4) * 120,
            "y": 120 + (i // 4) * 120,
            "orientation": "horizontal",
            "terminals": [
                {"id": "a", "x": 0, "y": 0},
                {"id": "b", "x": 0, "y": 0},
            ],
            "note": c.get("note"),
        })

    for c in cleaned_comps:
        if c["kind"] == "resistor" and c.get("resistance") is None:
            uncertainties.append(f"{c['label']}: resistance not recognized.")
        if c["kind"] == "dc_voltage_source" and c.get("voltage") is None:
            uncertainties.append(f"{c['label']}: voltage not recognized.")
        if c["kind"] == "dc_current_source" and c.get("current") is None:
            uncertainties.append(f"{c['label']}: current not recognized.")

    status = "ambiguous" if (uncertainties or confidence < 0.7) else "ok"
    return RecognitionResult(
        status=status,
        components=cleaned_comps,
        connections=connections,
        uncertainties=uncertainties,
        confidence=confidence,
        cv_features=cv_features,
        raw_vlm_output=json.dumps(vlm)[:2000],
    )


def _auto_label(kind: str, idx: int) -> str:
    return {
        "resistor": f"R{idx}",
        "dc_voltage_source": f"V{idx}",
        "dc_current_source": f"I{idx}",
        "ground": "GND",
        "wire": f"W{idx}",
        "junction": f"J{idx}",
        "open_terminal": f"T{idx}",
    }.get(kind, f"C{idx}")
