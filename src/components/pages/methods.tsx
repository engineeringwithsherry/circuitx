"use client";

import { useState } from "react";
import {
  FunctionSquare,
  Search,
  ChevronRight,
  BookOpen,
  Target,
  FlaskConical,
  Lightbulb,
  Sigma,
  ArrowLeft,
} from "lucide-react";
import {
  ANALYSIS_METHODS,
  METHOD_CATEGORIES,
  getMethod,
} from "@/lib/circuit/defaults";
import type { AnalysisMethod, AnalysisMethodId } from "@/types/circuit";
import { SectionHeader } from "@/components/shared/section-header";
import { Math } from "@/components/shared/math";
import { useNav } from "@/lib/nav-store";
import { cn } from "@/lib/utils";

const DIFFICULTY_COLOR: Record<AnalysisMethod["difficulty"], string> = {
  fundamental: "text-emerald-400 border-emerald-500/30 bg-emerald-500/5",
  intermediate: "text-[#06B6D4] border-[#06B6D4]/30 bg-[#06B6D4]/5",
  advanced: "text-amber-400 border-amber-500/30 bg-amber-500/5",
};

export function MethodsPage() {
  const { params, setPage } = useNav();
  const initial = (params.method as AnalysisMethodId | undefined) ?? null;
  const [selected, setSelected] = useState<AnalysisMethodId | null>(initial);
  const [query, setQuery] = useState("");

  const method = selected ? getMethod(selected) : null;
  const filtered = ANALYSIS_METHODS.filter(
    (m) =>
      m.name.toLowerCase().includes(query.toLowerCase()) ||
      m.shortDescription.toLowerCase().includes(query.toLowerCase()),
  );

  if (method) {
    return <MethodDetail method={method} onBack={() => setSelected(null)} onUse={() => setPage("new-analysis")} />;
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <SectionHeader
        icon={FunctionSquare}
        title="Analysis Methods"
        description="15 supported methods, grouped by category."
        eyebrow="Reference"
      />

      <div className="mt-4 flex items-center gap-2 rounded-md border border-[#263449] bg-[#0F172A] px-3 py-2">
        <Search className="h-3.5 w-3.5 text-slate-500" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search methods by name or description…"
          className="flex-1 bg-transparent text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none"
        />
        <span className="text-[10px] text-slate-500">{filtered.length} / {ANALYSIS_METHODS.length}</span>
      </div>

      <div className="mt-5 space-y-6">
        {METHOD_CATEGORIES.map((cat) => {
          const methods = filtered.filter((m) => m.category === cat.id);
          if (methods.length === 0) return null;
          return (
            <div key={cat.id}>
              <div className="mb-2 flex items-baseline justify-between">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-[0.15em] text-[#06B6D4]">
                    {cat.label}
                  </div>
                  <div className="text-[11px] text-slate-500">{cat.description}</div>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {methods.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setSelected(m.id)}
                    className="group rounded-lg border border-[#263449] bg-[#0F172A] p-4 text-left transition hover:border-[#38BDF8]/40 hover:bg-[#111827]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-200">{m.name}</span>
                      <ChevronRight className="h-3.5 w-3.5 text-slate-600 group-hover:text-[#38BDF8]" />
                    </div>
                    <div className="mt-1 text-[11px] leading-relaxed text-slate-400">{m.shortDescription}</div>
                    <div className="mt-2.5 rounded bg-[#0B1120] px-2 py-1.5 text-[10px] text-slate-300">
                      <Math>{m.formula}</Math>
                    </div>
                    <div className="mt-2.5 flex items-center justify-between">
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.1em]",
                          DIFFICULTY_COLOR[m.difficulty],
                        )}
                      >
                        {m.difficulty}
                      </span>
                      <span className="text-[10px] text-slate-600">View detail →</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MethodDetail({
  method,
  onBack,
  onUse,
}: {
  method: AnalysisMethod;
  onBack: () => void;
  onUse: () => void;
}) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:px-8">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-[#38BDF8]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> All methods
      </button>

      <div className="mt-3 rounded-xl border border-[#263449] bg-[#0F172A] p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.1em]",
                  DIFFICULTY_COLOR[method.difficulty],
                )}
              >
                {method.difficulty}
              </span>
              <span className="text-[10px] uppercase tracking-[0.15em] text-slate-500">
                {METHOD_CATEGORIES.find((c) => c.id === method.category)?.label}
              </span>
            </div>
            <h1 className="mt-1.5 text-2xl font-bold text-slate-100">{method.name}</h1>
            <p className="mt-1 text-sm text-slate-400">{method.shortDescription}</p>
          </div>
          <button
            onClick={onUse}
            className="shrink-0 rounded-md bg-[#38BDF8] px-3 py-2 text-xs font-semibold text-[#0B1120] hover:bg-[#06B6D4]"
          >
            Use in analysis
          </button>
        </div>

        <div className="mt-4 rounded-lg border border-[#38BDF8]/20 bg-[#38BDF8]/5 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#38BDF8]">
            Fundamental formula
          </div>
          <div className="mt-1.5 text-base text-slate-100">
            <Math>{method.formula}</Math>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <DetailCard icon={BookOpen} label="Definition" body={method.definition} />
          <DetailCard icon={Target} label="Purpose" body={method.purpose} />
          <DetailCard icon={Lightbulb} label="When to use" body={method.whenToUse} />
          <DetailCard icon={Sigma} label="Basic explanation" body={method.explanation} />
        </div>

        <div className="mt-4 rounded-lg border border-dashed border-[#263449] bg-[#0B1120] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
            <FlaskConical className="h-3.5 w-3.5 text-[#06B6D4]" /> Example circuit
          </div>
          <div className="mt-1.5 text-xs text-slate-400">{method.exampleCircuitPlaceholder}</div>
          <div className="mt-3 text-[10px] text-slate-600">
            Worked numerical examples will be added in Part 2 alongside the solver engine.
          </div>
        </div>
      </div>
    </div>
  );
}

function DetailCard({
  icon: Icon,
  label,
  body,
}: {
  icon: typeof BookOpen;
  label: string;
  body: string;
}) {
  return (
    <div className="rounded-lg border border-[#263449] bg-[#0B1120] p-3">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
        <Icon className="h-3 w-3 text-[#06B6D4]" /> {label}
      </div>
      <div className="mt-1.5 text-xs leading-relaxed text-slate-300">{body}</div>
    </div>
  );
}
