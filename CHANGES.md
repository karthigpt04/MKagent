# Changes — Bug Fixes & Lint Cleanup

> Applied to the Advanced-agent-loop codebase as part of the mini OpenClaw build preparation.
> All changes pass ESLint (`eslint.config.js`) and Node syntax check.

---

## Files Changed

| File | Type of change |
|------|---------------|
| `src/tools.js` | `think` tool — definition + handler |
| `src/loop.js` | BUG-2, BUG-3, BUG-6, dead code cleanup |
| `src/context.js` | `think` tool — system prompt rule 11, PROMPT-2 |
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

## `think` Tool

### Files changed: `src/tools.js`, `src/context.js`

Adds an explicit internal reasoning step the agent can call before acting.
No files are read or written. No commands are run. The only effect is a working memory
entry — the agent's reasoning is recorded so it can build on it in subsequent steps.

**Why it matters:**

The previous `"thought"` field in every JSON response (1-3 sentences) is shown in
logs but not preserved in working memory. Once a step scrolls out of the working
memory window it is gone. Complex multi-step reasoning — debugging a tricky error,
choosing between two architecture approaches, planning a refactor across many files
— requires more than 3 sentences and needs to survive into the next step.

`think` solves both: unlimited depth, and the reasoning sits in working memory
as a first-class entry the agent can refer back to.

**Tool definition (`src/tools.js`):**

```json
{
  "name": "think",
  "args": { "content": "Your full reasoning here — no length limit." }
}
```

**Handler behaviour:**

The handler returns a brief confirmation string. The reasoning itself lives in the
`args.content` field of the working memory entry, which is:
- Shown in full in `## Recent Actions` (up to the 2000-char display cap)
- Included verbatim in `formatForCompaction` (first 200 chars passed to the
  compaction LLM for summarisation)
- Never written to disk — it survives exactly as long as the working memory window

**System prompt rule added (`src/context.js`, rule 11):**

```
Use `think` before complex decisions — debugging a tricky error, choosing between
approaches, or planning a multi-step sequence. One think step beats three wrong
action steps. Do NOT think repeatedly without acting.
```

The warning against repeated thinking is important: `detectLoopGuard` in `loop.js`
already catches 6 consecutive identical actions as a stall, so the system will
self-correct if the agent overuses `think`. The rule just sets the expectation
upfront.

**Example usage by the agent:**
```json
{
  "thought": "I have two options here and need to reason through them carefully.",
  "tool": "think",
  "args": {
    "content": "Option A: modify the existing middleware. Pro: less code. Con: the middleware is shared across 3 routes and a change here will affect all of them — risk of regression.\n\nOption B: create a new middleware just for this route. Pro: isolated change. Con: code duplication.\n\nThe test suite has full coverage of the shared middleware. I'll go with Option A and run the tests immediately after to catch any regression. If tests fail I fall back to Option B."
  }
}
```

Next step the agent calls `edit_file` with confidence — the reasoning is in memory.

---

## `think` Tool — Strengthened Constraints

### Files changed: `src/context.js`

Rule 11 was tightened from a single permissive sentence to a precise three-condition
whitelist with an explicit prohibition list and a hard consecutive-call rule.

**Before:**
```
Use `think` before complex decisions — debugging a tricky error, choosing between
approaches, or planning a multi-step sequence. One think step beats three wrong
action steps. Do NOT think repeatedly without acting.
```

**After (rule 11):**
```
`think` is for hard problems only. Use it ONLY in these three cases:
  (a) Debugging a non-obvious error that spans multiple files or systems.
  (b) Choosing between two mutually exclusive approaches before a destructive or
      hard-to-reverse action (e.g., overwriting a file, running a migration).
  (c) Planning a chain of 5+ tightly interdependent steps before starting any of them.
NEVER use `think` for: reading a file, writing a file, running a command, listing a
directory, updating the plan, or any task completable in under 3 steps. The `thought`
field in your JSON already covers those — it is free reasoning that costs no extra step.
HARD RULE: You may NEVER call `think` twice in a row. After one `think` step, the very
next step MUST be a concrete action. If you catch yourself wanting to think again, you
are stalling — act instead.
```

A **dynamic runtime guard** was also added (`getThinkGuard` in `context.js`). It checks
the most recent working-memory entry each step and, if the last action was `think`,
injects this into the guidance layer before the step instruction:

```
🚫 THINK GUARD: You just called think. You MUST take a concrete action this step
(read_file, write_file, run_command, update_plan, finish, etc.). Do NOT call think again.
```

This fires in the prompt the model sees — not as a post-hoc rejection — making it the
strongest possible enforcement mechanism for the consecutive-call rule.

---

## Human-in-the-Loop Approval Gate — Removed

The Mode 3 approval gate (added in a previous session) has been removed from the
codebase entirely.

### What was removed

| Artefact | Location |
|----------|----------|
| `src/approval.js` | Deleted |
| `tests/approval.test.js` | Deleted |
| `approvalGateTools` config field | `src/config.js` |
| Approval gate block (step 6) | `src/loop.js` |
| `isGated` / `requestApproval` imports | `src/loop.js` |
| `'stopped'` exit reason | `src/loop.js` typedef |
| `--approval` flag + `DEFAULT_GATED_TOOLS` import | `src/cli.js` |
| `approvalGateTools` test | `tests/config.test.js` |

### Why

The loop is intended to be a **pure autonomous agent loop** — a generic core with no
opinionated interruption mechanisms baked in. Human-in-the-loop is a concern for the
application layer built on top of this loop, not for the loop itself.

### Test count after removal

113/113 passing (was 122/122 before; 9 tests removed with the feature).

---

## What Was NOT Changed (by design)

- **BUG-1** (pre-compaction flush `preCompactionFlush: false`) — Left intentional. Users
  may want to enable the flush step selectively for their use-case by toggling the flag.
- **BUG-5** (file tracking JSON read-modify-write per op) — Performance issue only;
  not a correctness bug. Deferred.
- **PROMPT-1** (compact tool docs) — Prompt content change, not a bug fix.
- **ARCH-1** (`think` tool), **ARCH-4** (`patch_file`) — New features, out of scope.
