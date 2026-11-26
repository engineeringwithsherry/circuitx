"use client";

import { useState } from "react";
import {
  PlusCircle,
  ImageUp,
  CircuitBoard,
  ListChecks,
  ArrowRight,
  ArrowLeft,
  Check,
  Search,
  Sparkles,
  FileText,
  GraduationCap,
  Zap,
  Info,
  Play,
  Sigma,
  Hash,
} from "lucide-react";
import { useNav } from "@/lib/nav-store";
import { useEditor } from "@/lib/editor-store";
import {
  ANALYSIS_METHODS,
  METHOD_CATEGORIES,
} from "@/lib/circuit/defaults";
import type {
  AnalysisMethodId,
  SolutionStyle,
  AnalysisSession,
} from "@/types/circuit";
import type { Solution } from "@/types/solution";
import type { SymbolicResult } from "@/lib/api-client";
import { SectionHeader } from "@/components/shared/section-header";
import { Math as MathExpr } from "@/components/shared/math";
import { upsertSession, saveResult } from "@/lib/storage/persistence";
import { solveCircuit, solveCircuitSymbolic } from "@/lib/api-client";
import { SolutionViewer } from "@/components/analysis/solution-viewer";
import { AdvisorPanel } from "@/components/analysis/advisor-panel";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

type Step = 1 | 2 | 3 | 4 | 5;
type InputMethod = "upload" | "draw" | "manual";
type SolveMode = "numerical" | "symbolic" | "both";

export function NewAnalysisPage() {
  const { setPage } = useNav();
  const { library } = useEditor();
  const [step, setStep] = useState<Step>(1);
  const [inputMethod, setInputMethod] = useState<InputMethod | null>(null);
  const [selectedCircuitId, setSelectedCircuitId] = useState<string | null>(
    library[0]?.id ?? null,
  );
  const [methodId, setMethodId] = useState<AnalysisMethodId | null>(null);
  const [style, setStyle] = useState<SolutionStyle>("detailed");
  const [query, setQuery] = useState("");
  const [solution, setSolution] = useState<Solution | null>(null);
  const [symbolic, setSymbolic] = useState<SymbolicResult | null>(null);
  const [solveMode, setSolveMode] = useState<SolveMode>("numerical");
  const [solving, setSolving] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);

  const chosenCircuit = library.find((c) => c.id === selectedCircuitId) ?? null;
  const filteredMethods = ANALYSIS_METHODS.filter(
    (m) =>
      m.name.toLowerCase().includes(query.toLowerCase()) ||
      m.shortDescription.toLowerCase().includes(query.toLowerCase()),
  );

  function next() {
    setStep((s) => (s < 5 ? ((s + 1) as Step) : s));
  }
  function back() {
    if (step === 5) {
      setStep(4);
      setSolution(null);
      return;
    }
    setStep((s) => (s > 1 ? ((s - 1) as Step) : s));
  }

  async function finish() {
    if (!chosenCircuit || !methodId) return;
    const sid =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `s_${Date.now()}`;
    const session: AnalysisSession = {
      id: sid,
      circuitId: chosenCircuit.id,
      circuitName: chosenCircuit.name,
      methodId,
      solutionStyle: style,
      status: "in_progress",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    upsertSession(session);
    setSessionId(sid);
    setSolving(true);
    setStep(5);
    setSolution(null);
    setSymbolic(null);
    // Run numerical and (if requested) symbolic in parallel
    const tasks: Promise<unknown>[] = [
      solveCircuit({ circuit: chosenCircuit, methodId, solutionStyle: style }),
    ];
    if (solveMode === "symbolic" || solveMode === "both") {
      tasks.push(solveCircuitSymbolic(chosenCircuit));
    }
    const [res, sym] = await Promise.all(tasks);
    setSolution(res as Solution);
    if (sym) setSymbolic(sym as SymbolicResult);
    setSolving(false);
    if ((res as Solution).status === "success") {
      saveResult(sid, res);
      toast.success("Circuit solved successfully.");
    } else if ((res as Solution).status === "error") {
      toast.error(`Solver error: ${(res as Solution).errors[0] ?? "unknown"}`);
    }
  }

  function saveSolution() {
    if (!sessionId || !solution) return;
    saveResult(sessionId, solution);
    toast.success("Solution saved to this session.");
  }

  const steps = [
    { n: 1, label: "Input" },
    { n: 2, label: "Confirm" },
    { n: 3, label: "Method" },
    { n: 4, label: "Preferences" },
    { n: 5, label: "Solution" },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <SectionHeader
        icon={PlusCircle}
        title="New Analysis"
        description="Set up a circuit analysis session in four steps."
        eyebrow="Workflow"
      />

      {/* Stepper */}
      <div className="mt-5 flex items-center gap-2 overflow-x-auto pb-1">
        {steps.map((s, i) => (
          <div key={s.n} className="flex items-center gap-2">
            <button
              onClick={() => setStep(s.n as Step)}
              className={cn(
                "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition",
                step === s.n
                  ? "border-[#38BDF8]/50 bg-[#38BDF8]/10 text-[#38BDF8]"
                  : step > s.n
                    ? "border-[#06B6D4]/40 bg-[#06B6D4]/5 text-[#06B6D4]"
                    : "border-[#263449] bg-[#0B1120] text-slate-500",
              )}
            >
              <span
                className={cn(
                  "flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold",
                  step === s.n
                    ? "bg-[#38BDF8] text-[#0B1120]"
                    : step > s.n
                      ? "bg-[#06B6D4] text-[#0B1120]"
                      : "bg-[#1E293B] text-slate-400",
                )}
              >
                {step > s.n ? <Check className="h-2.5 w-2.5" /> : s.n}
              </span>
              {s.label}
            </button>
            {i < steps.length - 1 && <div className="h-px w-6 bg-[#263449]" />}
          </div>
        ))}
      </div>

      <div className="mt-5 rounded-xl border border-[#263449] bg-[#0F172A] p-5">
        {/* STEP 1 — input method */}
        {step === 1 && (
          <div>
            <div className="text-sm font-semibold text-slate-200">Step 1 · Choose input method</div>
            <p className="mt-1 text-xs text-slate-400">How do you want to provide the circuit?</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <InputCard
                icon={ImageUp}
                title="Upload circuit image"
                body="Use Image-to-Circuit recognition (Part 2) on a JPG/PNG/WEBP."
                active={inputMethod === "upload"}
                onClick={() => {
                  setInputMethod("upload");
                  setPage("upload");
                }}
              />
              <InputCard
                icon={CircuitBoard}
                title="Draw a circuit"
                body="Open the interactive circuit editor and build it on the grid."
                active={inputMethod === "draw"}
                onClick={() => {
                  setInputMethod("draw");
                  setPage("editor");
                }}
              />
              <InputCard
                icon={ListChecks}
                title="Enter circuit details"
                body="Pick a previously saved circuit from your library."
                active={inputMethod === "manual"}
                onClick={() => setInputMethod("manual")}
              />
            </div>

            {inputMethod === "manual" && (
              <div className="mt-5">
                <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                  Select a saved circuit
                </div>
                {library.length === 0 ? (
                  <div className="rounded-md border border-dashed border-[#263449] bg-[#0B1120] p-4 text-center text-xs text-slate-500">
                    No saved circuits yet. Draw one in the editor and save it first.
                  </div>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {library.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => setSelectedCircuitId(c.id)}
                        className={cn(
                          "flex items-center justify-between rounded-md border px-3 py-2 text-left text-xs transition",
                          selectedCircuitId === c.id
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
                        {selectedCircuitId === c.id && <Check className="h-3.5 w-3.5 text-[#38BDF8]" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <StepNav
              onBack={back}
              onNext={next}
              nextDisabled={!inputMethod || (inputMethod === "manual" && !selectedCircuitId)}
            />
          </div>
        )}

        {/* STEP 2 — confirmation */}
        {step === 2 && (
          <div>
            <div className="text-sm font-semibold text-slate-200">Step 2 · Circuit confirmation</div>
            <p className="mt-1 text-xs text-slate-400">Review the circuit and its components.</p>
            {chosenCircuit ? (
              <div className="mt-4 grid gap-4 lg:grid-cols-[1.2fr_1fr]">
                <div className="rounded-lg border border-[#263449] bg-[#0B1120] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-200">{chosenCircuit.name}</span>
                    <button
                      onClick={() => setPage("editor", { circuit: chosenCircuit.id })}
                      className="text-[11px] text-[#38BDF8] hover:underline"
                    >
                      Edit in editor →
                    </button>
                  </div>
                  <div className="overflow-hidden rounded border border-[#263449]">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-[#0F172A] text-[9px] uppercase tracking-[0.15em] text-slate-500">
                        <tr>
                          <th className="px-2 py-1.5 font-semibold">Label</th>
                          <th className="px-2 py-1.5 font-semibold">Type</th>
                          <th className="px-2 py-1.5 font-semibold">Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#263449]">
                        {chosenCircuit.components.length === 0 ? (
                          <tr><td colSpan={3} className="px-2 py-4 text-center text-slate-500">No components.</td></tr>
                        ) : (
                          chosenCircuit.components.map((c) => (
                            <tr key={c.id} className="bg-[#0B1120]">
                              <td className="px-2 py-1.5 cx-mono text-[#38BDF8]">{c.label}</td>
                              <td className="px-2 py-1.5 text-slate-300">{c.kind}</td>
                              <td className="px-2 py-1.5 cx-mono text-slate-400">
                                {c.resistance != null && `${c.resistance} Ω`}
                                {c.voltage != null && `${c.voltage} V`}
                                {c.current != null && `${c.current} A`}
                                {c.resistance == null && c.voltage == null && c.current == null && "—"}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className="rounded-lg border border-[#263449] bg-[#0B1120] p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">Summary</div>
                  <div className="mt-2 space-y-1.5 text-xs">
                    <div className="flex justify-between border-b border-[#263449] pb-1.5">
                      <span className="text-slate-500">Components</span>
                      <span className="cx-mono text-slate-200">{chosenCircuit.components.length}</span>
                    </div>
                    <div className="flex justify-between border-b border-[#263449] pb-1.5">
                      <span className="text-slate-500">Connections</span>
                      <span className="cx-mono text-slate-200">{chosenCircuit.connections.length}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Last modified</span>
                      <span className="text-slate-300">{new Date(chosenCircuit.updatedAt).toLocaleString()}</span>
                    </div>
                  </div>
                  <div className="mt-3 rounded-md border border-[#06B6D4]/30 bg-[#06B6D4]/5 p-2 text-[11px] text-slate-400">
                    <Info className="mr-1 inline h-3 w-3 text-[#06B6D4]" />
                    Node and branch identification is part of the Part 2 solver. Values shown here are the current editor state.
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded-md border border-dashed border-[#263449] bg-[#0B1120] p-6 text-center text-xs text-slate-500">
                No circuit selected. Go back and choose an input method.
              </div>
            )}
            <StepNav onBack={back} onNext={next} nextDisabled={!chosenCircuit} />
          </div>
        )}

        {/* STEP 3 — method */}
        {step === 3 && (
          <div>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold text-slate-200">Step 3 · Select analysis method</div>
                <p className="mt-1 text-xs text-slate-400">How would you like to solve this circuit?</p>
              </div>
              {chosenCircuit && (
                <AdvisorPanel
                  circuit={chosenCircuit}
                  onPick={(mid) => {
                    setMethodId(mid);
                    toast.success(`Selected ${ANALYSIS_METHODS.find((m) => m.id === mid)?.name} (advisor pick).`);
                  }}
                />
              )}
            </div>
            <div className="mt-3 flex items-center gap-2 rounded-md border border-[#263449] bg-[#0B1120] px-2.5 py-1.5">
              <Search className="h-3.5 w-3.5 text-slate-500" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search methods…"
                className="flex-1 bg-transparent text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none"
              />
            </div>
            <div className="mt-4 space-y-5">
              {METHOD_CATEGORIES.map((cat) => {
                const methods = filteredMethods.filter((m) => m.category === cat.id);
                if (methods.length === 0) return null;
                return (
                  <div key={cat.id}>
                    <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#06B6D4]">
                      {cat.label}
                    </div>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {methods.map((m) => (
                        <button
                          key={m.id}
                          onClick={() => setMethodId(m.id)}
                          className={cn(
                            "rounded-lg border p-3 text-left transition",
                            methodId === m.id
                              ? "border-[#38BDF8]/60 bg-[#38BDF8]/10"
                              : "border-[#263449] bg-[#0B1120] hover:border-[#38BDF8]/30",
                          )}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-200">{m.name}</span>
                            {methodId === m.id && <Check className="h-3.5 w-3.5 text-[#38BDF8]" />}
                          </div>
                          <div className="mt-1 text-[10px] text-slate-500">{m.shortDescription}</div>
                          <div className="mt-2 rounded bg-[#0F172A] px-2 py-1 text-[10px] text-slate-300">
                            <MathExpr>{m.formula}</MathExpr>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 flex items-center justify-between">
              <button
                onClick={() => setPage("compare")}
                className="text-[11px] text-[#06B6D4] hover:underline"
              >
                Compare multiple methods →
              </button>
            </div>
            <StepNav onBack={back} onNext={next} nextDisabled={!methodId} />
          </div>
        )}

        {/* STEP 4 — preferences */}
        {step === 4 && (
          <div>
            <div className="text-sm font-semibold text-slate-200">Step 4 · Solution preferences</div>
            <p className="mt-1 text-xs text-slate-400">How would you like the solution presented?</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <PrefCard
                icon={FileText}
                title="Detailed step-by-step"
                body="Full reasoning, every algebraic step, and intermediate values."
                active={style === "detailed"}
                onClick={() => setStyle("detailed")}
              />
              <PrefCard
                icon={GraduationCap}
                title="Exam-style"
                body="Concise exam answer with the essential steps only."
                active={style === "exam"}
                onClick={() => setStyle("exam")}
              />
              <PrefCard
                icon={Zap}
                title="Quick solution"
                body="Just the final values and the governing equations."
                active={style === "quick"}
                onClick={() => setStyle("quick")}
              />
            </div>

            {/* Part 3 — solve mode selector */}
            <div className="mt-4 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
              Solve mode
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <button
                onClick={() => setSolveMode("numerical")}
                className={cn(
                  "rounded-md border px-3 py-2 text-left text-xs transition",
                  solveMode === "numerical"
                    ? "border-[#38BDF8]/50 bg-[#38BDF8]/10 text-[#38BDF8]"
                    : "border-[#263449] bg-[#0B1120] text-slate-400 hover:text-slate-200",
                )}
              >
                <Hash className="mr-1.5 inline h-3.5 w-3.5" />
                <div className="font-semibold">Numerical</div>
                <div className="mt-0.5 text-[10px] text-slate-500">Floating-point (e.g. 1.6667)</div>
              </button>
              <button
                onClick={() => setSolveMode("symbolic")}
                className={cn(
                  "rounded-md border px-3 py-2 text-left text-xs transition",
                  solveMode === "symbolic"
                    ? "border-[#38BDF8]/50 bg-[#38BDF8]/10 text-[#38BDF8]"
                    : "border-[#263449] bg-[#0B1120] text-slate-400 hover:text-slate-200",
                )}
              >
                <Sigma className="mr-1.5 inline h-3.5 w-3.5" />
                <div className="font-semibold">Symbolic</div>
                <div className="mt-0.5 text-[10px] text-slate-500">Exact fractions (e.g. 5/3)</div>
              </button>
              <button
                onClick={() => setSolveMode("both")}
                className={cn(
                  "rounded-md border px-3 py-2 text-left text-xs transition",
                  solveMode === "both"
                    ? "border-[#38BDF8]/50 bg-[#38BDF8]/10 text-[#38BDF8]"
                    : "border-[#263449] bg-[#0B1120] text-slate-400 hover:text-slate-200",
                )}
              >
                <Sparkles className="mr-1.5 inline h-3.5 w-3.5" />
                <div className="font-semibold">Both</div>
                <div className="mt-0.5 text-[10px] text-slate-500">Exact + decimal side-by-side</div>
              </button>
            </div>
            <div className="mt-5 rounded-lg border border-[#263449] bg-[#0B1120] p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <Sparkles className="h-3.5 w-3.5 text-[#38BDF8]" /> Session summary
              </div>
              <div className="mt-2 grid gap-1.5 text-[11px] sm:grid-cols-2">
                <div className="flex justify-between border-b border-[#263449] pb-1.5">
                  <span className="text-slate-500">Circuit</span>
                  <span className="text-slate-200">{chosenCircuit?.name ?? "—"}</span>
                </div>
                <div className="flex justify-between border-b border-[#263449] pb-1.5">
                  <span className="text-slate-500">Method</span>
                  <span className="text-slate-200">{ANALYSIS_METHODS.find((m) => m.id === methodId)?.name ?? "—"}</span>
                </div>
                <div className="flex justify-between border-b border-[#263449] pb-1.5">
                  <span className="text-slate-500">Style</span>
                  <span className="text-slate-200">{style}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Status</span>
                  <span className="text-[#06B6D4]">Ready to solve via Python backend</span>
                </div>
              </div>
            </div>
            <StepNav onBack={back} onNext={finish} nextLabel="Solve Circuit" />
          </div>
        )}

        {/* STEP 5 — Solution */}
        {step === 5 && chosenCircuit && methodId && (
          <div className="-m-5">
            <SolutionViewer
              circuit={chosenCircuit}
              methodId={methodId}
              solution={solution}
              symbolic={symbolic}
              solveMode={solveMode}
              loading={solving}
              onBack={back}
              onSave={solution?.status === "success" ? saveSolution : undefined}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function InputCard({
  icon: Icon,
  title,
  body,
  active,
  onClick,
}: {
  icon: typeof ImageUp;
  title: string;
  body: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "rounded-lg border p-4 text-left transition",
        active ? "border-[#38BDF8]/60 bg-[#38BDF8]/10" : "border-[#263449] bg-[#0B1120] hover:border-[#38BDF8]/30",
      )}
    >
      <Icon className={cn("h-5 w-5", active ? "text-[#38BDF8]" : "text-slate-400")} />
      <div className="mt-2 text-sm font-semibold text-slate-200">{title}</div>
      <div className="mt-1 text-[11px] leading-relaxed text-slate-400">{body}</div>
    </button>
  );
}

function PrefCard({
  icon: Icon,
  title,
  body,
  active,
  onClick,
}: {
  icon: typeof FileText;
  title: string;
  body: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "rounded-lg border p-4 text-left transition",
        active ? "border-[#38BDF8]/60 bg-[#38BDF8]/10" : "border-[#263449] bg-[#0B1120] hover:border-[#38BDF8]/30",
      )}
    >
      <Icon className={cn("h-5 w-5", active ? "text-[#38BDF8]" : "text-slate-400")} />
      <div className="mt-2 text-sm font-semibold text-slate-200">{title}</div>
      <div className="mt-1 text-[11px] leading-relaxed text-slate-400">{body}</div>
    </button>
  );
}

function StepNav({
  onBack,
  onNext,
  nextDisabled,
  nextLabel = "Continue",
}: {
  onBack: () => void;
  onNext: () => void;
  nextDisabled?: boolean;
  nextLabel?: string;
}) {
  return (
    <div className="mt-6 flex items-center justify-between border-t border-[#263449] pt-4">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 rounded-md border border-[#263449] bg-[#0B1120] px-3 py-2 text-xs font-medium text-slate-300 hover:border-[#38BDF8]/30 hover:text-[#38BDF8]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back
      </button>
      <button
        onClick={onNext}
        disabled={nextDisabled}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition",
          nextDisabled
            ? "cursor-not-allowed bg-[#1E293B] text-slate-600"
            : "bg-[#38BDF8] text-[#0B1120] hover:bg-[#06B6D4]",
        )}
      >
        {nextLabel} <ArrowRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
