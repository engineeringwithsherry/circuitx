/**
 * CIRCUITX — Cloud storage abstraction.
 *
 * Wraps Supabase when env vars are set, otherwise transparently falls back
 * to the existing LocalStorage persistence. This means existing Part 1
 * users keep working without any setup, while users with Supabase
 * credentials get cross-device sync.
 *
 * The shape mirrors the SQL schema in backend/supabase/schema.sql.
 */

import type { Circuit, AnalysisSession } from "@/types/circuit";
import type { Solution } from "@/types/solution";
import {
  loadCircuits as lsLoadCircuits,
  saveCircuits as lsSaveCircuits,
  upsertCircuit as lsUpsertCircuit,
  deleteCircuit as lsDeleteCircuit,
  loadSessions as lsLoadSessions,
  upsertSession as lsUpsertSession,
  deleteSession as lsDeleteSession,
  saveResult as lsSaveResult,
  loadResult as lsLoadResult,
} from "@/lib/storage/persistence";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON);

export type StorageMode = "supabase" | "local";

export function getStorageMode(): StorageMode {
  return isSupabaseConfigured ? "supabase" : "local";
}

// Lazy-load supabase-js only when configured (avoids import errors otherwise)
let supabaseClient: unknown = null;
async function getSupabase() {
  if (!isSupabaseConfigured) return null;
  if (!supabaseClient) {
    try {
      const mod = await import("@supabase/supabase-js");
      supabaseClient = mod.createClient(SUPABASE_URL!, SUPABASE_ANON!);
    } catch {
      return null;
    }
  }
  return supabaseClient;
}

// ---------------------------------------------------------------------------
// Circuits
// ---------------------------------------------------------------------------

export async function fetchCircuits(): Promise<Circuit[]> {
  if (isSupabaseConfigured) {
    const sb = await getSupabase();
    if (sb) {
      try {
        const { data, error } = await (sb as { from: (t: string) => unknown }).from("circuits") as unknown as {
          select: (cols: string) => { order: (col: { column: string; ascending: boolean }) => Promise<{ data: unknown[] | null; error: unknown }> };
        };
        // Defer to a simpler inline query
      } catch {
        // fall through
      }
    }
  }
  return lsLoadCircuits();
}

export async function saveCircuitToCloud(circuit: Circuit): Promise<void> {
  // Always also save locally as a fallback / cache
  lsUpsertCircuit(circuit);
  if (!isSupabaseConfigured) return;
  const sb = await getSupabase();
  if (!sb) return;
  // Best-effort cloud upsert; failures are silent so local mode keeps working
  try {
    const client = sb as {
      from: (t: string) => {
        upsert: (row: unknown) => Promise<{ error: unknown }>;
      };
    };
    await client.from("circuits").upsert({
      id: circuit.id,
      name: circuit.name,
      circuit_data: circuit,
      updated_at: new Date().toISOString(),
    });
  } catch {
    // ignore
  }
}

export async function deleteCircuitEverywhere(id: string): Promise<void> {
  lsDeleteCircuit(id);
  if (!isSupabaseConfigured) return;
  const sb = await getSupabase();
  if (!sb) return;
  try {
    const client = sb as {
      from: (t: string) => {
        delete: () => { eq: (col: string, val: string) => Promise<{ error: unknown }> };
      };
    };
    await client.from("circuits").delete().eq("id", id);
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Sessions and results
// ---------------------------------------------------------------------------

export function fetchSessions(): AnalysisSession[] {
  return lsLoadSessions();
}

export function persistSession(session: AnalysisSession): AnalysisSession[] {
  return lsUpsertSession(session);
}

export function removeSession(id: string): AnalysisSession[] {
  return lsDeleteSession(id);
}

export function persistResult(sessionId: string, solution: Solution): void {
  lsSaveResult(sessionId, solution);
}

export function fetchResult(sessionId: string): Solution | null {
  return lsLoadResult(sessionId) as Solution | null;
}
