/**
 * CIRCUITX — Backend API client.
 *
 * Talks to the Python FastAPI solver. Supports three routing modes:
 *
 * 1. Explicit backend URL (production): set NEXT_PUBLIC_BACKEND_URL to the
 *    backend's public URL (e.g. https://circuitx-api.onrender.com).
 *
 * 2. Local dev with Caddy gateway (port 81): requests go to /api/* with
 *    ?XTransformPort=8001 and Caddy forwards them to the backend.
 *
 * 3. Local dev WITHOUT Caddy (most common): the browser is on localhost:3000
 *    (Next.js dev server). Requests to /api/* would hit Next.js (404 HTML)
 *    instead of the backend. So we call the backend directly on port 8001.
 *
 * Falls back gracefully if the backend is unreachable: callers receive a
 * structured error so the UI shows a clear message instead of crashing.
 */
import type { Circuit, AnalysisMethodId, SolutionStyle } from "@/types/circuit";
import type { Solution, SolutionStep, VerificationResult } from "@/types/solution";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL;
const LOCAL_BACKEND_PORT = 8001;

/**
 * Build the URL for a backend API call.
 *
 * Priority:
 *   1. NEXT_PUBLIC_BACKEND_URL (production / explicit override)
 *   2. http://localhost:8001 (local dev without Caddy — most common)
 *
 * We deliberately do NOT use the /api/*?XTransformPort=8001 form because
 * that only works when Caddy is the front proxy. In plain `bun run dev`
 * the browser talks directly to Next.js on port 3000, so /api/* hits
 * Next.js's own router and returns a 404 HTML page — the exact bug
 * this fix addresses.
 */
function apiUrl(path: string): string {
  if (BACKEND_URL) {
    return `${BACKEND_URL}${path}`;
  }
  // Local dev: talk to the FastAPI backend directly.
  return `http://localhost:${LOCAL_BACKEND_PORT}${path}`;
}

/**
 * Detect when a fetch response is NOT JSON (e.g. an HTML 404 page from
 * Next.js) and produce a clear, actionable error message instead of
 * letting the caller try to JSON-parse an HTML page.
 */
async function parseJsonResponse(res: Response, context: string): Promise<unknown> {
  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    // The response is HTML (or something else) — this means the request
    // did NOT reach the FastAPI backend. Most likely cause: the backend
    // is not running, or the URL points to a web page instead of the API.
    const snippet = (await res.text()).slice(0, 120).replace(/\s+/g, " ");
    throw new ApiRoutingError(
      `Backend routing error: expected JSON from ${context} but received ${contentType} (HTTP ${res.status}). ` +
      `The request did not reach the FastAPI backend. Check that the backend is running on port ${LOCAL_BACKEND_PORT} ` +
      `(or that NEXT_PUBLIC_BACKEND_URL is set correctly). Response starts with: "${snippet}…"`,
      res.status,
      contentType,
    );
  }
  if (!res.ok) {
    let detail = "";
    try {
      const errBody = await res.json();
      detail = typeof errBody.detail === "string" ? errBody.detail : JSON.stringify(errBody);
    } catch {
      detail = await res.text().catch(() => "");
    }
    throw new ApiError(
      `Backend returned HTTP ${res.status} for ${context}: ${detail.slice(0, 300)}`,
      res.status,
    );
  }
  return res.json();
}

/** Error raised when a request hits a web page instead of the API. */
export class ApiRoutingError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly contentType: string,
  ) {
    super(message);
    this.name = "ApiRoutingError";
  }
}

/** Error raised when the backend returns a non-2xx JSON response. */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface SolveRequest {
  circuit: Circuit;
  methodId: AnalysisMethodId;
  solutionStyle: SolutionStyle;
  loadLabel?: string;
}

export interface SymbolicResult {
  ok: boolean;
  mode: string;
  used_fallback: boolean;
  error: string | null;
  node_voltages_symbolic: Record<string, string>;
  node_voltages_numeric: Record<string, number>;
  branch_currents_symbolic: Record<string, string>;
  branch_currents_numeric: Record<string, number>;
  branch_voltages_symbolic: Record<string, string>;
  branch_voltages_numeric: Record<string, number>;
  branch_powers_symbolic: Record<string, string>;
  branch_powers_numeric: Record<string, number>;
}

export async function solveCircuitSymbolic(circuit: Circuit): Promise<SymbolicResult> {
  try {
    const res = await fetch(apiUrl("/api/circuits/solve-symbolic"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(normalizeCircuit(circuit)),
    });
    const data = (await parseJsonResponse(res, "solve-symbolic")) as SymbolicResult;
    return data;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false, mode: "symbolic", used_fallback: true,
      error: msg,
      node_voltages_symbolic: {}, node_voltages_numeric: {},
      branch_currents_symbolic: {}, branch_currents_numeric: {},
      branch_voltages_symbolic: {}, branch_voltages_numeric: {},
      branch_powers_symbolic: {}, branch_powers_numeric: {},
    };
  }
}

function normalizeCircuit(c: Circuit): unknown {
  // Strip frontend-only fields and ensure snake_case keys the backend expects.
  return {
    id: c.id,
    name: c.name,
    components: c.components.map((comp) => {
      const out: Record<string, unknown> = {
        id: comp.id,
        kind: comp.kind,
        label: comp.label,
        x: comp.x,
        y: comp.y,
        orientation: comp.orientation,
        polarity: comp.polarity,
        direction: comp.direction,
        terminals: comp.terminals.map((t) => ({ id: t.id, x: t.x, y: t.y })),
      };
      if (comp.resistance != null) out.resistance = comp.resistance;
      if (comp.voltage != null) out.voltage = comp.voltage;
      if (comp.current != null) out.current = comp.current;
      if (comp.gain != null) out.gain = comp.gain;
      if (comp.controllingComponentId) out.controllingComponentId = comp.controllingComponentId;
      if (comp.controlFrom) out.controlFrom = comp.controlFrom;
      if (comp.controlTo) out.controlTo = comp.controlTo;
      if (comp.note != null) out.note = comp.note;
      return out;
    }),
    connections: c.connections.map((cn) => ({
      id: cn.id,
      from: { componentId: cn.from.componentId, terminalId: cn.from.terminalId },
      to: { componentId: cn.to.componentId, terminalId: cn.to.terminalId },
      waypoints: cn.waypoints ?? [],
    })),
    nodes: c.nodes ?? [],
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

export async function solveCircuit(req: SolveRequest): Promise<Solution> {
  const body = {
    circuit: normalizeCircuit(req.circuit),
    method_id: req.methodId,
    solution_style: req.solutionStyle,
    load_label: req.loadLabel,
  };
  try {
    const res = await fetch(apiUrl("/api/circuits/solve"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await parseJsonResponse(res, "solve")) as Solution;
    return data;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return errorSolution(req.methodId, msg);
  }
}

export interface ValidationIssue {
  code: string;
  title: string;
  message: string;
  component_ids: string[];
  terminal_refs: { componentId: string; terminalId: string }[];
}

export async function validateCircuit(circuit: Circuit): Promise<{
  ok: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
}> {
  try {
    const res = await fetch(apiUrl("/api/circuits/validate"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(normalizeCircuit(circuit)),
    });
    const data = (await parseJsonResponse(res, "validate")) as {
      ok: boolean; errors: ValidationIssue[]; warnings: ValidationIssue[];
    };
    return data;
  } catch (err) {
    // If validation endpoint is unreachable, return ok=true so the user
    // can still attempt to solve (the solver itself validates too).
    return {
      ok: true,
      errors: [],
      warnings: [
        {
          code: "validation_unavailable",
          title: "Validation service unavailable",
          message: `Could not reach the validation endpoint: ${err instanceof Error ? err.message : String(err)}`,
          component_ids: [],
          terminal_refs: [],
        },
      ],
    };
  }
}

export async function getCircuitTopology(circuit: Circuit): Promise<{
  num_nodes: number;
  num_edges: number;
  reference_node: number | null;
  nodes: { index: number; members: { componentId: string; terminalId: string }[] }[];
  edges: { id: string; label: string; kind: string; node_a: number; node_b: number; value: number | null }[];
} | null> {
  try {
    const res = await fetch(apiUrl("/api/circuits/topology"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(normalizeCircuit(circuit)),
    });
    return (await parseJsonResponse(res, "topology")) as {
      num_nodes: number; num_edges: number; reference_node: number | null;
      nodes: { index: number; members: { componentId: string; terminalId: string }[] }[];
      edges: { id: string; label: string; kind: string; node_a: number; node_b: number; value: number | null }[];
    };
  } catch {
    return null;
  }
}

export interface RecognitionResponse {
  status: "ok" | "ambiguous" | "error";
  components: Record<string, unknown>[];
  connections: Record<string, unknown>[];
  uncertainties: string[];
  confidence: number;
  cv_features: Record<string, unknown>;
  needs_confirmation: boolean;
  error?: string | null;
}

export async function recognizeImage(imageBase64: string, mimeType: string): Promise<RecognitionResponse> {
  try {
    const res = await fetch(apiUrl("/api/image/recognize"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image_base64: imageBase64, mime_type: mimeType }),
    });
    return (await parseJsonResponse(res, "image/recognize")) as RecognitionResponse;
  } catch (err) {
    return {
      status: "error",
      components: [],
      connections: [],
      uncertainties: [
        `Cannot reach the recognition backend: ${
          err instanceof Error ? err.message : String(err)
        }`,
      ],
      confidence: 0,
      cv_features: {},
      needs_confirmation: true,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function confirmRecognizedCircuit(circuit: Circuit): Promise<{
  ok: boolean;
  errors: string[];
  warnings: string[];
  circuit: unknown;
}> {
  const res = await fetch(apiUrl("/api/image/confirm"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ circuit: normalizeCircuit(circuit) }),
  });
  return (await parseJsonResponse(res, "image/confirm")) as {
    ok: boolean; errors: string[]; warnings: string[]; circuit: unknown;
  };
}

export interface MethodRecommendation {
  method_id: string;
  method_name: string;
  suitability: "high" | "medium" | "low";
  reason: string;
  advantages: string[];
  limitations: string[];
  estimated_equations: number | null;
}

export interface AdvisorResult {
  ok: boolean;
  circuit_summary: Record<string, unknown>;
  recommended: MethodRecommendation[];
  alternatives: MethodRecommendation[];
  notes: string[];
}

export async function adviseCircuit(circuit: Circuit): Promise<AdvisorResult> {
  try {
    const res = await fetch(apiUrl("/api/circuits/advise"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(normalizeCircuit(circuit)),
    });
    return (await parseJsonResponse(res, "advise")) as AdvisorResult;
  } catch (err) {
    return {
      ok: false,
      circuit_summary: {},
      recommended: [],
      alternatives: [],
      notes: [`Cannot reach advisor backend: ${err instanceof Error ? err.message : String(err)}`],
    };
  }
}

export async function exportSolution(
  circuit: Circuit,
  methodId: AnalysisMethodId,
  format: "pdf" | "latex",
  loadLabel?: string,
): Promise<Blob> {
  const body = {
    circuit: normalizeCircuit(circuit),
    method_id: methodId,
    solution_style: "detailed",
    load_label: loadLabel,
  };
  const res = await fetch(apiUrl(`/api/export/${format}`), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    // Export returns a file (not JSON), so we can't use parseJsonResponse.
    // But we still detect HTML responses (the 404 bug).
    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("application/pdf") && !contentType.includes("application/x-tex") && !contentType.includes("text/plain")) {
      throw new ApiRoutingError(
        `Export routing error: expected PDF/LaTeX but received ${contentType} (HTTP ${res.status}). ` +
        `The request did not reach the FastAPI backend.`,
        res.status, contentType,
      );
    }
    throw new Error(`Export failed: HTTP ${res.status}`);
  }
  return await res.blob();
}

// ---------------------------------------------------------------------------
// Practice (Part 3)
// ---------------------------------------------------------------------------

export interface PracticeTopic {
  name: string;
  difficulties: string[];
}

export interface PracticeQuestionData {
  question_id: string;
  topic: string;
  difficulty: string;
  prompt: string;
  circuit: Circuit;
  answer_label: string;
  answer_unit: string;
  hint: string;
  expected_method: string;
  answer_keys: string[];
  _answer_for_check: Record<string, number>;
  tolerance: number;
}

export interface PracticeCheckResult {
  correct: boolean;
  user_answer: number;
  correct_answer: number;
  relative_error: number;
  primary_key: string;
  unit: string;
}

export async function fetchPracticeTopics(): Promise<PracticeTopic[]> {
  try {
    const res = await fetch(apiUrl("/api/practice/topics"));
    const data = (await parseJsonResponse(res, "practice/topics")) as { topics: PracticeTopic[] };
    return data.topics ?? [];
  } catch {
    return [];
  }
}

export async function generatePracticeQuestion(
  topic: string,
  difficulty: string,
): Promise<PracticeQuestionData | null> {
  try {
    const res = await fetch(apiUrl("/api/practice/generate"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic, difficulty }),
    });
    return (await parseJsonResponse(res, "practice/generate")) as PracticeQuestionData;
  } catch {
    return null;
  }
}

export async function checkPracticeAnswer(
  question: PracticeQuestionData,
  userAnswer: number,
): Promise<PracticeCheckResult | null> {
  try {
    const res = await fetch(apiUrl("/api/practice/check"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, user_answer: userAnswer }),
    });
    return (await parseJsonResponse(res, "practice/check")) as PracticeCheckResult;
  } catch {
    return null;
  }
}

function errorSolution(methodId: string, message: string): Solution {
  return {
    analysis_method: methodId,
    status: "error",
    circuit_id: null,
    circuit_name: null,
    detected_nodes: null,
    detected_branches: null,
    reference_node: null,
    given_values: {},
    assumptions: [],
    steps: [],
    results: {},
    verification: null,
    warnings: [],
    errors: [message],
  };
}

// ---------------------------------------------------------------------------
// Health check (for the settings page / diagnostics)
// ---------------------------------------------------------------------------

export interface BackendHealth {
  reachable: boolean;
  status: string | null;
  service: string | null;
  version: string | null;
  methods_count: number | null;
  millman_included: boolean | null;
  error: string | null;
  url: string;
}

export async function checkBackendHealth(): Promise<BackendHealth> {
  const url = apiUrl("/api/health");
  try {
    const res = await fetch(url);
    const data = (await parseJsonResponse(res, "health")) as {
      status: string; service: string; version: string;
    };
    // Also fetch solver health for method count
    let methods_count: number | null = null;
    let millman_included: boolean | null = null;
    try {
      const res2 = await fetch(apiUrl("/api/health/solver"));
      const data2 = (await parseJsonResponse(res2, "health/solver")) as {
        methods_count: number; millman_included: boolean;
      };
      methods_count = data2.methods_count;
      millman_included = data2.millman_included;
    } catch {
      // solver health optional
    }
    return {
      reachable: true,
      status: data.status,
      service: data.service,
      version: data.version,
      methods_count,
      millman_included,
      error: null,
      url,
    };
  } catch (err) {
    return {
      reachable: false,
      status: null,
      service: null,
      version: null,
      methods_count: null,
      millman_included: null,
      error: err instanceof Error ? err.message : String(err),
      url,
    };
  }
}
