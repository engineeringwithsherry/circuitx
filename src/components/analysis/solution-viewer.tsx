"use client";

import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Loader2,
  ChevronRight,
  ChevronDown,
  Save,
  Download,
  Zap,
  ListOrdered,
  Sigma,
  FileDown,
  FileText,
  Loader2 as Spinner,
} from "lucide-react";
import { useState, useMemo } from "react";
import type { Circuit, AnalysisMethodId } from "@/types/circuit";
import type { Solution } from "@/types/solution";
import type { SymbolicResult } from "@/lib/api-client";
import { exportSolution } from "@/lib/api-client";
import { Math as MathExpr } from "@/components/shared/math";
import { ComponentSymbol } from "@/components/circuit-editor/component-symbol";
import { getMethod } from "@/lib/circuit/defaults";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface SolutionViewerProps {
  circuit: Circuit;
  methodId: AnalysisMethodId;
  solution: Solution | null;
  symbolic?: SymbolicResult | null;
  solveMode?: "numerical" | "symbolic" | "both";
  loading: boolean;
  onBack: () => void;
  onSave?: () => void;
}

export function SolutionViewer({
  circuit,
  methodId,
  solution,
  symbolic,
  solveMode = "numerical",
  loading,
  onBack,
  onSave,
}: SolutionViewerProps) {
  const [activeStep, setActiveStep] = useState(0);
  const [exporting, setExporting] = useState<"pdf" | "latex" | null>(null);
  const method = getMethod(methodId);

  async function handleExport(format: "pdf" | "latex") {
    setExporting(format);
    try {
      const blob = await exportSolution(circuit, methodId, format);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `circuitx_${methodId}_${circuit.name || "circuit"}.${format === "pdf" ? "pdf" : "tex"}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`${format.toUpperCase()} exported.`);
    } catch (err) {
      toast.error(`Export failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    setExporting(null);
  }

  const branches = useMemo(() => {
    if (!solution?.results) return [];
    const r = solution.results as Record<string, unknown>;
    const bc = r.branch_currents as Record<string, number> | undefined;
    const bv = r.branch_voltages as Record<string, number> | undefined;
    const bp = r.branch_powers as Record<string, number> | undefined;

    // Method-specific single-value results (Ohm's Law, Thevenin, Norton, MPT)
    if (bc && Object.keys(bc).length > 0) {
      return circuit.components
        .filter((c) => c.kind !== "ground" && c.kind !== "wire" && c.kind !== "junction")
        .map((c) => ({
          label: c.label,
          kind: c.kind,
          current: bc[c.label] ?? 0,
          voltage: bv?.[c.label] ?? 0,
          power: bp?.[c.label] ?? 0,
        }));
    }
    // Single-resistor Ohm's Law case
    if (r.voltage != null && r.current != null && r.label) {
      return [
        {
          label: String(r.label),
          kind: "resistor",
          current: Number(r.current),
          voltage: Number(r.voltage),
          power: Number(r.power ?? 0),
        },
      ];
    }
    return [];
  }, [solution, circuit]);

  // Method-specific key results (for theorem methods)
  const keyResults = useMemo(() => {
    if (!solution?.results) return [];
    const r = solution.results as Record<string, unknown>;
    const out: { label: string; value: string }[] = [];
    const keys = [
      ["equivalent_resistance", "R_eq", "Ω"],
      ["total_current", "I_total", "A"],
      ["V_th", "V_th", "V"],
      ["R_th", "R_th", "Ω"],
      ["I_N", "I_N", "A"],
      ["R_N", "R_N", "Ω"],
      ["load_current", "I_L", "A"],
      ["load_voltage", "V_L", "V"],
      ["load_power", "P_L", "W"],
      ["P_max", "P_max", "W"],
      ["R_L_optimal", "R_L (opt)", "Ω"],
    ] as const;
    for (const [k, lbl, unit] of keys) {
      if (r[k] != null) {
        out.push({ label: lbl, value: `${fmt(Number(r[k]))} ${unit}` });
      }
    }
    return out;
  }, [solution]);

  return (
    <div className="flex h-full flex-col">
      {/* Header bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#263449] bg-[#0F172A] px-4 py-2.5">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#263449] bg-[#0B1120] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-[#38BDF8]/30 hover:text-[#38BDF8]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to workflow
        </button>
        <div className="ml-2 flex items-center gap-2">
          <Zap className="h-3.5 w-3.5 text-[#38BDF8]" />
          <span className="text-sm font-semibold text-slate-100">{method?.name}</span>
          <span className="text-[10px] text-slate-500">·</span>
          <span className="text-xs text-slate-400">{circuit.name}</span>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {solution?.status === "success" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
              <CheckCircle2 className="h-3 w-3" /> SOLVED
            </span>
          )}
          {solution?.status === "error" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[10px] font-semibold text-red-400">
              <XCircle className="h-3 w-3" /> ERROR
            </span>
          )}
          {solution?.status === "partial" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-400">
              <AlertTriangle className="h-3 w-3" /> PARTIAL
            </span>
          )}
          {onSave && solution?.status === "success" && (
            <button
              onClick={onSave}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#38BDF8] px-2.5 py-1.5 text-[11px] font-semibold text-[#0B1120] hover:bg-[#06B6D4]"
            >
              <Save className="h-3.5 w-3.5" /> Save Result
            </button>
          )}
          {solution?.status === "success" && (
            <>
              <button
                onClick={() => handleExport("pdf")}
                disabled={exporting !== null}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#263449] bg-[#0B1120] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:border-[#38BDF8]/30 hover:text-[#38BDF8] disabled:opacity-50"
                title="Export full solution as PDF"
              >
                {exporting === "pdf" ? (
                  <Spinner className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileDown className="h-3.5 w-3.5" />
                )}
                PDF
              </button>
              <button
                onClick={() => handleExport("latex")}
                disabled={exporting !== null}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#263449] bg-[#0B1120] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:border-[#38BDF8]/30 hover:text-[#38BDF8] disabled:opacity-50"
                title="Download LaTeX source"
              >
                {exporting === "latex" ? (
                  <Spinner className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileText className="h-3.5 w-3.5" />
                )}
                LaTeX
              </button>
            </>
          )}
        </div>
      </div>

      {loading && (
        <div className="flex flex-1 items-center justify-center">
          <div className="text-center">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-[#38BDF8]" />
            <div className="mt-2 text-sm text-slate-300">Solving circuit…</div>
            <div className="text-[11px] text-slate-500">
              Running {method?.name} via the Python solver backend
            </div>
          </div>
        </div>
      )}

      {!loading && solution && (
        <div className="cx-scroll grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[1fr_1.4fr]">
          {/* LEFT: circuit diagram + results table */}
          <div className="border-r border-[#263449] bg-[#0B1120] cx-grid-bg">
            <div className="border-b border-[#263449] px-4 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                Circuit Diagram
              </div>
            </div>
            <div className="p-4">
              <CircuitDiagram circuit={circuit} solution={solution} />
            </div>

            {/* Given values */}
            <div className="border-t border-[#263449] px-4 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                Given Values
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5 text-xs">
                {Object.entries(solution.given_values).map(([k, v]) => (
                  <div
                    key={k}
                    className="flex justify-between rounded border border-[#263449] bg-[#0F172A] px-2 py-1"
                  >
                    <span className="cx-mono text-[#38BDF8]">{k}</span>
                    <span className="cx-mono text-slate-300">{v}</span>
                  </div>
                ))}
                {Object.keys(solution.given_values).length === 0 && (
                  <div className="col-span-2 text-[11px] text-slate-500">No values extracted.</div>
                )}
              </div>
            </div>

            {/* Branch results table */}
            {branches.length > 0 && (
              <div className="border-t border-[#263449] px-4 py-3">
                <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                  Branch Results
                </div>
                <div className="mt-2 overflow-hidden rounded border border-[#263449]">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-[#0F172A] text-[9px] uppercase tracking-[0.15em] text-slate-500">
                      <tr>
                        <th className="px-2 py-1.5 font-semibold">Label</th>
                        <th className="px-2 py-1.5 font-semibold">V (V)</th>
                        <th className="px-2 py-1.5 font-semibold">I (A)</th>
                        <th className="px-2 py-1.5 font-semibold">P (W)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#263449]">
                      {branches.map((b) => (
                        <tr key={b.label} className="bg-[#0B1120]">
                          <td className="px-2 py-1.5 cx-mono text-[#38BDF8]">{b.label}</td>
                          <td className="px-2 py-1.5 cx-mono text-slate-300">{fmt(b.voltage)}</td>
                          <td className="px-2 py-1.5 cx-mono text-slate-300">{fmt(b.current)}</td>
                          <td className="px-2 py-1.5 cx-mono text-slate-300">{fmt(b.power)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Key method-specific results (V_th, R_th, I_L, etc.) */}
            {keyResults.length > 0 && (
              <div className="border-t border-[#263449] px-4 py-3">
                <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                  Key Results
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  {keyResults.map((kr) => (
                    <div
                      key={kr.label}
                      className="flex justify-between rounded border border-[#38BDF8]/20 bg-[#38BDF8]/5 px-2 py-1.5"
                    >
                      <span className="cx-mono text-[10px] text-[#38BDF8]">{kr.label}</span>
                      <span className="cx-mono text-[11px] text-slate-100">{kr.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Part 3 — Symbolic results */}
            {symbolic && symbolic.ok && Object.keys(symbolic.branch_currents_symbolic).length > 0 && (
              <div className="border-t border-[#263449] px-4 py-3">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                  <Sigma className="h-3 w-3 text-[#06B6D4]" /> Symbolic results (exact)
                </div>
                {symbolic.used_fallback && (
                  <div className="mt-1.5 rounded border border-amber-500/30 bg-amber-500/5 p-1.5 text-[10px] text-amber-300/80">
                    Symbolic solve fell back to numerical: {symbolic.error}
                  </div>
                )}
                <div className="mt-2 overflow-hidden rounded border border-[#263449]">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-[#0F172A] text-[9px] uppercase tracking-[0.15em] text-slate-500">
                      <tr>
                        <th className="px-2 py-1.5 font-semibold">Label</th>
                        <th className="px-2 py-1.5 font-semibold">Exact</th>
                        <th className="px-2 py-1.5 font-semibold">Decimal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#263449]">
                      {Object.entries(symbolic.branch_currents_symbolic).map(([lbl, expr]) => {
                        const num = symbolic.branch_currents_numeric[lbl];
                        return (
                          <tr key={lbl} className="bg-[#0B1120]">
                            <td className="px-2 py-1.5 cx-mono text-[#38BDF8]">{lbl} I</td>
                            <td className="px-2 py-1.5 text-slate-100">
                              <MathExpr>{expr}</MathExpr>
                            </td>
                            <td className="px-2 py-1.5 cx-mono text-slate-400">{fmt(num)} A</td>
                          </tr>
                        );
                      })}
                      {Object.entries(symbolic.branch_voltages_symbolic).slice(0, 4).map(([lbl, expr]) => {
                        const num = symbolic.branch_voltages_numeric[lbl];
                        return (
                          <tr key={`v-${lbl}`} className="bg-[#0B1120]">
                            <td className="px-2 py-1.5 cx-mono text-[#06B6D4]">{lbl} V</td>
                            <td className="px-2 py-1.5 text-slate-100">
                              <MathExpr>{expr}</MathExpr>
                            </td>
                            <td className="px-2 py-1.5 cx-mono text-slate-400">{fmt(num)} V</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Topology summary */}
            {solution.detected_nodes != null && (
              <div className="border-t border-[#263449] px-4 py-3 text-[11px] text-slate-400">
                <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                  Topology
                </div>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                  <div className="rounded border border-[#263449] bg-[#0F172A] px-2 py-1 text-center">
                    <div className="cx-mono text-sm text-slate-200">{solution.detected_nodes}</div>
                    <div className="text-[9px] text-slate-500">NODES</div>
                  </div>
                  <div className="rounded border border-[#263449] bg-[#0F172A] px-2 py-1 text-center">
                    <div className="cx-mono text-sm text-slate-200">{solution.detected_branches}</div>
                    <div className="text-[9px] text-slate-500">BRANCHES</div>
                  </div>
                  <div className="rounded border border-[#263449] bg-[#0F172A] px-2 py-1 text-center">
                    <div className="cx-mono text-sm text-slate-200">N{solution.reference_node ?? "-"}</div>
                    <div className="text-[9px] text-slate-500">REF NODE</div>
                  </div>
                </div>
              </div>
            )}

            {/* Verification */}
            {solution.verification && (
              <div className="border-t border-[#263449] px-4 py-3">
                <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                  Verification
                </div>
                <div className="mt-2 space-y-1">
                  <VerifyRow ok={solution.verification.kcl_passed} label="KCL at every node" />
                  <VerifyRow ok={solution.verification.kvl_passed} label="KVL around loops" />
                  <VerifyRow ok={solution.verification.ohm_passed} label="Ohm's law per resistor" />
                  <VerifyRow ok={solution.verification.power_balance_passed} label="Power balance" />
                </div>
                {solution.verification.max_residual != null && (
                  <div className="mt-1.5 text-[10px] text-slate-600">
                    Max residual: {solution.verification.max_residual.toExponential(2)}
                  </div>
                )}
                {solution.verification.notes.length > 0 && (
                  <div className="mt-2 space-y-0.5">
                    {solution.verification.notes.map((n, i) => (
                      <div key={i} className="text-[10px] text-amber-400/80">• {n}</div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* RIGHT: solution steps */}
          <div className="min-w-0 bg-[#0F172A]">
            <div className="border-b border-[#263449] px-4 py-2.5">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                <ListOrdered className="h-3 w-3" /> Solution Steps
              </div>
            </div>

            {/* Errors */}
            {solution.errors.length > 0 && (
              <div className="m-4 rounded-lg border border-red-500/30 bg-red-500/5 p-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-red-400">
                  <XCircle className="h-4 w-4" /> Solver error
                </div>
                <ul className="mt-1.5 space-y-1 text-[11px] text-red-300/90">
                  {solution.errors.map((e, i) => (
                    <li key={i}>• {e}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Warnings */}
            {solution.warnings.length > 0 && (
              <div className="mx-4 mt-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
                  <AlertTriangle className="h-4 w-4" /> Warnings
                </div>
                <ul className="mt-1.5 space-y-1 text-[11px] text-amber-300/80">
                  {solution.warnings.map((w, i) => (
                    <li key={i}>• {w}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Step list */}
            <div className="p-4">
              <ol className="space-y-2">
                {solution.steps.map((s, i) => {
                  const open = i === activeStep;
                  return (
                    <li
                      key={i}
                      className={cn(
                        "overflow-hidden rounded-lg border bg-[#0B1120] transition",
                        open ? "border-[#38BDF8]/40" : "border-[#263449]",
                      )}
                    >
                      <button
                        onClick={() => setActiveStep(open ? -1 : i)}
                        className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left"
                      >
                        <span
                          className={cn(
                            "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold",
                            open
                              ? "bg-[#38BDF8] text-[#0B1120]"
                              : "bg-[#1E293B] text-slate-400",
                          )}
                        >
                          {i + 1}
                        </span>
                        <span className="flex-1 text-xs font-medium text-slate-200">
                          {s.title}
                        </span>
                        {open ? (
                          <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
                        )}
                      </button>
                      {open && (
                        <div className="border-t border-[#263449] px-3 py-3 space-y-2.5">
                          {s.explanation && (
                            <p className="text-[11px] leading-relaxed text-slate-400">
                              {s.explanation}
                            </p>
                          )}
                          {s.equations.length > 0 && (
                            <div className="space-y-1.5">
                              {s.equations.map((eq, j) => (
                                <div
                                  key={j}
                                  className="rounded-md border border-[#263449] bg-[#0F172A] px-3 py-2 text-sm text-slate-100"
                                >
                                  <MathExpr>{eq}</MathExpr>
                                </div>
                              ))}
                            </div>
                          )}
                          {s.substitutions.length > 0 && (
                            <div className="space-y-1.5">
                              <div className="text-[9px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                                Substitution
                              </div>
                              {s.substitutions.map((eq, j) => (
                                <div
                                  key={j}
                                  className="rounded-md border border-[#06B6D4]/20 bg-[#06B6D4]/5 px-3 py-2 text-xs text-slate-100"
                                >
                                  <MathExpr>{eq}</MathExpr>
                                </div>
                              ))}
                            </div>
                          )}
                          {s.calculations.length > 0 && (
                            <div className="space-y-1.5">
                              <div className="text-[9px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                                Calculation
                              </div>
                              {s.calculations.map((eq, j) => (
                                <div
                                  key={j}
                                  className="rounded-md border border-[#263449] bg-[#0F172A] px-3 py-2 text-xs text-slate-100"
                                >
                                  <MathExpr>{eq}</MathExpr>
                                </div>
                              ))}
                            </div>
                          )}
                          {s.result && (
                            <div className="rounded-md border border-[#38BDF8]/30 bg-[#38BDF8]/5 px-3 py-2 text-xs font-medium text-[#38BDF8]">
                              {s.result}
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
                {solution.steps.length === 0 && solution.status === "success" && (
                  <li className="rounded-lg border border-dashed border-[#263449] bg-[#0B1120] p-4 text-center text-xs text-slate-500">
                    No step-by-step breakdown available for this method.
                  </li>
                )}
              </ol>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function fmt(v: number): string {
  if (Math.abs(v) < 1e-9) v = 0;
  if (Math.abs(v) >= 1000 || (Math.abs(v) < 0.01 && v !== 0)) {
    return v.toExponential(3);
  }
  return v.toFixed(4).replace(/\.?0+$/, "");
}

function VerifyRow({ ok, label }: { ok: boolean | null; label: string }) {
  if (ok === null) {
    return (
      <div className="flex items-center gap-2 text-[11px] text-slate-500">
        <span className="h-3 w-3 rounded-full border border-slate-600" /> {label} — not applicable
      </div>
    );
  }
  return (
    <div
      className={cn(
        "flex items-center gap-2 text-[11px]",
        ok ? "text-emerald-400" : "text-red-400",
      )}
    >
      {ok ? (
        <CheckCircle2 className="h-3.5 w-3.5" />
      ) : (
        <XCircle className="h-3.5 w-3.5" />
      )}
      {label} — {ok ? "passed" : "failed"}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Mini circuit diagram for the solution viewer
// ---------------------------------------------------------------------------

function CircuitDiagram({
  circuit,
  solution,
  showCurrents = true,
}: {
  circuit: Circuit;
  solution: Solution;
  showCurrents?: boolean;
}) {
  // Compute a bounding box for the components
  if (circuit.components.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-[#263449] bg-[#0F172A] p-6 text-center text-xs text-slate-500">
        No components to draw.
      </div>
    );
  }
  const xs = circuit.components.map((c) => c.x);
  const ys = circuit.components.map((c) => c.y);
  const minX = Math.min(...xs) - 80;
  const maxX = Math.max(...xs) + 80;
  const minY = Math.min(...ys) - 80;
  const maxY = Math.max(...ys) + 80;
  const w = maxX - minX;
  const h = maxY - minY;
  const nodeVoltages = (solution.results as Record<string, unknown>).node_voltages as
    | Record<string, number>
    | undefined;
  const branchCurrents = (solution.results as Record<string, unknown>).branch_currents as
    | Record<string, number>
    | undefined;

  return (
    <div className="overflow-hidden rounded-md border border-[#263449] bg-[#0B1120]">
      <svg viewBox={`${minX} ${minY} ${w} ${h}`} className="h-64 w-full">
        <defs>
          {/* Arrow marker for current direction */}
          <marker
            id="current-arrow"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#06B6D4" />
          </marker>
        </defs>
        {/* connections */}
        {circuit.connections.map((cn) => {
          const fc = circuit.components.find((c) => c.id === cn.from.componentId);
          const tc = circuit.components.find((c) => c.id === cn.to.componentId);
          const ft = fc?.terminals.find((t) => t.id === cn.from.terminalId);
          const tt = tc?.terminals.find((t) => t.id === cn.to.terminalId);
          if (!ft || !tt) return null;
          return (
            <line
              key={cn.id}
              x1={ft.x}
              y1={ft.y}
              x2={tt.x}
              y2={tt.y}
              stroke="#38BDF8"
              strokeWidth={2}
              strokeOpacity={0.7}
            />
          );
        })}
        {/* components */}
        {circuit.components.map((c) => (
          <g key={c.id} transform={`translate(${c.x},${c.y})`}>
            <ComponentSymbol
              kind={c.kind}
              orientation={c.orientation}
              component={c}
              showValue
            />
            {/* Part 3 — current value annotation */}
            {showCurrents && branchCurrents && branchCurrents[c.label] != null && (
              <text
                x={0}
                y={c.orientation === "vertical" ? 44 : 38}
                textAnchor="middle"
                fontSize={9}
                fill="#06B6D4"
                className="cx-mono"
              >
                I = {fmt(branchCurrents[c.label])} A
              </text>
            )}
          </g>
        ))}
      </svg>
      {nodeVoltages && Object.keys(nodeVoltages).length > 0 && (
        <div className="border-t border-[#263449] px-3 py-2">
          <div className="text-[9px] font-semibold uppercase tracking-[0.15em] text-slate-500">
            Node Voltages
          </div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {Object.entries(nodeVoltages).map(([k, v]) => (
              <span
                key={k}
                className="cx-mono rounded border border-[#263449] bg-[#0F172A] px-1.5 py-0.5 text-[10px] text-slate-300"
              >
                N{k} = {fmt(v)} V
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
