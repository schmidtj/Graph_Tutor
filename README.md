<div align="center">

# Graph Tutor

**A local, single-user AI tutor powered by a persistent knowledge graph, Bayesian mastery tracking, and spaced repetition.**

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![SQLite + LadybugDB](https://img.shields.io/badge/Storage-SQLite%20%2B%20LadybugDB-0F80CC)](#architecture)
[![OpenRouter](https://img.shields.io/badge/Models-OpenRouter-6366F1)](https://openrouter.ai/)

[Overview](#overview) · [Screenshots](#screenshots) · [How It Works](#how-it-works) · [Architecture](#architecture) · [Getting Started](#getting-started) · [Configuration](#configuration) · [Development & Scripts](#development--scripts)

</div>

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="Graph Tutor dashboard showing goal prompt, review queue, knowledge graph mastery breakdown, and recent lessons" width="100%" />
</p>

---

## Overview

**Graph Tutor** is a local, single-user AI learning platform inspired by [amosblomqvist/learn](https://github.com/amosblomqvist/learn). Rather than dumping long explanations into an unstructured chat thread, it maps the exact edge of what you know through graded quizzes, designs a dependency-ordered lesson plan from your foundations to your goal, and teaches **one reasoning step at a time**.

Every concept you probe, learn, or review is canonicalized and stored in a local property graph (`LadybugDB`) paired with SQLite. Future lessons automatically retrieve what you already know across subjects, skip what is solid, target recorded misconceptions, and schedule FSRS spaced reviews so understanding sticks.

### Key Capabilities

- **Enforced 3-Phase Pedagogy (`Probe → Plan → Teach`)**: Tool availability is gated per phase on the server. The tutor must bracket your knowledge boundary and get your approval on a DAG lesson plan before teaching begins.
- **Zero-Leak Server-Side Quizzes**: Options are shuffled server-side, answer keys and explanations never leave the server prior to grading, reasoning tokens and provider metadata are stripped from the SSE stream, and leak checks reject questions that hint at the right option.
- **Persistent Cross-Lesson Knowledge Graph**: Concepts, aliases, `DEPENDS_ON` prerequisite edges (with `why` rationales), and recorded `Misconception` nodes persist in an embedded LadybugDB graph and render interactively via Cytoscape + Dagre.
- **Bayesian Knowledge Tracing (BKT) + Graph-Aware FSRS**: Mastery updates incorporate option-count guessing, learner confidence (`Sure` vs `Guessing`), and `"I don't know"` responses. When a previously solid prerequisite lapses during review, mastery decays across its 2-hop dependents.
- **Vision-Verified Diagrams & Interactive JS Visuals**: Beyond inline KaTeX math and Mermaid diagrams, the tutor can author hand-crafted SVG diagrams (`@resvg/resvg-js` + vision review loop) and sandboxed interactive Canvas/SVG widgets verified across animation frames and slider extremes in headless Chromium (`playwright-core`).
- **Per-Role Multi-Model Routing**: Configure separate OpenRouter models for five specialist roles—Tutor, Fact-checker (with web search), Tidier (canonicalizer), Illustrator, and Diagram checker—plus your own custom learning philosophy.
- **Resumable Turns & Markdown Export**: Turns drain and persist server-side even if the browser disconnects, and any lesson can be exported to clean Markdown (with Mermaid plan DAGs and redacted open quizzes).

---

## Screenshots

### Guided 3-Phase Lessons & Live Lesson Plan DAG

Each session tracks progress across **Probe**, **Plan**, and **Teach**, keeping an interactive lesson plan DAG and your live graph subgraph pinned alongside the conversation.

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/session-header.png" alt="Eigenvalues lesson showing 3-phase stepper, graded LaTeX matrix quiz, and lesson plan sidebar" />
      <p align="center"><em>Phase stepper (Probe → Plan → Teach), graded LaTeX quiz, and interactive plan DAG sidebar</em></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/session-quiz.png" alt="Active Quick Check quiz with KaTeX matrix options, confidence toggle, I don't know escape hatch, and keyboard shortcuts" />
      <p align="center"><em>Server-graded Quick Check with confidence toggle (Sure / Guessing), I don't know [D], and keyboard shortcuts</em></p>
    </td>
  </tr>
</table>

### Vision-Verified Diagrams & Interactive Visuals

When words aren't enough, the tutor commissions verified static SVG diagrams (`visualize`) or interactive, animated JavaScript widgets (`animate`) that run in a sandboxed stage with live controls.

<p align="center">
  <img src="docs/screenshots/session-visual-synapse.png" alt="Synaptogenesis lesson showing graded quiz feedback, a vision-verified synaptic cleft diagram, and a completed lesson plan DAG" width="100%" />
  <br />
  <em>Vision-verified SVG diagram rendered inline during a synaptogenesis lesson alongside the completed dependency plan</em>
</p>

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/widget-eigen.png" alt="Interactive eigenvector widget with Angle theta slider set to 45 degrees showing Av = 3v" />
      <p align="center"><em>Interactive <code>animate</code> widget: drag <code>Angle θ</code> to discover where <code>Av</code> aligns with <code>v</code></em></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/widget-synapse.png" alt="Animated synaptic transmission widget showing vesicle fusion, neurotransmitter diffusion, and receptor binding with Play and Replay controls" />
      <p align="center"><em>Animated <code>animate</code> widget: synaptic transmission timeline with live receptor counter and playback controls</em></p>
    </td>
  </tr>
</table>

### Knowledge Graph Explorer & Concept Inspector

Explore every concept you have encountered, filter by topic or mastery status, inspect prerequisite/dependent chains and quiz history, or launch a targeted lesson straight from any node.

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/knowledge-graph.png" alt="Knowledge Graph Explorer showing 38 interconnected concepts across topics colored by mastery status" />
      <p align="center"><em>Full Cytoscape + Dagre knowledge graph with search, topic filter, and mastery legend</em></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/concept-detail.png" alt="Concept detail side sheet showing aliases, mastery progress bar, prerequisites, dependents, quiz history, and Teach me this button" />
      <p align="center"><em>Concept detail drawer: aliases, mastery progress, prerequisite chain, quiz history, and "Teach me this"</em></p>
    </td>
  </tr>
</table>

### Spaced Review & Multi-Model Settings

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/spaced-review.png" alt="FSRS Spaced Review page showing a decayed Eigenvector concept and a generated LaTeX review quiz" />
      <p align="center"><em>FSRS Spaced Review: freshly generated check for a concept due for review</em></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/settings.png" alt="Settings page configuring five OpenRouter model roles and a custom learning philosophy" />
      <p align="center"><em>Per-role OpenRouter model selection and custom learning philosophy</em></p>
    </td>
  </tr>
</table>

---

## How It Works

### 1. Teaching Philosophy & Phase State Machine

Graph Tutor is built around two teaching principles encoded into its system prompt and phase engine (`lib/tutor/systemPrompt.ts`, `lib/tutor/phases.ts`):

1. **Unconditional truths first**: Establish caveat-free foundations that the brain can safely commit to before layering derived ideas on top.
2. **Motivated discovery ("How could I have discovered this?")**: Every step is motivated from the problem it solves—adapting between Socratic checks and expository walkthroughs, one reasoning step per message.

Each session moves through a strict server-enforced state machine where only phase-appropriate tools are exposed:

| Phase | Purpose | Active Tools |
| :--- | :--- | :--- |
| **1. Probe** | Binary-search the edge of your knowledge (floor + ceiling) on every goal-relevant strand and clarify your goal. | `quiz`, `ask_user_question`, `get_learner_context`, `research`, `finish_probe` |
| **2. Plan** | Fact-check/scope the topic with web search, design a prerequisite DAG from your foundations to the goal, and wait for approval. | `ask_user_question`, `get_learner_context`, `research`, `present_plan` |
| **3. Teach** | Walk the approved plan node by node (`set_current_node` → motivate → establish → quiz-check → `complete_node`), generating diagrams or interactive widgets when helpful. | `quiz`, `ask_user_question`, `get_learner_context`, `research`, `visualize`, `animate`, `set_current_node`, `complete_node`, `finish_session` |
| **4. Done** | Summarize what landed, save concepts to your graph and review schedule, and handle brief follow-ups. | *(conversational follow-up)* |

### 2. Knowledge Graph & Canonicalization

When a quiz or lesson plan introduces concepts, `lib/kg/graph.ts` resolves them against existing `Concept` nodes in `graph.lbug` using lexical retrieval followed by an LLM canonicalizer (`Tidier`) to merge synonyms, abbreviations, and notation variants (e.g., *1-form* ↔ *covector field*) into aliases instead of duplicates. New plan nodes are also linked to concepts from prior sessions (`linkToExisting`) so knowledge compounds across lessons.

### 3. Mastery Tracking (BKT) & Graph-Aware Spaced Review (FSRS)

- **Mastery estimation (`lib/mastery/bkt.ts`)**: Uses Bayesian Knowledge Tracing (`prior = 0.30`, `P(slip) = 0.10`, `P(learn) = 0.15`, `P(guess) = 1 / optionCount`). Answering correctly while marked `Guessing` raises `P(guess)` to `0.50` (weaker evidence); choosing `"I don't know"` sets `P(guess) = 0` so honest gaps are tracked cleanly. A wrong answer marked `Sure` records a `Misconception` node in the graph for future sessions to repair first.
- **Mastery status (`lib/domain.ts`)**:
  - `unknown` — no evidence yet
  - `frontier` — seen in a quiz/lesson, mastery `< 0.50`
  - `learning` — mastery `0.50 – 0.89`
  - `solid` — mastery `≥ 0.90` and retrievability `≥ 0.70`
  - `decayed` — FSRS retrievability has dropped below `0.70`
- **Prerequisite decay propagation (`lib/srs/srs.ts`)**: Cards are scheduled with `ts-fsrs` (`Again` on wrong/don't know, `Hard` on guessing-correct, `Good` on sure-correct). If a previously `solid` concept lapses (`Again`), mastery decays across its dependents up to 2 hops away (`mastery *= 0.85^hop`) to flag ideas whose foundation has weakened.

### 4. Visual Verification Pipelines

- **Static SVG (`lib/tutor/visualize.ts`)**: The `visual` model hand-authors an SVG → `@resvg/resvg-js` renders it to a 1200px-wide PNG → the `vision` model inspects geometry, coordinates, and label collisions against the brief (up to 3 attempts).
- **Interactive & Animated JS (`lib/tutor/widget.ts`, `lib/tutor/widgetBrowser.ts`)**: The `visual` model writes a self-contained Canvas/SVG script using the built-in `viz` helper (`viz.canvas`, `viz.svg`, `viz.animate`, `viz.slider`, `viz.button`, `viz.toStage`) → syntax-checked and executed offline in headless Chromium (`playwright-core`) → screenshots captured at load, across animation timestamps, and at slider extremes → inspected by the `vision` model before returning to the chat (up to 3 attempts).

---

## Architecture

```mermaid
flowchart LR
  UI["Next.js 16 + React 19 UI<br/>(Dashboard · Session · Graph · Review · Settings)"]

  subgraph API["Next.js App Router API (Node.js runtime)"]
    Chat["/api/chat<br/>SSE stream + Quiz Redaction"]
    Quiz["/api/quiz/grade<br/>BKT + FSRS + Misconceptions"]
    GraphAPI["/api/graph & /api/concepts"]
    ReviewAPI["/api/review/next & stats"]
    ExportAPI["/api/sessions/[id]/export"]
  end

  subgraph AI["OpenRouter via Vercel AI SDK"]
    Tutor["Tutor & Researcher (Web)"]
    Canon["Canonicalizer (Tidier)"]
    Vis["Visual Maker + Vision Inspector"]
  end

  subgraph Render["Local Verification Sandbox"]
    Resvg["@resvg/resvg-js (SVG → PNG)"]
    PW["playwright-core (Headless Chromium)"]
  end

  subgraph Storage["Local Data Directory (./data)"]
    SQLite[("app.db (SQLite + Drizzle)<br/>sessions · messages · quizzes<br/>attempts · mastery · srs_cards")]
    Lbug[("graph.lbug (LadybugDB)<br/>Concept · DEPENDS_ON<br/>Misconception · ABOUT")]
    Assets["visuals/*.png & widgets/*.html"]
  end

  UI <--> Chat
  UI <--> Quiz
  UI <--> GraphAPI
  UI <--> ReviewAPI
  UI --> ExportAPI

  Chat <--> Tutor
  Chat <--> Vis
  Quiz <--> Canon
  GraphAPI <--> Canon
  ReviewAPI <--> Tutor

  Vis <--> Resvg
  Vis <--> PW
  Vis --> Assets

  Chat <--> SQLite
  Quiz <--> SQLite
  Quiz <--> Lbug
  GraphAPI <--> SQLite
  GraphAPI <--> Lbug
  ReviewAPI <--> SQLite
  ReviewAPI <--> Lbug
```

### Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Framework & UI** | Next.js 16 (App Router), React 19, TypeScript 5, Tailwind CSS v4, shadcn/ui + Base UI, Lucide Icons, Sonner |
| **AI & Streaming** | Vercel AI SDK (`ai` v7, `@ai-sdk/react`), `@openrouter/ai-sdk-provider`, Zod v4 |
| **Storage** | SQLite (`better-sqlite3` + Drizzle ORM) & Embedded Property Graph (`lbug` / LadybugDB via Cypher) |
| **Learning Engine** | Custom Bayesian Knowledge Tracing (`lib/mastery/bkt.ts`), FSRS (`ts-fsrs`) |
| **Visuals & Math** | Cytoscape + `cytoscape-dagre`, Mermaid v12, KaTeX + `react-markdown` + `remark-math`, `@resvg/resvg-js`, `playwright-core` |
| **Testing & Tooling** | Bun (`1.3+`), Node 22+, Vitest, ESLint 9 |

### Project Layout

```text
app/
├── page.tsx                  # Dashboard (goal input, review queue, graph summary, recent lessons)
├── session/[id]/page.tsx     # Active lesson view (phase stepper, chat, quizzes, plan/graph sidebar)
├── graph/page.tsx            # Interactive Knowledge Graph Explorer & ConceptSheet
├── review/page.tsx           # FSRS Spaced Review loop
├── settings/page.tsx         # Per-role OpenRouter model picker & learning philosophy
├── dev/fixtures/             # Dev-only UI component & full-page fixture gallery
└── api/                      # Route handlers (chat, quiz/grade, graph, concepts, review, sessions, visuals, widgets)
components/                   # Chat cards, Cytoscape canvas, Mermaid, KaTeX Markdown, shadcn/ui primitives
lib/
├── ai/                       # OpenRouter provider & per-role model resolution
├── db/                       # SQLite client & Drizzle schema
├── kg/                       # LadybugDB driver, concept canonicalization, cross-session linking, retrieval, repair
├── mastery/                  # Bayesian Knowledge Tracing (BKT)
├── quiz/                     # Quiz creation, anti-leak validation, server-side grading
├── srs/                      # FSRS scheduling, prerequisite decay propagation, review quiz generation
├── tutor/                    # Phase machine, tools, redaction stream, research, SVG & JS widget builders, export
└── ui/                       # API helpers, graph element builders, fixture data
scripts/                      # E2E smoke tests and knowledge graph health/repair/export utilities
```

---

## Getting Started

### Prerequisites

- **[Bun](https://bun.sh/)** (`1.3.5` or later)
- **[Node.js](https://nodejs.org/)** (`22` or later — required for running scripts that load both native DB modules)
- An **[OpenRouter](https://openrouter.ai/)** API key (`OPENROUTER_API_KEY`)
- *(Optional, for interactive `animate` widgets)* Playwright's Chromium binary installed via `bunx playwright-core install chromium`

### Installation & Running

```bash
# 1. Clone the repository
git clone https://github.com/schmidtj/Graph_Tutor.git
cd Graph_Tutor

# 2. Install dependencies
bun install

# 3. Export your OpenRouter API key (or place it in .env.local)
export OPENROUTER_API_KEY="sk-or-v1-..."

# 4. Build and start the production server
bun run build
bun run start -- -p 3010
```

Open [http://localhost:3010](http://localhost:3010) in your browser.

For local development with hot reload:

```bash
bun run dev -- -p 3010
```

### Environment Variables

| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `OPENROUTER_API_KEY` | Yes | — | OpenRouter API key used for all model roles and web-search research. |
| `DATA_DIR` | No | `./data` | Directory where local databases and generated assets are stored. |

### Local Data Storage

All state is stored locally inside `DATA_DIR` (default `./data`, gitignored):

- `app.db` — SQLite database for sessions, chat history, quizzes, attempts, BKT mastery state, FSRS review cards, and settings
- `graph.lbug` — Embedded LadybugDB knowledge graph (`Concept`, `DEPENDS_ON`, `Misconception`, `ABOUT`)
- `visuals/` — Vision-verified PNG diagrams rendered from SVG
- `widgets/` — Vision-verified standalone HTML/JS interactive widgets

Delete the `./data` folder at any time to start fresh, or point `DATA_DIR` elsewhere to keep separate profiles.

---

## Configuration

Open **Settings** (`/settings`) to configure an OpenRouter model for each specialist role and optionally customize your **learning philosophy** (appended directly to the tutor's system prompt):

| Role Key | Settings Label | Responsibility | Default Model |
| :--- | :--- | :--- | :--- |
| `tutor` | **Tutor** | Probes your edge, plans lessons, teaches step by step, and writes quizzes. | `anthropic/claude-sonnet-5.5` |
| `researcher` | **Fact-checker** | Runs isolated web-search briefs with citations before planning or when verifying facts. | `z-ai/glm-5.3` |
| `canonicalizer` | **Tidier** | Deduplicates synonyms/abbreviations and links concepts across sessions. | `google/gemini-3.8-flash` |
| `visual` | **Illustrator** | Authors hand-crafted SVGs (`visualize`) and interactive JS widgets (`animate`). | `anthropic/claude-sonnet-5.5` |
| `vision` | **Diagram checker** | Visually inspects rendered PNGs and widget frames against the brief (must support image input). | `google/gemini-3.8-flash` |

> [!TIP]
> The default tutor (`anthropic/claude-sonnet-5.5`) starts streaming a turn in roughly 5–9 seconds. Reasoning-heavy models such as `moonshotai/kimi-k3` also teach well, but long hidden reasoning chains can make individual turns take several minutes.

---

## Development & Scripts

### Quality Checks & Tests

```bash
bunx next typegen && bun run typecheck && bun run lint && bun run test
```

### End-to-End Session Smoke Test

Play a full learner session end to end over HTTP against a running server. This script also verifies that **no `correctAnswer`, reasoning chunk, or provider metadata** ever reaches the browser before grading:

```bash
SMOKE_BASE_URL=http://localhost:3010 bun scripts/smoke-session.ts
```

> [!NOTE]
> The smoke script creates a real session inside whichever `DATA_DIR` the target server uses. Start the server with a scratch `DATA_DIR` if you want to keep your personal graph clean.

### Knowledge Graph Utilities (Run with Node)

> [!IMPORTANT]
> Scripts that open both native modules (`better-sqlite3` and `lbug`) directly in the same process **must run under Node 22+** rather than Bun, as Bun crashes when loading both native addons together.

```bash
# Inspect graph structure (components, cycles, cross-session edges) and retrieval health
DATA_DIR=./data node --experimental-strip-types --import ./scripts/register-alias.mjs scripts/kg-health.ts

# Dry-run graph repair (deduplicate concepts, normalize names, infer cross-session edges)
DATA_DIR=./data node --experimental-strip-types --import ./scripts/register-alias.mjs scripts/repair-graph.ts
# Apply changes in place (add --backfill-schedule to create missing FSRS cards):
DATA_DIR=./data node --experimental-strip-types --import ./scripts/register-alias.mjs scripts/repair-graph.ts --apply

# Export a portable JSON snapshot of the knowledge graph to ./graph-snapshots/
DATA_DIR=./data node --experimental-strip-types --import ./scripts/register-alias.mjs scripts/export-graph.ts

# End-to-end graph, BKT, and FSRS smoke test (writes to ./data-dev-graph by default)
node --experimental-strip-types --import ./scripts/register-alias.mjs scripts/smoke-graph.ts
```

### Dev Fixture Gallery

When running in development (`bun run dev`), visit `/dev/fixtures` or `/dev/fixtures/session` to preview every chat card, quiz state, visual/widget state, and full page against local mock data without making OpenRouter API calls.

---

## License

This project is licensed under the [MIT License](LICENSE).
