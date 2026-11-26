// CIRCUITX — Solution data model (mirrors backend Pydantic schema).

export interface SolutionStep {
  title: string;
  explanation?: string | null;
  equations: string[];
  substitutions: string[];
  calculations: string[];
  result?: string | null;
}

export interface VerificationResult {
  kcl_passed: boolean | null;
  kvl_passed: boolean | null;
  ohm_passed: boolean | null;
  power_balance_passed: boolean | null;
  notes: string[];
  max_residual: number | null;
}

export interface Solution {
  analysis_method: string;
  status: "success" | "error" | "partial";
  circuit_id: string | null;
  circuit_name: string | null;
  detected_nodes: number | null;
  detected_branches: number | null;
  reference_node: number | null;
  given_values: Record<string, number>;
  assumptions: string[];
  steps: SolutionStep[];
  results: Record<string, unknown>;
  verification: VerificationResult | null;
  warnings: string[];
  errors: string[];
}
