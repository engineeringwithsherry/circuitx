"use client";

import { useState } from "react";
import {
  Lightbulb,
  Loader2,
  Check,
  ArrowRight,
  AlertCircle,
  Sparkles,
  X,
} from "lucide-react";
import type { Circuit, AnalysisMethodId } from "@/types/circuit";
import { adviseCircuit, type AdvisorResult, type MethodRecommendation } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface AdvisorPanelProps {
  circuit: Circuit;
  onPick: (methodId: AnalysisMethodId) => void;
}

const SUITABILITY_COLOR: Record<string, string> = {
  high: "border-emerald-500/40 bg-emerald-500/5 text-emerald-400",
  medium: "border-[#06B6D4]/40 bg-[#06B6D4]/5 text-[#06B6D4]",
  low: "border-slate-600 bg-[#1E293B] text-slate-400",
};

export function AdvisorPanel({ circuit, onPick }: AdvisorPanelProps) {
  const [result, setResult] = useState<AdvisorResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);

  async function run() {
    setLoading(true);
    setOpen(true);
    const res = await adviseCircuit(circuit);
    setResult(res);
    setLoading(false);
    if (res.ok) {
      toast.success(`Advisor recommends ${res.recommended.length} method(s).`);
    } else {
      toast.error("Advisor could not analyse the circuit.");
    }
  }

  return (
    <>
      <button
        onClick={run}
        className="inline-flex items-center gap-1.5 rounded-md border border-[#06B6D4]/40 bg-[#06B6D4]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#06B6D4] hover:bg-[#06B6D4]/20"
      >
        <Lightbulb className="h-3.5 w-3.5" /> Ask Advisor
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="cx-scroll max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-[#263449] bg-[#0F172A] shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between border-b border-[#263449] bg-[#0F172A] px-5 py-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#06B6D4]" />
                <div>
                  <div className="text-sm font-semibold text-slate-100">Circuit Analysis Advisor</div>
                  <div className="text-[10px] text-slate-500">
                    Deterministic recommendations based on actual circuit topology
                  </div>
                </div>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="rounded p-1.5 text-slate-400 hover:bg-[#1E293B] hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5">
              {loading && (
                <div className="flex items-center justify-center py-12">
                  <div className="text-center">
                    <Loader2 className="mx-auto h-7 w-7 animate-spin text-[#06B6D4]" />
                    <div className="mt-2 text-xs text-slate-400">Analysing circuit topology…</div>
                  </div>
                </div>
              )}

              {!loading && result && !result.ok && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-4 text-sm text-red-300/90">
                  <AlertCircle className="mr-1.5 inline h-4 w-4" />
                  {result.notes.join(" ") || "Advisor could not analyse this circuit."}
                </div>
              )}

              {!loading && result && result.ok && (
                <>
                  {/* Circuit summary */}
                  <div className="rounded-lg border border-[#263449] bg-[#0B1120] p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                      Circuit summary
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                      {Object.entries(result.circuit_summary).slice(0, 10).map(([k, v]) => (
                        <div key={k} className="rounded border border-[#263449] bg-[#1E293B] px-2 py-1 text-center">
                          <div className="cx-mono text-xs text-slate-200">
                            {typeof v === "boolean" ? (v ? "✓" : "✗") : String(v)}
                          </div>
                          <div className="text-[8px] uppercase tracking-wide text-slate-500">
                            {k.replace(/_/g, " ")}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Recommended */}
                  <div className="mt-5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                      <Check className="h-3.5 w-3.5 text-emerald-400" /> Recommended methods
                    </div>
                    <div className="mt-2 space-y-2">
                      {result.recommended.length === 0 && (
                        <div className="rounded border border-dashed border-[#263449] bg-[#0B1120] p-3 text-xs text-slate-500">
                          No strongly recommended methods for this topology.
                        </div>
                      )}
                      {result.recommended.map((r) => (
                        <RecommendationCard key={r.method_id} rec={r} onPick={onPick} />
                      ))}
                    </div>
                  </div>

                  {/* Alternatives */}
                  {result.alternatives.length > 0 && (
                    <div className="mt-5">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                        <ArrowRight className="h-3.5 w-3.5 text-slate-500" /> Alternative methods
                      </div>
                      <div className="mt-2 space-y-2">
                        {result.alternatives.map((r) => (
                          <RecommendationCard key={r.method_id} rec={r} onPick={onPick} compact />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Notes */}
                  {result.notes.length > 0 && (
                    <div className="mt-5 rounded-lg border border-[#06B6D4]/30 bg-[#06B6D4]/5 p-3">
                      <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#06B6D4]">
                        Notes
                      </div>
                      <ul className="mt-1.5 space-y-1 text-[11px] text-slate-400">
                        {result.notes.map((n, i) => (
                          <li key={i}>• {n}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function RecommendationCard({
  rec,
  onPick,
  compact,
}: {
  rec: MethodRecommendation;
  onPick: (id: AnalysisMethodId) => void;
  compact?: boolean;
}) {
  return (
    <div className={cn(
      "rounded-lg border bg-[#0B1120] p-3",
      compact ? "border-[#263449]" : "border-[#38BDF8]/20",
    )}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-100">{rec.method_name}</span>
            <span
              className={cn(
                "rounded-full border px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.1em]",
                SUITABILITY_COLOR[rec.suitability],
              )}
            >
              {rec.suitability}
            </span>
            {rec.estimated_equations != null && (
              <span className="text-[9px] text-slate-500">
                ~{rec.estimated_equations} eq{rec.estimated_equations === 1 ? "" : "s"}
              </span>
            )}
          </div>
          <div className="mt-1 text-[11px] leading-relaxed text-slate-400">{rec.reason}</div>
          {!compact && (rec.advantages.length > 0 || rec.limitations.length > 0) && (
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {rec.advantages.length > 0 && (
                <div>
                  <div className="text-[9px] font-semibold uppercase tracking-[0.15em] text-emerald-400/70">
                    Advantages
                  </div>
                  <ul className="mt-0.5 space-y-0.5 text-[10px] text-slate-400">
                    {rec.advantages.map((a, i) => (
                      <li key={i}>• {a}</li>
                    ))}
                  </ul>
                </div>
              )}
              {rec.limitations.length > 0 && (
                <div>
                  <div className="text-[9px] font-semibold uppercase tracking-[0.15em] text-amber-400/70">
                    Limitations
                  </div>
                  <ul className="mt-0.5 space-y-0.5 text-[10px] text-slate-400">
                    {rec.limitations.map((l, i) => (
                      <li key={i}>• {l}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
        <button
          onClick={() => onPick(rec.method_id as AnalysisMethodId)}
          className="shrink-0 rounded-md border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-2 py-1 text-[10px] font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/20"
        >
          Select
        </button>
      </div>
    </div>
  );
}
