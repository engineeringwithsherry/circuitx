"use client";

import {
  Info,
  Zap,
  Cpu,
  GraduationCap,
  Building2,
  BookOpen,
  Layers,
  Target,
  Code2,
  Server,
  Database,
  ScanLine,
  CircuitBoard,
  FunctionSquare,
} from "lucide-react";
import { useNav } from "@/lib/nav-store";
import { SectionHeader } from "@/components/shared/section-header";

const STACK = [
  { icon: Code2, label: "Frontend", value: "Next.js 16 · React · TypeScript · Tailwind CSS" },
  { icon: Layers, label: "UI", value: "shadcn/ui · Lucide icons · custom SVG symbols · KaTeX" },
  { icon: CircuitBoard, label: "Editor", value: "Custom SVG canvas · structured component data" },
  { icon: Server, label: "Backend prep", value: "Python FastAPI integration structure (Part 2)" },
  { icon: Database, label: "Storage", value: "Local persistence now · Supabase-ready models" },
  { icon: ScanLine, label: "Recognition", value: "Upload API prepared · engine in Part 2" },
];

const ROADMAP = [
  {
    part: "Part 1",
    title: "Foundation",
    status: "current",
    items: [
      "Professional UI and navigation",
      "Interactive circuit editor",
      "Image upload workspace",
      "15 analysis method references",
      "Saved circuits with local persistence",
      "Learning center and About page",
    ],
  },
  {
    part: "Part 2",
    title: "Solver Engine",
    status: "next",
    items: [
      "Node and branch identification",
      "Mathematical solver for all 15 methods",
      "Step-by-step solution rendering",
      "Image-to-circuit recognition",
      "Supabase authentication and sync",
      "Method comparison engine",
    ],
  },
  {
    part: "Part 3",
    title: "Intelligence & Polish",
    status: "planned",
    items: [
      "Circuit validation and error hints",
      "Method recommendation assistant",
      "Export to PDF / LaTeX",
      "Collaboration and sharing",
      "Mobile gestures for the editor",
      "Performance hardening",
    ],
  },
];

export function AboutPage() {
  const { setPage } = useNav();

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      <SectionHeader
        icon={Info}
        title="About Project"
        description="An academic engineering platform for electrical circuit analysis."
        eyebrow="System"
      />

      {/* Hero */}
      <div className="mt-5 relative overflow-hidden rounded-xl border border-[#263449] bg-[#0F172A] cx-grid-bg-fine">
        <div className="relative p-6 lg:p-8">
          <div className="flex items-center gap-3">
            <div className="relative flex h-11 w-11 items-center justify-center rounded-md border border-[#38BDF8]/40 bg-[#0B1120]">
              <Zap className="h-5 w-5 text-[#38BDF8]" />
              <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-[#06B6D4] cx-pulse-soft" />
            </div>
            <div>
              <div className="text-2xl font-bold tracking-[0.18em] text-slate-100">CIRCUITX</div>
              <div className="text-xs text-[#06B6D4]">Advanced Electrical Circuit Analysis Platform</div>
            </div>
          </div>

          <p className="mt-5 max-w-3xl text-sm leading-relaxed text-slate-300">
            CIRCUITX is an educational engineering platform designed to help students analyze electrical
            circuits through different circuit laws, mathematical techniques, and established electrical
            engineering theorems. It aims to make complex circuit-solving procedures easier to understand
            through structured calculations and visual explanations.
          </p>

          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <InfoCard icon={GraduationCap} label="Developer" value="Shahram Anwar" />
            <InfoCard icon={Building2} label="Department" value="Computer Systems Engineering" />
            <InfoCard icon={BookOpen} label="University" value="Sukkur IBA University" />
            <InfoCard icon={Cpu} label="Semester" value="3rd Semester" />
          </div>

          <div className="mt-4 rounded-lg border border-[#263449] bg-[#0B1120] p-3 text-xs text-slate-400">
            <span className="text-slate-500">Course:</span>{" "}
            <span className="text-slate-200">Electrical Circuit Analysis</span>
          </div>
        </div>
      </div>

      {/* Tech stack */}
      <div className="mt-6">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Layers className="h-4 w-4 text-[#38BDF8]" /> Technology stack
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {STACK.map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.label} className="rounded-lg border border-[#263449] bg-[#0F172A] p-3">
                <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-[#06B6D4]">
                  <Icon className="h-3 w-3" /> {s.label}
                </div>
                <div className="mt-1.5 text-xs text-slate-300">{s.value}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Roadmap */}
      <div className="mt-6">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Target className="h-4 w-4 text-[#38BDF8]" /> Development roadmap
        </div>
        <div className="mt-3 grid gap-3 lg:grid-cols-3">
          {ROADMAP.map((r) => (
            <div
              key={r.part}
              className={`rounded-lg border p-4 ${
                r.status === "current"
                  ? "border-[#38BDF8]/50 bg-[#38BDF8]/5"
                  : "border-[#263449] bg-[#0F172A]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-[0.15em] text-slate-200">
                  {r.part}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.1em] ${
                    r.status === "current"
                      ? "border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#38BDF8]"
                      : r.status === "next"
                        ? "border-[#06B6D4]/40 bg-[#06B6D4]/10 text-[#06B6D4]"
                        : "border-[#263449] bg-[#1E293B] text-slate-500"
                  }`}
                >
                  {r.status === "current" ? "You are here" : r.status}
                </span>
              </div>
              <div className="mt-1 text-sm font-semibold text-slate-100">{r.title}</div>
              <ul className="mt-2.5 space-y-1.5">
                {r.items.map((it, i) => (
                  <li key={i} className="flex items-start gap-1.5 text-[11px] text-slate-400">
                    <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-[#38BDF8]" />
                    {it}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      {/* Quick links */}
      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <QuickLink icon={FunctionSquare} label="Browse 15 analysis methods" onClick={() => setPage("methods")} />
        <QuickLink icon={CircuitBoard} label="Open the circuit editor" onClick={() => setPage("editor")} />
        <QuickLink icon={GraduationCap} label="Visit the learning center" onClick={() => setPage("learning")} />
      </div>
    </div>
  );
}

function InfoCard({ icon: Icon, label, value }: { icon: typeof Cpu; label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[#263449] bg-[#0B1120] p-3">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
        <Icon className="h-3 w-3 text-[#06B6D4]" /> {label}
      </div>
      <div className="mt-1 text-sm font-medium text-slate-200">{value}</div>
    </div>
  );
}

function QuickLink({ icon: Icon, label, onClick }: { icon: typeof Cpu; label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="group flex items-center gap-3 rounded-lg border border-[#263449] bg-[#0F172A] p-4 text-left transition hover:border-[#38BDF8]/40 hover:bg-[#111827]"
    >
      <Icon className="h-5 w-5 text-slate-400 group-hover:text-[#38BDF8]" />
      <span className="text-xs font-medium text-slate-200">{label}</span>
    </button>
  );
}
