"use client";

import { Bell, Menu, Search, ChevronRight, User, CircleUser, Info } from "lucide-react";
import { useNav, PAGE_TITLES } from "@/lib/nav-store";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function TopBar() {
  const { page, setMobileOpen, setPage } = useNav();
  const title = PAGE_TITLES[page];

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-[#263449] bg-[#0B1120]/90 px-4 backdrop-blur-md">
      <button
        onClick={() => setMobileOpen(true)}
        className="rounded p-1.5 text-slate-400 hover:bg-[#1E293B] hover:text-slate-100 lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="h-5 w-5" />
      </button>

      <div className="hidden items-center gap-1.5 text-xs text-slate-500 sm:flex">
        <span className="font-medium text-[#38BDF8]">CIRCUITX</span>
        <ChevronRight className="h-3 w-3" />
        <span className="font-medium text-slate-300">{title}</span>
      </div>

      <div className="ml-auto flex items-center gap-2">
        <div className="hidden items-center gap-2 rounded-md border border-[#263449] bg-[#0F172A] px-2.5 py-1.5 md:flex">
          <Search className="h-3.5 w-3.5 text-slate-500" />
          <input
            placeholder="Search circuits, methods…"
            className="w-44 bg-transparent text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none lg:w-56"
          />
          <kbd className="hidden rounded border border-[#263449] bg-[#1E293B] px-1 text-[9px] text-slate-500 lg:inline">
            ⌘K
          </kbd>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="relative rounded-md p-1.5 text-slate-400 hover:bg-[#1E293B] hover:text-slate-100">
              <Bell className="h-4 w-4" />
              <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[#06B6D4]" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72 border-[#263449] bg-[#0F172A] text-slate-200">
            <DropdownMenuLabel className="text-xs text-slate-400">Notifications</DropdownMenuLabel>
            <DropdownMenuSeparator className="bg-[#263449]" />
            <DropdownMenuItem className="text-xs text-slate-300 focus:bg-[#1E293B] focus:text-slate-100">
              <div className="flex flex-col gap-0.5">
                <span className="text-[#38BDF8]">Editor autosave ready</span>
                <span className="text-[10px] text-slate-500">Circuits persist locally between sessions.</span>
              </div>
            </DropdownMenuItem>
            <DropdownMenuItem className="text-xs text-slate-300 focus:bg-[#1E293B] focus:text-slate-100">
              <div className="flex flex-col gap-0.5">
                <span className="text-[#06B6D4]">Part 2 roadmap</span>
                <span className="text-[10px] text-slate-500">Solver engine, node detection, image recognition.</span>
              </div>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center gap-2 rounded-md border border-[#263449] bg-[#0F172A] px-2 py-1 text-slate-300 hover:border-[#38BDF8]/40 hover:text-slate-100">
              <div className="flex h-6 w-6 items-center justify-center rounded-sm bg-gradient-to-br from-[#38BDF8] to-[#06B6D4] text-[10px] font-bold text-[#0B1120]">
                SA
              </div>
              <div className="hidden text-left leading-tight sm:block">
                <div className="text-[11px] font-medium text-slate-200">Shahram Anwar</div>
                <div className="text-[9px] text-slate-500">CSE · Sukkur IBA</div>
              </div>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60 border-[#263449] bg-[#0F172A] text-slate-200">
            <DropdownMenuLabel className="flex items-center gap-2 text-xs">
              <CircleUser className="h-4 w-4 text-[#38BDF8]" />
              <div>
                <div className="font-medium text-slate-100">Shahram Anwar</div>
                <div className="text-[10px] text-slate-500">3rd Semester · CSE</div>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator className="bg-[#263449]" />
            <DropdownMenuItem className="text-xs focus:bg-[#1E293B] focus:text-slate-100" onClick={() => setPage("settings")}>
              <User className="mr-2 h-3.5 w-3.5" /> Settings
            </DropdownMenuItem>
            <DropdownMenuItem className="text-xs focus:bg-[#1E293B] focus:text-slate-100" onClick={() => setPage("about")}>
              <Info className="mr-2 h-3.5 w-3.5" /> About Project
            </DropdownMenuItem>
            <DropdownMenuSeparator className="bg-[#263449]" />
            <DropdownMenuItem className="text-xs text-slate-500 focus:bg-[#1E293B]" disabled>
              Sign out (Part 2)
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}


