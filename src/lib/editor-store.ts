"use client";

import { create } from "zustand";
import type {
  Circuit,
  CircuitComponent,
  CircuitConnection,
  EditorTool,
  EditorView,
} from "@/types/circuit";
import { refreshTerminals, snap, createComponent } from "@/lib/circuit/defaults";
import {
  loadCircuits,
  upsertCircuit,
  deleteCircuit as removeCircuit,
  type AppSettings,
  loadSettings,
  saveSettings,
  DEFAULT_SETTINGS,
} from "@/lib/storage/persistence";

/**
 * Editor store — holds the working circuit and the editor UI state,
 * plus undo/redo history and the saved-circuit library.
 *
 * Kept as a single store so the editor, properties panel and saved
 * circuits page all share one source of truth.
 */

interface EditorState {
  // working document
  circuit: Circuit;
  dirty: boolean;

  // editor UI
  tool: EditorTool;
  view: EditorView;
  selectedId: string | null;
  // wire-drafting state
  wireDraftFrom: { componentId: string; terminalId: string; x: number; y: number } | null;
  wireDraftTo: { x: number; y: number } | null;

  // history
  past: Circuit[];
  future: Circuit[];

  // saved library
  library: Circuit[];

  // settings
  settings: AppSettings;

  // actions
  newCircuit: (name?: string) => void;
  loadCircuit: (id: string) => void;
  saveCurrent: () => void;
  deleteSaved: (id: string) => void;
  refreshLibrary: () => void;

  setTool: (t: EditorTool) => void;
  setView: (v: Partial<EditorView>) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetView: () => void;

  addComponent: (kind: CircuitComponent["kind"], x: number, y: number) => void;
  moveComponent: (id: string, x: number, y: number) => void;
  rotateComponent: (id: string) => void;
  selectComponent: (id: string | null) => void;
  updateComponent: (id: string, patch: Partial<CircuitComponent>) => void;
  removeComponent: (id: string) => void;
  clearCanvas: () => void;

  startWire: (componentId: string, terminalId: string, x: number, y: number) => void;
  updateWireDraft: (x: number, y: number) => void;
  cancelWire: () => void;
  finishWire: (componentId: string, terminalId: string, x: number, y: number) => void;
  removeConnection: (id: string) => void;

  undo: () => void;
  redo: () => void;

  updateSettings: (patch: Partial<AppSettings>) => void;
}

function blankCircuit(name = "Untitled Circuit"): Circuit {
  const now = Date.now();
  return {
    id:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `c_${now}_${Math.random().toString(36).slice(2, 9)}`,
    name,
    components: [],
    connections: [],
    nodes: [],
    createdAt: now,
    updatedAt: now,
    savedMethods: [],
  };
}

function pushHistory(state: EditorState): Partial<EditorState> {
  return {
    past: [...state.past, state.circuit].slice(-50),
    future: [],
  };
}

export const useEditor = create<EditorState>((set, get) => ({
  circuit: blankCircuit(),
  dirty: false,
  tool: "select",
  view: { zoom: 1, panX: 0, panY: 0 },
  selectedId: null,
  wireDraftFrom: null,
  wireDraftTo: null,
  past: [],
  future: [],
  library: [],
  settings: DEFAULT_SETTINGS,

  newCircuit: (name) => {
    set({
      circuit: blankCircuit(name),
      dirty: false,
      selectedId: null,
      past: [],
      future: [],
      wireDraftFrom: null,
      wireDraftTo: null,
      tool: "select",
      view: { zoom: 1, panX: 0, panY: 0 },
    });
  },

  loadCircuit: (id) => {
    const all = loadCircuits();
    const found = all.find((c) => c.id === id);
    if (!found) return;
    set({
      circuit: JSON.parse(JSON.stringify(found)),
      dirty: false,
      selectedId: null,
      past: [],
      future: [],
      wireDraftFrom: null,
      wireDraftTo: null,
      tool: "select",
      view: { zoom: 1, panX: 0, panY: 0 },
    });
  },

  saveCurrent: () => {
    const c = get().circuit;
    upsertCircuit(c);
    get().refreshLibrary();
    set({ dirty: false });
  },

  deleteSaved: (id) => {
    removeCircuit(id);
    get().refreshLibrary();
  },

  refreshLibrary: () => {
    set({ library: loadCircuits() });
  },

  setTool: (t) => set({ tool: t, selectedId: t === "wire" ? null : get().selectedId }),
  setView: (v) => set({ view: { ...get().view, ...v } }),
  zoomIn: () =>
    set({ view: { ...get().view, zoom: Math.min(2.5, get().view.zoom * 1.2) } }),
  zoomOut: () =>
    set({ view: { ...get().view, zoom: Math.max(0.4, get().view.zoom / 1.2) } }),
  resetView: () => set({ view: { zoom: 1, panX: 0, panY: 0 } }),

  addComponent: (kind, x, y) => {
    const state = get();
    const grid = state.settings.snapToGrid ? state.settings.editorGridSize : 1;
    const sx = snap(x, grid);
    const sy = snap(y, grid);
    const comp = createComponent(kind, sx, sy, state.circuit.components);
    set({
      ...pushHistory(state),
      circuit: {
        ...state.circuit,
        components: [...state.circuit.components, comp],
        updatedAt: Date.now(),
      },
      selectedId: comp.id,
      dirty: true,
    });
  },

  moveComponent: (id, x, y) => {
    const state = get();
    const grid = state.settings.snapToGrid ? state.settings.editorGridSize : 1;
    const sx = snap(x, grid);
    const sy = snap(y, grid);
    set({
      ...pushHistory(state),
      circuit: {
        ...state.circuit,
        components: state.circuit.components.map((c) =>
          c.id === id ? refreshTerminals({ ...c, x: sx, y: sy }) : c,
        ),
        updatedAt: Date.now(),
      },
      dirty: true,
    });
  },

  rotateComponent: (id) => {
    const state = get();
    set({
      ...pushHistory(state),
      circuit: {
        ...state.circuit,
        components: state.circuit.components.map((c) =>
          c.id === id
            ? refreshTerminals({
                ...c,
                orientation: c.orientation === "horizontal" ? "vertical" : "horizontal",
              })
            : c,
        ),
        updatedAt: Date.now(),
      },
      dirty: true,
    });
  },

  selectComponent: (id) => set({ selectedId: id }),

  updateComponent: (id, patch) => {
    const state = get();
    set({
      ...pushHistory(state),
      circuit: {
        ...state.circuit,
        components: state.circuit.components.map((c) =>
          c.id === id ? refreshTerminals({ ...c, ...patch }) : c,
        ),
        updatedAt: Date.now(),
      },
      dirty: true,
    });
  },

  removeComponent: (id) => {
    const state = get();
    set({
      ...pushHistory(state),
      circuit: {
        ...state.circuit,
        components: state.circuit.components.filter((c) => c.id !== id),
        connections: state.circuit.connections.filter(
          (cn) => cn.from.componentId !== id && cn.to.componentId !== id,
        ),
        updatedAt: Date.now(),
      },
      selectedId: state.selectedId === id ? null : state.selectedId,
      dirty: true,
    });
  },

  clearCanvas: () => {
    const state = get();
    set({
      ...pushHistory(state),
      circuit: {
        ...state.circuit,
        components: [],
        connections: [],
        nodes: [],
        updatedAt: Date.now(),
      },
      selectedId: null,
      wireDraftFrom: null,
      wireDraftTo: null,
      dirty: true,
    });
  },

  startWire: (componentId, terminalId, x, y) =>
    set({ wireDraftFrom: { componentId, terminalId, x, y }, wireDraftTo: { x, y } }),

  updateWireDraft: (x, y) => set({ wireDraftTo: { x, y } }),

  cancelWire: () => set({ wireDraftFrom: null, wireDraftTo: null }),

  finishWire: (componentId, terminalId, x, y) => {
    const state = get();
    const from = state.wireDraftFrom;
    if (!from) return;
    if (from.componentId === componentId && from.terminalId === terminalId) {
      set({ wireDraftFrom: null, wireDraftTo: null });
      return;
    }
    const conn: CircuitConnection = {
      id:
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `cn_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      from: { componentId: from.componentId, terminalId: from.terminalId },
      to: { componentId, terminalId },
      waypoints: [
        { x: from.x, y: from.y },
        { x, y },
      ],
    };
    set({
      ...pushHistory(state),
      circuit: {
        ...state.circuit,
        connections: [...state.circuit.connections, conn],
        updatedAt: Date.now(),
      },
      wireDraftFrom: null,
      wireDraftTo: null,
      dirty: true,
    });
  },

  removeConnection: (id) => {
    const state = get();
    set({
      ...pushHistory(state),
      circuit: {
        ...state.circuit,
        connections: state.circuit.connections.filter((c) => c.id !== id),
        updatedAt: Date.now(),
      },
      dirty: true,
    });
  },

  undo: () => {
    const state = get();
    if (state.past.length === 0) return;
    const prev = state.past[state.past.length - 1];
    set({
      circuit: prev,
      past: state.past.slice(0, -1),
      future: [state.circuit, ...state.future].slice(0, 50),
      dirty: true,
      selectedId: null,
    });
  },

  redo: () => {
    const state = get();
    if (state.future.length === 0) return;
    const next = state.future[0];
    set({
      circuit: next,
      past: [...state.past, state.circuit].slice(-50),
      future: state.future.slice(1),
      dirty: true,
      selectedId: null,
    });
  },

  updateSettings: (patch) => {
    const next = { ...get().settings, ...patch };
    saveSettings(next);
    set({ settings: next });
  },
}));

// Initialise library + settings on the client.
if (typeof window !== "undefined") {
  const s = useEditor.getState();
  s.refreshLibrary();
  s.settings = loadSettings();
}
