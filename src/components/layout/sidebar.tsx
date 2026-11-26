"use client";

import {
  LayoutDashboard,
  PlusCircle,
  CircuitBoard,
  ImageUp,
  FunctionSquare,
  GitCompareArrows,
  Save,
  GraduationCap,
  Info,
  Settings,
  Zap,
  X,
  Dumbbell,
  Share2,
} from "lucide-react";
import { useNav, type PageId } from "@/lib/nav-store";
import { cn } from "@/lib/utils";

interface NavItem {
  id: PageId;
  label: string;
  icon: typeof LayoutDashboard;
  group: string;
}

const NAV: NavItem[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, group: "Overview" },
  { id: "new-analysis", label: "New Analysis", icon: PlusCircle, group: "Workspace" },
  { id: "editor", label: "Circuit Editor", icon: CircuitBoard, group: "Workspace" },
  { id: "upload", label: "Image to Circuit", icon: ImageUp, group: "Workspace" },
  { id: "methods", label: "Analysis Methods", icon: FunctionSquare, group: "Reference" },
  { id: "compare", label: "Compare Methods", icon: GitCompareArrows, group: "Reference" },
  { id: "saved-circuits", label: "Saved Circuits", icon: Save, group: "Library" },
  { id: "learning", label: "Learning Center", icon: GraduationCap, group: "Library" },
  { id: "practice", label: "Practice Mode", icon: Dumbbell, group: "Library" },
  { id: "sharing", label: "Circuit Sharing", icon: Share2, group: "Library" },
  { id: "about", label: "About Project", icon: Info, group: "System" },
  { id: "settings", label: "Settings", icon: Settings, group: "System" },
];

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const { page, setPage } = useNav();
  const groups = Array.from(new Set(NAV.map((n) => n.group)));

  return (
    <nav className="flex flex-col gap-5 px-3 py-4">
      {groups.map((g) => (
        <div key={g}>
          <div className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
            {g}
          </div>
          <div className="flex flex-col gap-0.5">
            {NAV.filter((n) => n.group === g).map((item) => {
              const active = page === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setPage(item.id);
                    onNavigate?.();
                  }}
                  className={cn(
                    "group relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-all",
                    active
                      ? "bg-[#38BDF8]/10 text-[#38BDF8]"
                      : "text-slate-400 hover:bg-[#1E293B] hover:text-slate-200",
                  )}
                >
                  {active && (
                    <span className="absolute left-0 top-1/2 h-5 w-[2px] -translate-y-1/2 rounded-r bg-[#38BDF8]" />
                  )}
                  <Icon className={cn("h-4 w-4 shrink-0", active ? "text-[#38BDF8]" : "text-slate-500 group-hover:text-slate-300")} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5 border-b border-[#263449] px-4 py-3.5">
      <div className="relative flex h-8 w-8 items-center justify-center rounded-md border border-[#38BDF8]/40 bg-[#0B1120]">
        <Zap className="h-4 w-4 text-[#38BDF8]" />
        <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-[#06B6D4] cx-pulse-soft" />
      </div>
      <div className="leading-tight">
        <div className="text-sm font-bold tracking-[0.18em] text-slate-100">CIRCUITX</div>
        <div className="text-[9px] uppercase tracking-[0.2em] text-slate-500">Circuit Analysis</div>
      </div>
    </div>
  );
}

export function Sidebar() {
  return (
    <aside className="hidden w-60 shrink-0 flex-col border-r border-[#263449] bg-[#0F172A] lg:flex">
      <Brand />
      <div className="cx-scroll flex-1 overflow-y-auto">
        <NavList />
      </div>
      <div className="border-t border-[#263449] px-4 py-3">
        <div className="text-[10px] text-slate-500">
          <div className="font-medium text-slate-400">Part 1 · Foundation</div>
          <div className="mt-0.5">v0.1.0 · build 2026.11</div>
        </div>
      </div>
    </aside>
  );
}

export function MobileDrawer() {
  const { mobileOpen, setMobileOpen } = useNav();
  if (!mobileOpen) return null;
  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={() => setMobileOpen(false)}
      />
      <aside className="absolute left-0 top-0 h-full w-72 border-r border-[#263449] bg-[#0F172A] shadow-2xl">
        <div className="flex items-center justify-between">
          <Brand />
          <button
            onClick={() => setMobileOpen(false)}
            className="mr-3 rounded p-1.5 text-slate-400 hover:bg-[#1E293B] hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="cx-scroll h-[calc(100%-57px)] overflow-y-auto">
          <NavList onNavigate={() => setMobileOpen(false)} />
        </div>
      </aside>
    </div>
  );
}
