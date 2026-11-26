import type {
  AnalysisMethod,
  AnalysisMethodId,
  ComponentKind,
  CircuitComponent,
  Orientation,
} from "@/types/circuit";

/**
 * Default electrical values and labels for new components.
 * Kept here so the editor UI stays dumb and the logic lives in lib/.
 */
export const COMPONENT_DEFAULTS: Record<
  ComponentKind,
  {
    labelPrefix: string;
    defaultLabel: string;
    defaultResistance?: number;
    defaultVoltage?: number;
    defaultCurrent?: number;
    defaultGain?: number;
  }
> = {
  resistor: { labelPrefix: "R", defaultLabel: "R", defaultResistance: 1000 },
  dc_voltage_source: {
    labelPrefix: "V",
    defaultLabel: "V",
    defaultVoltage: 12,
  },
  dc_current_source: {
    labelPrefix: "I",
    defaultLabel: "I",
    defaultCurrent: 0.5,
  },
  ground: { labelPrefix: "GND", defaultLabel: "GND" },
  wire: { labelPrefix: "W", defaultLabel: "W" },
  junction: { labelPrefix: "J", defaultLabel: "J" },
  open_terminal: { labelPrefix: "T", defaultLabel: "T" },
  // Part 3 — dependent sources
  vcvs: { labelPrefix: "E", defaultLabel: "E", defaultGain: 2 },
  ccvs: { labelPrefix: "H", defaultLabel: "H", defaultGain: 2 },
  vccs: { labelPrefix: "G", defaultLabel: "G", defaultGain: 0.5 },
  cccs: { labelPrefix: "F", defaultLabel: "F", defaultGain: 0.5 },
};

export const COMPONENT_DISPLAY: Record<
  ComponentKind,
  { name: string; symbol: string; description: string }
> = {
  resistor: {
    name: "Resistor",
    symbol: "Ω",
    description: "Linear resistance, value in ohms (Ω)",
  },
  dc_voltage_source: {
    name: "DC Voltage Source",
    symbol: "V",
    description: "Constant voltage supply, value in volts (V)",
  },
  dc_current_source: {
    name: "DC Current Source",
    symbol: "I",
    description: "Constant current supply, value in amperes (A)",
  },
  ground: {
    name: "Ground",
    symbol: "⏚",
    description: "Reference node (0 V)",
  },
  wire: {
    name: "Wire",
    symbol: "—",
    description: "Ideal conductor connecting two nodes",
  },
  junction: {
    name: "Junction",
    symbol: "●",
    description: "Electrical junction of three or more branches",
  },
  open_terminal: {
    name: "Open Terminal",
    symbol: "○",
    description: "Unconnected terminal / test point",
  },
  vcvs: {
    name: "VCVS",
    symbol: "μ",
    description: "Voltage-Controlled Voltage Source (gain μ)",
  },
  ccvs: {
    name: "CCVS",
    symbol: "r",
    description: "Current-Controlled Voltage Source (gain r, ohms)",
  },
  vccs: {
    name: "VCCS",
    symbol: "g",
    description: "Voltage-Controlled Current Source (gain g, Siemens)",
  },
  cccs: {
    name: "CCCS",
    symbol: "β",
    description: "Current-Controlled Current Source (gain β)",
  },
};

/**
 * Compute the absolute canvas position of a component's two terminals
 * given its position and orientation. Component body is 80px wide.
 */
export function computeTerminals(
  x: number,
  y: number,
  orientation: Orientation,
): [{ x: number; y: number }, { x: number; y: number }] {
  const half = 40; // half body width
  if (orientation === "horizontal") {
    return [
      { x: x - half, y },
      { x: x + half, y },
    ];
  }
  return [
    { x, y: y - half },
    { x, y: y + half },
  ];
}

let labelCounters: Record<string, number> = {};

export function resetLabelCounters() {
  labelCounters = {};
}

/** Generate the next sequential label for a component kind, e.g. R1, R2. */
export function nextLabel(kind: ComponentKind, existing: CircuitComponent[]): string {
  const prefix = COMPONENT_DEFAULTS[kind].labelPrefix;
  const used = existing
    .filter((c) => c.kind === kind)
    .map((c) => {
      const m = c.label.match(new RegExp(`^${prefix}(\\d+)$`));
      return m ? parseInt(m[1], 10) : 0;
    })
    .filter((n) => n > 0);
  const next = used.length === 0 ? 1 : Math.max(...used) + 1;
  return `${prefix}${next}`;
}

/** Build a brand-new component instance with sensible defaults. */
export function createComponent(
  kind: ComponentKind,
  x: number,
  y: number,
  existing: CircuitComponent[],
  orientation: Orientation = "horizontal",
): CircuitComponent {
  const defaults = COMPONENT_DEFAULTS[kind];
  const label = nextLabel(kind, existing);
  const [t1, t2] = computeTerminals(x, y, orientation);
  return {
    id:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${kind}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    kind,
    label,
    x,
    y,
    orientation,
    resistance: defaults.defaultResistance,
    voltage: defaults.defaultVoltage,
    current: defaults.defaultCurrent,
    gain: defaults.defaultGain,
    polarity: "normal",
    direction: "up",
    terminals: [
      { id: "a", x: t1.x, y: t1.y },
      { id: "b", x: t2.x, y: t2.y },
    ],
  };
}

/** Recompute terminal positions after a move or rotate. */
export function refreshTerminals(c: CircuitComponent): CircuitComponent {
  const [t1, t2] = computeTerminals(c.x, c.y, c.orientation);
  return {
    ...c,
    terminals: [
      { id: "a", x: t1.x, y: t1.y },
      { id: "b", x: t2.x, y: t2.y },
    ],
  };
}

/** Snap a coordinate to the editor grid (20px). */
export function snap(v: number, grid = 20): number {
  return Math.round(v / grid) * grid;
}

// ---------------------------------------------------------------------------
// Analysis methods data (15 methods, NO Millman's Theorem)
// ---------------------------------------------------------------------------

export const ANALYSIS_METHODS: AnalysisMethod[] = [
  // BASIC
  {
    id: "ohms_law",
    name: "Ohm's Law",
    category: "basic",
    shortDescription: "Relates voltage, current and resistance.",
    formula: "V = I \\cdot R",
    whenToUse:
      "Single resistor or any branch where two of V, I, R are known and the third is needed.",
    definition:
      "Ohm's Law states that the current through a conductor between two points is directly proportional to the voltage across the two points.",
    purpose:
      "Compute the third quantity among voltage, current and resistance for a single element.",
    explanation:
      "For a linear resistor, doubling the voltage doubles the current. The constant of proportionality is the resistance R.",
    exampleCircuitPlaceholder:
      "Single resistor R with a DC source V across it; current I = V / R.",
    difficulty: "fundamental",
  },
  {
    id: "series",
    name: "Series Circuits",
    category: "basic",
    shortDescription: "Single loop, same current through all elements.",
    formula: "R_{eq} = R_1 + R_2 + \\cdots + R_n",
    whenToUse:
      "Components connected end-to-end in a single current path with no junctions.",
    definition:
      "A series circuit has only one path for current; the same current flows through every element.",
    purpose: "Find equivalent resistance and voltage drops in a single loop.",
    explanation:
      "Total resistance is the sum of individual resistances. Supply voltage divides proportionally to each resistance.",
    exampleCircuitPlaceholder:
      "R1, R2, R3 in a single loop with a DC source V.",
    difficulty: "fundamental",
  },
  {
    id: "parallel",
    name: "Parallel Circuits",
    category: "basic",
    shortDescription: "Same voltage across all branches.",
    formula: "\\frac{1}{R_{eq}} = \\frac{1}{R_1} + \\frac{1}{R_2} + \\cdots + \\frac{1}{R_n}",
    whenToUse:
      "Components share the same two nodes, each on its own branch.",
    definition:
      "A parallel circuit provides multiple current paths; the voltage is identical across all branches.",
    purpose:
      "Find equivalent resistance and branch currents when elements share two nodes.",
    explanation:
      "Total current is the sum of branch currents. Equivalent resistance is smaller than the smallest branch resistor.",
    exampleCircuitPlaceholder:
      "R1, R2, R3 each connected across the same two nodes A and B.",
    difficulty: "fundamental",
  },
  {
    id: "series_parallel",
    name: "Series-Parallel Circuits",
    category: "basic",
    shortDescription: "Combinations of series and parallel groups.",
    formula: "R_{eq} = f(R_1, R_2, \\ldots, R_n)",
    whenToUse:
      "Network containing both series strings and parallel banks that can be reduced step by step.",
    definition:
      "A series-parallel circuit combines series and parallel sub-networks that can be collapsed into a single equivalent resistance.",
    purpose:
      "Reduce a mixed network to its equivalent resistance and solve branch currents/voltages.",
    explanation:
      "Identify series and parallel groups, collapse them progressively, then expand back to find each branch quantity.",
    exampleCircuitPlaceholder:
      "R1 in series with the parallel combination of (R2 + R3) and R4.",
    difficulty: "intermediate",
  },
  // KIRCHHOFF
  {
    id: "kcl",
    name: "KCL",
    category: "kirchhoff",
    shortDescription: "Sum of currents at a node is zero.",
    formula: "\\sum I_{in} = \\sum I_{out}",
    whenToUse:
      "Any node where three or more branches meet and unknown currents must be related.",
    definition:
      "Kirchhoff's Current Law: the algebraic sum of currents entering a node equals the sum leaving it (charge conservation).",
    purpose:
      "Establish current relationships at nodes to constrain unknown currents.",
    explanation:
      "Charge cannot accumulate at a node, so all currents in must equal all currents out.",
    exampleCircuitPlaceholder:
      "Node with three branches: I1 in, I2 and I3 out → I1 = I2 + I3.",
    difficulty: "fundamental",
  },
  {
    id: "kvl",
    name: "KVL",
    category: "kirchhoff",
    shortDescription: "Sum of voltages around a loop is zero.",
    formula: "\\sum V_{rises} = \\sum V_{drops}",
    whenToUse:
      "Any closed loop in a circuit where voltage relationships are needed.",
    definition:
      "Kirchhoff's Voltage Law: the algebraic sum of voltages around any closed loop is zero (energy conservation).",
    purpose:
      "Establish voltage equations for loops to solve unknown currents or voltages.",
    explanation:
      "Energy gained from sources equals energy lost across resistances around a closed loop.",
    exampleCircuitPlaceholder:
      "Single loop: V_source = V_R1 + V_R2 + V_R3.",
    difficulty: "fundamental",
  },
  // TECHNIQUES
  {
    id: "nodal",
    name: "Nodal Analysis",
    category: "techniques",
    shortDescription: "Solve node voltages using KCL.",
    formula: "G \\cdot V = I \\quad \\text{(matrix form)}",
    whenToUse:
      "Circuits with easily identified nodes, especially when node voltages are the desired unknowns.",
    definition:
      "Nodal analysis selects a reference node and writes KCL at each non-reference node in terms of node voltages.",
    purpose:
      "Systematically solve all node voltages, from which branch currents follow by Ohm's Law.",
    explanation:
      "Choose ground, label remaining nodes V1…Vn, write KCL at each, solve the resulting linear system.",
    exampleCircuitPlaceholder:
      "Two non-reference nodes with resistors and a current source between them.",
    difficulty: "intermediate",
  },
  {
    id: "mesh",
    name: "Mesh Analysis",
    category: "techniques",
    shortDescription: "Solve mesh currents using KVL.",
    formula: "Z \\cdot I_m = V \\quad \\text{(matrix form)}",
    whenToUse:
      "Planar circuits where loop (mesh) currents are natural unknowns.",
    definition:
      "Mesh analysis assigns a circulating current to each independent mesh and writes KVL around each mesh.",
    purpose:
      "Solve all mesh currents; branch currents are combinations of mesh currents.",
    explanation:
      "Each mesh gets a current; KVL around each mesh yields a linear system in mesh currents.",
    exampleCircuitPlaceholder:
      "Two adjacent meshes sharing a resistor, each with its own source.",
    difficulty: "intermediate",
  },
  {
    id: "loop",
    name: "Loop Analysis",
    category: "techniques",
    shortDescription: "Generalized mesh for non-planar circuits.",
    formula: "\\sum V_{loop} = 0",
    whenToUse:
      "Non-planar circuits or when general loop currents are preferred over meshes.",
    definition:
      "Loop analysis generalises mesh analysis by selecting independent loops, not just meshes.",
    purpose:
      "Solve loop currents in circuits where mesh analysis is awkward or impossible.",
    explanation:
      "Pick independent loops, assign loop currents, write KVL per loop, solve the system.",
    exampleCircuitPlaceholder:
      "Three-loop network with a bridging resistor that prevents planar mesh definition.",
    difficulty: "advanced",
  },
  {
    id: "branch_current",
    name: "Branch Current Method",
    category: "techniques",
    shortDescription: "Directly solve branch currents.",
    formula: "\\text{KCL + KVL on branch currents}",
    whenToUse:
      "Small circuits where individual branch currents are the target.",
    definition:
      "The branch current method assigns a current to every branch and solves KCL + KVL simultaneously.",
    purpose:
      "Obtain every branch current directly without intermediate mesh or node variables.",
    explanation:
      "Label each branch current, write KCL at nodes and KVL around independent loops, solve.",
    exampleCircuitPlaceholder:
      "Two-loop, three-branch circuit with a shared middle branch.",
    difficulty: "intermediate",
  },
  // THEOREMS
  {
    id: "superposition",
    name: "Superposition Theorem",
    category: "theorems",
    shortDescription: "Sum responses from each source alone.",
    formula: "V = V_1 + V_2 + \\cdots + V_n",
    whenToUse:
      "Linear circuits with multiple independent sources.",
    definition:
      "In a linear circuit, the response (voltage/current) due to all sources equals the sum of responses due to each source acting alone.",
    purpose:
      "Decompose a multi-source problem into simpler single-source sub-problems.",
    explanation:
      "Turn off all sources except one (voltage sources → short, current sources → open), solve, repeat, then sum.",
    exampleCircuitPlaceholder:
      "Circuit with one voltage source and one current source; solve each alone then add.",
    difficulty: "advanced",
  },
  {
    id: "thevenin",
    name: "Thevenin's Theorem",
    category: "theorems",
    shortDescription: "Reduce to V_th in series with R_th.",
    formula: "V_{th} = V_{oc}, \\quad R_{th} = \\frac{V_{oc}}{I_{sc}}",
    whenToUse:
      "When a complex network must be reduced to a simple equivalent seen from two terminals.",
    definition:
      "Any linear two-terminal network can be replaced by an equivalent voltage source V_th in series with R_th.",
    purpose:
      "Simplify analysis of a network from the perspective of a load.",
    explanation:
      "Find open-circuit voltage V_th and equivalent resistance R_th (with sources deactivated), then reconnect the load.",
    exampleCircuitPlaceholder:
      "Network with sources and resistors feeding a load resistor R_L.",
    difficulty: "advanced",
  },
  {
    id: "norton",
    name: "Norton's Theorem",
    category: "theorems",
    shortDescription: "Reduce to I_n in parallel with R_n.",
    formula: "I_n = I_{sc}, \\quad R_n = R_{th}",
    whenToUse:
      "When a current-source equivalent is more convenient than a voltage-source one.",
    definition:
      "Any linear two-terminal network can be replaced by a current source I_n in parallel with R_n.",
    purpose:
      "Provide a current-source equivalent of a network for a given load.",
    explanation:
      "Find short-circuit current I_n and equivalent resistance R_n, then reconnect the load.",
    exampleCircuitPlaceholder:
      "Same network as Thevenin example, expressed as a current source parallel resistor.",
    difficulty: "advanced",
  },
  {
    id: "source_transformation",
    name: "Source Transformation",
    category: "theorems",
    shortDescription: "Convert between V–R and I–R equivalents.",
    formula: "V = I \\cdot R, \\quad I = \\frac{V}{R}",
    whenToUse:
      "When converting a voltage source in series with R into a current source in parallel with R (or vice versa) simplifies analysis.",
    definition:
      "A voltage source V in series with R is equivalent to a current source I = V/R in parallel with the same R.",
    purpose:
      "Simplify networks by transforming sources into the more convenient form.",
    explanation:
      "Use V = IR to switch forms while keeping the same external behaviour.",
    exampleCircuitPlaceholder:
      "12 V source in series with 6 Ω → 2 A source in parallel with 6 Ω.",
    difficulty: "intermediate",
  },
  {
    id: "maximum_power_transfer",
    name: "Maximum Power Transfer Theorem",
    category: "theorems",
    shortDescription: "Max load power when R_L = R_th.",
    formula: "R_L = R_{th}, \\quad P_{max} = \\frac{V_{th}^2}{4 R_{th}}",
    whenToUse:
      "When choosing a load to extract maximum power from a source network.",
    definition:
      "Maximum power is transferred to the load when the load resistance equals the Thevenin resistance of the source network.",
    purpose:
      "Determine the optimal load resistance for maximum power delivery.",
    explanation:
      "Set R_L = R_th; the load then receives P_max = V_th² / (4 R_th) at 50% efficiency.",
    exampleCircuitPlaceholder:
      "Thevenin source V_th, R_th feeding variable R_L; plot P vs R_L.",
    difficulty: "advanced",
  },
];

export const METHOD_CATEGORIES: {
  id: AnalysisMethod["category"];
  label: string;
  description: string;
}[] = [
  {
    id: "basic",
    label: "Basic Circuit Analysis",
    description: "Fundamental laws for single elements and simple networks.",
  },
  {
    id: "kirchhoff",
    label: "Kirchhoff's Laws",
    description: "Conservation of charge and energy at nodes and loops.",
  },
  {
    id: "techniques",
    label: "Circuit Analysis Techniques",
    description: "Systematic methods for general linear networks.",
  },
  {
    id: "theorems",
    label: "Circuit Theorems",
    description: "Equivalences that simplify complex networks.",
  },
];

export function getMethod(id: AnalysisMethodId): AnalysisMethod | undefined {
  return ANALYSIS_METHODS.find((m) => m.id === id);
}

// ---------------------------------------------------------------------------
// Learning center topics
// ---------------------------------------------------------------------------

export const LEARNING_TOPICS = [
  {
    id: "basic_concepts",
    title: "Basic Circuit Concepts",
    category: "Foundations",
    difficulty: "fundamental" as const,
    definition:
      "Charge, current, voltage, power and energy — the vocabulary of circuit analysis.",
    formulaPreview: "I = \\frac{dQ}{dt}, \\quad P = V \\cdot I",
    summary:
      "Understand the fundamental quantities and passive sign convention before tackling any method.",
    keyPoints: [
      "Current is the flow of charge per unit time.",
      "Voltage is the energy per unit charge between two points.",
      "Power P = VI; energy is power integrated over time.",
      "Passive sign convention: current enters the + terminal.",
    ],
  },
  {
    id: "ohms_law",
    title: "Ohm's Law",
    category: "Foundations",
    difficulty: "fundamental" as const,
    definition:
      "Linear relationship between voltage and current for an ideal resistor.",
    formulaPreview: "V = IR",
    summary: "The cornerstone relation for resistive elements.",
    keyPoints: [
      "V = I·R for linear resistors.",
      "R is constant independent of V or I.",
      "Conductance G = 1/R.",
    ],
  },
  {
    id: "series_parallel",
    title: "Series and Parallel Circuits",
    category: "Foundations",
    difficulty: "fundamental" as const,
    definition:
      "Two fundamental connection topologies that simplify resistance calculations.",
    formulaPreview: "R_s = \\sum R_i, \\quad \\frac{1}{R_p} = \\sum \\frac{1}{R_i}",
    summary: "Identify series and parallel groups to reduce networks.",
    keyPoints: [
      "Series: same current, voltages add.",
      "Parallel: same voltage, currents add.",
      "Reduce groups progressively in mixed networks.",
    ],
  },
  {
    id: "kcl_kvl",
    title: "KCL and KVL",
    category: "Laws",
    difficulty: "fundamental" as const,
    definition:
      "Kirchhoff's Current and Voltage Laws — conservation of charge and energy.",
    formulaPreview: "\\sum I_{node} = 0, \\quad \\sum V_{loop} = 0",
    summary: "The two conservation laws underpin every analysis technique.",
    keyPoints: [
      "KCL: sum of currents at a node is zero.",
      "KVL: sum of voltages around a loop is zero.",
      "Together they yield the system equations for any circuit.",
    ],
  },
  {
    id: "nodal",
    title: "Nodal Analysis",
    category: "Techniques",
    difficulty: "intermediate" as const,
    definition:
      "Node-voltage method based on KCL at each non-reference node.",
    formulaPreview: "G V = I",
    summary: "Often the most compact formulation for circuits with many nodes.",
    keyPoints: [
      "Pick a reference (ground) node.",
      "Label remaining nodes V1…Vn.",
      "Write KCL at each node, solve the linear system.",
    ],
  },
  {
    id: "mesh",
    title: "Mesh Analysis",
    category: "Techniques",
    difficulty: "intermediate" as const,
    definition:
      "Mesh-current method based on KVL around each independent mesh.",
    formulaPreview: "Z I_m = V",
    summary: "Natural choice for planar circuits with voltage sources.",
    keyPoints: [
      "Identify independent meshes.",
      "Assign a circulating current to each.",
      "Write KVL per mesh, solve the linear system.",
    ],
  },
  {
    id: "superposition",
    title: "Superposition",
    category: "Theorems",
    difficulty: "advanced" as const,
    definition:
      "Linear circuits allow summing the responses of individual sources.",
    formulaPreview: "V = \\sum V_k",
    summary: "Decompose multi-source problems into single-source cases.",
    keyPoints: [
      "Only valid for linear circuits.",
      "Deactivate all but one source per sub-problem.",
      "Sum the partial responses algebraically.",
    ],
  },
  {
    id: "thevenin",
    title: "Thevenin's Theorem",
    category: "Theorems",
    difficulty: "advanced" as const,
    definition:
      "Any linear two-terminal network equals V_th in series with R_th.",
    formulaPreview: "V_{th} = V_{oc}, \\quad R_{th} = V_{oc}/I_{sc}",
    summary: "Reduce a complex source network to a simple equivalent.",
    keyPoints: [
      "V_th = open-circuit voltage at the terminals.",
      "R_th = equivalent resistance with sources off.",
      "Reconnect the load to find its current/voltage.",
    ],
  },
  {
    id: "norton",
    title: "Norton's Theorem",
    category: "Theorems",
    difficulty: "advanced" as const,
    definition:
      "Any linear two-terminal network equals I_n in parallel with R_n.",
    formulaPreview: "I_n = I_{sc}, \\quad R_n = R_{th}",
    summary: "The current-source dual of Thevenin's theorem.",
    keyPoints: [
      "I_n = short-circuit current at the terminals.",
      "R_n = R_th (same equivalent resistance).",
      "Source transformation links Norton and Thevenin forms.",
    ],
  },
  {
    id: "source_transformation",
    title: "Source Transformation",
    category: "Theorems",
    difficulty: "intermediate" as const,
    definition:
      "Convert a V–R series pair into an I–R parallel pair (and back).",
    formulaPreview: "I = V/R, \\quad V = IR",
    summary: "A quick tool for simplifying networks source by source.",
    keyPoints: [
      "Keep the same R in both forms.",
      "V source in series with R ⇔ I source in parallel with R.",
      "Useful to merge parallel/series sources.",
    ],
  },
  {
    id: "maximum_power_transfer",
    title: "Maximum Power Transfer",
    category: "Theorems",
    difficulty: "advanced" as const,
    definition:
      "Maximum load power is delivered when R_L = R_th.",
    formulaPreview: "R_L = R_{th}, \\quad P_{max} = \\frac{V_{th}^2}{4 R_{th}}",
    summary: "Pick the load to maximise power drawn from a source network.",
    keyPoints: [
      "Match load resistance to Thevenin resistance.",
      "Efficiency at match is 50%.",
      "Common in communication and sensor interfaces.",
    ],
  },
];
