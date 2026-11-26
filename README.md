# CIRCUITX

**Advanced Electrical Circuit Analysis Platform**

Built by **Shahram Anwar** — Sukkur IBA University — Computer Systems Engineering — 3rd Semester — Electrical Circuit Analysis

---

## Quick Start (2 commands)

```bash
# 1. Install everything (frontend + backend deps)
bash setup.sh

# 2. Start the app (backend + frontend together)
bash start.sh
```

Then open **http://localhost:3000**

That's it. Press `Ctrl+C` to stop.

---

## Prerequisites

You need these installed on your computer:

| Tool | Version | Download |
|---|---|---|
| **Node.js** | 18+ | https://nodejs.org |
| **Python** | 3.11+ | https://python.org |

Bun is recommended but not required (npm works too): https://bun.sh

---

## What CIRCUITX does

- Draw circuits on an interactive SVG editor (11 component types)
- Solve with 15 analysis methods (Ohm's Law, KCL, KVL, Nodal, Mesh, Thevenin, Norton, etc.)
- Dependent sources (VCVS, CCVS, VCCS, CCCS)
- Symbolic math — exact fractions via SymPy
- Step-by-step solutions with verification (KCL/KVL/Ohm/Power balance)
- Upload a circuit image → vision model recognizes components
- Compare multiple methods on the same circuit
- Practice mode with math-verified questions
- PDF and LaTeX export
- Circuit sharing via links

**Millman's Theorem is permanently excluded.**

---

## Project structure

```
circuitx/
├── setup.sh              ← run once to install deps
├── start.sh              ← run to start everything
├── .env.example          ← optional config (Supabase, deployment)
├── src/                  ← Next.js frontend (TypeScript)
│   ├── components/       ← 12 pages + circuit editor + solution viewer
│   └── lib/              ← API client, stores, circuit logic
├── backend/              ← Python FastAPI solver
│   ├── app/              ← topology, MNA, solvers, verification, recognition
│   ├── tests/            ← 77 automated tests
│   ├── requirements.txt  ← Python dependencies
│   └── supabase/         ← SQL schema (optional)
└── download/             ← Documentation
```

---

## Tests

```bash
cd backend
python3 -m pytest tests/ -v
# → 77 passed
```

---

## Deploy to Vercel + Render

See **[download/CIRCUITX-Deployment-Guide.md](download/CIRCUITX-Deployment-Guide.md)** for step-by-step instructions.

**Short version:**
1. Push to GitHub
2. Deploy backend to Render (free tier) → get URL
3. Deploy frontend to Vercel → set `NEXT_PUBLIC_BACKEND_URL` to the Render URL

---

## Documentation

| File | Content |
|---|---|
| `download/CIRCUITX-Final-Documentation.md` | Complete technical reference |
| `download/CIRCUITX-Audit-Report.md` | Audit of fixes applied |
| `download/CIRCUITX-Deployment-Guide.md` | Local + Vercel + Render setup |
| `download/CIRCUITX-Academic-Project-Report.md` | University submission report |

---

**CIRCUITX** — *Your workspace for electrical circuit analysis and theorem-based problem solving.*
