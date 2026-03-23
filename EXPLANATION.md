# How MKagent Works — A Complete Walkthrough

## What Is This?

MKagent is an **autonomous coding agent** — you give it a task (like "Build a REST API"), and it works through it step-by-step, completely on its own, using an AI brain (any OpenAI-compatible LLM).

**Zero external frameworks.** No LangChain, no LlamaIndex. Just a `while` loop, file I/O, and `fetch`.

---

## Core Philosophy

> **The filesystem IS the state machine.**

All state is persisted to markdown/JSON files. This makes execution:
- **Inspectable** — you can read the files while it runs
- **Resumable** — crashes don't lose work
- **Human-readable** — it's all just markdown

---

## How It Runs — The Main Loop

```
node src/cli.js --workspace ./my-project --task "Build a REST API"
```

### Startup (cli.js)
1. Auto-detects the AI model's context window from the server
2. Scales all memory/compaction parameters proportionally
3. Bootstraps identity files (SOUL.md, AGENTS.md)
4. Calls `runLoop()` — the main engine

### The Loop (loop.js)

```
while (step < maxSteps) {
    step++
    1. Compaction check    → compress memory if too big
    2. Route tools         → keyword-score to pick tool category
    3. Build context       → assemble 5-layer prompt from files
    4. Call LLM            → get one JSON action back
    5. Parse response      → 6-strategy JSON parser
    6. Execute tool        → read_file, write_file, run_command, etc.
    7. Record result       → push to working memory
    8. Checkpoint          → save state to disk
}
```

---

## The 7 Key Systems

### 1. Five-Layer Context Assembly (context.js)

The LLM **never sees raw chat history**. Each step, a fresh prompt is built from files:

| Layer | Source | Purpose |
|-------|--------|---------|
| Identity | SOUL.md, AGENTS.md | Who the agent is |
| Knowledge | task.md, MEMORY.md, learnings | What it knows |
| State | plan.md, context-summary.md | Current progress |
| Session | Working memory (last N steps) | What just happened |
| Guidance | Error hints, stage instructions | What to do next |

### 2. Tool Router (routing/router.js)

Pure keyword-based scoring (no LLM calls). Routes task text to a tool category, then exposes max 4 tools per step.

### 3. Working Memory + Compaction (memory.js, compaction.js)

- Last N steps kept in full detail
- Old steps summarized by LLM into context-summary.md
- Important data flushed to persistent files before compression

### 4. Stage System (stages.js)

6-phase lifecycle with tool gates:
```
intake → discovery → planning → execution → verification → finalization
  5%       10%         10%         55%          10%           10%
```

### 5. Anti-Stall Guards (loop.js)

- Think guard: no 2 consecutive think calls
- Loop detection: same tool+args 3+ times → intervention
- Parse error recovery: 3+ bad JSON → force-inject recovery
- Write thrash detection: same file rewritten 5+ times → stop
- Error cap: 8 consecutive errors → terminate

### 6. Crash Recovery (state.js)

`checkpoint.json` written every step. Resume with `--resume`.

### 7. Multi-Pass JSON Parser (loop.js)

6 fallback strategies: direct parse → repair braces → extract from prose → unwrap fences → parse XML → classify error.

---

## Workspace State

```
.agent/
  checkpoint.json       → crash recovery state
  task.md               → original task
  plan.md               → living checklist
  progress.md           → step-by-step log
  context-summary.md    → compacted history
  learnings.md          → agent discoveries
  memory/
    YYYY-MM-DD.md       → daily memory logs
    files-touched.json  → file tracking
    commands-run.json   → command history
  skills/
    *.md                → agent-created tools
```

---

## A Single Step Traced

```
Step 12:
  1. Memory OK → skip compaction
  2. Route: "test" keyword → execution category
  3. Tools exposed: [run_command, read_file, write_file, finish]
  4. Build 5-layer prompt from files
  5. AI returns: {"thought":"Test the server","tool":"run_command","args":{"command":"npm test"}}
  6. Execute: runs `npm test` in subprocess
  7. Record result to working memory
  8. Save checkpoint.json
  9. Loop back
```

---

## Key Files

| File | Purpose |
|------|---------|
| src/cli.js | Entry point, auto-detection, bootstrap |
| src/loop.js | THE main execution loop |
| src/context.js | 5-layer prompt assembly |
| src/config.js | Configuration + model profiles |
| src/llm.js | LLM API client with retry logic |
| src/stages.js | 6-phase lifecycle |
| src/memory.js | Working memory (sliding window) |
| src/compaction.js | Memory compression |
| src/state.js | File-based state I/O |
| src/routing/router.js | Keyword-based tool routing |
| src/tools/ | All 30+ tools |
| SOUL.md | Agent identity |
| AGENTS.md | Operating protocol |
