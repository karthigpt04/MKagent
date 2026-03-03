# Advanced Agent Loop v2.0 — Design Document

> **Goal:** Build the longest-running, most stable autonomous agent loop possible.
> Features: SOUL.md identity, persistent memory with pre-compaction flush, dynamic skill creation, parser/tool-failure recovery guidance, and crash-safe checkpoints.
> No LangGraph. No framework. Just a pure execution loop with battle-tested state/memory/context management.

---

## The Problem

LangGraph and similar frameworks exist because early LLMs were unreliable — they hallucinated, lost track of state, and drifted off-task. The solution was to externalize state management into a directed graph runtime.

**But that era is over.** Modern agents (OpenDevin, Cline, SWE-Agent) prove that you can run hundreds of steps stably if you solve three things at the loop level:

1. **Context window management** — The LLM forgets once you exceed its window. You must compact intelligently.
2. **State-as-files** — Instead of in-memory graphs, persist state to markdown/JSON. The filesystem IS the state machine.
3. **Anti-drift** — The LLM wanders. You need focus mechanisms that scale with loop length.

---

## Research Findings

### OpenDevin Architecture
- **Core loop:** Simple `for i in range(max_iterations): action = agent.step(state)` — no graph.
- **Two-tier memory:**
  - Short-term: In-memory `Monologue` list, compacted via LLM summarization when >20K chars
  - Long-term: ChromaDB vector store, never pruned, searchable via `recall` action
- **State lifecycle:** Tasks go `open → in_progress → completed → verified → abandoned` with cascade rules
- **Budget:** Dual limit — max iterations (100) + max characters (5M chars ≈ 1M tokens)
- **Anti-drift:** Task in every prompt, dynamic hints based on last action type, think-action alternation rule
- **Compaction trigger:** Character count threshold (20K), summarizes entire thought array

### Cline Architecture
- **Two compaction strategies:**
  - Programmatic: Delete middle messages, keep first+last, inject truncation notice
  - Auto-Condense: LLM generates 10-section summary, loads key files, replaces entire history
- **File tracking:** chokidar watchers, stale file alerts, edit timestamps per file
- **Focus chain:** Markdown checklist, periodic reminders (every 6 requests), escalating urgency
- **Checkpoint system:** Shadow git repo, commits at every tool call, full workspace rollback
- **Duplicate optimization:** Detects repeated file reads, replaces earlier reads with notices (saves 30%+ context)
- **Mistake detection:** Consecutive error counter, auto-pauses after N failures

### Key Patterns Extracted

| Pattern | OpenDevin | Cline | Our Approach |
|---------|-----------|-------|------------|
| Compaction trigger | 20K char threshold | Token count vs model limit | Hybrid: char threshold + token estimate |
| What gets compacted | Entire thought array | Middle messages or full rewrite | Tiered: keep anchors, summarize middle, preserve recent |
| Long-term memory | Vector DB (ChromaDB) | Disk files (JSON) | Markdown workspace files (searchable, human-readable) |
| State management | Python dataclass + Plan tree | JSON files per task | Markdown task file + JSON checkpoint |
| Focus mechanism | Task in prompt + hints | Checklist + periodic reminders | Structured progress file + adaptive reminders |
| Duplicate detection | None | File read dedup (30% savings) | Tool result fingerprinting + dedup |
| Anti-drift | Think-action alternation | Consecutive mistake detection | Both + scope decay detection |

---

## Architecture Blueprint

### Core Principle: **The Filesystem IS the State Machine**

Instead of in-memory state objects, the agent reads and writes its own state files. The loop just orchestrates the read→think→act→write cycle. If the process crashes, restart it — the files tell the agent exactly where it was.

```
workspace/
├── SOUL.md                  ← Agent identity: persona, tone, boundaries
├── AGENTS.md                ← Operating protocol: startup ritual, memory discipline
├── USER.md                  ← User profile: preferences, context, communication style
├── MEMORY.md                ← Curated long-term knowledge (agent-maintained)
├── .agent/
│   ├── task.md              ← Original task + refined understanding
│   ├── plan.md              ← Living plan: phases, subtasks, status
│   ├── progress.md          ← Step-by-step log of what was done
│   ├── context-summary.md   ← LLM-generated compaction of old context
│   ├── checkpoint.json      ← Machine-readable state snapshot (crash recovery)
│   ├── focus-chain.md       ← Human-editable priority steering
│   ├── memory/
│   │   ├── YYYY-MM-DD.md    ← Daily memory logs (auto-persisted)
│   │   ├── files-touched.json    ← File read/write tracking
│   │   ├── commands-run.json     ← Shell command history + outcomes
│   │   └── learnings.md          ← Agent's extracted learnings/notes
│   └── skills/
│       └── *.md             ← Agent-created reusable tools (dynamic loading)
```

### Layer 1: The Execution Loop

The simplest possible loop. No framework, no graph, no state machine runtime:

```
initialize(task)
for step in 1..MAX_STEPS:
    context = buildContext(step)       // Assemble what the LLM sees
    action  = llm.decide(context)      // LLM returns one action
    result  = execute(action)          // Run the tool
    record(step, action, result)       // Persist to progress.md + checkpoint
    if action.type == 'finish':
        verify(result)                 // Double-check before accepting
        break
    if shouldCompact(step):
        compact()                      // Summarize old context
```

**Key properties:**
- Each step is fully persisted before the next begins (crash-safe)
- The LLM sees the task, plan, recent actions, and context summary — never raw history
- Compaction happens mid-loop, not after

### Layer 2: 5-Layer Context Assembly (What the LLM Sees)

Every step, the LLM receives a prompt built from files, not from conversation history.
Inspired by OpenClaw's SOUL.md research — 5 layers that survive compaction:

```
[System Prompt — Layer 1: Identity]
  - SOUL.md content (who I am, my strengths, boundaries)
  - AGENTS.md rules (operating protocol)
  - Available tools (builtin + dynamically-loaded skills)

[User Message — Layers 2-5]

  Layer 2: Knowledge
  - Task description (from task.md)
  - Custom skills available
  - Persistent memory summary (count of daily logs, MEMORY.md status)

  Layer 3: State
  - Plan status (from plan.md — phases, progress)
  - Focus chain (from focus-chain.md — human-set priorities)
  - Context summary (compacted history from context-summary.md)
  - Key learnings (from learnings.md)
  - Recent persistent memories (today's daily log entries)

  Layer 4: Session
  - Recent actions/results (working memory — last N steps)
  - Stale file alerts

  Layer 5: Guidance
  - Post-compaction recovery prompt (if just compacted)
  - Pre-compaction flush prompt (if about to compact)
  - Error warnings (escalating based on consecutive failures)
  - Focus prompt (escalating based on step count)
  - Step instruction

[Environment Context]
  - Files modified since last read (stale file alerts)
  - Current directory state
  - Error patterns detected

[Focus Prompt]       ← adaptive, gets more urgent over time
  - "You are on step X of Y"
  - "Your current subtask is: ..."
  - "Files you've changed so far: ..."
```

**Why this works for long loops:** The LLM never sees old conversation turns. It sees a structured summary built from files. Whether you're on step 5 or step 500, the context is the same size — only the summary grows denser.

### Layer 3: Context Compaction (How Memory Scales)

Three tiers of memory, inspired by human cognition:

**Tier 1: Working Memory (last N steps)**
- Raw action-result pairs from recent steps
- Kept in full detail — the LLM needs this for continuity
- Window size: ~8-12 steps (tunable)

**Tier 2: Episode Memory (compacted history)**
- LLM-generated summary of completed work segments
- Stored in `context-summary.md`
- Updated every ~15-20 steps or when working memory fills up
- Format: structured sections (files changed, commands run, decisions made, learnings)

**Tier 3: Reference Memory (persistent artifacts)**
- `plan.md` — always shows full plan status
- `files-touched.json` — every file read/written with timestamps
- `commands-run.json` — every shell command with exit code
- `learnings.md` — agent-extracted notes ("this API requires auth", "build needs Node 18")
- These are NEVER compacted, only appended

**Compaction trigger:** When working memory exceeds the char threshold OR at fixed interval (every N steps).

**Compaction process:**
1. LLM summarizes the oldest half of working memory into a structured update
2. Update is appended to `context-summary.md`
3. Working memory is trimmed: old steps removed, summary reference retained
4. File/command tracking remains in JSON (never lost)

### Layer 4: State Lifecycle (Plan-Driven Execution)

The agent manages its own plan via tool calls:

```markdown
# plan.md

## Task: Build a full-stack todo app

### Phase 1: Backend Setup [COMPLETED]
- [x] Create Express server with CRUD routes
- [x] Add in-memory data store
- [x] Verify server starts

### Phase 2: Frontend [IN_PROGRESS]  
- [x] Create index.html skeleton
- [ ] Add vanilla JS fetch logic       ← CURRENT
- [ ] Style with basic CSS

### Phase 3: Integration [BLOCKED_BY: Phase 2]
- [ ] Wire frontend to backend API
- [ ] End-to-end test
```

**State transitions:**
- `PENDING → IN_PROGRESS → COMPLETED → VERIFIED`
- `→ BLOCKED` (waiting for dependency)
- `→ ABANDONED` (agent decides it's not needed)
- Completion cascades down (completing a phase completes all its items)
- Starting cascades up (starting an item starts its phase)

**The agent updates plan.md itself** via `update_plan` tool. The loop reads it every step.

### Layer 5: Anti-Drift & Error Recovery (Current Implementation)

**Runtime guidance loop (implemented):**
- `runtimeGuidance` is injected into context when the run starts drifting or failing.
- Guidance is soft (advisory), not hard constraints, so the model still controls task strategy.

**Parse-failure recovery (implemented):**
- On parse failure, the loop stores a protocol-recovery envelope with:
  - parse error reason,
  - accepted JSON action format,
  - response snippet.
- Repeated parse failures trigger strict guidance to return a single valid action object.

**Tool-failure recovery (implemented):**
- Tool errors append a `[Tool Guidance]` block with:
  - `Retryable: yes/no`
  - concrete corrective hint.
- Deterministic non-retry hints are provided for common cases (unknown tool, wrong file path type, unchanged failing command patterns).

**Stall detection (implemented):**
- Detects repeated same-action/same-result tails and injects strategy-switch guidance.

**Completion verification (implemented):**
- `finish` actions are verified by a second LLM pass using evidence from working memory.
- Failed verification pushes corrective feedback and the loop continues.

### Layer 6: Crash Recovery & Resume

**Every step writes before proceeding:**
1. Action is logged to `progress.md` before execution
2. Result is appended after execution
3. `checkpoint.json` is updated with current state

**On restart/resume:**
1. Read `checkpoint.json` — get step number, current phase, working memory window
2. Read `plan.md` — see what's done vs pending
3. Read `context-summary.md` — recover compacted history
4. Read `progress.md` tail — get recent actions for working memory
5. Inject resume context: "You are resuming from step X. Last action was: ..."
6. Continue the loop from the exact point of interruption

**No re-planning, no re-decomposition, no lost work.**

---

## What Makes This Different

| Aspect | LangGraph | Our Approach |
|--------|-----------|-------------|
| State | In-memory graph nodes | Filesystem (markdown + JSON) |
| Recovery | Re-run from checkpoint node | Read files, continue from exact step |
| Context | Full conversation history | Structured assembly from files |
| Scalability | Grows with conversation | Fixed-size context via compaction |
| Human readability | Graph visualization | Read the markdown files directly |
| Debuggability | Trace graph execution | Read progress.md + plan.md |
| Framework dependency | LangGraph/LangChain | None — pure loop |

---

## Current Implementation Map (Mar 2026)

### Runtime modules (implemented)
- `src/loop.js` — main step loop, parse/tool recovery, verification, checkpoint save
- `src/context.js` — 5-layer context assembly + runtime guidance injection
- `src/tools.js` — tool execution + model-facing retry guidance envelopes
- `src/skills.js` — dynamic skill creation/loading/execution (VM sandbox)
- `src/compaction.js` — context compaction + pre-compaction memory flush
- `src/memory.js` — working memory window
- `src/memory-store.js` — persistent memory logs/search helpers
- `src/state.js` — markdown/json state IO (`task`, `plan`, `progress`, `checkpoint`)
- `src/identity.js` — bootstrap/identity file management (`SOUL.md`, `AGENTS.md`, `USER.md`, `MEMORY.md`)
- `src/plan.js` — plan state helpers
- `src/llm.js` — model API calls
- `src/cli.js` — command-line entrypoint

### Reliability/operations scripts (implemented)
- `run-evolution-suite.sh` — 6-run evolution suite with logs + assessments
- `run-evolution-suite-advanced-clean.sh` — clean-start suite wrapper (default clean workspace)
- `run-longest-spec-stress.sh` — single large-prompt long-horizon stress test

### Current validated status
- Baseline before hardening: `5/6` suite success (one unstable skill-focused run)
- Revised current run: `6/6` suite success
- Parse-error cascades in revised run: `0`
- Verification failures in revised run: `0`

---

## Open Questions

1. **Compaction quality at long horizon:** What is the retention quality at very high step counts (200+), and where do summaries become too lossy?
2. **Memory retrieval depth:** Should we add a richer Pi/OpenClaw-style semantic retrieval layer beyond markdown/grep search?
3. **Execution efficiency:** Reliability is improved, but average steps/time can still be high on simple tasks; what heuristics best reduce wasted steps?
4. **Stress-suite standardization:** Which long-run benchmark prompts should become canonical for regression testing across model versions?
5. **Multi-task continuity:** Should we support explicit project-level memory transfer across different workspaces in addition to per-workspace persistence?
