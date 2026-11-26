"use client";

import {
  PlusCircle,
  ImageUp,
  CircuitBoard,
  FunctionSquare,
  ArrowRight,
  Cpu,
  Save,
  Activity,
  BookOpen,
  Zap,
  Clock,
  CheckCircle2,
  CircleDashed,
  GraduationCap,
} from "lucide-react";
import { useNav } from "@/lib/nav-store";
import { useEditor } from "@/lib/editor-store";
import { loadSessions } from "@/lib/storage/persistence";
import { ANALYSIS_METHODS, METHOD_CATEGORIES } from "@/lib/circuit/defaults";
import { SectionHeader } from "@/components/shared/section-header";
import { useEffect, useState } from "react";
import type { AnalysisSession } from "@/types/circuit";

const gettingStarted = [
  {
    n: 1,
    title: "Draw a circuit",
    body: "Open the editor, drag components onto the grid, and connect them with wires.",
    page: "editor" as const,
  },
  {
    n: 2,
    title: "Save your work",
    body: "Saved circuits appear in your library and persist across sessions in this browser.",
    page: "saved-circuits" as const,
  },
  {
    n: 3,
    title: "Start an analysis",
    body: "Choose a circuit and pick one of 15 supported analysis methods to set up a session.",
    page: "new-analysis" as const,
  },
  {
    n: 4,
    title: "Learn the theory",
    body: "Browse the Learning Center for definitions, formulas, and when to use each method.",
    page: "learning" as const,
  },
];

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  accent,
}: {
  icon: typeof Cpu;
  label: string;
  value: string | number;
  hint?: string;
  accent?: boolean;
}) {
  return (
    <div className="relative overflow-hidden rounded-lg border border-[#263449] bg-[#111827] p-4">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
            {label}
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-100 cx-mono">{value}</div>
          {hint && <div className="mt-1 text-[11px] text-slate-500">{hint}</div>}
        </div>
        <div
          className={`flex h-8 w-8 items-center justify-center rounded-md border ${
            accent
              ? "border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#38BDF8]"
              : "border-[#263449] bg-[#0B1120] text-slate-400"
          }`}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { setPage } = useNav();
  const { library, refreshLibrary } = useEditor();
  const [sessions, setSessions] = useState<AnalysisSession[]>([]);

  useEffect(() => {
    refreshLibrary();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSessions(loadSessions());
  }, [refreshLibrary]);

  const totalCircuits = library.length;
  const savedAnalyses = sessions.length;
  const availableMethods = ANALYSIS_METHODS.length;
  const recentActivity = sessions.length + library.length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Hero */}
      <div className="relative overflow-hidden rounded-xl border border-[#263449] bg-[#0F172A] cx-grid-bg-fine">
        <div className="relative grid gap-6 p-6 lg:grid-cols-[1.4fr_1fr] lg:p-8">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#38BDF8]">
              <Zap className="h-3 w-3" /> Engineering Workstation
            </div>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-100 sm:text-4xl">
              Welcome to <span className="text-[#38BDF8] cx-text-glow">CIRCUITX</span>
            </h1>
            <p className="mt-2 max-w-xl text-sm text-slate-400">
              Your workspace for electrical circuit analysis and theorem-based problem solving.
            </p>

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                onClick={() => setPage("new-analysis")}
                className="inline-flex items-center gap-2 rounded-md bg-[#38BDF8] px-3.5 py-2 text-xs font-semibold text-[#0B1120] transition hover:bg-[#06B6D4]"
              >
                <PlusCircle className="h-3.5 w-3.5" /> New Circuit Analysis
              </button>
              <button
                onClick={() => setPage("upload")}
                className="inline-flex items-center gap-2 rounded-md border border-[#263449] bg-[#111827] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-[#38BDF8]/40 hover:text-[#38BDF8]"
              >
                <ImageUp className="h-3.5 w-3.5" /> Upload Circuit Image
              </button>
              <button
                onClick={() => setPage("editor")}
                className="inline-flex items-center gap-2 rounded-md border border-[#263449] bg-[#111827] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-[#38BDF8]/40 hover:text-[#38BDF8]"
              >
                <CircuitBoard className="h-3.5 w-3.5" /> Open Circuit Editor
              </button>
              <button
                onClick={() => setPage("methods")}
                className="inline-flex items-center gap-2 rounded-md border border-[#263449] bg-[#111827] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-[#38BDF8]/40 hover:text-[#38BDF8]"
              >
                <FunctionSquare className="h-3.5 w-3.5" /> Explore Analysis Methods
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-[#263449] bg-[#0B1120]/70 p-4">
            <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              Project Owner
            </div>
            <div className="mt-2 text-base font-semibold text-slate-100">Shahram Anwar</div>
            <div className="mt-0.5 text-xs text-slate-400">Computer Systems Engineering</div>
            <div className="mt-3 space-y-1.5 text-[11px] text-slate-400">
              <div className="flex justify-between border-b border-[#263449] pb-1.5">
                <span className="text-slate-500">Department</span>
                <span className="text-slate-300">Sukkur IBA University</span>
              </div>
              <div className="flex justify-between border-b border-[#263449] pb-1.5">
                <span className="text-slate-500">Semester</span>
                <span className="text-slate-300">3rd Semester</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Course</span>
                <span className="text-slate-300">Electrical Circuit Analysis</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={CircuitBoard} label="Total Circuits" value={totalCircuits} hint="In your local library" accent />
        <StatCard icon={Save} label="Saved Analyses" value={savedAnalyses} hint="Analysis sessions" />
        <StatCard icon={FunctionSquare} label="Available Methods" value={availableMethods} hint="15 supported methods" />
        <StatCard icon={Activity} label="Recent Activity" value={recentActivity} hint="Total objects this session" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {/* Recent Analyses */}
        <div className="lg:col-span-2">
          <SectionHeader
            icon={Clock}
            title="Recent Analyses"
            description="Previously saved analysis sessions from this browser."
            eyebrow="Workspace"
            actions={
              <button
                onClick={() => setPage("new-analysis")}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#38BDF8] hover:underline"
              >
                New <ArrowRight className="h-3 w-3" />
              </button>
            }
          />
          <div className="mt-4 overflow-hidden rounded-lg border border-[#263449]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0F172A] text-[10px] uppercase tracking-[0.15em] text-slate-500">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Circuit</th>
                  <th className="px-3 py-2.5 font-semibold">Method</th>
                  <th className="hidden px-3 py-2.5 font-semibold sm:table-cell">Date</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#263449]">
                {sessions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-10 text-center text-slate-500">
                      <CircleDashed className="mx-auto mb-2 h-6 w-6 text-slate-600" />
                      No saved analysis sessions yet. Start one from the New Analysis page.
                    </td>
                  </tr>
                ) : (
                  sessions.slice(0, 6).map((s) => {
                    const m = ANALYSIS_METHODS.find((x) => x.id === s.methodId);
                    return (
                      <tr key={s.id} className="bg-[#0B1120] hover:bg-[#111827]">
                        <td className="px-3 py-2.5 font-medium text-slate-200">{s.circuitName}</td>
                        <td className="px-3 py-2.5 text-slate-400">{m?.name ?? s.methodId}</td>
                        <td className="hidden px-3 py-2.5 text-slate-500 sm:table-cell">
                          {new Date(s.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#263449] bg-[#111827] px-2 py-0.5 text-[10px] text-slate-400">
                            <CheckCircle2 className="h-3 w-3 text-[#06B6D4]" /> {s.status}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            onClick={() => setPage("new-analysis", { session: s.id })}
                            className="text-[#38BDF8] hover:underline"
                          >
                            Open
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Analysis Methods overview */}
        <div>
          <SectionHeader
            icon={FunctionSquare}
            title="Analysis Methods"
            description="Grouped by category."
            actions={
              <button
                onClick={() => setPage("methods")}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#38BDF8] hover:underline"
              >
                All <ArrowRight className="h-3 w-3" />
              </button>
            }
          />
          <div className="mt-4 space-y-3">
            {METHOD_CATEGORIES.map((cat) => {
              const methods = ANALYSIS_METHODS.filter((m) => m.category === cat.id);
              return (
                <div key={cat.id} className="rounded-lg border border-[#263449] bg-[#111827] p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#06B6D4]">
                    {cat.label}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {methods.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => setPage("methods", { method: m.id })}
                        className="rounded border border-[#263449] bg-[#0B1120] px-2 py-1 text-[10px] text-slate-300 hover:border-[#38BDF8]/40 hover:text-[#38BDF8]"
                      >
                        {m.name}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Getting Started */}
      <div className="mt-6">
        <SectionHeader
          icon={GraduationCap}
          title="Getting Started"
          description="A short guide for new users."
          eyebrow="Onboarding"
        />
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {gettingStarted.map((g) => (
            <button
              key={g.n}
              onClick={() => setPage(g.page)}
              className="group rounded-lg border border-[#263449] bg-[#111827] p-4 text-left transition hover:border-[#38BDF8]/40 hover:bg-[#0F172A]"
            >
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#38BDF8]/10 text-[11px] font-bold text-[#38BDF8]">
                  {g.n}
                </span>
                <BookOpen className="h-3.5 w-3.5 text-slate-500 group-hover:text-[#38BDF8]" />
              </div>
              <div className="mt-2 text-sm font-semibold text-slate-200">{g.title}</div>
              <div className="mt-1 text-[11px] leading-relaxed text-slate-400">{g.body}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
