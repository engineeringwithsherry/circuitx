"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import {
  CircuitBoard,
  MousePointer2,
  Hand,
  Spline,
  Trash2,
  RotateCw,
  ZoomIn,
  ZoomOut,
  Maximize,
  Undo2,
  Redo2,
  Eraser,
  Save,
  Plus,
  X,
  GripVertical,
  Search,
  Info,
  ShieldCheck,
  AlertTriangle,
  XCircle,
  Loader2,
  Check,
} from "lucide-react";
import { useEditor } from "@/lib/editor-store";
import { useNav } from "@/lib/nav-store";
import { COMPONENT_DISPLAY } from "@/lib/circuit/defaults";
import { UNIT_OPTIONS, fromBaseSI, toBaseSI, type UnitCategory } from "@/lib/circuit/units";
import { ComponentSymbol } from "./component-symbol";
import { validateCircuit, type ValidationIssue } from "@/lib/api-client";
import type { CircuitComponent, ComponentKind, EditorTool } from "@/types/circuit";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const LIBRARY: ComponentKind[] = [
  "resistor",
  "dc_voltage_source",
  "dc_current_source",
  "ground",
  "wire",
  "junction",
  "open_terminal",
  // Part 3 — dependent sources
  "vcvs",
  "ccvs",
  "vccs",
  "cccs",
];

function ToolButton({
  icon: Icon,
  label,
  active,
  disabled,
  onClick,
  title,
}: {
  icon: typeof MousePointer2;
  label?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  title?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title ?? label}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-[11px] font-medium transition",
        active
          ? "border-[#38BDF8]/50 bg-[#38BDF8]/15 text-[#38BDF8]"
          : "border-[#263449] bg-[#0B1120] text-slate-400 hover:border-[#38BDF8]/30 hover:text-slate-200",
        disabled && "cursor-not-allowed opacity-40 hover:border-[#263449] hover:text-slate-400",
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {label && <span className="hidden md:inline">{label}</span>}
    </button>
  );
}

export function EditorPage() {
  const editor = useEditor();
  const { setPage } = useNav();
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [pendingKind, setPendingKind] = useState<ComponentKind | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [panning, setPanning] = useState(false);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const lastPan = useRef<{ x: number; y: number } | null>(null);
  const [validationIssues, setValidationIssues] = useState<ValidationIssue[]>([]);
  const [validating, setValidating] = useState(false);
  const [showValidation, setShowValidation] = useState(false);

  const {
    circuit,
    tool,
    view,
    selectedId,
    wireDraftFrom,
    wireDraftTo,
    past,
    future,
    dirty,
    settings,
  } = editor;

  // measure container
  useEffect(() => {
    if (!containerRef.current) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      setSize({ w: r.width, h: r.height });
    });
    ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, []);

  const toWorld = useCallback(
    (clientX: number, clientY: number) => {
      const svg = svgRef.current;
      if (!svg) return { x: 0, y: 0 };
      const rect = svg.getBoundingClientRect();
      return {
        x: (clientX - rect.left - view.panX) / view.zoom,
        y: (clientY - rect.top - view.panY) / view.zoom,
      };
    },
    [view.panX, view.panY, view.zoom],
  );

  // ----- pointer handlers -------------------------------------------------

  function handleCanvasPointerDown(e: React.PointerEvent) {
    if (e.button === 1 || (e.button === 0 && tool === "pan")) {
      setPanning(true);
      lastPan.current = { x: e.clientX, y: e.clientY };
      (e.target as Element).setPointerCapture?.(e.pointerId);
      return;
    }
    const w = toWorld(e.clientX, e.clientY);
    // empty click
    if (pendingKind) {
      editor.addComponent(pendingKind, w.x, w.y);
      setPendingKind(null);
      return;
    }
    if (tool === "select") {
      editor.selectComponent(null);
    }
    if (tool === "wire" && wireDraftFrom) {
      // clicking empty cancels the draft
      editor.cancelWire();
    }
  }

  function handleCanvasPointerMove(e: React.PointerEvent) {
    if (panning && lastPan.current) {
      const dx = e.clientX - lastPan.current.x;
      const dy = e.clientY - lastPan.current.y;
      lastPan.current = { x: e.clientX, y: e.clientY };
      editor.setView({ panX: view.panX + dx, panY: view.panY + dy });
      return;
    }
    if (dragId) {
      const w = toWorld(e.clientX, e.clientY);
      editor.moveComponent(dragId, w.x, w.y);
      return;
    }
    if (wireDraftFrom) {
      const w = toWorld(e.clientX, e.clientY);
      editor.updateWireDraft(w.x, w.y);
    }
  }

  function handleCanvasPointerUp() {
    setPanning(false);
    setDragId(null);
    lastPan.current = null;
  }

  function handleComponentPointerDown(e: React.PointerEvent, c: CircuitComponent) {
    e.stopPropagation();
    if (tool === "wire") return; // wire tool only listens to terminals
    if (tool === "delete") {
      editor.removeComponent(c.id);
      return;
    }
    editor.selectComponent(c.id);
    if (tool === "select") {
      setDragId(c.id);
      (e.target as Element).setPointerCapture?.(e.pointerId);
    }
  }

  function handleTerminalPointerDown(
    e: React.PointerEvent,
    c: CircuitComponent,
    terminalId: string,
    tx: number,
    ty: number,
  ) {
    e.stopPropagation();
    if (tool !== "wire") return;
    if (!wireDraftFrom) {
      editor.startWire(c.id, terminalId, tx, ty);
    } else {
      editor.finishWire(c.id, terminalId, tx, ty);
    }
  }

  // keyboard shortcuts
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "Escape") {
        setPendingKind(null);
        editor.cancelWire();
        editor.selectComponent(null);
      } else if (e.key === "v" || e.key === "V") editor.setTool("select");
      else if (e.key === "h" || e.key === "H") editor.setTool("pan");
      else if (e.key === "w" || e.key === "W") editor.setTool("wire");
      else if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedId) editor.removeComponent(selectedId);
      } else if ((e.metaKey || e.ctrlKey) && e.key === "z" && !e.shiftKey) editor.undo();
      else if ((e.metaKey || e.ctrlKey) && (e.key === "y" || (e.key === "z" && e.shiftKey))) editor.redo();
      else if (e.key === "r" || e.key === "R") {
        if (selectedId) editor.rotateComponent(selectedId);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editor, selectedId]);

  function handleSave() {
    editor.saveCurrent();
    toast.success(`Circuit "${circuit.name}" saved to library.`);
  }

  async function handleValidate() {
    setValidating(true);
    setShowValidation(true);
    const res = await validateCircuit(circuit);
    setValidationIssues([...res.errors, ...res.warnings]);
    setValidating(false);
    if (res.ok && res.warnings.length === 0) {
      toast.success("Circuit is valid — ready to solve.");
    } else if (res.ok) {
      toast.info(`Valid with ${res.warnings.length} warning(s).`);
    } else {
      toast.error(`${res.errors.length} error(s) found — see panel.`);
    }
  }

  function handleClear() {
    if (circuit.components.length === 0) return;
    editor.clearCanvas();
    toast.info("Canvas cleared.");
  }

  const selected = circuit.components.find((c) => c.id === selectedId) ?? null;

  return (
    <div className="flex h-full flex-col">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#263449] bg-[#0F172A] px-3 py-2">
        <input
          value={circuit.name}
          onChange={(e) =>
            editor.circuit &&
            useEditor.setState({
              circuit: { ...editor.circuit, name: e.target.value },
              dirty: true,
            })
          }
          className="rounded-md border border-[#263449] bg-[#0B1120] px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:border-[#38BDF8]/50 focus:outline-none"
        />
        {dirty && <span className="text-[10px] text-amber-400">● unsaved</span>}

        <div className="mx-1 h-5 w-px bg-[#263449]" />

        <ToolButton icon={MousePointer2} label="Select" active={tool === "select"} onClick={() => editor.setTool("select")} title="Select (V)" />
        <ToolButton icon={Hand} label="Pan" active={tool === "pan"} onClick={() => editor.setTool("pan")} title="Pan (H)" />
        <ToolButton icon={Spline} label="Wire" active={tool === "wire"} onClick={() => editor.setTool("wire")} title="Draw wire (W)" />
        <ToolButton icon={Eraser} label="Delete" active={tool === "delete"} onClick={() => editor.setTool("delete")} title="Delete mode" />

        <div className="mx-1 h-5 w-px bg-[#263449]" />

        <ToolButton icon={Undo2} disabled={past.length === 0} onClick={editor.undo} title="Undo (Ctrl+Z)" />
        <ToolButton icon={Redo2} disabled={future.length === 0} onClick={editor.redo} title="Redo (Ctrl+Shift+Z)" />
        <ToolButton icon={RotateCw} disabled={!selectedId} onClick={() => selectedId && editor.rotateComponent(selectedId)} title="Rotate (R)" />
        <ToolButton icon={Trash2} disabled={!selectedId} onClick={() => selectedId && editor.removeComponent(selectedId)} title="Delete selected (Del)" />
        <ToolButton icon={Eraser} label="Clear" onClick={handleClear} title="Clear canvas" />

        <div className="mx-1 h-5 w-px bg-[#263449]" />

        <ToolButton icon={ZoomOut} onClick={editor.zoomOut} title="Zoom out" />
        <span className="cx-mono text-[11px] text-slate-400">{Math.round(view.zoom * 100)}%</span>
        <ToolButton icon={ZoomIn} onClick={editor.zoomIn} title="Zoom in" />
        <ToolButton icon={Maximize} onClick={editor.resetView} title="Reset view" />

        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={handleValidate}
            disabled={validating}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#263449] bg-[#0B1120] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:border-[#06B6D4]/40 hover:text-[#06B6D4] disabled:opacity-50"
          >
            {validating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5" />
            )}
            Validate
          </button>
          <button
            onClick={() => setPage("new-analysis")}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#263449] bg-[#0B1120] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:border-[#38BDF8]/30 hover:text-[#38BDF8]"
          >
            <Plus className="h-3.5 w-3.5" /> Use in Analysis
          </button>
          <button
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#38BDF8] px-2.5 py-1.5 text-[11px] font-semibold text-[#0B1120] hover:bg-[#06B6D4]"
          >
            <Save className="h-3.5 w-3.5" /> Save
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Left panel — component library */}
        <aside className="hidden w-56 shrink-0 flex-col border-r border-[#263449] bg-[#0F172A] sm:flex">
          <div className="border-b border-[#263449] px-3 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              Component Library
            </div>
          </div>
          <div className="cx-scroll flex-1 overflow-y-auto p-2">
            <div className="space-y-1">
              {LIBRARY.map((k) => {
                const meta = COMPONENT_DISPLAY[k];
                const isPending = pendingKind === k;
                return (
                  <button
                    key={k}
                    onClick={() => {
                      setPendingKind(isPending ? null : k);
                      editor.setTool("select");
                    }}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-md border px-2.5 py-2 text-left transition",
                      isPending
                        ? "border-[#38BDF8]/50 bg-[#38BDF8]/10"
                        : "border-transparent bg-[#0B1120] hover:border-[#263449] hover:bg-[#111827]",
                    )}
                  >
                    <svg viewBox="-44 -22 88 44" className="h-8 w-12 shrink-0 text-slate-200">
                      <ComponentSymbol kind={k} showValue={false} />
                    </svg>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-slate-200">{meta.name}</div>
                      <div className="truncate text-[10px] text-slate-500">{meta.symbol}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="border-t border-[#263449] p-3">
            <div className="rounded-md border border-[#263449] bg-[#0B1120] p-2.5">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-[#06B6D4]">
                <Info className="h-3 w-3" /> Tips
              </div>
              <ul className="mt-1.5 space-y-1 text-[10px] leading-relaxed text-slate-500">
                <li><kbd className="rounded bg-[#1E293B] px-1">V</kbd> select · <kbd className="rounded bg-[#1E293B] px-1">H</kbd> pan · <kbd className="rounded bg-[#1E293B] px-1">W</kbd> wire</li>
                <li><kbd className="rounded bg-[#1E293B] px-1">R</kbd> rotate · <kbd className="rounded bg-[#1E293B] px-1">Del</kbd> remove · <kbd className="rounded bg-[#1E293B] px-1">Esc</kbd> cancel</li>
                <li>Drag a component to move it. Click two terminals in wire mode to connect them.</li>
              </ul>
            </div>
          </div>
        </aside>

        {/* Center — canvas */}
        <div
          ref={containerRef}
          className="relative min-w-0 flex-1 bg-[#0B1120]"
          style={{ cursor: pendingKind ? "copy" : tool === "pan" ? (panning ? "grabbing" : "grab") : tool === "wire" ? "crosshair" : "default" }}
        >
          {pendingKind && (
            <div className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full border border-[#38BDF8]/40 bg-[#0F172A] px-3 py-1 text-[11px] text-[#38BDF8]">
              Click on the canvas to place {COMPONENT_DISPLAY[pendingKind].name} · Esc to cancel
            </div>
          )}
          <svg
            ref={svgRef}
            width="100%"
            height="100%"
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerLeave={handleCanvasPointerUp}
          >
            <defs>
              <pattern id="cxgrid" width={20} height={20} patternUnits="userSpaceOnUse" patternTransform={`translate(${view.panX},${view.panY}) scale(${view.zoom})`}>
                <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(56,189,248,0.06)" strokeWidth={1} />
              </pattern>
              <pattern id="cxgridmajor" width={100} height={100} patternUnits="userSpaceOnUse" patternTransform={`translate(${view.panX},${view.panY}) scale(${view.zoom})`}>
                <path d="M 100 0 L 0 0 0 100" fill="none" stroke="rgba(56,189,248,0.1)" strokeWidth={1} />
              </pattern>
            </defs>
            <rect x={0} y={0} width={size.w} height={size.h} fill="url(#cxgrid)" />
            <rect x={0} y={0} width={size.w} height={size.h} fill="url(#cxgridmajor)" />

            {/* origin marker */}
            <g transform={`translate(${view.panX},${view.panY}) scale(${view.zoom})`}>
              <line x1={-12} y1={0} x2={12} y2={0} stroke="rgba(148,163,184,0.3)" strokeWidth={1} />
              <line x1={0} y1={-12} x2={0} y2={12} stroke="rgba(148,163,184,0.3)" strokeWidth={1} />

              {/* connections */}
              {circuit.connections.map((cn) => {
                const fromC = circuit.components.find((c) => c.id === cn.from.componentId);
                const toC = circuit.components.find((c) => c.id === cn.to.componentId);
                const fromT = fromC?.terminals.find((t) => t.id === cn.from.terminalId);
                const toT = toC?.terminals.find((t) => t.id === cn.to.terminalId);
                if (!fromT || !toT) return null;
                return (
                  <g key={cn.id}>
                    <line
                      x1={fromT.x}
                      y1={fromT.y}
                      x2={toT.x}
                      y2={toT.y}
                      stroke="#38BDF8"
                      strokeWidth={2}
                      strokeOpacity={0.7}
                    />
                    <circle cx={fromT.x} cy={fromT.y} r={2} fill="#38BDF8" />
                    <circle cx={toT.x} cy={toT.y} r={2} fill="#38BDF8" />
                  </g>
                );
              })}

              {/* wire draft */}
              {wireDraftFrom && wireDraftTo && (
                <line
                  x1={wireDraftFrom.x}
                  y1={wireDraftFrom.y}
                  x2={wireDraftTo.x}
                  y2={wireDraftTo.y}
                  stroke="#06B6D4"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                  strokeOpacity={0.8}
                />
              )}

              {/* components */}
              {circuit.components.map((c) => {
                const sel = selectedId === c.id;
                return (
                  <g
                    key={c.id}
                    transform={`translate(${c.x},${c.y})`}
                    onPointerDown={(e) => handleComponentPointerDown(e, c)}
                    style={{ cursor: tool === "select" ? "grab" : tool === "delete" ? "not-allowed" : "pointer" }}
                  >
                    {sel && (
                      <rect
                        x={-46}
                        y={-30}
                        width={92}
                        height={60}
                        fill="rgba(56,189,248,0.08)"
                        stroke="#38BDF8"
                        strokeWidth={1}
                        strokeDasharray="3 3"
                        rx={4}
                      />
                    )}
                    <ComponentSymbol
                      kind={c.kind}
                      orientation={c.orientation}
                      selected={sel}
                      component={c}
                      showValue={settings.showComponentValues}
                    />
                    {/* terminal hot-zones (for wire tool) */}
                    {c.terminals.map((t) => (
                      <circle
                        key={t.id}
                        cx={t.x - c.x}
                        cy={t.y - c.y}
                        r={7}
                        fill="transparent"
                        onPointerDown={(e) => handleTerminalPointerDown(e, c, t.id, t.x, t.y)}
                        style={{ cursor: tool === "wire" ? "crosshair" : "default" }}
                      />
                    ))}
                  </g>
                );
              })}
            </g>
          </svg>

          {/* status bar */}
          <div className="pointer-events-none absolute bottom-0 left-0 right-0 flex items-center justify-between border-t border-[#263449] bg-[#0F172A]/90 px-3 py-1.5 text-[10px] text-slate-500 backdrop-blur">
            <div className="flex items-center gap-3">
              <span>Components: <span className="cx-mono text-slate-300">{circuit.components.length}</span></span>
              <span>Connections: <span className="cx-mono text-slate-300">{circuit.connections.length}</span></span>
              <span>Tool: <span className="text-[#38BDF8]">{tool}</span></span>
            </div>
            <div className="hidden sm:block">World ({view.panX.toFixed(0)}, {view.panY.toFixed(0)}) · Zoom {Math.round(view.zoom * 100)}%</div>
          </div>

          {/* Part 3 — Validation panel overlay */}
          {showValidation && (
            <div className="absolute right-3 top-14 z-20 w-80 max-h-[70%] overflow-y-auto cx-scroll rounded-lg border border-[#263449] bg-[#0F172A] shadow-2xl">
              <div className="sticky top-0 flex items-center justify-between border-b border-[#263449] bg-[#0F172A] px-3 py-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#06B6D4]" /> Validation
                </div>
                <button
                  onClick={() => setShowValidation(false)}
                  className="rounded p-1 text-slate-500 hover:bg-[#1E293B] hover:text-slate-200"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
              <div className="p-2 space-y-1.5">
                {validationIssues.length === 0 && !validating && (
                  <div className="rounded border border-emerald-500/30 bg-emerald-500/5 p-2.5 text-[11px] text-emerald-300/90">
                    <Check className="mr-1 inline h-3 w-3" /> No issues found — circuit is ready to solve.
                  </div>
                )}
                {validating && (
                  <div className="rounded border border-[#263449] bg-[#0B1120] p-2.5 text-[11px] text-slate-400">
                    <Loader2 className="mr-1 inline h-3 w-3 animate-spin" /> Running validation…
                  </div>
                )}
                {validationIssues.map((issue, i) => {
                  const errorCodes = ["missing_value", "missing_gain", "missing_control", "invalid_resistance", "conflicting_voltage_sources", "conflicting_current_sources", "shorted_voltage_source", "invalid_control", "empty_circuit"];
                  const isError = errorCodes.includes(issue.code);
                  return (
                    <button
                      key={i}
                      onClick={() => {
                        if (issue.component_ids[0]) {
                          editor.selectComponent(issue.component_ids[0]);
                        }
                      }}
                      className={cn(
                        "block w-full rounded border p-2 text-left text-[11px] transition",
                        isError
                          ? "border-red-500/30 bg-red-500/5 hover:bg-red-500/10"
                          : "border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/10",
                      )}
                    >
                      <div className={cn("flex items-center gap-1.5 font-semibold", isError ? "text-red-400" : "text-amber-400")}>
                        {isError ? <XCircle className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                        {issue.title}
                      </div>
                      <div className="mt-1 text-[10px] leading-relaxed text-slate-400">
                        {issue.message}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {circuit.components.length === 0 && !pendingKind && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="text-center">
                <CircuitBoard className="mx-auto h-10 w-10 text-slate-700" />
                <div className="mt-2 text-sm font-medium text-slate-400">Empty canvas</div>
                <div className="text-xs text-slate-600">Pick a component from the library, then click on the grid.</div>
              </div>
            </div>
          )}
        </div>

        {/* Right panel — properties */}
        <aside className="hidden w-72 shrink-0 flex-col border-l border-[#263449] bg-[#0F172A] lg:flex">
          <div className="border-b border-[#263449] px-3 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              Properties
            </div>
          </div>
          <div className="cx-scroll flex-1 overflow-y-auto p-3">
            {selected ? (
              <PropertiesPanel
                component={selected}
                components={circuit.components}
                onUpdate={(patch) => editor.updateComponent(selected.id, patch)}
                onDelete={() => editor.removeComponent(selected.id)}
                onRotate={() => editor.rotateComponent(selected.id)}
              />
            ) : (
              <div className="rounded-lg border border-dashed border-[#263449] bg-[#0B1120] p-4 text-center">
                <GripVertical className="mx-auto h-6 w-6 text-slate-600" />
                <div className="mt-1.5 text-xs text-slate-500">
                  Select a component on the canvas to view and edit its properties.
                </div>
              </div>
            )}

            {/* connections list */}
            <div className="mt-4">
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                Connections
              </div>
              {circuit.connections.length === 0 ? (
                <div className="rounded-md border border-dashed border-[#263449] bg-[#0B1120] p-3 text-[11px] text-slate-500">
                  No connections yet. Use the wire tool (W) and click two terminals.
                </div>
              ) : (
                <div className="space-y-1">
                  {circuit.connections.map((cn) => {
                    const fc = circuit.components.find((c) => c.id === cn.from.componentId);
                    const tc = circuit.components.find((c) => c.id === cn.to.componentId);
                    return (
                      <div
                        key={cn.id}
                        className="flex items-center justify-between rounded border border-[#263449] bg-[#0B1120] px-2 py-1.5 text-[10px]"
                      >
                        <span className="cx-mono text-slate-300">
                          {fc?.label}.{cn.from.terminalId} → {tc?.label}.{cn.to.terminalId}
                        </span>
                        <button
                          onClick={() => editor.removeConnection(cn.id)}
                          className="text-slate-500 hover:text-red-400"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Properties panel
// ---------------------------------------------------------------------------

function PropertiesPanel({
  component: c,
  components,
  onUpdate,
  onDelete,
  onRotate,
}: {
  component: CircuitComponent;
  components: CircuitComponent[];
  onUpdate: (patch: Partial<CircuitComponent>) => void;
  onDelete: () => void;
  onRotate: () => void;
}) {
  const meta = COMPONENT_DISPLAY[c.kind];
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-[#263449] bg-[#0B1120] p-3">
        <div className="flex items-center gap-3">
          <svg viewBox="-44 -22 88 44" className="h-12 w-16 shrink-0 text-slate-200">
            <ComponentSymbol kind={c.kind} orientation={c.orientation} showValue={false} />
          </svg>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-200">{meta.name}</div>
            <div className="text-[10px] text-slate-500">ID: <span className="cx-mono">{c.id.slice(0, 8)}</span></div>
          </div>
        </div>
      </div>

      <Field label="Label">
        <input
          value={c.label}
          onChange={(e) => onUpdate({ label: e.target.value })}
          className="cx-input"
        />
      </Field>

      <Field label="Type">
        <div className="cx-mono text-xs text-slate-300">{c.kind}</div>
      </Field>

      <Field label="Position (x, y)">
        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            value={Math.round(c.x)}
            onChange={(e) => onUpdate({ x: Number(e.target.value) })}
            className="cx-input"
          />
          <input
            type="number"
            value={Math.round(c.y)}
            onChange={(e) => onUpdate({ y: Number(e.target.value) })}
            className="cx-input"
          />
        </div>
      </Field>

      <Field label="Orientation">
        <div className="flex gap-1.5">
          {(["horizontal", "vertical"] as const).map((o) => (
            <button
              key={o}
              onClick={() => onUpdate({ orientation: o })}
              className={cn(
                "flex-1 rounded-md border px-2 py-1.5 text-[11px] font-medium capitalize",
                c.orientation === o
                  ? "border-[#38BDF8]/50 bg-[#38BDF8]/10 text-[#38BDF8]"
                  : "border-[#263449] bg-[#0B1120] text-slate-400 hover:text-slate-200",
              )}
            >
              {o}
            </button>
          ))}
          <button
            onClick={onRotate}
            title="Rotate"
            className="rounded-md border border-[#263449] bg-[#0B1120] px-2 py-1.5 text-slate-400 hover:text-[#38BDF8]"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </Field>

      {c.kind === "resistor" && (
        <ValueWithUnit
          label="Resistance"
          baseValue={c.resistance}
          category="resistance"
          onChange={(baseSI) => onUpdate({ resistance: baseSI })}
        />
      )}
      {c.kind === "dc_voltage_source" && (
        <>
          <ValueWithUnit
            label="Voltage"
            baseValue={c.voltage}
            category="voltage"
            onChange={(baseSI) => onUpdate({ voltage: baseSI })}
          />
          <Field label="Polarity">
            <div className="flex gap-1.5">
              {(["normal", "reversed"] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => onUpdate({ polarity: p })}
                  className={cn(
                    "flex-1 rounded-md border px-2 py-1.5 text-[11px] font-medium capitalize",
                    c.polarity === p
                      ? "border-[#38BDF8]/50 bg-[#38BDF8]/10 text-[#38BDF8]"
                      : "border-[#263449] bg-[#0B1120] text-slate-400 hover:text-slate-200",
                  )}
                >
                  {p === "normal" ? "+ to −" : "− to +"}
                </button>
              ))}
            </div>
          </Field>
        </>
      )}
      {c.kind === "dc_current_source" && (
        <>
          <ValueWithUnit
            label="Current"
            baseValue={c.current}
            category="current"
            onChange={(baseSI) => onUpdate({ current: baseSI })}
          />
          <Field label="Direction">
            <div className="grid grid-cols-4 gap-1.5">
              {(["up", "down", "left", "right"] as const).map((d) => (
                <button
                  key={d}
                  onClick={() => onUpdate({ direction: d })}
                  className={cn(
                    "rounded-md border px-1 py-1.5 text-[10px] font-medium capitalize",
                    c.direction === d
                      ? "border-[#38BDF8]/50 bg-[#38BDF8]/10 text-[#38BDF8]"
                      : "border-[#263449] bg-[#0B1120] text-slate-400 hover:text-slate-200",
                  )}
                >
                  {d}
                </button>
              ))}
            </div>
          </Field>
        </>
      )}

      {/* Part 3 — dependent source gain + control fields */}
      {(c.kind === "vcvs" || c.kind === "ccvs" || c.kind === "vccs" || c.kind === "cccs") && (
        <>
          <Field label={`Gain (${c.kind === "vcvs" ? "μ" : c.kind === "ccvs" ? "r (Ω)" : c.kind === "vccs" ? "g (S)" : "β"})`}>
            <input
              type="number"
              step="0.01"
              value={c.gain ?? 0}
              onChange={(e) => onUpdate({ gain: Number(e.target.value) })}
              className="cx-input"
            />
          </Field>
          {(c.kind === "ccvs" || c.kind === "cccs") && (
            <Field label="Controlling component (current)">
              <select
                value={c.controllingComponentId ?? ""}
                onChange={(e) => onUpdate({ controllingComponentId: e.target.value || undefined })}
                className="cx-input"
              >
                <option value="">— select —</option>
                {components
                  .filter((cc) => cc.id !== c.id && cc.kind !== "ground" && cc.kind !== "wire" && cc.kind !== "junction")
                  .map((cc) => (
                    <option key={cc.id} value={cc.id}>
                      {cc.label} ({cc.kind})
                    </option>
                  ))}
              </select>
            </Field>
          )}
          {(c.kind === "vcvs" || c.kind === "vccs") && (
            <>
              <Field label="Control + terminal">
                <select
                  value={c.controlFrom ? `${c.controlFrom.componentId}:${c.controlFrom.terminalId}` : ""}
                  onChange={(e) => {
                    const [cid, tid] = e.target.value.split(":");
                    onUpdate({ controlFrom: cid ? { componentId: cid, terminalId: tid } : undefined });
                  }}
                  className="cx-input"
                >
                  <option value="">— select —</option>
                  {components
                    .filter((cc) => cc.id !== c.id)
                    .flatMap((cc) =>
                      cc.terminals.map((t) => (
                        <option key={`${cc.id}:${t.id}`} value={`${cc.id}:${t.id}`}>
                          {cc.label}.{t.id}
                        </option>
                      )),
                    )}
                </select>
              </Field>
              <Field label="Control − terminal">
                <select
                  value={c.controlTo ? `${c.controlTo.componentId}:${c.controlTo.terminalId}` : ""}
                  onChange={(e) => {
                    const [cid, tid] = e.target.value.split(":");
                    onUpdate({ controlTo: cid ? { componentId: cid, terminalId: tid } : undefined });
                  }}
                  className="cx-input"
                >
                  <option value="">— select —</option>
                  {components
                    .filter((cc) => cc.id !== c.id)
                    .flatMap((cc) =>
                      cc.terminals.map((t) => (
                        <option key={`${cc.id}:${t.id}`} value={`${cc.id}:${t.id}`}>
                          {cc.label}.{t.id}
                        </option>
                      )),
                    )}
                </select>
              </Field>
            </>
          )}
        </>
      )}

      <Field label="Note">
        <textarea
          value={c.note ?? ""}
          onChange={(e) => onUpdate({ note: e.target.value })}
          rows={2}
          placeholder="Optional note…"
          className="cx-input resize-none"
        />
      </Field>

      <button
        onClick={onDelete}
        className="flex w-full items-center justify-center gap-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-400 hover:bg-red-500/20"
      >
        <Trash2 className="h-3.5 w-3.5" /> Delete Component
      </button>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
        {label}
      </label>
      {children}
    </div>
  );
}

/**
 * Value-with-unit input: a number field paired with a unit dropdown.
 * Stores the BASE SI value (e.g. ohms, volts, amps) in the component model,
 * but lets the user enter/display in µ/m/k/M prefixed units.
 *
 * Uses an uncontrolled input with a `key` that changes when the base value
 * changes externally — this avoids setState-in-effect warnings while still
 * syncing when the parent updates the value.
 */
function ValueWithUnit({
  label,
  baseValue,
  category,
  onChange,
}: {
  label: string;
  baseValue: number | undefined | null;
  category: UnitCategory;
  onChange: (baseSI: number) => void;
}) {
  const opts = UNIT_OPTIONS[category];
  // Derive display value + unit directly from the base value (no state needed)
  const display = baseValue != null && baseValue !== 0
    ? fromBaseSI(baseValue, category)
    : { value: "", unit: opts.find((o) => o.factor === 1)?.label ?? opts[0].label };
  const [unit, setUnit] = useState(display.unit);
  // Re-derive when base value changes significantly
  const [prevBase, setPrevBase] = useState(baseValue);
  if (baseValue !== prevBase) {
    setPrevBase(baseValue);
    const newDisplay = baseValue != null && baseValue !== 0
      ? fromBaseSI(baseValue, category)
      : { value: "", unit: opts.find((o) => o.factor === 1)?.label ?? opts[0].label };
    setUnit(newDisplay.unit);
  }

  function handleUnitChange(newUnit: string) {
    setUnit(newUnit);
    const v = parseFloat(inputEl?.value ?? "");
    if (!isNaN(v)) {
      onChange(toBaseSI(v, newUnit));
    }
  }

  const inputEl = useRef<HTMLInputElement>(null);

  function handleValueChange(raw: string) {
    const v = parseFloat(raw);
    if (!isNaN(v)) {
      onChange(toBaseSI(v, unit));
    }
    // Empty input: don't emit zero — leave the value unchanged
  }

  // Compute the display value for the input's defaultValue
  const displayValue = baseValue != null && baseValue !== 0
    ? (baseValue / (UNIT_OPTIONS[category].find((o) => o.label === unit)?.factor ?? 1))
    : "";

  return (
    <Field label={`${label} (${opts.find((o) => o.factor === 1)?.label ?? ""})`}>
      <div className="flex gap-1.5">
        <input
          ref={inputEl}
          key={`${baseValue}-${unit}`}
          type="number"
          step="any"
          defaultValue={displayValue}
          onChange={(e) => handleValueChange(e.target.value)}
          placeholder="—"
          className="cx-input flex-1"
        />
        <select
          value={unit}
          onChange={(e) => handleUnitChange(e.target.value)}
          className="cx-input w-20"
        >
          {opts.map((o) => (
            <option key={o.label} value={o.label}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
    </Field>
  );
}
