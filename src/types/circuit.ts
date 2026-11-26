// CIRCUITX — Core circuit data model
// Part 1: structured representation for the editor, analysis workflow,
// and future node/branch identification in Part 2.

/** All component kinds supported by the CIRCUITX editor. */
export type ComponentKind =
  | "resistor"
  | "dc_voltage_source"
  | "dc_current_source"
  | "ground"
  | "wire"
  | "junction"
  | "open_terminal"
  // Part 3 — dependent sources
  | "vcvs" // Voltage-Controlled Voltage Source
  | "ccvs" // Current-Controlled Voltage Source
  | "vccs" // Voltage-Controlled Current Source
  | "cccs"; // Current-Controlled Current Source

/** Geometric orientation of a component on the canvas. */
export type Orientation = "horizontal" | "vertical";

/** Polarity marker direction for sources. */
export type Polarity = "normal" | "reversed";

/** Current-flow direction for current sources. */
export type CurrentDirection = "up" | "down" | "left" | "right";

/** A single component instance placed on the canvas. */
export interface CircuitComponent {
  /** Stable unique identifier (uuid). */
  id: string;
  kind: ComponentKind;
  /** User-visible label, e.g. "R1", "V1", "I1". */
  label: string;
  /** Canvas position in editor units (grid-aligned). */
  x: number;
  y: number;
  orientation: Orientation;
  /** Resistance in ohms (resistors only). */
  resistance?: number;
  /** Voltage in volts (dc_voltage_source only). */
  voltage?: number;
  /** Current in amperes (dc_current_source only). */
  current?: number;
  polarity?: Polarity;
  direction?: CurrentDirection;
  /** Part 3 — dependent-source gain (μ for VCVS, r for CCVS, g for VCCS, β for CCCS). */
  gain?: number;
  /** Part 3 — controlling element label (e.g. "R1" or "V1") for current-controlled sources. */
  controllingComponentId?: string;
  /** Part 3 — controlling terminal pair for voltage-controlled sources (componentId+terminalId pairs). */
  controlFrom?: { componentId: string; terminalId: string };
  controlTo?: { componentId: string; terminalId: string };
  /** Connection terminals — two per component (a, b). */
  terminals: [Terminal, Terminal];
  /** Optional user note. */
  note?: string;
}

/** A connection terminal belonging to a component. */
export interface Terminal {
  /** Local identifier within the component, e.g. "a" or "b". */
  id: string;
  /** Absolute canvas position, recomputed from component x/y + orientation. */
  x: number;
  y: number;
}

/**
 * A connection between two terminals of two (possibly same) components.
 * Stored as structured data so Part 2 can derive nodes/branches.
 */
export interface CircuitConnection {
  id: string;
  /** Component id + terminal id pairs. */
  from: { componentId: string; terminalId: string };
  to: { componentId: string; terminalId: string };
  /** Intermediate polyline points (canvas coords) for routing. */
  waypoints: { x: number; y: number }[];
}

/**
 * A node is a set of electrically-common terminals.
 * Derived in Part 2 from connections; placeholder structure prepared here.
 */
export interface CircuitNode {
  id: string;
  /** Terminal references that share this node. */
  members: { componentId: string; terminalId: string }[];
  /** Optional assigned node voltage (Part 2). */
  voltage?: number;
}

/** A complete circuit document. */
export interface Circuit {
  id: string;
  name: string;
  components: CircuitComponent[];
  connections: CircuitConnection[];
  nodes: CircuitNode[];
  createdAt: number;
  updatedAt: number;
  /** Optional analysis methods previously applied. */
  savedMethods: AnalysisMethodId[];
}

// ---------------------------------------------------------------------------
// Analysis methods
// ---------------------------------------------------------------------------

export type AnalysisMethodCategory =
  | "basic"
  | "kirchhoff"
  | "techniques"
  | "theorems";

export type AnalysisMethodId =
  | "ohms_law"
  | "series"
  | "parallel"
  | "series_parallel"
  | "kcl"
  | "kvl"
  | "nodal"
  | "mesh"
  | "loop"
  | "branch_current"
  | "superposition"
  | "thevenin"
  | "norton"
  | "source_transformation"
  | "maximum_power_transfer";

export interface AnalysisMethod {
  id: AnalysisMethodId;
  name: string;
  category: AnalysisMethodCategory;
  shortDescription: string;
  formula: string;
  whenToUse: string;
  definition: string;
  purpose: string;
  explanation: string;
  exampleCircuitPlaceholder: string;
  difficulty: "fundamental" | "intermediate" | "advanced";
}

export type SolutionStyle = "detailed" | "exam" | "quick";

export interface AnalysisSession {
  id: string;
  circuitId: string;
  circuitName: string;
  methodId: AnalysisMethodId;
  solutionStyle: SolutionStyle;
  status: "draft" | "in_progress" | "completed";
  createdAt: number;
  updatedAt: number;
  /** Part 2 will populate results; Part 1 keeps this empty. */
  results?: unknown;
}

// ---------------------------------------------------------------------------
// Editor / UI state
// ---------------------------------------------------------------------------

export type EditorTool =
  | "select"
  | "pan"
  | "wire"
  | "delete";

export interface EditorView {
  zoom: number;
  panX: number;
  panY: number;
}

export interface EditorHistory {
  past: Circuit[];
  future: Circuit[];
}

// ---------------------------------------------------------------------------
// Learning center
// ---------------------------------------------------------------------------

export interface LearningTopic {
  id: string;
  title: string;
  category: string;
  difficulty: "fundamental" | "intermediate" | "advanced";
  definition: string;
  formulaPreview: string;
  summary: string;
  keyPoints: string[];
}
