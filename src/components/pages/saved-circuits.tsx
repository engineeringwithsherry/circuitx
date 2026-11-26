"use client";

import { useEffect, useState } from "react";
import {
  Save,
  CircuitBoard,
  Pencil,
  Trash2,
  Plus,
  Search,
  Calendar,
  FunctionSquare,
  AlertCircle,
  FlaskConical,
} from "lucide-react";
import { useEditor } from "@/lib/editor-store";
import { useNav } from "@/lib/nav-store";
import { loadCircuits, deleteCircuit, upsertCircuit } from "@/lib/storage/persistence";
import { getMethod } from "@/lib/circuit/defaults";
import { SAMPLE_CIRCUITS, getSampleCircuit } from "@/lib/circuit/samples";
import type { Circuit } from "@/types/circuit";
import { SectionHeader } from "@/components/shared/section-header";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export function SavedCircuitsPage() {
  const { refreshLibrary, loadCircuit, newCircuit } = useEditor();
  const { setPage } = useNav();
  const [circuits, setCircuits] = useState<Circuit[]>([]);
  const [query, setQuery] = useState("");

  useEffect(() => {
    refreshLibrary();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCircuits(loadCircuits());
  }, [refreshLibrary]);

  function refresh() {
    setCircuits(loadCircuits());
  }

  const filtered = circuits.filter((c) =>
    c.name.toLowerCase().includes(query.toLowerCase()),
  );

  function handleOpen(c: Circuit) {
    loadCircuit(c.id);
    setPage("editor");
  }
  function handleEdit(c: Circuit) {
    loadCircuit(c.id);
    setPage("editor");
  }
  function handleDelete(c: Circuit) {
    deleteCircuit(c.id);
    refresh();
    refreshLibrary();
    toast.success(`"${c.name}" deleted.`);
  }

  function handleLoadSample(sampleId: string) {
    const c = getSampleCircuit(sampleId);
    if (!c) return;
    upsertCircuit(c);
    refresh();
    refreshLibrary();
    loadCircuit(c.id);
    toast.success(`Loaded sample circuit "${c.name}".`);
    setPage("editor");
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <SectionHeader
        icon={Save}
        title="Saved Circuits"
        description="Your local circuit library. Solving is live — load a sample or build your own."
        eyebrow="Library"
        actions={
          <button
            onClick={() => {
              newCircuit();
              setPage("editor");
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#38BDF8] px-3 py-1.5 text-[11px] font-semibold text-[#0B1120] hover:bg-[#06B6D4]"
          >
            <Plus className="h-3.5 w-3.5" /> New Circuit
          </button>
        }
      />

      <div className="mt-4 flex items-center gap-2 rounded-md border border-[#263449] bg-[#0F172A] px-3 py-2">
        <Search className="h-3.5 w-3.5 text-slate-500" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search circuits by name…"
          className="flex-1 bg-transparent text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none"
        />
        <span className="text-[10px] text-slate-500">{filtered.length} / {circuits.length}</span>
      </div>

      {circuits.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-[#263449] bg-[#0F172A] p-10 text-center">
          <CircuitBoard className="mx-auto h-10 w-10 text-slate-600" />
          <div className="mt-2 text-sm font-medium text-slate-300">No saved circuits yet</div>
          <div className="mt-1 text-xs text-slate-500">
            Build a circuit in the editor and click Save to add it to your library.
          </div>
          <button
            onClick={() => {
              newCircuit();
              setPage("editor");
            }}
            className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#38BDF8] px-3 py-2 text-xs font-semibold text-[#0B1120] hover:bg-[#06B6D4]"
          >
            <Plus className="h-3.5 w-3.5" /> Open Editor
          </button>
        </div>
      ) : (
        <div className="mt-5 overflow-hidden rounded-lg border border-[#263449]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0F172A] text-[10px] uppercase tracking-[0.15em] text-slate-500">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Circuit</th>
                <th className="hidden px-3 py-2.5 font-semibold sm:table-cell">Components</th>
                <th className="hidden px-3 py-2.5 font-semibold md:table-cell">Last modified</th>
                <th className="hidden px-3 py-2.5 font-semibold lg:table-cell">Methods</th>
                <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#263449]">
              {filtered.map((c) => (
                <tr key={c.id} className="bg-[#0B1120] hover:bg-[#111827]">
                  <td className="px-3 py-2.5">
                    <div className="font-medium text-slate-200">{c.name}</div>
                    <div className="text-[10px] text-slate-500 cx-mono">{c.id.slice(0, 8)}</div>
                  </td>
                  <td className="hidden px-3 py-2.5 sm:table-cell">
                    <span className="cx-mono text-slate-300">{c.components.length}</span>
                    <span className="text-slate-600"> · {c.connections.length} conn</span>
                  </td>
                  <td className="hidden px-3 py-2.5 text-slate-400 md:table-cell">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3 text-slate-600" />
                      {new Date(c.updatedAt).toLocaleDateString()}
                    </span>
                  </td>
                  <td className="hidden px-3 py-2.5 lg:table-cell">
                    {c.savedMethods.length === 0 ? (
                      <span className="text-[10px] text-slate-600">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {c.savedMethods.slice(0, 3).map((id) => (
                          <span
                            key={id}
                            className="rounded border border-[#263449] bg-[#1E293B] px-1.5 py-0.5 text-[9px] text-slate-400"
                          >
                            {getMethod(id)?.name ?? id}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => handleOpen(c)}
                        className="rounded p-1.5 text-slate-400 hover:bg-[#1E293B] hover:text-[#38BDF8]"
                        title="Open"
                      >
                        <CircuitBoard className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => handleEdit(c)}
                        className="rounded p-1.5 text-slate-400 hover:bg-[#1E293B] hover:text-[#38BDF8]"
                        title="Edit"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <button
                            className="rounded p-1.5 text-slate-400 hover:bg-[#1E293B] hover:text-red-400"
                            title="Delete"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </AlertDialogTrigger>
                        <AlertDialogContent className="border-[#263449] bg-[#0F172A] text-slate-200">
                          <AlertDialogHeader>
                            <AlertDialogTitle className="flex items-center gap-2 text-slate-100">
                              <AlertCircle className="h-4 w-4 text-red-400" /> Delete "{c.name}"?
                            </AlertDialogTitle>
                            <AlertDialogDescription className="text-slate-400">
                              This permanently removes the circuit and all its connections from your local library. This action cannot be undone.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel className="border-[#263449] bg-[#0B1120] text-slate-300 hover:bg-[#1E293B]">
                              Cancel
                            </AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => handleDelete(c)}
                              className="bg-red-500 text-white hover:bg-red-600"
                            >
                              Delete
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Sample circuits */}
      <div className="mt-8">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <FlaskConical className="h-4 w-4 text-[#06B6D4]" /> Sample circuits
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Hand-verified circuits you can load to try the solver immediately.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {SAMPLE_CIRCUITS.map((s) => (
            <button
              key={s.id}
              onClick={() => handleLoadSample(s.id)}
              className="group rounded-lg border border-[#263449] bg-[#0F172A] p-3 text-left transition hover:border-[#06B6D4]/40 hover:bg-[#111827]"
            >
              <div className="text-xs font-semibold text-slate-200">{s.name}</div>
              <div className="mt-1 text-[10px] leading-relaxed text-slate-500">
                {s.description}
              </div>
              <div className="mt-2 text-[10px] font-medium text-[#06B6D4] opacity-0 transition group-hover:opacity-100">
                Load →
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
