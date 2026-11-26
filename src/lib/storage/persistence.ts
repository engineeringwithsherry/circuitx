import type { Circuit, AnalysisSession } from "@/types/circuit";

/**
 * Thin persistence layer.
 *
 * Part 1 uses localStorage so the app works without a backend.
 * The data shape is intentionally close to the planned Supabase
 * tables (`circuits`, `analysis_sessions`) so Part 2 can swap the
 * implementation without touching the rest of the codebase.
 *
 * Supabase mapping (future):
 *   circuits            → table "circuits" (id, name, components JSONB,
 *                         connections JSONB, nodes JSONB, created_at, updated_at)
 *   analysisSessions    → table "analysis_sessions"
 */

const CIRCUITS_KEY = "circuitx.circuits.v1";
const SESSIONS_KEY = "circuitx.sessions.v1";
const SETTINGS_KEY = "circuitx.settings.v1";

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

// --- Circuits ---------------------------------------------------------------

export function loadCircuits(): Circuit[] {
  if (typeof window === "undefined") return [];
  return safeParse<Circuit[]>(localStorage.getItem(CIRCUITS_KEY), []);
}

export function saveCircuits(circuits: Circuit[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(CIRCUITS_KEY, JSON.stringify(circuits));
}

export function upsertCircuit(circuit: Circuit): Circuit[] {
  const all = loadCircuits();
  const idx = all.findIndex((c) => c.id === circuit.id);
  const updated: Circuit = { ...circuit, updatedAt: Date.now() };
  if (idx >= 0) all[idx] = updated;
  else all.unshift(updated);
  saveCircuits(all);
  return all;
}

export function deleteCircuit(id: string): Circuit[] {
  const all = loadCircuits().filter((c) => c.id !== id);
  saveCircuits(all);
  return all;
}

// --- Analysis sessions ------------------------------------------------------

export function loadSessions(): AnalysisSession[] {
  if (typeof window === "undefined") return [];
  return safeParse<AnalysisSession[]>(localStorage.getItem(SESSIONS_KEY), []);
}

export function saveSessions(sessions: AnalysisSession[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
}

export function upsertSession(session: AnalysisSession): AnalysisSession[] {
  const all = loadSessions();
  const idx = all.findIndex((s) => s.id === session.id);
  const updated: AnalysisSession = { ...session, updatedAt: Date.now() };
  if (idx >= 0) all[idx] = updated;
  else all.unshift(updated);
  saveSessions(all);
  return all;
}

export function deleteSession(id: string): AnalysisSession[] {
  const all = loadSessions().filter((s) => s.id !== id);
  saveSessions(all);
  return all;
}

// --- App settings -----------------------------------------------------------

export interface AppSettings {
  defaultSolutionStyle: "detailed" | "exam" | "quick";
  gridVisible: boolean;
  snapToGrid: boolean;
  editorGridSize: number;
  showComponentValues: boolean;
  showTerminalLabels: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  defaultSolutionStyle: "detailed",
  gridVisible: true,
  snapToGrid: true,
  editorGridSize: 20,
  showComponentValues: true,
  showTerminalLabels: false,
};

export function loadSettings(): AppSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  return {
    ...DEFAULT_SETTINGS,
    ...safeParse<Partial<AppSettings>>(localStorage.getItem(SETTINGS_KEY), {}),
  };
}

export function saveSettings(settings: AppSettings): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

// --- Analysis results (Part 2) ---------------------------------------------
// Stored separately from sessions so a session can hold a large solution
// document without bloating the session list view.

const RESULTS_KEY = "circuitx.results.v1";

export function loadResult(sessionId: string): unknown | null {
  if (typeof window === "undefined") return null;
  const all = safeParse<Record<string, unknown>>(localStorage.getItem(RESULTS_KEY), {});
  return all[sessionId] ?? null;
}

export function saveResult(sessionId: string, result: unknown): void {
  if (typeof window === "undefined") return;
  const all = safeParse<Record<string, unknown>>(localStorage.getItem(RESULTS_KEY), {});
  all[sessionId] = result;
  localStorage.setItem(RESULTS_KEY, JSON.stringify(all));
}

export function deleteResult(sessionId: string): void {
  if (typeof window === "undefined") return;
  const all = safeParse<Record<string, unknown>>(localStorage.getItem(RESULTS_KEY), {});
  delete all[sessionId];
  localStorage.setItem(RESULTS_KEY, JSON.stringify(all));
}
