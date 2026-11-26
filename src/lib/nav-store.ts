"use client";

import { create } from "zustand";

export type PageId =
  | "dashboard"
  | "new-analysis"
  | "editor"
  | "upload"
  | "methods"
  | "compare"
  | "saved-circuits"
  | "learning"
  | "practice"
  | "sharing"
  | "about"
  | "settings";

export const PAGE_TITLES: Record<PageId, string> = {
  dashboard: "Dashboard",
  "new-analysis": "New Analysis",
  editor: "Circuit Editor",
  upload: "Image to Circuit",
  methods: "Analysis Methods",
  compare: "Compare Methods",
  "saved-circuits": "Saved Circuits",
  learning: "Learning Center",
  practice: "Practice Mode",
  sharing: "Circuit Sharing",
  about: "About Project",
  settings: "Settings",
};

interface NavState {
  page: PageId;
  /** Optional payload (e.g. circuit id to open in editor). */
  params: Record<string, string>;
  setPage: (page: PageId, params?: Record<string, string>) => void;
  /** Mobile sidebar open state. */
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
}

export const useNav = create<NavState>((set) => ({
  page: "dashboard",
  params: {},
  setPage: (page, params = {}) => set({ page, params, mobileOpen: false }),
  mobileOpen: false,
  setMobileOpen: (open) => set({ mobileOpen: open }),
}));
