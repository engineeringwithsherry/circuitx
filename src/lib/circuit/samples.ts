/**
 * CIRCUITX — Sample circuits users can load into the editor.
 * Each circuit is hand-verified against the backend test suite.
 */
import type { Circuit } from "@/types/circuit";

function t(x: number, y: number, id: string, compX: number, compY: number) {
  return { id, x: x + compX, y: y + compY };
}

function makeComp(
  id: string,
  kind: Circuit["components"][number]["kind"],
  label: string,
  x: number,
  y: number,
  opts: Partial<Circuit["components"][number]> = {},
) {
  const c: Circuit["components"][number] = {
    id,
    kind,
    label,
    x,
    y,
    orientation: "horizontal",
    polarity: "normal",
    direction: "up",
    terminals: [
      { id: "a", x: x - 40, y },
      { id: "b", x: x + 40, y },
    ],
    ...opts,
  };
  return c;
}

function conn(id: string, fc: string, ft: string, tc: string, tt: string) {
  return {
    id,
    from: { componentId: fc, terminalId: ft },
    to: { componentId: tc, terminalId: tt },
    waypoints: [],
  };
}

export interface SampleCircuit {
  id: string;
  name: string;
  description: string;
  circuit: Circuit;
}

const now = Date.now();

export const SAMPLE_CIRCUITS: SampleCircuit[] = [
  {
    id: "sample-ohms-law",
    name: "Ohm's Law Demo (V=12V, R=4Ω → I=3A)",
    description: "Single resistor with a DC voltage source. The simplest possible circuit.",
    circuit: {
      id: "sample-ohms-law",
      name: "Ohm's Law Demo",
      components: [
        makeComp("V1", "dc_voltage_source", "V1", 120, 120, { voltage: 12 }),
        makeComp("R1", "resistor", "R1", 280, 120, { resistance: 4 }),
        makeComp("GND", "ground", "GND", 120, 260, {
          terminals: [
            { id: "a", x: 120, y: 220 },
            { id: "b", x: 120, y: 280 },
          ],
        }),
      ],
      connections: [
        conn("c1", "V1", "a", "R1", "a"),
        conn("c2", "R1", "b", "V1", "b"),
        conn("c3", "V1", "b", "GND", "a"),
      ],
      nodes: [],
      createdAt: now,
      updatedAt: now,
      savedMethods: [],
    },
  },
  {
    id: "sample-series",
    name: "Series Circuit (V=10V, R1=2Ω, R2=3Ω → I=2A)",
    description: "Two resistors in series with a voltage source.",
    circuit: {
      id: "sample-series",
      name: "Series Circuit",
      components: [
        makeComp("V1", "dc_voltage_source", "V1", 120, 120, { voltage: 10 }),
        makeComp("R1", "resistor", "R1", 280, 120, { resistance: 2 }),
        makeComp("R2", "resistor", "R2", 440, 120, { resistance: 3 }),
        makeComp("GND", "ground", "GND", 120, 260, {
          terminals: [
            { id: "a", x: 120, y: 220 },
            { id: "b", x: 120, y: 280 },
          ],
        }),
      ],
      connections: [
        conn("c1", "V1", "a", "R1", "a"),
        conn("c2", "R1", "b", "R2", "a"),
        conn("c3", "R2", "b", "V1", "b"),
        conn("c4", "V1", "b", "GND", "a"),
      ],
      nodes: [],
      createdAt: now,
      updatedAt: now,
      savedMethods: [],
    },
  },
  {
    id: "sample-parallel",
    name: "Parallel Circuit (V=12V, R1=6Ω, R2=3Ω → I_total=6A)",
    description: "Two resistors in parallel.",
    circuit: {
      id: "sample-parallel",
      name: "Parallel Circuit",
      components: [
        makeComp("V1", "dc_voltage_source", "V1", 120, 120, { voltage: 12 }),
        makeComp("R1", "resistor", "R1", 320, 80, { resistance: 6 }),
        makeComp("R2", "resistor", "R2", 320, 200, { resistance: 3 }),
        makeComp("GND", "ground", "GND", 120, 320, {
          terminals: [
            { id: "a", x: 120, y: 280 },
            { id: "b", x: 120, y: 340 },
          ],
        }),
      ],
      connections: [
        conn("c1", "V1", "a", "R1", "a"),
        conn("c2", "V1", "a", "R2", "a"),
        conn("c3", "V1", "b", "R1", "b"),
        conn("c4", "V1", "b", "R2", "b"),
        conn("c5", "V1", "b", "GND", "a"),
      ],
      nodes: [],
      createdAt: now,
      updatedAt: now,
      savedMethods: [],
    },
  },
  {
    id: "sample-two-mesh",
    name: "Two-Mesh Circuit (shared resistor)",
    description: "Two voltage sources with a shared resistor — classic mesh/nodal analysis example.",
    circuit: {
      id: "sample-two-mesh",
      name: "Two-Mesh Circuit",
      components: [
        makeComp("V1", "dc_voltage_source", "V1", 100, 140, { voltage: 12 }),
        makeComp("R1", "resistor", "R1", 240, 80, { resistance: 2 }),
        makeComp("RS", "resistor", "Rs", 380, 140, { resistance: 4 }),
        makeComp("R2", "resistor", "R2", 520, 80, { resistance: 2 }),
        makeComp("V2", "dc_voltage_source", "V2", 660, 140, { voltage: 6 }),
        makeComp("GND", "ground", "GND", 100, 320, {
          terminals: [
            { id: "a", x: 100, y: 280 },
            { id: "b", x: 100, y: 340 },
          ],
        }),
      ],
      connections: [
        conn("c1", "V1", "a", "R1", "a"),
        conn("c2", "R1", "b", "RS", "a"),
        conn("c3", "RS", "b", "V1", "b"),
        conn("c4", "RS", "a", "R2", "a"),
        conn("c5", "R2", "b", "V2", "a"),
        conn("c6", "V2", "b", "RS", "b"),
        conn("c7", "V1", "b", "GND", "a"),
      ],
      nodes: [],
      createdAt: now,
      updatedAt: now,
      savedMethods: [],
    },
  },
];

export function getSampleCircuit(id: string): Circuit | null {
  const s = SAMPLE_CIRCUITS.find((x) => x.id === id);
  if (!s) return null;
  // deep copy with a fresh id so we don't mutate the sample
  const copy: Circuit = JSON.parse(JSON.stringify(s.circuit));
  copy.id =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `c_${Date.now()}`;
  copy.createdAt = Date.now();
  copy.updatedAt = Date.now();
  return copy;
}
