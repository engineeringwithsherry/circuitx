"use client";

import { useCallback, useRef, useState } from "react";
import {
  ImageUp,
  UploadCloud,
  FileImage,
  X,
  RefreshCw,
  Sparkles,
  ScanLine,
  AlertCircle,
  CheckCircle2,
  Cpu,
  CircuitBoard,
  AlertTriangle,
  Check,
  ArrowRight,
} from "lucide-react";
import { useNav } from "@/lib/nav-store";
import { useEditor } from "@/lib/editor-store";
import { SectionHeader } from "@/components/shared/section-header";
import { ComponentSymbol } from "@/components/circuit-editor/component-symbol";
import { recognizeImage, type RecognitionResponse } from "@/lib/api-client";
import { upsertCircuit } from "@/lib/storage/persistence";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

interface UploadedImage {
  file: File;
  url: string;
  name: string;
  size: number;
  type: string;
  base64: string;
}

function formatBytes(b: number): string {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const result = r.result as string;
      // strip data URL prefix
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

export function UploadPage() {
  const { setPage } = useNav();
  const { refreshLibrary } = useEditor();
  const [image, setImage] = useState<UploadedImage | null>(null);
  const [dragging, setDragging] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [recognition, setRecognition] = useState<RecognitionResponse | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback(async (file: File) => {
    if (!ACCEPTED.includes(file.type)) {
      toast.error("Unsupported format. Use JPG, PNG or WEBP.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("File too large (max 10 MB).");
      return;
    }
    if (image) URL.revokeObjectURL(image.url);
    const url = URL.createObjectURL(file);
    const base64 = await fileToBase64(file);
    setImage({ file, url, name: file.name, size: file.size, type: file.type, base64 });
    setRecognition(null);
    setConfirmed(false);
  }, [image]);

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  }

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    e.target.value = "";
  }

  function removeImage() {
    if (image) URL.revokeObjectURL(image.url);
    setImage(null);
    setRecognition(null);
    setConfirmed(false);
  }

  async function analyze() {
    if (!image) return;
    setAnalyzing(true);
    setRecognition(null);
    setConfirmed(false);
    const res = await recognizeImage(image.base64, image.type);
    setRecognition(res);
    setAnalyzing(false);
    if (res.status === "ok") {
      toast.success(`Recognized ${res.components.length} components (confidence ${(res.confidence * 100).toFixed(0)}%).`);
    } else if (res.status === "ambiguous") {
      toast.warning("Recognition complete with uncertainties — please review and confirm.");
    } else {
      toast.error(res.error ?? "Recognition failed.");
    }
  }

  function confirmAndOpen() {
    if (!recognition) return;
    // Build a Circuit from the recognition output and save it
    const now = Date.now();
    const circuitId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `c_${now}`;
    const circuit = {
      id: circuitId,
      name: `Recognized ${new Date().toLocaleString()}`,
      components: recognition.components as never,
      connections: recognition.connections as never,
      nodes: [],
      createdAt: now,
      updatedAt: now,
      savedMethods: [],
    };
    upsertCircuit(circuit);
    refreshLibrary();
    setConfirmed(true);
    toast.success("Circuit saved. Opening in editor for review.");
    setTimeout(() => setPage("editor"), 600);
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <SectionHeader
        icon={ImageUp}
        title="Image to Circuit"
        description="Upload a schematic — the vision model extracts components, values, and connections for your confirmation."
        eyebrow="Workspace"
        actions={
          <button
            onClick={() => setPage("editor")}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#263449] bg-[#111827] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:border-[#38BDF8]/40 hover:text-[#38BDF8]"
          >
            <CircuitBoard className="h-3.5 w-3.5" /> Open Editor Instead
          </button>
        }
      />

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        {/* Upload zone */}
        <div>
          {!image ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={cn(
                "flex h-80 flex-col items-center justify-center rounded-xl border-2 border-dashed transition",
                dragging
                  ? "border-[#38BDF8]/60 bg-[#38BDF8]/5"
                  : "border-[#263449] bg-[#0F172A]",
              )}
            >
              <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#38BDF8]/30 bg-[#38BDF8]/10">
                <UploadCloud className={cn("h-6 w-6 text-[#38BDF8]", dragging && "cx-pulse-soft")} />
              </div>
              <div className="mt-3 text-sm font-semibold text-slate-200">
                Drag and drop a circuit schematic
              </div>
              <div className="mt-1 text-xs text-slate-500">JPG · JPEG · PNG · WEBP · max 10 MB</div>
              <button
                onClick={() => inputRef.current?.click()}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#38BDF8] px-3.5 py-2 text-xs font-semibold text-[#0B1120] hover:bg-[#06B6D4]"
              >
                <FileImage className="h-3.5 w-3.5" /> Browse files
              </button>
              <input
                ref={inputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={onPick}
                className="hidden"
              />
            </div>
          ) : (
            <div className="rounded-xl border border-[#263449] bg-[#0F172A]">
              <div className="flex items-center justify-between border-b border-[#263449] px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <FileImage className="h-4 w-4 text-[#38BDF8]" />
                  <div>
                    <div className="text-xs font-medium text-slate-200">{image.name}</div>
                    <div className="text-[10px] text-slate-500">
                      {image.type} · {formatBytes(image.size)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => inputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-md border border-[#263449] bg-[#0B1120] px-2 py-1 text-[10px] text-slate-300 hover:border-[#38BDF8]/30 hover:text-[#38BDF8]"
                  >
                    <RefreshCw className="h-3 w-3" /> Replace
                  </button>
                  <button
                    onClick={removeImage}
                    className="inline-flex items-center gap-1 rounded-md border border-[#263449] bg-[#0B1120] px-2 py-1 text-[10px] text-slate-300 hover:border-red-500/40 hover:text-red-400"
                  >
                    <X className="h-3 w-3" /> Remove
                  </button>
                  <input
                    ref={inputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={onPick}
                    className="hidden"
                  />
                </div>
              </div>
              <div className="relative">
                <img
                  src={image.url}
                  alt="Circuit upload preview"
                  className="max-h-[28rem] w-full object-contain bg-[#0B1120]"
                />
                {analyzing && (
                  <div className="absolute inset-0 bg-[#0B1120]/70 backdrop-blur-sm">
                    <div className="absolute inset-x-0 top-0 h-1 bg-[#38BDF8] cx-scan-line" />
                    <div className="flex h-full flex-col items-center justify-center gap-2">
                      <ScanLine className="h-7 w-7 text-[#38BDF8] cx-pulse-soft" />
                      <div className="text-xs font-medium text-[#38BDF8]">Analyzing schematic…</div>
                      <div className="text-[10px] text-slate-500">
                        OpenCV preprocess + vision model recognition
                      </div>
                    </div>
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between border-t border-[#263449] px-4 py-2.5">
                <div className="text-[10px] text-slate-500">
                  {recognition ? (
                    <span className="inline-flex items-center gap-1 text-[#06B6D4]">
                      <CheckCircle2 className="h-3 w-3" /> Recognition complete
                    </span>
                  ) : (
                    "Ready to analyze"
                  )}
                </div>
                <button
                  onClick={analyze}
                  disabled={analyzing}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#38BDF8] px-3 py-1.5 text-xs font-semibold text-[#0B1120] hover:bg-[#06B6D4] disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Analyze Image
                </button>
              </div>
            </div>
          )}

          {/* API structure preview */}
          <div className="mt-4 rounded-lg border border-[#263449] bg-[#0B1120] p-3">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
              <Cpu className="h-3 w-3" /> Recognition pipeline
            </div>
            <pre className="cx-scroll mt-2 overflow-x-auto rounded bg-[#0F172A] p-2.5 text-[10px] leading-relaxed text-slate-400">
{`POST /api/image/recognize?XTransformPort=8001
{
  "image_base64": "<base64>",
  "mime_type":   "image/png"
}

Pipeline:
  1. OpenCV preprocess (threshold, contours, Hough lines/circles)
  2. Vision-language model extracts structured circuit JSON
  3. Null/ambiguous values flagged as uncertainties
  4. User must confirm before solver runs (no auto-solve)`}
            </pre>
          </div>
        </div>

        {/* Recognition results */}
        <div className="rounded-xl border border-[#263449] bg-[#0F172A] p-4">
          <div className="flex items-center gap-2">
            <ScanLine className="h-4 w-4 text-[#38BDF8]" />
            <div className="text-sm font-semibold text-slate-200">Recognition Results</div>
          </div>

          {!image && !recognition && (
            <div className="mt-4 rounded-md border border-dashed border-[#263449] bg-[#0B1120] p-6 text-center">
              <ImageUp className="mx-auto h-8 w-8 text-slate-600" />
              <div className="mt-2 text-xs text-slate-500">
                Upload a schematic to begin recognition.
              </div>
            </div>
          )}

          {image && !recognition && !analyzing && (
            <div className="mt-4 rounded-md border border-[#06B6D4]/30 bg-[#06B6D4]/5 p-3 text-[11px] text-slate-400">
              <AlertCircle className="mr-1 inline h-3.5 w-3.5 text-[#06B6D4]" />
              Click <span className="text-[#06B6D4]">Analyze Image</span> to run the vision model.
              Ambiguous results will be flagged for your confirmation.
            </div>
          )}

          {recognition && (
            <div className="mt-4 space-y-3">
              {/* Status banner */}
              <div
                className={cn(
                  "rounded-md border p-3 text-[11px] leading-relaxed",
                  recognition.status === "ok"
                    ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-300/90"
                    : recognition.status === "ambiguous"
                      ? "border-amber-500/30 bg-amber-500/5 text-amber-300/90"
                      : "border-red-500/30 bg-red-500/5 text-red-300/90",
                )}
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  {recognition.status === "ok" ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : recognition.status === "ambiguous" ? (
                    <AlertTriangle className="h-3.5 w-3.5" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5" />
                  )}
                  Status: {recognition.status}
                  <span className="ml-auto cx-mono text-[10px]">
                    confidence: {(recognition.confidence * 100).toFixed(0)}%
                  </span>
                </div>
                {recognition.error && (
                  <div className="mt-1 text-[10px]">{recognition.error}</div>
                )}
              </div>

              {/* CV features */}
              {recognition.cv_features && Object.keys(recognition.cv_features).length > 0 && (
                <div className="rounded-md border border-[#263449] bg-[#0B1120] p-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                    CV features
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10px]">
                    {Object.entries(recognition.cv_features).map(([k, v]) => (
                      <span
                        key={k}
                        className="cx-mono rounded border border-[#263449] bg-[#1E293B] px-1.5 py-0.5 text-slate-400"
                      >
                        {k}: {String(v)}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Detected components */}
              <div>
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                  Detected components ({recognition.components.length})
                </div>
                {recognition.components.length === 0 ? (
                  <div className="rounded-md border border-dashed border-[#263449] bg-[#0B1120] p-3 text-[11px] text-slate-500">
                    No components detected.
                  </div>
                ) : (
                  <div className="space-y-1">
                    {recognition.components.map((c, i) => {
                      const kind = (c as { kind: string }).kind;
                      const label = (c as { label: string }).label;
                      const value =
                        (c as { resistance?: number }).resistance ??
                        (c as { voltage?: number }).voltage ??
                        (c as { current?: number }).current;
                      const valueStr = value != null ? `${value}` : "—";
                      return (
                        <div
                          key={i}
                          className="flex items-center gap-2 rounded border border-[#263449] bg-[#0B1120] px-2 py-1.5"
                        >
                          <svg viewBox="-44 -22 88 44" className="h-7 w-10 shrink-0 text-slate-200">
                            <ComponentSymbol kind={kind as never} showValue={false} />
                          </svg>
                          <div className="min-w-0 flex-1">
                            <div className="cx-mono text-[11px] text-[#38BDF8]">{label}</div>
                            <div className="text-[9px] text-slate-500">{kind}</div>
                          </div>
                          <div className="cx-mono text-[11px] text-slate-300">{valueStr}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Connections */}
              <div>
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                  Connections ({recognition.connections.length})
                </div>
                {recognition.connections.length === 0 ? (
                  <div className="rounded-md border border-dashed border-[#263449] bg-[#0B1120] p-3 text-[11px] text-slate-500">
                    No connections detected.
                  </div>
                ) : (
                  <div className="space-y-1">
                    {recognition.connections.slice(0, 8).map((cn, i) => {
                      const f = (cn as { from: { componentId: string; terminalId: string } }).from;
                      const t = (cn as { to: { componentId: string; terminalId: string } }).to;
                      return (
                        <div
                          key={i}
                          className="cx-mono rounded border border-[#263449] bg-[#0B1120] px-2 py-1 text-[10px] text-slate-400"
                        >
                          {f.componentId}.{f.terminalId} → {t.componentId}.{t.terminalId}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Uncertainties */}
              {recognition.uncertainties.length > 0 && (
                <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-amber-400">
                    <AlertTriangle className="h-3 w-3" /> Uncertainties
                  </div>
                  <ul className="mt-1.5 space-y-0.5 text-[10px] text-amber-300/80">
                    {recognition.uncertainties.map((u, i) => (
                      <li key={i}>• {u}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Confirm / Send to solver */}
              {recognition.status !== "error" && (
                <div className="space-y-2 border-t border-[#263449] pt-3">
                  {recognition.needs_confirmation && !confirmed ? (
                    <div className="rounded-md border border-[#06B6D4]/30 bg-[#06B6D4]/5 p-2.5 text-[10px] text-slate-400">
                      <AlertCircle className="mr-1 inline h-3 w-3 text-[#06B6D4]" />
                      Ambiguous recognition requires confirmation. Save the circuit
                      to your library and review it in the editor before running the solver.
                    </div>
                  ) : null}
                  <button
                    onClick={confirmAndOpen}
                    disabled={confirmed}
                    className={cn(
                      "flex w-full items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-semibold transition",
                      confirmed
                        ? "cursor-default border border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                        : "bg-[#38BDF8] text-[#0B1120] hover:bg-[#06B6D4]",
                    )}
                  >
                    {confirmed ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Confirmed — opening editor…
                      </>
                    ) : (
                      <>
                        Confirm & Open in Editor <ArrowRight className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
