"use client";

import { useEffect, useState } from "react";
import {
  Settings as SettingsIcon,
  Sliders,
  Grid3x3,
  Eye,
  Save,
  RotateCcw,
  Check,
  Server,
  CheckCircle2,
  XCircle,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { useEditor } from "@/lib/editor-store";
import { DEFAULT_SETTINGS } from "@/lib/storage/persistence";
import { SectionHeader } from "@/components/shared/section-header";
import { Switch } from "@/components/ui/switch";
import { checkBackendHealth, type BackendHealth } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export function SettingsPage() {
  const { settings, updateSettings } = useEditor();
  const [health, setHealth] = useState<BackendHealth | null>(null);
  const [checking, setChecking] = useState(false);

  async function runHealthCheck() {
    setChecking(true);
    const h = await checkBackendHealth();
    setHealth(h);
    setChecking(false);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    runHealthCheck();
  }, []);

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 lg:px-8">
      <SectionHeader
        icon={SettingsIcon}
        title="Settings"
        description="Editor behaviour and solution defaults. Stored locally on this device."
        eyebrow="System"
      />

      <div className="mt-5 space-y-5">
        {/* Solution preferences */}
        <SettingsCard icon={Sliders} title="Solution preferences">
          <div>
            <Label>Default solution style</Label>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {([
                ["detailed", "Detailed"],
                ["exam", "Exam-style"],
                ["quick", "Quick"],
              ] as const).map(([v, label]) => (
                <button
                  key={v}
                  onClick={() => updateSettings({ defaultSolutionStyle: v })}
                  className={cn(
                    "rounded-md border px-2 py-2 text-[11px] font-medium transition",
                    settings.defaultSolutionStyle === v
                      ? "border-[#38BDF8]/50 bg-[#38BDF8]/10 text-[#38BDF8]"
                      : "border-[#263449] bg-[#0B1120] text-slate-400 hover:text-slate-200",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[10px] text-slate-500">
              Pre-selected when starting a new analysis session.
            </p>
          </div>
        </SettingsCard>

        {/* Editor behaviour */}
        <SettingsCard icon={Grid3x3} title="Editor behaviour">
          <Toggle
            label="Show grid"
            description="Display the engineering grid behind components."
            checked={settings.gridVisible}
            onChange={(v) => updateSettings({ gridVisible: v })}
          />
          <Toggle
            label="Snap to grid"
            description="Align component positions to the grid spacing."
            checked={settings.snapToGrid}
            onChange={(v) => updateSettings({ snapToGrid: v })}
          />
          <div className="border-t border-[#263449] pt-3">
            <Label>Grid size (px)</Label>
            <div className="mt-2 flex items-center gap-2">
              <input
                type="range"
                min={10}
                max={40}
                step={5}
                value={settings.editorGridSize}
                onChange={(e) => updateSettings({ editorGridSize: Number(e.target.value) })}
                className="flex-1 accent-[#38BDF8]"
              />
              <span className="cx-mono w-12 text-right text-xs text-slate-300">
                {settings.editorGridSize}px
              </span>
            </div>
          </div>
        </SettingsCard>

        {/* Display */}
        <SettingsCard icon={Eye} title="Display">
          <Toggle
            label="Show component values"
            description="Render resistance/voltage/current next to each symbol."
            checked={settings.showComponentValues}
            onChange={(v) => updateSettings({ showComponentValues: v })}
          />
          <Toggle
            label="Show terminal labels"
            description="Display a/b labels on each component's terminals."
            checked={settings.showTerminalLabels}
            onChange={(v) => updateSettings({ showTerminalLabels: v })}
          />
        </SettingsCard>

        {/* Data */}
        <SettingsCard icon={Save} title="Data & storage">
          <div className="rounded-md border border-[#06B6D4]/30 bg-[#06B6D4]/5 p-3 text-[11px] text-slate-400">
            Circuits and analysis sessions are saved to <span className="cx-mono text-slate-300">localStorage</span> on this device.
            Part 2 will introduce optional Supabase sync so data follows your account across devices.
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              onClick={() => {
                updateSettings({ ...DEFAULT_SETTINGS });
                toast.success("Settings reset to defaults.");
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#263449] bg-[#0B1120] px-3 py-2 text-xs font-medium text-slate-300 hover:border-[#38BDF8]/30 hover:text-[#38BDF8]"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset to defaults
            </button>
          </div>
        </SettingsCard>

        <div className="flex items-center gap-2 rounded-md border border-emerald-500/20 bg-emerald-500/5 p-3 text-[11px] text-emerald-300/80">
          <Check className="h-3.5 w-3.5" /> Settings saved automatically.
        </div>

        {/* Backend diagnostics */}
        <SettingsCard icon={Server} title="Backend diagnostics">
          <div className="flex items-center justify-between">
            <div className="text-[11px] text-slate-400">
              Verifies that the frontend can reach the Python FastAPI solver backend.
            </div>
            <button
              onClick={runHealthCheck}
              disabled={checking}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#263449] bg-[#0B1120] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:border-[#38BDF8]/30 hover:text-[#38BDF8] disabled:opacity-50"
            >
              {checking ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Re-check
            </button>
          </div>
          {health && (
            <div
              className={cn(
                "rounded-md border p-3",
                health.reachable
                  ? "border-emerald-500/30 bg-emerald-500/5"
                  : "border-red-500/30 bg-red-500/5",
              )}
            >
              <div className="flex items-center gap-2 text-sm font-semibold">
                {health.reachable ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <XCircle className="h-4 w-4 text-red-400" />
                )}
                <span className={health.reachable ? "text-emerald-400" : "text-red-400"}>
                  {health.reachable ? "Backend reachable" : "Backend unreachable"}
                </span>
              </div>
              {health.reachable ? (
                <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
                  <div className="flex justify-between border-b border-[#263449] pb-1">
                    <span className="text-slate-500">Service</span>
                    <span className="cx-mono text-slate-300">{health.service}</span>
                  </div>
                  <div className="flex justify-between border-b border-[#263449] pb-1">
                    <span className="text-slate-500">Version</span>
                    <span className="cx-mono text-slate-300">{health.version}</span>
                  </div>
                  <div className="flex justify-between border-b border-[#263449] pb-1">
                    <span className="text-slate-500">Methods</span>
                    <span className="cx-mono text-slate-300">{health.methods_count ?? "?"}</span>
                  </div>
                  <div className="flex justify-between border-b border-[#263449] pb-1">
                    <span className="text-slate-500">Millman excluded</span>
                    <span className="cx-mono text-emerald-400">
                      {health.millman_included === false ? "✓ yes" : health.millman_included === true ? "✗ no" : "?"}
                    </span>
                  </div>
                  <div className="col-span-2 flex justify-between">
                    <span className="text-slate-500">Backend URL</span>
                    <span className="cx-mono text-slate-400 text-[10px] truncate max-w-[200px]">{health.url}</span>
                  </div>
                </div>
              ) : (
                <div className="mt-2 text-[11px] text-red-300/90">
                  {health.error}
                  <div className="mt-2 text-slate-400">
                    The frontend cannot reach the solver backend. Make sure:
                    <ol className="ml-4 mt-1 list-decimal space-y-0.5">
                      <li>The backend is running: <code className="cx-mono text-slate-300">cd backend && bash start.sh</code></li>
                      <li>Or set <code className="cx-mono text-slate-300">NEXT_PUBLIC_BACKEND_URL</code> in <code className="cx-mono text-slate-300">.env.local</code></li>
                    </ol>
                  </div>
                </div>
              )}
            </div>
          )}
        </SettingsCard>
      </div>
    </div>
  );
}

function SettingsCard({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Sliders;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-[#263449] bg-[#0F172A] p-4">
      <div className="flex items-center gap-2 border-b border-[#263449] pb-3">
        <Icon className="h-4 w-4 text-[#38BDF8]" />
        <div className="text-sm font-semibold text-slate-200">{title}</div>
      </div>
      <div className="mt-3 space-y-3">{children}</div>
    </div>
  );
}

function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-[#263449] pb-3 last:border-0 last:pb-0">
      <div>
        <div className="text-xs font-medium text-slate-200">{label}</div>
        <div className="text-[10px] text-slate-500">{description}</div>
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onChange}
        className="data-[state=checked]:bg-[#38BDF8]"
      />
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <label className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
      {children}
    </label>
  );
}
