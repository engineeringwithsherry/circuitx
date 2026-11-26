"use client";

import { useState } from "react";
import {
  GraduationCap,
  BookOpen,
  ChevronRight,
  ArrowLeft,
  Lightbulb,
  Sigma,
  CheckCircle2,
} from "lucide-react";
import { LEARNING_TOPICS } from "@/lib/circuit/defaults";
import { SectionHeader } from "@/components/shared/section-header";
import { Math } from "@/components/shared/math";
import { cn } from "@/lib/utils";

const DIFFICULTY_COLOR: Record<string, string> = {
  fundamental: "text-emerald-400 border-emerald-500/30 bg-emerald-500/5",
  intermediate: "text-[#06B6D4] border-[#06B6D4]/30 bg-[#06B6D4]/5",
  advanced: "text-amber-400 border-amber-500/30 bg-amber-500/5",
};

export function LearningPage() {
  const [selected, setSelected] = useState<string | null>(null);

  const topic = selected ? LEARNING_TOPICS.find((t) => t.id === selected) : null;
  const categories = Array.from(new Set(LEARNING_TOPICS.map((t) => t.category)));

  if (topic) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:px-8">
        <button
          onClick={() => setSelected(null)}
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-[#38BDF8]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> All topics
        </button>

        <div className="mt-3 rounded-xl border border-[#263449] bg-[#0F172A] p-5">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.1em]",
                DIFFICULTY_COLOR[topic.difficulty],
              )}
            >
              {topic.difficulty}
            </span>
            <span className="text-[10px] uppercase tracking-[0.15em] text-slate-500">
              {topic.category}
            </span>
          </div>
          <h1 className="mt-1.5 text-2xl font-bold text-slate-100">{topic.title}</h1>

          <div className="mt-4 rounded-lg border border-[#38BDF8]/20 bg-[#38BDF8]/5 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#38BDF8]">
              Formula preview
            </div>
            <div className="mt-1.5 text-base text-slate-100">
              <Math>{topic.formulaPreview}</Math>
            </div>
          </div>

          <div className="mt-4 rounded-lg border border-[#263449] bg-[#0B1120] p-3">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
              <BookOpen className="h-3 w-3 text-[#06B6D4]" /> Definition
            </div>
            <div className="mt-1.5 text-xs leading-relaxed text-slate-300">{topic.definition}</div>
          </div>

          <div className="mt-3 rounded-lg border border-[#263449] bg-[#0B1120] p-3">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
              <Sigma className="h-3 w-3 text-[#06B6D4]" /> Summary
            </div>
            <div className="mt-1.5 text-xs leading-relaxed text-slate-300">{topic.summary}</div>
          </div>

          <div className="mt-3 rounded-lg border border-[#263449] bg-[#0B1120] p-3">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
              <Lightbulb className="h-3 w-3 text-[#06B6D4]" /> Key points
            </div>
            <ul className="mt-2 space-y-1.5">
              {topic.keyPoints.map((p, i) => (
                <li key={i} className="flex items-start gap-2 text-xs text-slate-300">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#38BDF8]" />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-4 text-[10px] text-slate-600">
            Full worked examples and interactive exercises will be added in Part 2 alongside the solver engine.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <SectionHeader
        icon={GraduationCap}
        title="Learning Center"
        description="Definitions, formulas, and key points for undergraduate Electrical Circuit Analysis."
        eyebrow="Library"
      />

      <div className="mt-5 space-y-6">
        {categories.map((cat) => {
          const topics = LEARNING_TOPICS.filter((t) => t.category === cat);
          return (
            <div key={cat}>
              <div className="mb-2 text-xs font-semibold uppercase tracking-[0.15em] text-[#06B6D4]">
                {cat}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {topics.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setSelected(t.id)}
                    className="group rounded-lg border border-[#263449] bg-[#0F172A] p-4 text-left transition hover:border-[#38BDF8]/40 hover:bg-[#111827]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-200">{t.title}</span>
                      <ChevronRight className="h-3.5 w-3.5 text-slate-600 group-hover:text-[#38BDF8]" />
                    </div>
                    <div className="mt-1 text-[11px] leading-relaxed text-slate-400">{t.summary}</div>
                    <div className="mt-2.5 rounded bg-[#0B1120] px-2 py-1.5 text-[10px] text-slate-300">
                      <Math>{t.formulaPreview}</Math>
                    </div>
                    <div className="mt-2.5">
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.1em]",
                          DIFFICULTY_COLOR[t.difficulty],
                        )}
                      >
                        {t.difficulty}
                      </span>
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
