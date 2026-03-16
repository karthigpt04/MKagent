<div align="center">

# 🤖 Advanced Agent Loop

[![Node.js Version](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)](https://nodejs.org/)
[![Pure Loop](https://img.shields.io/badge/Architecture-Pure%20Loop-orange.svg)](#architecture)
[![No Framework](https://img.shields.io/badge/Dependency-No%20LangGraph-red.svg)](#the-no-framework-philosophy)

**The longest-running, most stable autonomous agent loop.**<br>
Pure loop + file-based state machine. No complex frameworks. No black boxes.

[Quick Start](#-quick-start) • [Architecture](#-architecture--the-file-based-state-machine) • [Features](#-key-features) • [Design Doc](./DESIGN.md)
</div>

---

## 💡 What is this?

**Advanced Agent Loop** is an autonomous AI agent execution environment that ditches heavy, opaque frameworks (like LangGraph) in favor of a **transparent, file-based state machine**. 

Instead of hiding the agent's memory, context, and state in runtime objects, **the filesystem IS the state machine**. The agent reads, thinks, acts, and persists its progress straight to predictable Markdown and JSON files. If it crashes, it just looks at the files and resumes.

---

## 🏗️ Architecture & The File-Based State Machine

### The Pure Loop Approach

The core mechanic is as simple as possible. An intelligent pipeline that focuses entirely on context management and crash recovery:

```text
[Start / Resume] 
      │
      ▼
[Load File-based State (.agent/checkpoint.json)]
      │
      ▼
[Context Window > Limit?] ──(Yes)──> [Run Compaction] 
      │                                     │
    (No)                                    │
      │                                     ▼
      └────────────────────────────> [Build Initial Context]
                                            │
                                            ▼
                                     [LLM: Decide Action]
                                            │
                                            ▼
                                    [Execute Action / Tool]
                                            │
                                            ▼
                                [Update File State: progress.md, plan.md, etc.]
                                            │
                                            ▼
                                   [Action == Finish?] ──(No)──┐
                                            │                  │
                                          (Yes)                │
                                            │                  │
                                            ▼                  │
                                    [Done & Verified]          │
                                                               │
                                  <────────────────────────────┘
```

### The Workspace State

The current state of the agent is always human-readable and instantly editable, organized neatly in your project root:

<details>
<summary><b>View Directory Structure (`.agent/`)</b> <i>(Click to expand)</i></summary>

```text
workspace/
├── SOUL.md                  ← Agent identity: persona, tone, boundaries
├── AGENTS.md                ← Operating protocol: startup ritual, memory discipline
├── USER.md                  ← User profile: preferences, context, communication style
├── MEMORY.md                ← Curated long-term knowledge
├── .agent/                  ← The dynamic state engine
│   ├── task.md              ← Original task + refined understanding
│   ├── plan.md              ← Living plan: phases, subtasks, status
│   ├── progress.md          ← Step-by-step log of what was done
│   ├── context-summary.md   ← LLM-generated compaction of old context
│   ├── checkpoint.json      ← Machine-readable baseline for crash recovery
│   └── focus-chain.md       ← Human-editable priority steering
```

</details>

---

## ✨ Key Features

*   **🚫 No Vendor Lock-in / No LangGraph:** Simple, clear `while` loops that you can debug with basic `console.log`.
*   **💾 Crash-Safe Checkpoints:** Fails midway through a 100-step task? Run `node src/cli.js --resume` and it picks up exactly where it left off, recovering all context.
*   **📚 Advanced Compaction:** Intelligently summarizes its own context window to prevent the LLM from going "catatonic" or forgetting the primary goal on long-running tasks.
*   **🧠 Identity & Persistent Memory:** Uses `SOUL.md` and `MEMORY.md` to remember rules, preferences, and project context across radically separate sessions.
*   **🛠️ Dynamic Skill Creation:** The agent can write its own tools (`.agent/skills/*.md`) and use plugins on the fly to permanently enhance its capabilities.

---

## 🚀 Quick Start

### 1. Requirements
*   Node.js `>= 18.0.0`
*   An API key for your preferred LLM endpoint (OpenAI, Anthropic, or Local/Ollama).

### 2. Installation

Clone the repository and install the dependencies:

```bash
git clone https://github.com/TW-10519/Advanced-agent-loop.git
cd Advanced-agent-loop-main
npm install
```

### 3. How to Run (Usage)

<<<<<<< Updated upstream
Before running, ensure your environment is set up with an LLM provider by exporting `AGENT_BASE_URL` and `AGENT_MODEL`, or by relying on your chosen default configured in `src/config.js`.
=======
---

## How It Works

Each step, the agent:

1. Builds a structured prompt from files (not conversation history)
2. Calls the LLM, which returns one JSON action: `{"thought":"...", "tool":"read_file", "args":{"path":"x.js"}}`
3. Executes the tool and records the result
4. Checkpoints state to disk (crash-safe)
5. Repeats until `finish` or budget exhausted

The LLM never holds state between calls. Context is rebuilt from `.agent/*.md` files every step. Whether you're on step 5 or step 500, the prompt is the same size — only the compacted summary grows denser.

---

## Architecture

```
src/
  cli.js            Entry point, auto-detect, bootstrap
  loop.js           Main execution loop + JSON parser + anti-stall guards
  context.js        5-layer context assembly (identity, knowledge, state, session, guidance)
  config.js         Centralized config with model profiles and env var overrides
  llm.js            LLM API calls with retry and exponential backoff
  stages.js         6-phase execution lifecycle (intake → finalization)
  memory.js         Working memory (sliding window of recent steps)
  compaction.js     LLM-assisted summarization of old memory
  memory-store.js   Persistent memory logs (daily rotation)
  state.js          File I/O for checkpoint, progress, task state
  identity.js       Bootstrap SOUL.md, AGENTS.md, USER.md, MEMORY.md
  plan.js           Plan parsing and subtask tracking
  skills.js         Dynamic skill system (agent creates its own tools)
  tools/
    filesystem/     read_file, write_file, edit_file, list_dir, search_files, glob, patch
    execution/      run_command, webfetch, websearch, lsp
    planning/       update_plan, add_learning, think, finish, todowrite, todoread
    memory/         save_memory, search_memory, update_memory
    identity/       update_identity
    skills/         create_skill
    utils/          truncation, contract validation, guidance helpers
  routing/
    toolRegistry.js Tool definitions, categories, alias resolution
    router.js       Keyword + rule scoring (no LLM, pure logic)
    toolManager.js  Tool exposure (max 4 per step), freeze mode
    loopController.js Testable loop with injectable LLM
```

### Key Systems

**5-Layer Context Assembly** — The prompt is built from files, not history:

| Layer | Source | Purpose |
|-------|--------|---------|
| Identity | `SOUL.md`, `AGENTS.md` | Who the agent is, operating rules |
| Knowledge | Task file, `MEMORY.md`, learnings | What it knows |
| State | `plan.md`, `context-summary.md`, focus chain | Where it is |
| Session | Working memory (last N steps) | What just happened |
| Guidance | Runtime hints, error feedback, stage gates | What to do next |

**Stage-Based Execution** — 6-phase lifecycle with tool gates:


```
intake → discovery → planning → execution → verification → finalization
```

Each stage controls which tools are available and what conditions must be met to advance. The system parses required files from the task description and tracks their creation.

**Multi-Pass JSON Parser** — Handles messy model output:

1. Direct `JSON.parse`
2. Conservative repair (close missing `}` / `]`)
3. Extract JSON from prose/mixed text
4. Unwrap markdown fences
5. Parse XML tool calls (MiniMax models)
6. Classify failure type for targeted recovery feedback

**Crash Recovery** — `checkpoint.json` is written after every step. Resume with `--resume` to continue from the exact point of interruption — no re-planning, no lost work.

---

## Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `OPENAI_BASE_URL` | `http://172.30.140.63:9080/v1` | LLM API endpoint |
| `OPENAI_MODEL` | `gpt-oss-120b` | Model ID |
| `AGENT_API_KEY` | — | API key (also accepts `OPENAI_API_KEY`) |
| `AGENT_CONTEXT_WINDOW` | auto-detected | Override context window (tokens) |
| `AGENT_MAX_OUTPUT` | auto-scaled | Max output tokens per step |
| `AGENT_MAX_STEPS` | `0` (unlimited) | Hard step limit |
| `AGENT_TEMPERATURE` | profile-based | Model temperature |
| `AGENT_MEMORY_WINDOW` | auto-scaled | Steps kept in working memory |
| `AGENT_COMPACT_THRESHOLD` | auto-scaled | Char threshold for compaction |
| `AGENT_COMPACT_INTERVAL` | auto-scaled | Steps between compaction checks |
| `AGENT_MAX_ERRORS` | `8` | Consecutive errors before termination |
| `AGENT_ENABLE_STAGES` | `true` | Enable/disable stage system |

### Model Profiles

Profiles are auto-matched from the model ID. Override with `AGENT_PROFILE`:

| Profile | Context | Max Output | Temp | Best For |
|---------|---------|------------|------|----------|
| `gpt-oss-120b` | 32k | 6144 | 0.15 | Multi-file projects, complex reasoning |
| `minimax-m2.1-reap` | 16k | 2949 | 0.20 | Reasoning tasks, limited context |
| `qwen2.5-coder-32b` | 32k | 4096 | 0.10 | Pure coding tasks |
| `qwen3-30b` | 32k | 4096 | 0.20 | Fast inference (MoE) |
| `claude` | 200k | 8192 | 0.10 | Best overall (API) |
| `gpt-4o` | 128k | 4096 | 0.10 | General purpose (API) |

### Auto-Scaling

At startup, `cli.js` queries `/v1/models` to read the model's `max_model_len`, then scales:

- `contextWindow` = detected value
- `maxOutputTokens` = proportional (capped at 8192)
- `workingMemoryWindow` = proportional (7–50 steps)
- `compactionThresholdChars` = proportional
- `compactionIntervalSteps` = proportional (7–30)

All auto-scaled values can be overridden by their env vars.

---

## Using as a Plugin / Integrating into Your Own Agent

This system is designed to be modular. Here's how to adapt it:

### Swap the LLM Backend

Edit `src/config.js` or set environment variables:
>>>>>>> Stashed changes

**Run a Standard Task:**
Provide a task directly in quotes.
```bash
node src/cli.js "Build a basic Express web server with two routes"
```
Or, if you prefer the `npm` wrapper:
```bash
npm start -- "Create a simple README for my new project"
```

**Run in a Specific Workspace:**
Use the `-w` or `--workspace` flag to safely modify external codebases instead of the agent repository.
```bash
node src/cli.js --workspace /path/to/my/project "Refactor the authentication module"
```

**Resume an Interrupted Task:**
If the agent hit an API limit, you quit the process, or your machine fell asleep, just resume exactly where it left off:
```bash
node src/cli.js --resume
```

**Run the Evolution & Stress Tests:**
The project includes an entire suite of stress tests to prove loop reliability.
```bash
# Run unit tests
npm test

# Run the long-running persistence stress suite
./run-longest-spec-stress.sh
```

---

## ⚙️ Environment Configuration

<<<<<<< Updated upstream
Set these variables in your terminal to easily swap out models or change parameters:

| Variable | Description | Default |
|----------|-------------|---------|
| `AGENT_BASE_URL` | The endpoint for your LLM (OpenAI compatible) | *In `src/config.js`* |
| `AGENT_MODEL` | The specific model to use (e.g., `gpt-4o`) | *In `src/config.js`* |
| `AGENT_MAX_STEPS` | Max operations before forcing a halt | `100` |
| `AGENT_CONTEXT_WINDOW` | Threshold to trigger context compaction | `20000` (chars) |
=======
| File | Description |
|------|-------------|
| [WORKFLOW.md](WORKFLOW.md) | Step-by-step walkthrough of the entire loop |
| [DESIGN.md](DESIGN.md) | Architecture blueprint, research findings, design decisions |
| [PROJECT_CHARTER.md](PROJECT_CHARTER.md) | Project objectives, scope, milestones |
| [RESEARCH_REPORT.md](RESEARCH_REPORT.md) | OpenClaw/OpenDevin/Cline comparative research |
| [AGENTS.md](AGENTS.md) | Operating protocol (used by the agent at runtime) |
| [SOUL.md](SOUL.md) | Agent identity definition |
| [docs/architecture/](docs/architecture/) | Stage-based execution and architecture docs |
| [docs/parser-hardening-review.md](docs/parser-hardening-review.md) | Parser test suite analysis |
| [docs/parser-test-cases.md](docs/parser-test-cases.md) | Parser test case reference |
| [docs/presentation.md](docs/presentation.md) | Plain-English project overview |
>>>>>>> Stashed changes

---

## 📖 Deep Dive Reading

Ready to see how the sausage is made? Check out our research and design rationales:
*   [**The Design Document** (`DESIGN.md`)](./DESIGN.md) - Why we ditched frameworks.
*   [**The Research Report** (`RESEARCH_REPORT.md`)](./RESEARCH_REPORT.md) - An analysis of OpenDevin and Cline's scale architectures and why file-based state won out.

---

<div align="center">
<i>"The filesystem is the state machine."</i>
</div>
