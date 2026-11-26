"use client";

import type { LucideIcon } from "lucide-react";

interface SectionHeaderProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  eyebrow?: string;
}

export function SectionHeader({ icon: Icon, title, description, actions, eyebrow }: SectionHeaderProps) {
  return (
    <div className="flex flex-col gap-3 border-b border-[#263449] pb-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        {Icon && (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#263449] bg-[#0B1120] text-[#38BDF8]">
            <Icon className="h-4 w-4" />
          </div>
        )}
        <div>
          {eyebrow && (
            <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#06B6D4]">
              {eyebrow}
            </div>
          )}
          <h1 className="text-lg font-semibold text-slate-100">{title}</h1>
          {description && <p className="mt-0.5 text-sm text-slate-400">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
