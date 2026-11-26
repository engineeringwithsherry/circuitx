"use client";

import type { CircuitComponent, ComponentKind } from "@/types/circuit";

/**
 * Standardised electrical symbols drawn as SVG.
 * Each symbol is centred at (0,0) and sized for a 80x40 (horizontal)
 * or 40x80 (vertical) bounding box; terminals are at ±40 from centre.
 *
 * Stroke uses currentColor so the parent can theme it.
 */

interface SymProps {
  orientation?: "horizontal" | "vertical";
  selected?: boolean;
  showValue?: boolean;
  component?: CircuitComponent;
  size?: number;
}

function orient(children: React.ReactNode, orientation?: "horizontal" | "vertical") {
  if (orientation === "vertical") {
    return <g transform="rotate(90)">{children}</g>;
  }
  return <>{children}</>;
}

function valueText(c?: CircuitComponent): string | null {
  if (!c) return null;
  switch (c.kind) {
    case "resistor":
      return formatValue(c.resistance ?? 0, "Ω");
    case "dc_voltage_source":
      return formatValue(c.voltage ?? 0, "V");
    case "dc_current_source":
      return formatValue(c.current ?? 0, "A");
    case "vcvs":
      return c.gain != null ? `μ=${c.gain}` : null;
    case "ccvs":
      return c.gain != null ? `r=${c.gain}Ω` : null;
    case "vccs":
      return c.gain != null ? `g=${c.gain}S` : null;
    case "cccs":
      return c.gain != null ? `β=${c.gain}` : null;
    default:
      return null;
  }
}

function formatValue(v: number, unit: string): string {
  if (unit === "Ω") {
    if (v >= 1e6) return `${(v / 1e6).toFixed(2)} MΩ`;
    if (v >= 1e3) return `${(v / 1e3).toFixed(2)} kΩ`;
    return `${v} Ω`;
  }
  if (unit === "A") {
    if (v >= 1) return `${v} A`;
    if (v >= 1e-3) return `${(v * 1e3).toFixed(2)} mA`;
    return `${(v * 1e6).toFixed(2)} µA`;
  }
  return `${v} ${unit}`;
}

const stroke = "currentColor";
const strokeWidth = 2;

function leads() {
  return (
    <>
      <line x1={-40} y1={0} x2={-20} y2={0} stroke={stroke} strokeWidth={strokeWidth} />
      <line x1={20} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={strokeWidth} />
    </>
  );
}

export function ComponentSymbol({
  kind,
  orientation = "horizontal",
  selected = false,
  showValue = true,
  component,
  size = 1,
}: { kind: ComponentKind } & SymProps) {
  const selStroke = selected ? "#38BDF8" : "#F8FAFC";
  const labelFill = "#94A3B8";
  const value = showValue ? valueText(component) : null;

  const body = (() => {
    switch (kind) {
      case "resistor":
        return (
          <>
            {leads()}
            <path
              d="M -20 0 L -16 -8 L -8 8 L 0 -8 L 8 8 L 16 -8 L 20 0"
              fill="none"
              stroke={selStroke}
              strokeWidth={strokeWidth}
              strokeLinejoin="round"
            />
          </>
        );
      case "dc_voltage_source":
        return (
          <>
            {leads()}
            <circle cx={0} cy={0} r={14} fill="none" stroke={selStroke} strokeWidth={strokeWidth} />
            <text x={0} y={-3} textAnchor="middle" fontSize={11} fontWeight={700} fill={selStroke}>+</text>
            <text x={0} y={10} textAnchor="middle" fontSize={11} fontWeight={700} fill={selStroke}>−</text>
          </>
        );
      case "dc_current_source":
        return (
          <>
            {leads()}
            <circle cx={0} cy={0} r={14} fill="none" stroke={selStroke} strokeWidth={strokeWidth} />
            <path d="M 0 -8 L 0 8 M -5 2 L 0 8 L 5 2" fill="none" stroke={selStroke} strokeWidth={strokeWidth} strokeLinejoin="round" strokeLinecap="round" />
          </>
        );
      case "ground":
        return (
          <>
            <line x1={0} y1={-20} x2={0} y2={0} stroke={selStroke} strokeWidth={strokeWidth} />
            <line x1={-14} y1={0} x2={14} y2={0} stroke={selStroke} strokeWidth={strokeWidth} />
            <line x1={-10} y1={6} x2={10} y2={6} stroke={selStroke} strokeWidth={strokeWidth} />
            <line x1={-6} y1={12} x2={6} y2={12} stroke={selStroke} strokeWidth={strokeWidth} />
          </>
        );
      case "wire":
        return <line x1={-40} y1={0} x2={40} y2={0} stroke={selStroke} strokeWidth={strokeWidth} />;
      case "junction":
        return <circle cx={0} cy={0} r={5} fill={selStroke} />;
      case "open_terminal":
        return (
          <>
            <line x1={-40} y1={0} x2={-8} y2={0} stroke={selStroke} strokeWidth={strokeWidth} />
            <circle cx={0} cy={0} r={7} fill="none" stroke={selStroke} strokeWidth={strokeWidth} />
          </>
        );
      // Part 3 — dependent sources. Drawn as diamonds (standard textbook symbol).
      case "vcvs":
        return (
          <>
            {leads()}
            <path d="M -14 -10 L 0 -16 L 14 -10 L 0 -4 Z M -14 4 L 0 -2 L 14 4 L 0 10 Z"
                  fill="none" stroke={selStroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
            <text x={0} y={-7} textAnchor="middle" fontSize={7} fontWeight={700} fill={selStroke}>μ</text>
            <text x={0} y={9} textAnchor="middle" fontSize={7} fontWeight={700} fill={selStroke}>V</text>
          </>
        );
      case "ccvs":
        return (
          <>
            {leads()}
            <path d="M -14 -10 L 0 -16 L 14 -10 L 0 -4 Z M -14 4 L 0 -2 L 14 4 L 0 10 Z"
                  fill="none" stroke={selStroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
            <text x={0} y={-7} textAnchor="middle" fontSize={7} fontWeight={700} fill={selStroke}>r</text>
            <text x={0} y={9} textAnchor="middle" fontSize={7} fontWeight={700} fill={selStroke}>I</text>
          </>
        );
      case "vccs":
        return (
          <>
            {leads()}
            <path d="M -14 -16 L 14 -16 L 0 -2 Z M -14 10 L 14 10 L 0 -4 Z"
                  fill="none" stroke={selStroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
            <text x={0} y={-7} textAnchor="middle" fontSize={7} fontWeight={700} fill={selStroke}>V</text>
            <text x={0} y={9} textAnchor="middle" fontSize={7} fontWeight={700} fill={selStroke}>g</text>
          </>
        );
      case "cccs":
        return (
          <>
            {leads()}
            <path d="M -14 -16 L 14 -16 L 0 -2 Z M -14 10 L 14 10 L 0 -4 Z"
                  fill="none" stroke={selStroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
            <text x={0} y={-7} textAnchor="middle" fontSize={7} fontWeight={700} fill={selStroke}>I</text>
            <text x={0} y={9} textAnchor="middle" fontSize={7} fontWeight={700} fill={selStroke}>β</text>
          </>
        );
      default:
        return null;
    }
  })();

  return (
    <g
      style={{ color: selStroke, transform: `scale(${size})`, transformOrigin: "center" }}
      className={selected ? "cx-text-glow" : ""}
    >
      {orient(body, orientation)}
      {component?.label && (
        <text
          x={0}
          y={orientation === "vertical" ? -28 : -22}
          textAnchor="middle"
          fontSize={11}
          fontWeight={600}
          fill="#38BDF8"
          className="cx-mono"
        >
          {component.label}
        </text>
      )}
      {value && (
        <text
          x={0}
          y={orientation === "vertical" ? 32 : 26}
          textAnchor="middle"
          fontSize={10}
          fill={labelFill}
          className="cx-mono"
        >
          {value}
        </text>
      )}
    </g>
  );
}

/** Small preview tile for the component library sidebar. */
export function ComponentTile({ kind, label }: { kind: ComponentKind; label: string }) {
  return (
    <div className="flex items-center gap-3">
      <svg viewBox="-44 -22 88 44" className="h-9 w-14 shrink-0 text-slate-200">
        <ComponentSymbol kind={kind} showValue={false} />
      </svg>
      <span className="text-xs font-medium text-slate-300">{label}</span>
    </div>
  );
}
