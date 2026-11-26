"use client";

import { useEffect, useState } from "react";
import {
  Dumbbell,
  Loader2,
  Check,
  X,
  Lightbulb,
  RefreshCw,
  TrendingUp,
  Target,
  ChevronRight,
} from "lucide-react";
import { SectionHeader } from "@/components/shared/section-header";
import { ComponentSymbol } from "@/components/circuit-editor/component-symbol";
import {
  fetchPracticeTopics,
  generatePracticeQuestion,
  checkPracticeAnswer,
  type PracticeTopic,
  type PracticeQuestionData,
  type PracticeCheckResult,
} from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const PRACTICE_PROGRESS_KEY = "circuitx.practice-progress.v1";

interface ProgressData {
  attempted: number;
  correct: number;
  byTopic: Record<string, { attempted: number; correct: number }>;
  recent: { topic: string; correct: boolean; ts: number }[];
}

function loadProgress(): ProgressData {
  if (typeof window === "undefined") return { attempted: 0, correct: 0, byTopic: {}, recent: [] };
  try {
    const raw = localStorage.getItem(PRACTICE_PROGRESS_KEY);
    if (!raw) return { attempted: 0, correct: 0, byTopic: {}, recent: [] };
    return JSON.parse(raw);
  } catch {
    return { attempted: 0, correct: 0, byTopic: {}, recent: [] };
  }
}

function saveProgress(p: ProgressData) {
  if (typeof window === "undefined") return;
  localStorage.setItem(PRACTICE_PROGRESS_KEY, JSON.stringify(p));
}

export function PracticePage() {
  const [topics, setTopics] = useState<PracticeTopic[]>([]);
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [difficulty, setDifficulty] = useState<string>("beginner");
  const [question, setQuestion] = useState<PracticeQuestionData | null>(null);
  const [loading, setLoading] = useState(false);
  const [userAnswer, setUserAnswer] = useState("");
  const [result, setResult] = useState<PracticeCheckResult | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [progress, setProgress] = useState<ProgressData>({ attempted: 0, correct: 0, byTopic: {}, recent: [] });

  useEffect(() => {
    fetchPracticeTopics().then(setTopics);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProgress(loadProgress());
  }, []);

  async function newQuestion() {
    if (!selectedTopic) return;
    setLoading(true);
    setResult(null);
    setUserAnswer("");
    setShowHint(false);
    const q = await generatePracticeQuestion(selectedTopic, difficulty);
    setQuestion(q);
    setLoading(false);
    if (!q) toast.error("Failed to generate question.");
  }

  async function submit() {
    if (!question || !userAnswer) return;
    const ans = parseFloat(userAnswer);
    if (isNaN(ans)) {
      toast.error("Please enter a valid number.");
      return;
    }
    const r = await checkPracticeAnswer(question, ans);
    if (!r) {
      toast.error("Failed to check answer.");
      return;
    }
    setResult(r);
    // Update progress
    const p = loadProgress();
    p.attempted += 1;
    if (r.correct) p.correct += 1;
    if (!p.byTopic[selectedTopic!]) p.byTopic[selectedTopic!] = { attempted: 0, correct: 0 };
    p.byTopic[selectedTopic!].attempted += 1;
    if (r.correct) p.byTopic[selectedTopic!].correct += 1;
    p.recent.unshift({ topic: selectedTopic!, correct: r.correct, ts: Date.now() });
    p.recent = p.recent.slice(0, 20);
    saveProgress(p);
    setProgress(p);
    if (r.correct) toast.success("Correct!");
    else toast.error("Not quite — check the hint and try again.");
  }

  const accuracy = progress.attempted > 0 ? (progress.correct / progress.attempted) * 100 : 0;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <SectionHeader
        icon={Dumbbell}
        title="Practice Mode"
        description="Math-verified practice questions. Every answer comes from the real solver — never random."
        eyebrow="Learning"
      />

      {/* Progress summary */}
      <div className="mt-5 grid grid-cols-3 gap-3">
        <div className="rounded-lg border border-[#263449] bg-[#0F172A] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
            Attempted
          </div>
          <div className="mt-1 text-xl font-semibold text-slate-100 cx-mono">{progress.attempted}</div>
        </div>
        <div className="rounded-lg border border-[#263449] bg-[#0F172A] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
            Correct
          </div>
          <div className="mt-1 text-xl font-semibold text-emerald-400 cx-mono">{progress.correct}</div>
        </div>
        <div className="rounded-lg border border-[#263449] bg-[#0F172A] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
            Accuracy
          </div>
          <div className="mt-1 text-xl font-semibold text-[#38BDF8] cx-mono">{accuracy.toFixed(0)}%</div>
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_1.6fr]">
        {/* Left — topic + difficulty selection */}
        <div className="rounded-lg border border-[#263449] bg-[#0F172A] p-4">
          <div className="text-xs font-semibold text-slate-200">1 · Choose a topic</div>
          <div className="mt-2 space-y-1">
            {topics.map((t) => (
              <button
                key={t.name}
                onClick={() => {
                  setSelectedTopic(t.name);
                  if (!t.difficulties.includes(difficulty)) {
                    setDifficulty(t.difficulties[0]);
                  }
                }}
                className={cn(
                  "flex w-full items-center justify-between rounded-md border px-2.5 py-1.5 text-left text-xs transition",
                  selectedTopic === t.name
                    ? "border-[#38BDF8]/50 bg-[#38BDF8]/10 text-[#38BDF8]"
                    : "border-[#263449] bg-[#0B1120] text-slate-400 hover:text-slate-200",
                )}
              >
                <span>{t.name}</span>
                {progress.byTopic[t.name] && (
                  <span className="text-[9px] text-slate-500 cx-mono">
                    {progress.byTopic[t.name].correct}/{progress.byTopic[t.name].attempted}
                  </span>
                )}
              </button>
            ))}
          </div>

          {selectedTopic && (
            <>
              <div className="mt-4 text-xs font-semibold text-slate-200">2 · Difficulty</div>
              <div className="mt-2 flex gap-1.5">
                {(topics.find((t) => t.name === selectedTopic)?.difficulties ?? []).map((d) => (
                  <button
                    key={d}
                    onClick={() => setDifficulty(d)}
                    className={cn(
                      "flex-1 rounded-md border px-2 py-1.5 text-[11px] font-medium capitalize transition",
                      difficulty === d
                        ? "border-[#38BDF8]/50 bg-[#38BDF8]/10 text-[#38BDF8]"
                        : "border-[#263449] bg-[#0B1120] text-slate-400",
                    )}
                  >
                    {d}
                  </button>
                ))}
              </div>

              <button
                onClick={newQuestion}
                disabled={loading}
                className="mt-4 w-full rounded-md bg-[#38BDF8] px-3 py-2 text-xs font-semibold text-[#0B1120] hover:bg-[#06B6D4] disabled:opacity-50"
              >
                {loading ? (
                  <><Loader2 className="mr-1.5 inline h-3.5 w-3.5 animate-spin" /> Generating…</>
                ) : question ? (
                  <><RefreshCw className="mr-1.5 inline h-3.5 w-3.5" /> New Question</>
                ) : (
                  <>Generate Question</>
                )}
              </button>
            </>
          )}
        </div>

        {/* Right — question */}
        <div className="rounded-lg border border-[#263449] bg-[#0F172A] p-4">
          {!question && !loading && (
            <div className="flex h-64 flex-col items-center justify-center text-center">
              <Target className="h-10 w-10 text-slate-600" />
              <div className="mt-2 text-sm text-slate-400">Select a topic and generate a question.</div>
            </div>
          )}

          {loading && (
            <div className="flex h-64 items-center justify-center">
              <Loader2 className="h-7 w-7 animate-spin text-[#38BDF8]" />
            </div>
          )}

          {question && !loading && (
            <div>
              <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.15em] text-slate-500">
                <span className="rounded border border-[#263449] bg-[#1E293B] px-1.5 py-0.5">{question.topic}</span>
                <span className="rounded border border-[#263449] bg-[#1E293B] px-1.5 py-0.5 capitalize">{question.difficulty}</span>
              </div>
              <div className="mt-2 text-sm leading-relaxed text-slate-200">{question.prompt}</div>

              {/* Circuit diagram */}
              <div className="mt-3 rounded-md border border-[#263449] bg-[#0B1120] p-3">
                <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                  Circuit
                </div>
                <svg
                  viewBox="-60 -40 720 280"
                  className="mt-2 h-40 w-full"
                >
                  {question.circuit.connections.map((cn) => {
                    const fc = question.circuit.components.find((c) => c.id === cn.from.componentId);
                    const tc = question.circuit.components.find((c) => c.id === cn.to.componentId);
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
                        strokeOpacity={0.6}
                      />
                    );
                  })}
                  {question.circuit.components.map((c) => (
                    <g key={c.id} transform={`translate(${c.x},${c.y})`}>
                      <ComponentSymbol kind={c.kind} orientation={c.orientation} component={c as never} showValue />
                    </g>
                  ))}
                </svg>
              </div>

              {/* Answer input */}
              <div className="mt-3">
                <label className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                  Your answer ({question.answer_label}, in {question.answer_unit})
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="number"
                    step="any"
                    value={userAnswer}
                    onChange={(e) => setUserAnswer(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && submit()}
                    placeholder="Enter a number…"
                    className="cx-input flex-1"
                    disabled={result?.correct}
                  />
                  <button
                    onClick={submit}
                    disabled={!userAnswer || result?.correct === true}
                    className="rounded-md bg-[#38BDF8] px-3 py-1.5 text-xs font-semibold text-[#0B1120] hover:bg-[#06B6D4] disabled:opacity-50"
                  >
                    Check
                  </button>
                </div>
              </div>

              {/* Hint */}
              <div className="mt-2">
                <button
                  onClick={() => setShowHint(!showHint)}
                  className="inline-flex items-center gap-1 text-[11px] text-[#06B6D4] hover:underline"
                >
                  <Lightbulb className="h-3 w-3" /> {showHint ? "Hide hint" : "Show hint"}
                </button>
                {showHint && (
                  <div className="mt-1 rounded border border-[#06B6D4]/30 bg-[#06B6D4]/5 p-2 text-[11px] text-slate-400">
                    {question.hint}
                  </div>
                )}
              </div>

              {/* Result */}
              {result && (
                <div
                  className={cn(
                    "mt-3 rounded-lg border p-3",
                    result.correct
                      ? "border-emerald-500/30 bg-emerald-500/5"
                      : "border-red-500/30 bg-red-500/5",
                  )}
                >
                  <div className={cn("flex items-center gap-2 text-sm font-semibold", result.correct ? "text-emerald-400" : "text-red-400")}>
                    {result.correct ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
                    {result.correct ? "Correct!" : "Incorrect"}
                  </div>
                  {!result.correct && (
                    <div className="mt-1 text-xs text-slate-400">
                      Correct answer: <span className="cx-mono text-slate-200">
                        {result.correct_answer.toFixed(4)} {result.unit}
                      </span>
                      <span className="ml-2 text-slate-500">
                        (your answer: {result.user_answer}, relative error: {(result.relative_error * 100).toFixed(1)}%)
                      </span>
                    </div>
                  )}
                  {result.correct && (
                    <div className="mt-1 text-xs text-slate-400">
                      Answer: <span className="cx-mono text-slate-200">{result.correct_answer.toFixed(4)} {result.unit}</span>
                    </div>
                  )}
                </div>
              )}

              {result && (
                <button
                  onClick={newQuestion}
                  className="mt-3 inline-flex items-center gap-1.5 text-[11px] text-[#38BDF8] hover:underline"
                >
                  <RefreshCw className="h-3 w-3" /> Next question <ChevronRight className="h-3 w-3" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Recent history */}
      {progress.recent.length > 0 && (
        <div className="mt-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <TrendingUp className="h-4 w-4 text-[#38BDF8]" /> Recent attempts
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {progress.recent.slice(0, 15).map((r, i) => (
              <div
                key={i}
                title={`${r.topic} — ${r.correct ? "correct" : "incorrect"}`}
                className={cn(
                  "h-6 w-6 rounded border",
                  r.correct
                    ? "border-emerald-500/40 bg-emerald-500/10"
                    : "border-red-500/40 bg-red-500/10",
                )}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
