// advanced-agent-loop/src/compaction.js
// Context compaction via LLM summarization.
// Enhanced with OpenClaw-inspired pre-compaction memory flush
// and post-compaction identity recovery.
//
// Compaction lifecycle:
//   1. FLUSH — Save critical memories from working memory to persistent files
//   2. COMPRESS — Collapse repeated parse_error streaks in the input segment
//   3. SUMMARIZE — LLM compresses old steps into structured summary (with fallback)
//   4. RECOVER — Inject identity + recovery prompt so agent re-orients
//
// Resilience patterns (OpenClaw/Kilo):
//   - Deterministic fallback when LLM summarization fails
//   - Hard summary size cap to prevent re-bloat
//   - mode=llm|fallback metadata on every written summary

import { chatCompletion } from './llm.js';
import { readContextSummary, writeContextSummary, readTask } from './state.js';
import { flushMemories } from './memory-store.js';
import config from './config.js';

const COMPACTION_SYSTEM_PROMPT = `You are a context summarizer for an autonomous coding agent. Your job is to compress the agent's work history into a dense, structured summary that preserves all critical information.

Your summary MUST include these sections:
1. **Task Anchor** — One-sentence restatement of the overall goal
2. **Files Changed** — List every file created, modified, or deleted
3. **Commands Run** — List important commands and their outcomes
4. **Key Decisions** — Architecture choices, library selections, approach changes
5. **Current State** — What is working, what is broken, what is partially done
6. **Learnings** — Important discoveries about the project/codebase
7. **Where I Left Off** — Exact state of the last subtask being worked on

Rules:
- Be concise and prioritize signal over noise
- Preserve exact file paths and function names
- Preserve unresolved error messages verbatim if still relevant
- Preserve major decisions and what changed in plan/state
- Do NOT repeat low-value repeated parse/protocol errors line-by-line
- Include a concrete handoff for the next step
- Output only the structured summary, no preamble`;

const MAX_PREV_SUMMARY_CHARS = 6000;
const MAX_FINAL_SUMMARY_CHARS = 4000;
const MAX_ENTRY_LINES = 80;

/**
 * Compact old working memory entries into a summary.
 * Includes: pre-compaction flush, segment compression, LLM summarization
 * with deterministic fallback, and hard size capping.
 *
 * @param {string} formattedOldEntries - Pre-formatted old steps (fallback input)
 * @param {number} fromStep - First step in the batch
 * @param {number} toStep - Last step in the batch
 * @param {Array} rawOldEntries - Raw memory entries (for flush + compression)
 * @returns {Promise<{summary: string, usage: Object, flushedCount: number, mode: string}>}
 */
export async function compactMemory(formattedOldEntries, fromStep, toStep, rawOldEntries = []) {
  // ── Phase 1: Pre-compaction Memory Flush ────────────────────
  let flushedCount = 0;
  if (config.memoryFlushEnabled && rawOldEntries.length > 0) {
    flushedCount = flushMemories(rawOldEntries);
  }

  // ── Phase 2: LLM Summarization ──────────────────────────────
  const existingSummary = stripSummaryMeta(readContextSummary());
  const task = readTask();
  const segmentInput = rawOldEntries.length > 0
    ? buildCompactionInput(rawOldEntries)
    : String(formattedOldEntries || '').slice(0, 12000);

  const previousSummaryBlock = existingSummary
    ? trimText(existingSummary, MAX_PREV_SUMMARY_CHARS)
    : '';

  const messages = [
    { role: 'system', content: COMPACTION_SYSTEM_PROMPT },
    {
      role: 'user',
      content: [
        `## Task Anchor\n${trimTaskAnchor(task)}`,
        previousSummaryBlock ? `## Previous Summary (compressed)\n${previousSummaryBlock}` : '',
        `## New Segment To Compact (steps ${fromStep}-${toStep})\n${segmentInput}`,
        '## Output Contract',
        '- Return a REPLACEMENT summary for the full run so far.',
        '- Use these headings exactly: Task Anchor, Files Changed, Commands Run, Key Decisions, Current State, Learnings, Where I Left Off.',
        `- Keep total output under ${MAX_FINAL_SUMMARY_CHARS} characters.`,
      ].filter(Boolean).join('\n\n'),
    },
  ];

  try {
    const response = await chatCompletion(messages, { temperature: 0.1 });
    const candidate = sanitizeSummaryText(response.content || '');
    if (!candidate || candidate.length < 200) {
      throw new Error('Compaction summary too short/empty');
    }

    const bounded = trimText(candidate, MAX_FINAL_SUMMARY_CHARS);
    writeContextSummary(withCompactionMeta(bounded, toStep, flushedCount, 'llm'));
    return { summary: bounded, usage: response.usage, flushedCount, mode: 'llm' };
  } catch {
    const fallback = buildDeterministicSummary({
      fromStep,
      toStep,
      oldEntries: rawOldEntries,
      task,
      previousSummary: previousSummaryBlock,
    });
    writeContextSummary(withCompactionMeta(fallback, toStep, flushedCount, 'fallback'));
    return {
      summary: fallback,
      usage: { prompt_tokens: 0, completion_tokens: 0 },
      flushedCount,
      mode: 'fallback',
    };
  }
}

/**
 * Check if step-interval-based compaction should trigger.
 * @param {number} step - Current step number
 * @param {number} lastCompactionStep - Step when last compaction happened
 * @param {number} interval - Steps between compactions
 */
export function shouldCompactByInterval(step, lastCompactionStep, interval) {
  return (step - lastCompactionStep) >= interval;
}

function stripSummaryMeta(text) {
  return String(text || '').replace(/^<!--[^>]*-->\s*/m, '').trim();
}

function withCompactionMeta(summary, step, flushedCount, mode) {
  return `<!-- Compacted at step ${step}, ${new Date().toISOString()}, flushed ${flushedCount} memories, mode=${mode} -->\n${summary}`;
}

function trimText(text, maxChars) {
  const value = String(text || '').trim();
  if (value.length <= maxChars) return value;
  return value.slice(0, maxChars) + '\n... [truncated]';
}

function trimTaskAnchor(task) {
  const lines = String(task || 'No task found').split('\n').slice(0, 16).join('\n');
  return trimText(lines, 1600);
}

function sanitizeSummaryText(text) {
  return String(text || '')
    .replace(/^```(?:markdown)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
}

function buildCompactionInput(entries) {
  const lines = [];
  let parseErrStreak = 0;
  let parseErrStart = null;
  let parseErrEnd = null;

  const flushParseErrStreak = () => {
    if (parseErrStreak > 0) {
      lines.push(`- Steps ${parseErrStart}-${parseErrEnd}: parse/protocol failures x${parseErrStreak} (collapsed)`);
      parseErrStreak = 0;
      parseErrStart = null;
      parseErrEnd = null;
    }
  };

  for (const entry of entries) {
    if (entry.action === 'parse_error') {
      parseErrStreak += 1;
      parseErrStart ??= entry.step;
      parseErrEnd = entry.step;
      continue;
    }

    flushParseErrStreak();

    const action = entry.action || 'unknown';
    const status = entry.error ? 'ERROR' : 'OK';
    const args = summarizeArgs(entry.args || {});
    const result = summarizeResult(entry.result || '');
    lines.push(`- Step ${entry.step} [${status}] ${action}${args ? `(${args})` : ''} -> ${result}`);
    if (lines.length >= MAX_ENTRY_LINES) break;
  }

  flushParseErrStreak();

  if (lines.length === 0) {
    return '- No actionable entries available in this segment.';
  }

  return lines.join('\n');
}

function summarizeArgs(args) {
  if (!args || typeof args !== 'object') return '';
  const primary = [];
  if (args.path) primary.push(`path=${args.path}`);
  if (args.command) primary.push(`cmd=${String(args.command).slice(0, 80)}`);
  if (args.section) primary.push(`section=${args.section}`);
  if (args.name) primary.push(`name=${args.name}`);
  if (primary.length > 0) return primary.join(', ');
  const raw = JSON.stringify(args);
  return trimText(raw, 120);
}

function summarizeResult(result) {
  return trimText(String(result).replace(/\s+/g, ' '), 220);
}

function buildDeterministicSummary({ fromStep, toStep, oldEntries, task, previousSummary }) {
  const filesChanged = new Set();
  const commandsRun = [];
  const decisions = [];
  const openIssues = [];

  for (const entry of oldEntries) {
    const action = entry.action || '';
    const args = entry.args || {};
    const result = String(entry.result || '');

    if (args.path && ['write_file', 'edit_file', 'delete_file', 'read_file'].includes(action)) {
      filesChanged.add(args.path);
    }

    if (action === 'run_command' && args.command) {
      const status = entry.error ? 'FAILED' : 'OK';
      commandsRun.push(`- ${status}: ${String(args.command).slice(0, 120)}`);
    }

    if (['update_plan', 'update_memory', 'update_identity', 'create_skill', 'finish'].includes(action) && !entry.error) {
      decisions.push(`- Step ${entry.step}: ${action} (${summarizeArgs(args) || 'state update'})`);
    }

    if (entry.error && action !== 'parse_error') {
      openIssues.push(`- Step ${entry.step}: ${action} error -> ${summarizeResult(result)}`);
    }
  }

  const lastActionable = [...oldEntries].reverse().find(e => e.action !== 'parse_error');
  const handoff = lastActionable
    ? `Last actionable step was ${lastActionable.step} (${lastActionable.action}). Continue from next required deliverable and verify before finishing.`
    : 'No actionable step found in this compacted segment.';

  const prev = previousSummary ? `\n## Prior Summary (compressed)\n${trimText(previousSummary, 2400)}\n` : '';

  return trimText([
    '## Task Anchor',
    trimText(trimTaskAnchor(task).replace(/\n+/g, ' '), 320),
    '',
    '## Files Changed',
    [...filesChanged].slice(0, 40).map(f => `- ${f}`).join('\n') || '- none recorded',
    '',
    '## Commands Run',
    commandsRun.slice(0, 25).join('\n') || '- none recorded',
    '',
    '## Key Decisions',
    decisions.slice(0, 25).join('\n') || '- none recorded',
    '',
    '## Current State',
    `- Compacted segment: steps ${fromStep}-${toStep}`,
    '',
    '## Learnings',
    '- Prefer short, strict JSON actions to avoid protocol drift in long runs.',
    '',
    '## Open Issues',
    openIssues.slice(0, 20).join('\n') || '- no unresolved non-parse errors captured in this segment',
    '',
    '## Where I Left Off',
    `- ${handoff}`,
    prev,
  ].join('\n'), MAX_FINAL_SUMMARY_CHARS);
}