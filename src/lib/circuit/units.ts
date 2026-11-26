/**
 * CIRCUITX — Electrical unit utilities.
 *
 * Supports SI prefixes (μ, m, k, M) for voltage, current, resistance,
 * power, and frequency. Provides parsing, formatting, and conversion.
 */

export type UnitCategory = "voltage" | "current" | "resistance" | "power" | "frequency";

export interface UnitOption {
  label: string; // e.g. "kΩ"
  prefix: string; // e.g. "k"
  factor: number; // e.g. 1000
  symbol: string; // e.g. "Ω"
}

export const UNIT_OPTIONS: Record<UnitCategory, UnitOption[]> = {
  voltage: [
    { label: "µV", prefix: "µ", factor: 1e-6, symbol: "V" },
    { label: "mV", prefix: "m", factor: 1e-3, symbol: "V" },
    { label: "V", prefix: "", factor: 1, symbol: "V" },
    { label: "kV", prefix: "k", factor: 1e3, symbol: "V" },
  ],
  current: [
    { label: "µA", prefix: "µ", factor: 1e-6, symbol: "A" },
    { label: "mA", prefix: "m", factor: 1e-3, symbol: "A" },
    { label: "A", prefix: "", factor: 1, symbol: "A" },
  ],
  resistance: [
    { label: "mΩ", prefix: "m", factor: 1e-3, symbol: "Ω" },
    { label: "Ω", prefix: "", factor: 1, symbol: "Ω" },
    { label: "kΩ", prefix: "k", factor: 1e3, symbol: "Ω" },
    { label: "MΩ", prefix: "M", factor: 1e6, symbol: "Ω" },
  ],
  power: [
    { label: "µW", prefix: "µ", factor: 1e-6, symbol: "W" },
    { label: "mW", prefix: "m", factor: 1e-3, symbol: "W" },
    { label: "W", prefix: "", factor: 1, symbol: "W" },
    { label: "kW", prefix: "k", factor: 1e3, symbol: "W" },
  ],
  frequency: [
    { label: "Hz", prefix: "", factor: 1, symbol: "Hz" },
    { label: "kHz", prefix: "k", factor: 1e3, symbol: "Hz" },
    { label: "MHz", prefix: "M", factor: 1e6, symbol: "Hz" },
  ],
};

/**
 * Convert a value from a prefixed unit to the base SI unit.
 * e.g. toBaseSI(2.5, "kΩ") → 2500 (ohms)
 */
export function toBaseSI(value: number, unitLabel: string): number {
  const opt = findUnitOption(unitLabel);
  if (!opt) return value;
  return value * opt.factor;
}

/**
 * Convert a base SI value to a prefixed unit.
 * e.g. fromBaseSI(2500, "resistance") → { value: 2.5, unit: "kΩ" }
 */
export function fromBaseSI(
  baseValue: number,
  category: UnitCategory,
): { value: number; unit: string } {
  const absVal = Math.abs(baseValue);
  const options = UNIT_OPTIONS[category];
  // Pick the unit that gives the most readable number (1 ≤ |value| < 1000)
  let best = options[0];
  for (const opt of options) {
    const converted = absVal / opt.factor;
    if (converted >= 1 && converted < 1000) {
      best = opt;
      break;
    }
    if (converted < 1 && best.factor > opt.factor) {
      best = opt;
    }
  }
  return { value: baseValue / best.factor, unit: best.label };
}

/**
 * Format a base SI value for display with the most appropriate prefix.
 * e.g. formatSI(2500, "resistance") → "2.5 kΩ"
 */
export function formatSI(baseValue: number, category: UnitCategory): string {
  if (baseValue === 0 || !isFinite(baseValue)) {
    const sym = UNIT_OPTIONS[category][0].symbol;
    return `0 ${sym}`;
  }
  const { value, unit } = fromBaseSI(baseValue, category);
  // Format: up to 4 significant digits, strip trailing zeros
  const formatted = Math.abs(value) >= 100
    ? value.toFixed(0)
    : Math.abs(value) >= 10
      ? value.toFixed(1)
      : Math.abs(value) >= 1
        ? value.toFixed(2)
        : value.toFixed(3);
  return `${formatted} ${unit}`;
}

/**
 * Find a UnitOption by its label (e.g. "kΩ" → the kΩ option for resistance).
 */
export function findUnitOption(label: string): UnitOption | null {
  for (const category of Object.keys(UNIT_OPTIONS) as UnitCategory[]) {
    for (const opt of UNIT_OPTIONS[category]) {
      if (opt.label === label) return opt;
    }
  }
  return null;
}

/**
 * Get the base SI symbol for a category.
 */
export function baseSymbol(category: UnitCategory): string {
  return UNIT_OPTIONS[category].find((o) => o.factor === 1)?.symbol ?? "";
}

/**
 * Parse a user-entered value string that may include a prefix.
 * e.g. parseValueWithPrefix("2.5k") → 2500
 *      parseValueWithPrefix("100m") → 0.1
 *      parseValueWithPrefix("4.7") → 4.7
 * Returns null if the string is not a valid number.
 */
export function parseValueWithPrefix(s: string): number | null {
  const trimmed = s.trim();
  if (!trimmed) return null;
  // Match: number followed by optional prefix letter
  const match = trimmed.match(/^([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s*([µumkM]?)(.*)?$/);
  if (!match) return null;
  const num = parseFloat(match[1]);
  if (isNaN(num)) return null;
  const prefix = match[2] || "";
  const factor =
    prefix === "µ" || prefix === "u" ? 1e-6
    : prefix === "m" ? 1e-3
    : prefix === "k" ? 1e3
    : prefix === "M" ? 1e6
    : 1;
  return num * factor;
}

// ---------------------------------------------------------------------------
// Known / Unknown value support
// ---------------------------------------------------------------------------

export type ValueStatus = "known" | "unknown" | "calculated";

export interface ElectricalQuantity {
  symbol: string; // e.g. "V", "I", "R"
  name: string; // e.g. "Voltage", "Current"
  unit: string; // e.g. "V", "A", "Ω"
  category: UnitCategory;
  status: ValueStatus;
  value: number | null; // null when unknown
  displayUnit?: string; // selected prefix unit label
}

/**
 * Get the list of calculation targets available for a given analysis method.
 * These are the quantities the solver can compute.
 */
export function getCalculationTargets(
  methodId: string,
): { symbol: string; name: string; unit: string; category: UnitCategory }[] {
  const all = [
    { symbol: "V", name: "Voltage", unit: "V", category: "voltage" as UnitCategory },
    { symbol: "I", name: "Current", unit: "A", category: "current" as UnitCategory },
    { symbol: "R", name: "Resistance", unit: "Ω", category: "resistance" as UnitCategory },
    { symbol: "P", name: "Power", unit: "W", category: "power" as UnitCategory },
    { symbol: "Vn", name: "Node Voltage", unit: "V", category: "voltage" as UnitCategory },
    { symbol: "Ib", name: "Branch Current", unit: "A", category: "current" as UnitCategory },
    { symbol: "Req", name: "Equivalent Resistance", unit: "Ω", category: "resistance" as UnitCategory },
  ];
  const theoremSpecific: Record<string, typeof all> = {
    thevenin: [
      ...all,
      { symbol: "Vth", name: "Thevenin Voltage", unit: "V", category: "voltage" as UnitCategory },
      { symbol: "Rth", name: "Thevenin Resistance", unit: "Ω", category: "resistance" as UnitCategory },
      { symbol: "VL", name: "Load Voltage", unit: "V", category: "voltage" as UnitCategory },
      { symbol: "IL", name: "Load Current", unit: "A", category: "current" as UnitCategory },
      { symbol: "PL", name: "Load Power", unit: "W", category: "power" as UnitCategory },
    ],
    norton: [
      ...all,
      { symbol: "In", name: "Norton Current", unit: "A", category: "current" as UnitCategory },
      { symbol: "Rn", name: "Norton Resistance", unit: "Ω", category: "resistance" as UnitCategory },
      { symbol: "VL", name: "Load Voltage", unit: "V", category: "voltage" as UnitCategory },
      { symbol: "IL", name: "Load Current", unit: "A", category: "current" as UnitCategory },
    ],
    maximum_power_transfer: [
      ...all,
      { symbol: "RLopt", name: "Optimal Load Resistance", unit: "Ω", category: "resistance" as UnitCategory },
      { symbol: "Pmax", name: "Maximum Power", unit: "W", category: "power" as UnitCategory },
      { symbol: "Vth", name: "Thevenin Voltage", unit: "V", category: "voltage" as UnitCategory },
      { symbol: "Rth", name: "Thevenin Resistance", unit: "Ω", category: "resistance" as UnitCategory },
    ],
  };
  return theoremSpecific[methodId] ?? all;
}
