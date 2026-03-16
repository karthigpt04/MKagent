# Advanced Agent Loop

A production-oriented autonomous agent framework that runs for hundreds of steps without a framework. No LangChain, no LlamaIndex, no graph runtime — just a while-loop, file I/O, and fetch.

Built to work with any OpenAI-compatible LLM endpoint (vLLM, Ollama, OpenAI, Anthropic).

## Quick Start

```bash
# Clone and install
git clone <repo-url>
cd Advanced-agent-loop
npm install

# Run with a task
OPENAI_BASE_URL="http://your-vllm-server:8000/v1" \
OPENAI_MODEL="your-model-id" \
AGENT_API_KEY="your-key" \
node src/cli.js --workspace ./my-project --task "Build a REST API with Express"

# Run with a task file
node src/cli.js --workspace ./my-project --task-file instructions.md

# Resume after crash or server restart
node src/cli.js --workspace ./my-project --resume

# Dry run (show config without executing)
node src/cli.js --workspace ./my-project --task "..." --dry-run
```

The agent auto-detects the model's context window from the server and scales all parameters accordingly.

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

```bash
# Any OpenAI-compatible endpoint works
OPENAI_BASE_URL="http://localhost:11434/v1"  # Ollama
OPENAI_MODEL="llama3"
```

Add a new model profile in `src/config.js` under `MODEL_PROFILES` to tune temperature, context window, and output limits for your model.

### Add Custom Tools

Create a new file in the appropriate `src/tools/` subdirectory:

```javascript
// src/tools/filesystem/my_tool.js
export default {
  name: 'my_tool',
  description: 'Does something useful',
  parameters: {
    type: 'object',
    properties: {
      input: { type: 'string', description: 'The input' }
    },
    required: ['input']
  },
  handler: async ({ input }, { workspace }) => {
    // Your logic here
    return `Result: ${input}`;
  }
};
```

Then register it in `src/tools/index.js` and add it to a category in `src/routing/toolRegistry.js`.

### Customize the Identity Layer

The agent bootstraps 4 markdown files in each workspace:

| File | Purpose | Customize For |
|------|---------|---------------|
| `SOUL.md` | Agent persona, boundaries, core truths | Changing the agent's personality or constraints |
| `AGENTS.md` | Operating protocol, startup ritual, error recovery rules | Modifying how the agent plans and recovers |
| `USER.md` | User profile, preferences | Setting user context before a run |
| `MEMORY.md` | Curated long-term knowledge | Pre-loading knowledge about a project |

Edit the templates in `src/identity.js` to change defaults, or create these files in your workspace before running — the agent won't overwrite them.

### Modify the Stage System

The 6-phase lifecycle is defined in `src/stages.js`:

- **`STAGE_ORDER`** — change the phase sequence
- **`shouldAdvanceStage()`** — change advancement conditions per stage
- **`filterToolsByStage()`** — change which tools are available per stage
- **`parseLockedTargets()`** — change how required files are detected from the task
- **`parseRequiredCommands()`** — change how verification commands are extracted

Disable stages entirely with `AGENT_ENABLE_STAGES=false`.

### Use the Loop Programmatically

```javascript
import { runLoop } from './src/loop.js';
import { setWorkspace } from './src/state.js';
import config from './src/config.js';

setWorkspace('/path/to/workspace');
const result = await runLoop({
  task: 'Build a CLI tool',
  config,
  resume: false,
});
// result = { exitReason, summary, steps, ... }
```

### Customize Context Assembly

Edit `src/context.js` to change what the LLM sees:

- **`buildMessages()`** — main entry, assembles all 5 layers
- **Layer injection points** — add your own sections to identity, knowledge, state, session, or guidance layers
- **Task truncation** — controlled by `AGENT_MAX_TASK_CHARS` env var

### Customize Compaction

Edit `src/compaction.js`:

- **`compactContext()`** — the main compaction function
- **`buildFallbackSummary()`** — local summarization when the LLM is unavailable
- **Threshold tuning** — `AGENT_COMPACT_THRESHOLD` and `AGENT_COMPACT_INTERVAL`

---

## Workspace State

Each workspace gets an `.agent/` directory (gitignored) containing:

```
.agent/
  checkpoint.json       Step counter, working memory, stage state, error streaks
  task.md               Original task
  plan.md               Living plan (agent-maintained, checklist format)
  progress.md           Step-by-step execution log with timestamps
  context-summary.md    Compacted history (grows incrementally)
  focus-chain.md        Human-editable priority steering
  learnings.md          Agent-extracted notes about the project
  memory/
    YYYY-MM-DD.md       Daily memory logs
    files-touched.json  File read/write tracking
    commands-run.json   Shell command history + exit codes
    recovery-events.json Recovery actions taken by the loop
  skills/
    *.md                Agent-created reusable tool definitions
```

All of these are human-readable markdown or JSON. You can inspect, edit, or pre-populate them before a run.

---

## Testing

```bash
# Run the parser test suite (57 tests, no API key needed)
node --test tests/parseAction.test.js
```

The parser tests cover: plain JSON, fenced blocks, prose+JSON, thinking blocks, truncated JSON repair, XML tool calls, error classification, and file content with backticks/special characters.

---

## Documentation

| File | Description |
|------|-------------|
| [WORKFLOW.md](WORKFLOW.md) | Step-by-step walkthrough of the entire loop |
| [DESIGN.md](DESIGN.md) | Architecture blueprint, research findings, design decisions |
| [PROJECT_CHARTER.md](PROJECT_CHARTER.md) | Project objectives, scope, milestones |
| [RESEARCH_REPORT.md](RESEARCH_REPORT.md) | OpenClaw/OpenDevin/Cline comparative research |
| [AGENTS.md](AGENTS.md) | Operating protocol (used by the agent at runtime) |
| [SOUL.md](SOUL.md) | Agent identity definition |
| [changes.md](changes.md) | Detailed bug fix history with code context |

---

## Requirements

- Node.js 18+ (uses native fetch, node:test)
- Any OpenAI-compatible LLM endpoint (vLLM, Ollama, OpenAI API, etc.)
- No npm dependencies beyond the standard library
