"use client";

import { useState } from "react";
import {
  GitCompareArrows,
  Check,
  Cpu,
  ArrowRight,
  Layers,
  FunctionSquare,
  Hammer,
  Loader2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
} from "lucide-react";
import { useEditor } from "@/lib/editor-store";
import { useNav } from "@/lib/nav-store";
import { ANALYSIS_METHODS, METHOD_CATEGORIES } from "@/lib/circuit/defaults";
import type { AnalysisMethodId } from "@/types/circuit";
import type { Solution } from "@/types/solution";
import { SectionHeader } from "@/components/shared/section-header";
import { solveCircuit } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export function ComparePage() {
  const { library } = useEditor();
  const { setPage } = useNav();
  const [circuitId, setCircuitId] = useState<string | null>(library[0]?.id ?? null);
  const [selected, setSelected] = useState<AnalysisMethodId[]>([]);
  const [results, setResults] = useState<Record<string, Solution | null>>({});
  const [running, setRunning] = useState(false);

  function toggle(id: AnalysisMethodId) {
    setSelected((s) =>
      s.includes(id) ? s.filter((x) => x !== id) : [...s, id],
    );
  }

  async function runComparison() {
    if (!circuitId || selected.length < 2) return;
    const circuit = library.find((c) => c.id === circuitId);
    if (!circuit) return;
    setRunning(true);
    setResults({});
    const next: Record<string, Solution | null> = {};
    for (const mid of selected) {
      const sol = await solveCircuit({
        circuit,
        methodId: mid,
        solutionStyle: "detailed",
      });
      next[mid] = sol;
      setResults({ ...next });
    }
    setRunning(false);
    const okCount = Object.values(next).filter((s) => s?.status === "success").length;
    toast.success(`Compared ${selected.length} methods — ${okCount} succeeded.`);
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <SectionHeader
        icon={GitCompareArrows}
        title="Compare Methods"
        description="Run multiple analysis methods on the same circuit and compare results."
        eyebrow="Reference"
      />

      {/* Status banner */}
      <div className="mt-5 flex items-start gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-emerald-500/30 bg-emerald-500/10">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
        </div>
        <div className="flex-1">
          <div className="text-sm font-semibold text-slate-200">Multi-method solver is live (Part 2)</div>
          <div className="mt-1 text-xs text-slate-400">
            Select a circuit and two or more methods, then click Start Comparison. Each method runs
            independently against the same circuit via the Python MNA backend, and results are
            displayed side-by-side with verification status.
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_1.4fr]">
        {/* Left — selection */}
        <div className="space-y-4">
          <div className="rounded-lg border border-[#263449] bg-[#0F172A] p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <Layers className="h-3.5 w-3.5 text-[#38BDF8]" /> 1 · Select a circuit
            </div>
            {library.length === 0 ? (
              <div className="mt-3 rounded-md border border-dashed border-[#263449] bg-[#0B1120] p-4 text-center text-xs text-slate-500">
                No saved circuits.{" "}
                <button onClick={() => setPage("editor")} className="text-[#38BDF8] hover:underline">
                  Open the editor
                </button>{" "}
                to create one.
              </div>
            ) : (
              <div className="mt-3 space-y-1.5">
                {library.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setCircuitId(c.id)}
                    className={cn(
                      "flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-xs transition",
                      circuitId === c.id
                        ? "border-[#38BDF8]/50 bg-[#38BDF8]/10 text-slate-100"
                        : "border-[#263449] bg-[#0B1120] text-slate-400 hover:border-[#38BDF8]/30",
                    )}
                  >
                    <div>
                      <div className="font-medium text-slate-200">{c.name}</div>
                      <div className="text-[10px] text-slate-500">
                        {c.components.length} components · {c.connections.length} connections
                      </div>
                    </div>
                    {circuitId === c.id && <Check className="h-3.5 w-3.5 text-[#38BDF8]" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-lg border border-[#263449] bg-[#0F172A] p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <FunctionSquare className="h-3.5 w-3.5 text-[#38BDF8]" /> 2 · Pick methods to compare
              </div>
              <span className="cx-mono text-[10px] text-slate-500">{selected.length} selected</span>
            </div>
            <div className="mt-3 space-y-3">
              {METHOD_CATEGORIES.map((cat) => {
                const methods = ANALYSIS_METHODS.filter((m) => m.category === cat.id);
                return (
                  <div key={cat.id}>
                    <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#06B6D4]">
                      {cat.label}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {methods.map((m) => {
                        const on = selected.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            onClick={() => toggle(m.id)}
                            className={cn(
                              "rounded-md border px-2 py-1 text-[10px] font-medium transition",
                              on
                                ? "border-[#38BDF8]/50 bg-[#38BDF8]/15 text-[#38BDF8]"
                                : "border-[#263449] bg-[#0B1120] text-slate-400 hover:border-[#38BDF8]/30",
                            )}
                          >
                            {on && <Check className="mr-1 inline h-2.5 w-2.5" />}
                            {m.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <button
            onClick={runComparison}
            disabled={!circuitId || selected.length < 2 || running}
            className={cn(
              "inline-flex w-full items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-semibold transition",
              !circuitId || selected.length < 2 || running
                ? "cursor-not-allowed bg-[#1E293B] text-slate-600"
                : "bg-[#38BDF8] text-[#0B1120] hover:bg-[#06B6D4]",
            )}
          >
            {running ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Solving…
              </>
            ) : (
              <>
                Start comparison <ArrowRight className="h-3.5 w-3.5" />
              </>
            )}
          </button>
          {selected.length > 0 && selected.length < 2 && (
            <div className="text-center text-[10px] text-slate-500">
              Select at least two methods to compare.
            </div>
          )}
        </div>

        {/* Right — comparison workspace */}
        <div className="rounded-lg border border-[#263449] bg-[#0F172A] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <GitCompareArrows className="h-3.5 w-3.5 text-[#38BDF8]" /> Comparison workspace
          </div>

          <div className="mt-3 flex items-center gap-3 rounded-md border border-[#263449] bg-[#0B1120] p-3 text-xs">
            <Cpu className="h-4 w-4 text-slate-500" />
            <div className="flex-1">
              <div className="text-slate-300">
                {circuitId ? library.find((c) => c.id === circuitId)?.name : "No circuit selected"}
              </div>
              <div className="text-[10px] text-slate-500">
                {selected.length} method{selected.length === 1 ? "" : "s"} queued
              </div>
            </div>
          </div>

          <div className="mt-4 overflow-hidden rounded-md border border-[#263449]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0B1120] text-[9px] uppercase tracking-[0.15em] text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-semibold">Method</th>
                  <th className="px-3 py-2 font-semibold">Category</th>
                  <th className="px-3 py-2 font-semibold">Result</th>
                  <th className="px-3 py-2 font-semibold">Steps</th>
                  <th className="px-3 py-2 font-semibold">Verification</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#263449]">
                {selected.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-8 text-center text-slate-500">
                      Select methods on the left to populate this table.
                    </td>
                  </tr>
                ) : (
                  selected.map((id) => {
                    const m = ANALYSIS_METHODS.find((x) => x.id === id)!;
                    const sol = results[id];
                    const status = sol?.status;
                    const numSteps = sol?.steps.length ?? 0;
                    const branchCurrents = sol?.results
                      ? (sol.results as Record<string, unknown>).branch_currents as
                          | Record<string, number>
                          | undefined
                      : undefined;
                    const resultSummary = branchCurrents
                      ? Object.entries(branchCurrents)
                          .slice(0, 2)
                          .map(([k, v]) => `${k}=${v.toFixed(3)}A`)
                          .join(", ") + (Object.keys(branchCurrents).length > 2 ? "…" : "")
                      : sol?.status === "success"
                        ? "OK"
                        : "—";
                    const verPassed =
                      sol?.verification &&
                      (sol.verification.kcl_passed !== false) &&
                      (sol.verification.ohm_passed !== false);
                    return (
                      <tr key={id} className="bg-[#0B1120]">
                        <td className="px-3 py-2.5 font-medium text-slate-200">{m.name}</td>
                        <td className="px-3 py-2.5 text-slate-400">{m.category}</td>
                        <td className="px-3 py-2.5 cx-mono text-slate-300 text-[10px]">
                          {resultSummary}
                        </td>
                        <td className="px-3 py-2.5 cx-mono text-slate-400">{numSteps}</td>
                        <td className="px-3 py-2.5">
                          {sol?.verification ? (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 text-[10px]",
                                verPassed ? "text-emerald-400" : "text-amber-400",
                              )}
                            >
                              {verPassed ? (
                                <CheckCircle2 className="h-3 w-3" />
                              ) : (
                                <XCircle className="h-3 w-3" />
                              )}
                              {verPassed ? "passed" : "issues"}
                            </span>
                          ) : (
                            <span className="text-slate-600 text-[10px]">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          {!sol && !running && (
                            <span className="rounded-full border border-[#263449] bg-[#1E293B] px-2 py-0.5 text-[9px] text-slate-500">
                              Idle
                            </span>
                          )}
                          {!sol && running && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-[#38BDF8]">
                              <Loader2 className="h-3 w-3 animate-spin" /> running
                            </span>
                          )}
                          {sol && status === "success" && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[9px] text-emerald-400">
                              <CheckCircle2 className="h-2.5 w-2.5" /> ok
                            </span>
                          )}
                          {sol && status === "error" && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[9px] text-red-400">
                              <XCircle className="h-2.5 w-2.5" /> error
                            </span>
                          )}
                          {sol && status === "partial" && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[9px] text-amber-400">
                              partial
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 rounded-md border border-[#38BDF8]/20 bg-[#38BDF8]/5 p-3 text-[11px] text-slate-400">
            Each row is solved independently via the Python MNA backend.
            Verification column reflects KCL/Ohm/power-balance checks
            (green = all passed, amber = issues found — see the full solution for details).
          </div>

          {/* Part 3 — Cross-method consistency check */}
          {Object.values(results).filter((s) => s?.status === "success").length >= 2 && (
            <ConsistencyCheck results={results} />
          )}
        </div>
      </div>
    </div>
  );
}

function ConsistencyCheck({ results }: { results: Record<string, Solution | null> }) {
  // Collect branch currents from each successful method and compare them
  const successful = Object.entries(results).filter(
    ([, s]) => s?.status === "success" && s.results,
  ) as [string, Solution][];

  if (successful.length < 2) return null;

  // Get the union of all branch labels
  const allLabels = new Set<string>();
  for (const [, s] of successful) {
    const bc = (s.results as Record<string, unknown>).branch_currents as Record<string, number> | undefined;
    if (bc) Object.keys(bc).forEach((l) => allLabels.add(l));
  }

  const rows: { label: string; values: { method: string; value: number }[]; spread: number }[] = [];
  for (const label of allLabels) {
    const values: { method: string; value: number }[] = [];
    for (const [mid, s] of successful) {
      const bc = (s.results as Record<string, unknown>).branch_currents as Record<string, number> | undefined;
      if (bc && bc[label] != null) {
        values.push({ method: mid, value: bc[label] });
      }
    }
    if (values.length >= 2) {
      const nums = values.map((v) => v.value);
      const max = Math.max(...nums.map(Math.abs));
      const spread = max > 0 ? (Math.max(...nums) - Math.min(...nums)) / max : 0;
      rows.push({ label, values, spread });
    }
  }

  const inconsistent = rows.filter((r) => r.spread > 1e-3);

  return (
    <div className="mt-4 rounded-md border border-[#263449] bg-[#0B1120] p-3">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
        <GitCompareArrows className="h-3 w-3 text-[#38BDF8]" /> Cross-method consistency
      </div>
      {inconsistent.length === 0 ? (
        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5" />
          All methods agree within numerical tolerance — physically equivalent solutions confirmed.
        </div>
      ) : (
        <div className="mt-1.5 space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] text-amber-400">
            <AlertTriangle className="h-3.5 w-3.5" />
            {inconsistent.length} branch(es) show disagreement between methods:
          </div>
          <div className="space-y-1">
            {inconsistent.map((r) => (
              <div key={r.label} className="rounded border border-amber-500/20 bg-amber-500/5 p-2 text-[10px]">
                <div className="font-medium text-slate-300">{r.label}</div>
                <div className="mt-0.5 flex flex-wrap gap-2">
                  {r.values.map((v) => (
                    <span key={v.method} className="cx-mono text-slate-400">
                      {v.method}: {v.value.toFixed(4)}A
                    </span>
                  ))}
                </div>
                <div className="mt-0.5 text-amber-400/70">
                  Spread: {(r.spread * 100).toFixed(2)}% — recheck the circuit assumptions.
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
