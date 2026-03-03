<div align="center">

# 🤖 Advanced Agent Loop

[![Node.js Version](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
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

Before running, ensure your environment is set up with an LLM provider by exporting `AGENT_BASE_URL` and `AGENT_MODEL`, or by relying on your chosen default configured in `src/config.js`.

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

Set these variables in your terminal to easily swap out models or change parameters:

| Variable | Description | Default |
|----------|-------------|---------|
| `AGENT_BASE_URL` | The endpoint for your LLM (OpenAI compatible) | *In `src/config.js`* |
| `AGENT_MODEL` | The specific model to use (e.g., `gpt-4o`) | *In `src/config.js`* |
| `AGENT_MAX_STEPS` | Max operations before forcing a halt | `100` |
| `AGENT_CONTEXT_WINDOW` | Threshold to trigger context compaction | `20000` (chars) |

---

## 📖 Deep Dive Reading

Ready to see how the sausage is made? Check out our research and design rationales:
*   [**The Design Document** (`DESIGN.md`)](./DESIGN.md) - Why we ditched frameworks.
*   [**The Research Report** (`RESEARCH_REPORT.md`)](./RESEARCH_REPORT.md) - An analysis of OpenDevin and Cline's scale architectures and why file-based state won out.

---

<div align="center">
<i>"The filesystem is the state machine."</i>
</div>
