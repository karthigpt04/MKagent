# Changes — Bug Fixes & Lint Cleanup

> Applied to the Advanced-agent-loop codebase as part of the mini OpenClaw build preparation.
> All changes pass ESLint (`eslint.config.js`) and Node syntax check.

---

## Files Changed

| File | Type of change |
|------|---------------|
| `src/approval.js` | New — Mode 3 human-in-the-loop approval gate |
| `src/loop.js` | BUG-2, BUG-3, BUG-6, Mode 3 gate wired in, dead code cleanup |
| `src/config.js` | Mode 3 — `approvalGateTools` config field |
| `src/cli.js` | Mode 3 — `--approval` flag, banner update |
| `src/plan.js` | BUG-4, dead code cleanup |
| `src/llm.js` | BUG-7 |
| `src/context.js` | PROMPT-2 |
| `src/identity.js` | dead code cleanup |
| `src/skills.js` | dead code cleanup |
| `src/tools.js` | dead code cleanup |

---

## Bug Fixes

### BUG-2 — Parse error guidance no longer injected twice
**File:** `src/loop.js`

**Before:** On a parse error, the recovery guidance string was both:
- Pushed into working memory as a `parse_error` entry (visible in `## Recent Actions`)
- Set as `runtimeGuidance` (visible in `## Runtime Guidance`)

The agent received the same recovery instruction in two separate sections of every
subsequent prompt until parsing recovered, wasting tokens and creating noise.

**After:** The `memory.push()` call for parse errors is removed. The `parseErrorStreak`
counter (tracked separately) is still used by `detectLoopGuard` to detect persistent
parse failures. Recovery guidance reaches the agent exactly once via `runtimeGuidance`.

```js
// Removed:
memory.push({ step, action: 'parse_error', args: {}, result: runtimeGuidance, error: true, timestamp: Date.now() });

// Kept (only path now):
runtimeGuidance = buildParseRecoveryGuidance(llmResponse.content, err.message, parseErrorStreak);
appendProgress(`\n## Step ${step} — PARSE ERROR\n${err.message}\n...`);
```

---

### BUG-3 — Duplicate `loadSkills()` on skill creation removed
**File:** `src/loop.js`

**Before:** When the agent called `create_skill`, `loadSkills()` was triggered twice:
1. Inside `createSkill()` itself (end of `skills.js`)
2. In the post-tool-execution block in `loop.js`

**After:** The redundant call in `loop.js` is removed. `createSkill()` handles the reload
internally and is the single source of truth.

```js
// Removed from loop.js:
if (action.tool === 'create_skill' && !toolError) {
  skillsCreated++;
  loadSkills(); // ← removed
}

// Now just:
if (action.tool === 'create_skill' && !toolError) {
  skillsCreated++;
}
```

---

### BUG-4 — Plan phase header regex tightened to exactly `###`
**File:** `src/plan.js`

**Before:** The regex `/^###?\s+.../` matched both `##` (two hashes) and `###` (three).
If the agent wrote `## Notes` or `## Summary` at the top of `plan.md`, those headings
would be parsed as phases with zero items, corrupting the plan status summary.

**After:** Changed to `/^###\s+.../` — only three-hash headers are treated as phases.
The redundant `!line.startsWith('####')` guard was also removed since the exact-three-hash
regex makes it unnecessary.

```js
// Before:
const phaseMatch = line.match(/^###?\s+(?:Phase\s+\d+:\s*)?(.+?)(?:\s*\[(\w+(?:_\w+)?)\])?\s*$/);
if (phaseMatch && !line.startsWith('####')) {

// After:
const phaseMatch = line.match(/^###\s+(?:Phase\s+\d+:\s*)?(.+?)(?:\s*\[(\w+(?:_\w+)?)\])?\s*$/);
if (phaseMatch) {
```

---

### BUG-6 — Compaction log now shows entry count
**File:** `src/loop.js`

**Before:** `log('Compacting memory (step N)...')` fired before the inner
`memory.getOld().length > 0` guard, so it printed even when there was nothing to compact.

**After:** The log is now inside the guard and includes the entry count for observability:

```js
// Before:
log(`Compacting memory (step ${step})...`);
try {

// After:
log(`Compacting memory (step ${step}, ${memory.getOld().length} old entries)...`);
try {
```

---

### BUG-7 — LLM client now retries once on transient HTTP errors
**File:** `src/llm.js`

**Before:** Any HTTP error (including transient 429/503) immediately threw and incremented
`consecutiveErrors`. Five such blips in a row would terminate a 400-step session.

**After:** A single retry with a 2-second delay is attempted for retryable status codes
(`429, 500, 502, 503, 504`). Only if the retry also fails does it throw.

```js
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
const RETRY_DELAY_MS = 2000;

let res = await fetch(url, requestOpts);

// Single retry for transient errors
if (!res.ok && RETRYABLE_STATUS.has(res.status)) {
  await new Promise(r => setTimeout(r, RETRY_DELAY_MS));
  res = await fetch(url, requestOpts);
}

if (!res.ok) {
  throw new Error(`LLM request failed (${res.status}): ...`);
}
```

---

## Prompt Fix

### PROMPT-2 — Strict JSON-only output instruction
**File:** `src/context.js`

**Before:** The response format section said "Respond with a JSON object" but did not
prohibit prose, markdown code fences, or explanatory text. Smaller/quantized models
(e.g. MiniMax-M2.1 via vLLM) frequently wrap their output in triple-backtick blocks
or prepend a sentence before the JSON, triggering the fallback parse path every step.

**After:** The instruction now explicitly forbids all non-JSON output and shows a
compact single-line example (which models are more likely to imitate literally):

```
Output EXACTLY ONE raw JSON object. No prose before or after it. No markdown code fences.
No explanation outside the object. Required fields: "thought", "tool", "args".

Correct output (the entire response must look like this):
{"thought":"...","tool":"read_file","args":{"path":"package.json"}}
```

---

## Pre-existing Dead Code Fixed (discovered during audit)

| File | Line | Issue | Fix |
|------|------|-------|-----|
| `src/loop.js` | import | `readTask` imported but never used in this file | Removed from import |
| `src/plan.js` | `getPlanStatusSummary` | `raw` destructured from `parsePlan()` but never read | Removed from destructure |
| `src/identity.js` | `extractSection` | `let captured = []` never reassigned | Changed to `const` |
| `src/skills.js` | `getSkillToolDefinitions` | `name` key in `for...of` destructure never used | Renamed to `_name` to signal intent |
| `src/skills.js` | `getSkillsSummary` | same as above | Renamed to `_name` |
| `src/skills.js` | knowledge-skill handler | `args` parameter never used | Renamed to `_args` |
| `src/tools.js` | `search_files` | `let cmd` never reassigned | Changed to `const` |

All were pre-existing dead code — not introduced by the current fixes.

---

---

## Mode 3 — Human Approval Gate

### New file: `src/approval.js`

Implements a blocking approval prompt that pauses the loop before a gated tool executes.
Three outcomes are possible each time the gate fires:

| Choice | What happens |
|--------|-------------|
| `y` (approve) | Tool runs normally, loop continues unchanged |
| `n` (reject) | Tool is skipped. Rejection reason is injected as `runtimeGuidance` so the agent understands why and tries a different approach on the next step |
| `s` (stop) | Checkpoint is saved, agent exits cleanly with `exitReason: 'stopped'` — resumable via `--resume` |

**Non-interactive environments** (stdin not a TTY — piped input, scripts, CI): the gate
auto-approves with a log warning so the loop never hangs.

**Display format** (written to stderr, same channel as all other agent output):
```
────────────────────────────────────────────────────
 APPROVAL REQUIRED  —  Step 42
────────────────────────────────────────────────────
 Tool   : run_command
 Command: npm run build && npm test
────────────────────────────────────────────────────
 [y] Approve   [n] Reject   [s] Stop agent
────────────────────────────────────────────────────
 Choice [y/n/s]:
```

When `n` is chosen, the agent is prompted for an optional reason:
```
 Reason (optional, Enter to skip): don't run tests yet, finish setup first
```
This reason is injected into the agent's next prompt as `## Runtime Guidance`.

---

### `src/config.js` — `approvalGateTools` field

```js
approvalGateTools: [],   // empty = gate disabled (default, backward-compatible)
```

Populated at runtime by the `--approval` CLI flag. Never changes autonomous behavior
unless the flag is explicitly passed.

---

### `src/cli.js` — `--approval` flag

```bash
# Gate the three default dangerous tools (run_command, write_file, edit_file)
agent --approval "Build a REST API"

# Gate only shell commands
agent --approval run_command "Build a REST API"

# Gate multiple specific tools
agent --approval run_command,write_file "Build a REST API"

# Gate nothing (default — fully autonomous)
agent "Build a REST API"
```

The active gate list is printed in the startup banner:
```
Features: identity layer, memory flush, skill creation, focus chain, approval gate [run_command, write_file, edit_file]
```

---

### `src/loop.js` — Gate wired between parse and execute

The gate sits at step 6 in the loop, after the action is parsed but before the tool
runs. This is the only correct place — the agent has committed to an action, the human
reviews it, then it either executes or gets rejected back into the guidance system.

```
parse action
     ↓
[approval gate]  ← NEW: only fires when config.approvalGateTools is non-empty
     ↓ approved
execute tool
     ↓ rejected → inject runtimeGuidance → continue (skip execute)
     ↓ stopped  → save checkpoint → exit
```

The `LoopResult.exitReason` type is extended with `'stopped'` to cover the human-stop case.

---

## What Was NOT Changed (by design)

- **BUG-1** (pre-compaction flush `preCompactionFlush: false`) — Left intentional. Users
  may want to enable the flush step selectively for their use-case by toggling the flag.
- **BUG-5** (file tracking JSON read-modify-write per op) — Performance issue only;
  not a correctness bug. Deferred.
- **PROMPT-1** (compact tool docs) — Prompt content change, not a bug fix.
- **ARCH-1** (`think` tool), **ARCH-4** (`patch_file`) — New features, out of scope.
