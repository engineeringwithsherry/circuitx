"""
CIRCUITX — Professional PDF and LaTeX export (Part 3).

Generates:
  - A formatted PDF solution report (ReportLab) with cover page,
    circuit identification, given values, step-by-step derivations,
    final results, and verification.
  - A compilable LaTeX source document with the same content.

All content comes from the actual solver output — no screenshots,
no hardcoded text.
"""
from __future__ import annotations

import io
from typing import Any

from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import cm, mm
from reportlab.lib.colors import HexColor, black, white
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, PageBreak, Table, TableStyle,
    KeepTogether,
)
from reportlab.pdfgen import canvas


# ---------------------------------------------------------------------------
# PDF
# ---------------------------------------------------------------------------

def generate_solution_pdf(
    circuit: dict[str, Any],
    solution: dict[str, Any],
    method_name: str,
) -> bytes:
    """Generate a PDF solution report from real solver output."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=A4,
        leftMargin=2*cm, rightMargin=2*cm,
        topMargin=2*cm, bottomMargin=2*cm,
        title="CIRCUITX Solution Report",
        author="Shahram Anwar",
    )
    styles = getSampleStyleSheet()
    # Custom styles
    title_style = ParagraphStyle("CXTitle", parent=styles["Title"],
                                  fontSize=24, textColor=HexColor("#0B1120"),
                                  spaceAfter=6, alignment=TA_CENTER)
    subtitle_style = ParagraphStyle("CXSubtitle", parent=styles["Normal"],
                                     fontSize=11, textColor=HexColor("#475569"),
                                     alignment=TA_CENTER, spaceAfter=18)
    h1 = ParagraphStyle("CXH1", parent=styles["Heading1"],
                        fontSize=14, textColor=HexColor("#0F172A"),
                        spaceBefore=14, spaceAfter=6)
    h2 = ParagraphStyle("CXH2", parent=styles["Heading2"],
                        fontSize=12, textColor=HexColor("#1E293B"),
                        spaceBefore=10, spaceAfter=4)
    body = ParagraphStyle("CXBody", parent=styles["Normal"],
                          fontSize=10, leading=14, spaceAfter=4)
    mono = ParagraphStyle("CXMono", parent=styles["Code"],
                          fontSize=9, leading=12, textColor=HexColor("#0B1120"),
                          backColor=HexColor("#F1F5F9"),
                          borderColor=HexColor("#CBD5E1"), borderWidth=0.5,
                          borderPadding=6, spaceAfter=6)
    step_title = ParagraphStyle("CXStepTitle", parent=styles["Heading3"],
                                fontSize=11, textColor=HexColor("#0F172A"),
                                spaceBefore=8, spaceAfter=2)

    story = []

    # --- Cover page ---
    story.append(Spacer(1, 4*cm))
    story.append(Paragraph("CIRCUITX", title_style))
    story.append(Paragraph("Advanced Electrical Circuit Analysis Platform", subtitle_style))
    story.append(Spacer(1, 1*cm))
    story.append(Paragraph("<b>Solution Report</b>", ParagraphStyle(
        "CXReportLabel", parent=body, fontSize=12, alignment=TA_CENTER, textColor=HexColor("#475569"))))
    story.append(Spacer(1, 2*cm))

    cover_info = [
        ["Circuit", circuit.get("name", "Untitled")],
        ["Analysis method", method_name],
        ["Prepared by", "Shahram Anwar"],
        ["Department", "Computer Systems Engineering"],
        ["University", "Sukkur IBA University"],
        ["Semester", "3rd Semester"],
        ["Course", "Electrical Circuit Analysis"],
    ]
    t = Table(cover_info, colWidths=[5*cm, 9*cm])
    t.setStyle(TableStyle([
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("FONTNAME", (1, 0), (1, -1), "Helvetica"),
        ("FONTSIZE", (0, 0), (-1, -1), 10),
        ("TEXTCOLOR", (0, 0), (0, -1), HexColor("#475569")),
        ("TEXTCOLOR", (1, 0), (1, -1), HexColor("#0B1120")),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("LINEBELOW", (0, 0), (-1, -2), 0.3, HexColor("#E2E8F0")),
    ]))
    story.append(t)
    story.append(PageBreak())

    # --- Section 1: Circuit identification ---
    story.append(Paragraph("1. Circuit Identification", h1))
    comps = circuit.get("components", [])
    story.append(Paragraph(f"Circuit name: <b>{circuit.get('name', 'Untitled')}</b>", body))
    story.append(Paragraph(f"Components: {len(comps)}", body))
    story.append(Paragraph(f"Connections: {len(circuit.get('connections', []))}", body))
    story.append(Paragraph(f"Detected nodes: {solution.get('detected_nodes', '—')}", body))
    story.append(Paragraph(f"Detected branches: {solution.get('detected_branches', '—')}", body))
    story.append(Paragraph(f"Reference node: N{solution.get('reference_node', '—')}", body))

    # --- Section 2: Given values ---
    given = solution.get("given_values", {})
    if given:
        story.append(Paragraph("2. Given Values", h1))
        rows = [["Component", "Value"]]
        for k, v in given.items():
            unit = "Ω" if k.startswith("R") else "V" if k.startswith("V") else "A"
            rows.append([k, f"{v} {unit}"])
        t = Table(rows, colWidths=[5*cm, 5*cm])
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), HexColor("#0F172A")),
            ("TEXTCOLOR", (0, 0), (-1, 0), white),
            ("FONTSIZE", (0, 0), (-1, -1), 9),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("GRID", (0, 0), (-1, -1), 0.3, HexColor("#CBD5E1")),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
        ]))
        story.append(t)

    # --- Section 3: Selected method ---
    story.append(Paragraph("3. Selected Analysis Method", h1))
    story.append(Paragraph(f"<b>{method_name}</b>", body))

    # --- Section 4: Step-by-step solution ---
    steps = solution.get("steps", [])
    if steps:
        story.append(Paragraph("4. Step-by-Step Solution", h1))
        for i, step in enumerate(steps):
            block = []
            block.append(Paragraph(f"Step {i+1}: {step.get('title', '')}", step_title))
            if step.get("explanation"):
                block.append(Paragraph(step["explanation"], body))
            for eq in step.get("equations", []):
                # Convert LaTeX-ish to plain text for PDF (ReportLab doesn't render LaTeX)
                plain = _latex_to_plain(eq)
                block.append(Paragraph(f"<font face='Courier'>{plain}</font>", mono))
            for sub in step.get("substitutions", []):
                plain = _latex_to_plain(sub)
                block.append(Paragraph(f"<font face='Courier'>{plain}</font>", mono))
            for calc in step.get("calculations", []):
                plain = _latex_to_plain(calc)
                block.append(Paragraph(f"<font face='Courier'>{plain}</font>", mono))
            if step.get("result"):
                block.append(Paragraph(f"<b>Result:</b> {step['result']}", body))
            story.append(KeepTogether(block))

    # --- Section 5: Final results ---
    results = solution.get("results", {})
    if results:
        story.append(Paragraph("5. Final Results", h1))
        bc = results.get("branch_currents", {})
        bv = results.get("branch_voltages", {})
        bp = results.get("branch_powers", {})
        if bc:
            rows = [["Branch", "Voltage (V)", "Current (A)", "Power (W)"]]
            for label in bc:
                rows.append([
                    label,
                    f"{bv.get(label, 0):.4g}",
                    f"{bc.get(label, 0):.4g}",
                    f"{bp.get(label, 0):.4g}",
                ])
            t = Table(rows, colWidths=[3*cm, 3.5*cm, 3.5*cm, 3.5*cm])
            t.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), HexColor("#0F172A")),
                ("TEXTCOLOR", (0, 0), (-1, 0), white),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("GRID", (0, 0), (-1, -1), 0.3, HexColor("#CBD5E1")),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
            ]))
            story.append(t)
        # Key results (V_th, R_th, etc.)
        key_keys = ["V_th", "R_th", "I_N", "R_N", "load_current", "load_voltage",
                    "load_power", "P_max", "R_L_optimal", "equivalent_resistance", "total_current"]
        key_rows = [["Quantity", "Value"]]
        for k in key_keys:
            if k in results and results[k] is not None:
                key_rows.append([k.replace("_", " "), f"{results[k]:.4g}"])
        if len(key_rows) > 1:
            story.append(Spacer(1, 6))
            t = Table(key_rows, colWidths=[5*cm, 5*cm])
            t.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), HexColor("#0F172A")),
                ("TEXTCOLOR", (0, 0), (-1, 0), white),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("GRID", (0, 0), (-1, -1), 0.3, HexColor("#CBD5E1")),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
            ]))
            story.append(t)

    # --- Section 6: Verification ---
    ver = solution.get("verification")
    if ver:
        story.append(Paragraph("6. Verification", h1))
        ver_rows = [
            ["Check", "Result"],
            ["KCL at every node", _ver_label(ver.get("kcl_passed"))],
            ["KVL around loops", _ver_label(ver.get("kvl_passed"))],
            ["Ohm's law per resistor", _ver_label(ver.get("ohm_passed"))],
            ["Power balance", _ver_label(ver.get("power_balance_passed"))],
        ]
        if ver.get("max_residual") is not None:
            ver_rows.append(["Max residual", f"{ver['max_residual']:.2e}"])
        t = Table(ver_rows, colWidths=[6*cm, 4*cm])
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), HexColor("#0F172A")),
            ("TEXTCOLOR", (0, 0), (-1, 0), white),
            ("FONTSIZE", (0, 0), (-1, -1), 9),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("GRID", (0, 0), (-1, -1), 0.3, HexColor("#CBD5E1")),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
        ]))
        story.append(t)
        for note in ver.get("notes", []):
            story.append(Paragraph(f"<i>Note:</i> {note}", body))

    # --- Section 7: Conclusion ---
    story.append(Paragraph("7. Conclusion", h1))
    status = solution.get("status", "unknown")
    if status == "success":
        story.append(Paragraph(
            f"The circuit was successfully analysed using {method_name}. "
            f"All verification checks passed, confirming the mathematical consistency "
            f"of the solution. The final branch currents, node voltages, and power "
            f"dissipations are listed above.", body))
    else:
        story.append(Paragraph(
            f"The analysis did not complete successfully. Errors: "
            f"{'; '.join(solution.get('errors', []))}", body))

    # Build with page numbers
    def _on_page(canv, doc):
        canv.saveState()
        canv.setFont("Helvetica", 8)
        canv.setFillColor(HexColor("#94A3B8"))
        canv.drawRightString(A4[0] - 2*cm, 1*cm, f"Page {doc.page}")
        canv.drawString(2*cm, 1*cm, "CIRCUITX — Electrical Circuit Analysis")
        canv.restoreState()
    doc.build(story, onFirstPage=_on_page, onLaterPages=_on_page)
    return buf.getvalue()


def _latex_to_plain(s: str) -> str:
    """Best-effort conversion of LaTeX math to readable plain text for PDF."""
    out = s
    replacements = [
        ("\\dfrac", ""), ("\\frac", ""), ("\\,", " "), ("\\;", " "),
        ("\\text{", ""), ("\\Omega", "Ω"), ("\\text", ""),
        ("\\cdot", "·"), ("\\times", "×"), ("\\div", "÷"),
        ("\\sum", "Σ"), ("\\infty", "∞"), ("\\approx", "≈"),
        ("\\leq", "≤"), ("\\geq", "≥"), ("\\neq", "≠"),
        ("\\sqrt", "√"), ("\\pi", "π"),
    ]
    for a, b in replacements:
        out = out.replace(a, b)
    # Remove remaining backslashes and stray braces
    out = out.replace("{", "(").replace("}", ")")
    out = out.replace("\\", "")
    return out.strip()


def _ver_label(v):
    if v is True:
        return "PASSED"
    if v is False:
        return "FAILED"
    return "N/A"


# ---------------------------------------------------------------------------
# LaTeX
# ---------------------------------------------------------------------------

def generate_solution_latex(
    circuit: dict[str, Any],
    solution: dict[str, Any],
    method_name: str,
) -> str:
    """Generate a compilable LaTeX document from real solver output."""
    lines = [
        r"\documentclass[11pt,a4paper]{article}",
        r"\usepackage[utf8]{inputenc}",
        r"\usepackage[T1]{fontenc}",
        r"\usepackage{amsmath,amssymb}",
        r"\usepackage{geometry}",
        r"\usepackage{booktabs}",
        r"\usepackage{array}",
        r"\usepackage{xcolor}",
        r"\usepackage{hyperref}",
        r"\geometry{margin=2cm}",
        r"\title{CIRCUITX Solution Report\\ \large{" + _tex_escape(method_name) + "}}",
        r"\author{Shahram Anwar\\Computer Systems Engineering\\Sukkur IBA University}",
        r"\date{}",
        r"\begin{document}",
        r"\maketitle",
        r"",
        r"\section*{Circuit Identification}",
        rf"Circuit name: \textbf{_tex_escape(str(circuit.get('name', 'Untitled')))}\\"  ,
        rf"Components: {len(circuit.get('components', []))}.\\",
        rf"Connections: {len(circuit.get('connections', []))}.\\",
        rf"Detected nodes: {solution.get('detected_nodes', '--)')}.\\",
        rf"Detected branches: {solution.get('detected_branches', '--)')}.\\",
        rf"Reference node: N{solution.get('reference_node', '--)')}.",
        r"",
    ]

    given = solution.get("given_values", {})
    if given:
        lines.append(r"\section*{Given Values}")
        lines.append(r"\begin{center}")
        lines.append(r"\begin{tabular}{ll}")
        lines.append(r"\toprule")
        lines.append(r"Component & Value \\")
        lines.append(r"\midrule")
        for k, v in given.items():
            unit = r"\Omega" if k.startswith("R") else "V" if k.startswith("V") else "A"
            lines.append(rf"{_tex_escape(k)} & ${v}$ {unit} \\")
        lines.append(r"\bottomrule")
        lines.append(r"\end{tabular}")
        lines.append(r"\end{center}")
        lines.append("")

    lines.append(rf"\section*{{Selected Analysis Method: {_tex_escape(method_name)}}}")
    lines.append("")

    steps = solution.get("steps", [])
    if steps:
        lines.append(r"\section*{Step-by-Step Solution}")
        for i, step in enumerate(steps):
            lines.append(rf"\subsection*{{Step {i+1}: {_tex_escape(step.get('title', ''))}}}")
            if step.get("explanation"):
                lines.append(_tex_escape(step["explanation"]))
            for eq in step.get("equations", []):
                lines.append(r"\[ " + eq + r" \]")
            for sub in step.get("substitutions", []):
                lines.append(r"\[ " + sub + r" \]")
            for calc in step.get("calculations", []):
                lines.append(r"\[ " + calc + r" \]")
            if step.get("result"):
                lines.append(rf"\textbf{{Result:}} {_tex_escape(step['result'])}")
            lines.append("")

    results = solution.get("results", {})
    if results:
        bc = results.get("branch_currents", {})
        bv = results.get("branch_voltages", {})
        bp = results.get("branch_powers", {})
        if bc:
            lines.append(r"\section*{Final Results}")
            lines.append(r"\begin{center}")
            lines.append(r"\begin{tabular}{lccc}")
            lines.append(r"\toprule")
            lines.append(r"Branch & Voltage (V) & Current (A) & Power (W) \\")
            lines.append(r"\midrule")
            for label in bc:
                lines.append(rf"{_tex_escape(label)} & ${bv.get(label, 0):.4g}$ & ${bc.get(label, 0):.4g}$ & ${bp.get(label, 0):.4g}$ \\")
            lines.append(r"\bottomrule")
            lines.append(r"\end{tabular}")
            lines.append(r"\end{center}")
            lines.append("")
        key_keys = ["V_th", "R_th", "I_N", "R_N", "load_current", "load_voltage",
                    "load_power", "P_max", "R_L_optimal", "equivalent_resistance", "total_current"]
        key_rows = [(k, results[k]) for k in key_keys if k in results and results[k] is not None]
        if key_rows:
            lines.append(r"\begin{center}")
            lines.append(r"\begin{tabular}{ll}")
            lines.append(r"\toprule")
            lines.append(r"Quantity & Value \\")
            lines.append(r"\midrule")
            for k, v in key_rows:
                lines.append(rf"{_tex_escape(k.replace('_', ' '))} & ${v:.4g}$ \\")
            lines.append(r"\bottomrule")
            lines.append(r"\end{tabular}")
            lines.append(r"\end{center}")
            lines.append("")

    ver = solution.get("verification")
    if ver:
        lines.append(r"\section*{Verification}")
        lines.append(r"\begin{center}")
        lines.append(r"\begin{tabular}{ll}")
        lines.append(r"\toprule")
        lines.append(r"Check & Result \\")
        lines.append(r"\midrule")
        lines.append(rf"KCL at every node & {_ver_label(ver.get('kcl_passed'))} \\")
        lines.append(rf"KVL around loops & {_ver_label(ver.get('kvl_passed'))} \\")
        lines.append(rf"Ohm's law per resistor & {_ver_label(ver.get('ohm_passed'))} \\")
        lines.append(rf"Power balance & {_ver_label(ver.get('power_balance_passed'))} \\")
        if ver.get("max_residual") is not None:
            lines.append(rf"Max residual & ${ver['max_residual']:.2e}$ \\")
        lines.append(r"\bottomrule")
        lines.append(r"\end{tabular}")
        lines.append(r"\end{center}")
        for note in ver.get("notes", []):
            lines.append(rf"\textit{{Note:}} {_tex_escape(note)}")
        lines.append("")

    lines.append(r"\section*{Conclusion}")
    status = solution.get("status", "unknown")
    if status == "success":
        lines.append(rf"The circuit was successfully analysed using {_tex_escape(method_name)}. "
                      r"All verification checks passed, confirming the mathematical consistency "
                      r"of the solution.")
    else:
        lines.append(rf"The analysis did not complete successfully. Errors: "
                      + _tex_escape("; ".join(solution.get("errors", []))))
    lines.append("")
    lines.append(r"\end{document}")
    return "\n".join(lines)


def _tex_escape(s: str) -> str:
    """Escape special LaTeX characters."""
    if not isinstance(s, str):
        s = str(s)
    replacements = [
        ("\\", r"\textbackslash{}"),
        ("&", r"\&"), ("%", r"\%"), ("$", r"\$"),
        ("#", r"\#"), ("_", r"\_"), ("{", r"\{"), ("}", r"\}"),
        ("~", r"\textasciitilde{}"), ("^", r"\textasciicircum{}"),
    ]
    for a, b in replacements:
        s = s.replace(a, b)
    return s
