// advanced-agent-loop/src/context.js
// 5-Layer Context Assembly — builds the structured prompt the LLM sees each step.
//
// The LLM NEVER sees raw conversation history. It sees a prompt assembled from files.
// This is the key to long-running stability: rebuild context from truth (files), not memory.
//
// Context Layers (inspired by OpenClaw SOUL.md research):
//   Layer 1: Identity    — SOUL.md (who I am) + AGENTS.md (how I work)
//   Layer 2: Knowledge   — MEMORY.md + learnings + user profile
//   Layer 3: State       — Plan, progress, context summary, focus chain
//   Layer 4: Session     — Working memory (recent steps), stale file alerts
//   Layer 5: Guidance    — Focus prompts, error warnings, step instructions

import config from './config.js';
import { readTask, readContextSummary, readLearnings, readFilesTouched, readFocusChain } from './state.js';
import { getPlanStatusSummary, getCurrentSubtask } from './plan.js';
import { TOOL_DEFINITIONS } from './tools.js';
import { getSkillToolDefinitions, getSkillsSummary } from './skills.js';
import { buildIdentityBlock, buildRecoveryPrompt, buildFlushPrompt } from './identity.js';
import { getRecentMemories, getMemorySummary } from './memory-store.js';

// ── System Prompt ──────────────────────────────────────────────

function buildSystemPrompt(identityBlock) {
  // Combine all tool definitions (builtin + skills)
  const allTools = [...TOOL_DEFINITIONS, ...getSkillToolDefinitions()];
  const toolDocs = allTools.map(t => ({
    name: t.function.name,
    description: t.function.description,
    parameters: t.function.parameters,
  }));

  return `${identityBlock}

---

# Autonomous Agent — Operating Instructions

## Rules
1. Execute ONE tool per step. Think before acting.
2. Always read files before editing them.
3. Verify your changes work (run tests, check output).
4. Update the plan as you progress (mark tasks done, add new ones).
5. Record learnings and save memories when you discover something important.
6. If stuck for 3+ steps on the same issue, try a completely different approach.
7. When finished, use the \`finish\` tool with a summary.
8. **Write it down** — If it matters, save it to a file. Mental notes don't survive compaction.
9. Use \`save_memory\` to persist important discoveries to your memory system.
10. Use \`create_skill\` to create reusable tools when you find yourself repeating patterns.
11. \`think\` is for hard problems only. Use it ONLY in these three cases:
    (a) Debugging a non-obvious error that spans multiple files or systems — when the root cause is not immediately clear.
    (b) Choosing between two mutually exclusive approaches before a destructive or hard-to-reverse action (e.g., overwriting a file, running a migration).
    (c) Planning a chain of 5+ tightly interdependent steps before starting any of them.
    NEVER use \`think\` for: reading a file, writing a file, running a command, listing a directory, updating the plan, or any task you can complete in under 3 steps. The \`thought\` field in your JSON already covers those cases — it is free reasoning that costs no extra step.
    HARD RULE: You may NEVER call \`think\` twice in a row. After one \`think\` step, the very next step MUST be a concrete action (read_file, write_file, run_command, update_plan, finish, etc.). If you catch yourself wanting to think again, you are stalling — act instead.

## Available Tools
${JSON.stringify(toolDocs, null, 2)}

## Response Format
Output EXACTLY ONE raw JSON object. No prose before or after it. No markdown code fences.
No explanation outside the object. Required fields:
- "thought": Brief reasoning about what to do next (1-3 sentences)
- "tool": The exact tool name to call
- "args": An object with the tool's arguments

Correct output (the entire response must look like this):
{"thought":"I need to read the existing config to understand the project structure.","tool":"read_file","args":{"path":"package.json"}}`;
}

// ── Focus Chain ────────────────────────────────────────────────

function getFocusChainBlock() {
  const chain = readFocusChain();
  if (!chain || chain.includes('no focus items set')) return '';

  // Parse checkboxes from focus chain
  const items = chain.split('\n').filter(l => l.match(/^[-*]\s+\[[ xX]\]/));
  if (items.length === 0) return '';

  const pending = items.filter(l => l.match(/^[-*]\s+\[ \]/));
  if (pending.length === 0) return '✅ All focus chain items completed.';

  return `## Focus Chain (human-set priorities)\n${items.join('\n')}`;
}

// ── Focus Prompts ──────────────────────────────────────────────

function getFocusPrompt(step, currentSubtask) {
  if (step <= 20) return ''; // Fresh, no reminder needed

  const task = currentSubtask
    ? `Current subtask: "${currentSubtask.task}" (Phase: ${currentSubtask.phase})`
    : 'No specific subtask — check the plan.';

  if (step <= 50) {
    return `\n📋 Step ${step}/${config.maxSteps}. ${task}`;
  }

  if (step <= 100) {
    return `\n⚠️ FOCUS CHECK — Step ${step}/${config.maxSteps}. ${task}\nYou've been working for ${step} steps. Stay focused on the current subtask. If blocked, mark it and move on.`;
  }

  if (step <= 250) {
    return `\n🚨 DRIFT WARNING — Step ${step}/${config.maxSteps}. ${task}\nYou are ${step} steps in. Complete your current subtask NOW or mark it blocked.`;
  }

  return `\n🔴 LONG RUN — Step ${step}/${config.maxSteps}. ${task}\nDeep in a long session. Trust your memory files. Check plan.md. Stay on track.`;
}

// ── Context Summary Bounding ───────────────────────────────────

/**
 * Inject a bounded slice of the context summary to prevent prompt bloat.
 * Preserves the head (task anchor, files changed) and tail (where I left off),
 * inserting a truncation marker in the middle when needed.
 *
 * @param {string} summary
 * @returns {string}
 */
const SUMMARY_INJECT_HEAD_CHARS = 800;
const SUMMARY_INJECT_TAIL_CHARS = 1000;
const SUMMARY_INJECT_MAX_CHARS = SUMMARY_INJECT_HEAD_CHARS + SUMMARY_INJECT_TAIL_CHARS;

function boundContextSummary(summary) {
  if (summary.length <= SUMMARY_INJECT_MAX_CHARS) return summary;
  const head = summary.slice(0, SUMMARY_INJECT_HEAD_CHARS);
  const tail = summary.slice(-SUMMARY_INJECT_TAIL_CHARS);
  const skipped = summary.length - SUMMARY_INJECT_HEAD_CHARS - SUMMARY_INJECT_TAIL_CHARS;
  return `${head}\n\n... [${skipped} chars truncated — see context-summary.md for full history] ...\n\n${tail}`;
}

// ── Stale File Alerts ──────────────────────────────────────────

function getStaleFileAlerts() {
  const tracked = readFilesTouched();
  const alerts = [];

  for (const [filePath, readInfo] of Object.entries(tracked.reads || {})) {
    const writeInfo = tracked.writes?.[filePath];
    if (writeInfo && writeInfo.lastWrite > readInfo.lastRead) {
      alerts.push(`⚠️ ${filePath} was modified since you last read it. Re-read before editing.`);
    }
  }

  return alerts.length > 0 ? '\n## Stale File Alerts\n' + alerts.join('\n') : '';
}

// ── Think Guard ───────────────────────────────────────────────

/**
 * Returns a hard warning if the last working-memory entry was `think`.
 * Prevents the agent from issuing two consecutive think steps.
 */
function getThinkGuard(memory) {
  const recent = memory.getRecent(1);
  if (recent.length > 0 && recent[0].action === 'think') {
    return `🚫 THINK GUARD: You just called think. You MUST take a concrete action this step (read_file, write_file, run_command, update_plan, finish, etc.). Do NOT call think again.`;
  }
  return '';
}

// ── Error Pattern Detection ────────────────────────────────────

function getErrorWarning(consecutiveErrors, lastErrorTool) {
  if (consecutiveErrors < 2) return '';

  if (consecutiveErrors >= config.maxConsecutiveErrors) {
    return `\n🛑 CRITICAL: ${consecutiveErrors} consecutive errors. You MUST try a completely different approach. Re-read relevant files, reconsider your strategy, or update the plan.`;
  }

  if (consecutiveErrors >= config.maxSameToolErrors && lastErrorTool) {
    return `\n⚠️ ${consecutiveErrors} consecutive errors (last tool: ${lastErrorTool}). Try a different approach or tool.`;
  }

  return `\n⚠️ ${consecutiveErrors} errors in a row. Double-check your approach.`;
}

// ── Main Context Builder ───────────────────────────────────────

/**
 * Build the full messages array for the LLM.
 * 5-layer context assembly: Identity → Knowledge → State → Session → Guidance.
 *
 * @param {Object} opts
 * @param {number} opts.step - Current step number
 * @param {import('./memory.js').WorkingMemory} opts.memory - Working memory
 * @param {number} opts.consecutiveErrors - Error count
 * @param {string} opts.lastErrorTool - Last tool that errored
 * @param {boolean} opts.postCompaction - Whether we just recovered from compaction
 * @param {boolean} opts.preCompactionFlush - Whether to inject flush prompt
 * @param {string} opts.runtimeGuidance - Runtime loop guidance (soft anti-stall hints)
 * @returns {Array<{role:string, content:string}>}
 */
export function buildMessages({
  step,
  memory,
  consecutiveErrors = 0,
  lastErrorTool = '',
  postCompaction = false,
  preCompactionFlush = false,
  runtimeGuidance = '',
}) {
  const task = readTask();
  const contextSummary = readContextSummary();
  const learnings = readLearnings();
  const planStatus = getPlanStatusSummary();
  const currentSubtask = getCurrentSubtask();

  // ── Layer 1: Identity (always present, survives compaction) ──
  const identityBlock = buildIdentityBlock();
  const systemPrompt = buildSystemPrompt(identityBlock);

  // ── Build user message from structured sections ──────────────
  const sections = [];

  // ── Layer 2: Knowledge ──────────────────────────────────────
  // Task
  sections.push(`## Your Task\n${task || 'No task specified.'}`);

  // Skills summary
  const skillsStatus = getSkillsSummary();
  if (skillsStatus !== 'No custom skills loaded.') {
    sections.push(`## Custom Skills Available\n${skillsStatus}`);
  }

  // Memory summary
  const memSummary = getMemorySummary();
  if (memSummary !== 'No persistent memories yet.') {
    sections.push(`## Memory Status\n${memSummary}`);
  }

  // ── Layer 3: State ──────────────────────────────────────────
  // Plan status
  sections.push(`## Plan Status\n${planStatus}`);

  // Focus chain (human-set priorities)
  const focusChain = getFocusChainBlock();
  if (focusChain) sections.push(focusChain);

  // Context summary (compacted history) — injected with head+tail bounds
  if (contextSummary) {
    sections.push(`## Previous Work Summary\n${boundContextSummary(contextSummary)}`);
  }

  // Learnings
  if (learnings && learnings.trim() !== '# Learnings\n') {
    const notes = learnings.replace('# Learnings\n', '').trim();
    if (notes) sections.push(`## Key Learnings\n${notes}`);
  }

  // Recent persistent memories (today's log)
  const recentMem = getRecentMemories(3);
  if (recentMem) sections.push(recentMem);

  // ── Layer 4: Session ────────────────────────────────────────
  // Recent actions (working memory)
  const recentContext = memory.formatForContext();
  if (recentContext) {
    sections.push(`## Recent Actions\n${recentContext}`);
  }

  // Stale file alerts
  const staleAlerts = getStaleFileAlerts();
  if (staleAlerts) sections.push(staleAlerts);

  // ── Layer 5: Guidance ───────────────────────────────────────
  // Post-compaction recovery prompt
  if (postCompaction) {
    sections.push(buildRecoveryPrompt());
  }

  // Pre-compaction flush prompt
  if (preCompactionFlush) {
    sections.push(buildFlushPrompt());
  }

  // Think guard (hard block on consecutive think calls)
  const thinkGuard = getThinkGuard(memory);
  if (thinkGuard) sections.push(thinkGuard);

  // Error warnings
  const errorWarning = getErrorWarning(consecutiveErrors, lastErrorTool);
  if (errorWarning) sections.push(errorWarning);

  // Focus prompt
  const focus = getFocusPrompt(step, currentSubtask);
  if (focus) sections.push(focus);

  // Runtime guidance from loop heuristics (soft, non-blocking)
  if (runtimeGuidance) {
    sections.push(`## Runtime Guidance\n${runtimeGuidance}`);
  }

  // Step instruction
  sections.push(`\n---\nStep ${step}/${config.maxSteps}. What's your next action? Respond with JSON: { "thought": "...", "tool": "...", "args": {...} }`);

  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: sections.join('\n\n') },
  ];
}

/**
 * Build a verification prompt to double-check completion.
 * Uses recent actions as evidence, not just plan status (plan may be stale).
 * @param {string} taskSummary - What the agent claims it accomplished
 * @param {import('./memory.js').WorkingMemory} memory - Working memory with recent actions
 */
export function buildVerificationMessages(taskSummary, memory) {
  const task = readTask();
  const planStatus = getPlanStatusSummary();

  // Include recent actions as evidence of actual work done
  const recentActions = memory ? memory.getRecent(8).map(e => {
    const resultSnippet = (e.result || '').slice(0, 200);
    return `- Step ${e.step}: ${e.action}${e.error ? ' (ERROR)' : ''} → ${resultSnippet}`;
  }).join('\n') : 'No action history available.';

  return [
    {
      role: 'system',
      content: 'You are a code reviewer verifying whether a task was completed correctly. Focus on the ACTUAL ACTIONS taken and their results — not just the plan status (the agent may have completed work without updating plan checkboxes). Respond with JSON: { "verified": true/false, "reason": "..." }',
    },
    {
      role: 'user',
      content: `## Original Task\n${task}\n\n## Plan Status\n${planStatus}\n\n## Recent Actions (evidence of work done)\n${recentActions}\n\n## Agent's Completion Summary\n${taskSummary}\n\n---\nBased on the ACTUAL ACTIONS and their results, is this task complete? The plan checkboxes may be stale — focus on whether the work was actually done (files created, commands run successfully, tests passing, etc).`,
    },
  ];
}
