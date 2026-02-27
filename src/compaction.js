// advanced-agent-loop/src/compaction.js
// Context compaction via LLM summarization.
// Enhanced with OpenClaw-inspired pre-compaction memory flush
// and post-compaction identity recovery.
//
// Compaction lifecycle:
//   1. FLUSH — Save critical memories from working memory to persistent files
//   2. SUMMARIZE — LLM compresses old steps into structured summary
//   3. RECOVER — Inject identity + recovery prompt so agent re-orients

import { chatCompletion } from './llm.js';
import { readContextSummary, writeContextSummary } from './state.js';
import { flushMemories } from './memory-store.js';
import config from './config.js';

const COMPACTION_SYSTEM_PROMPT = `You are a context summarizer for an autonomous coding agent. Your job is to compress the agent's work history into a dense, structured summary that preserves all critical information.

Your summary MUST include these sections:
1. **Files Changed** — List every file created, modified, or deleted
2. **Commands Run** — List important commands and their outcomes
3. **Key Decisions** — Architecture choices, library selections, approach changes
4. **Current State** — What is working, what is broken, what is partially done
5. **Learnings** — Important discoveries about the project/codebase
6. **Where I Left Off** — Exact state of the last subtask being worked on

Rules:
- Be extremely concise but miss NOTHING important
- Preserve exact file paths and function names
- Preserve error messages verbatim if they're unresolved
- Preserve the SEQUENCE of what happened (order matters)
- If something was tried and failed, note both the attempt and the failure
- Include the last thing the agent was doing (for seamless continuation)
- Output only the structured summary, no preamble`;

/**
 * Compact old working memory entries into a summary.
 * Now includes pre-compaction flush and post-compaction metadata.
 *
 * @param {string} formattedOldEntries - Pre-formatted old steps
 * @param {number} fromStep - First step in the batch
 * @param {number} toStep - Last step in the batch
 * @param {Array} rawOldEntries - Raw memory entries (for flush)
 * @returns {Promise<{summary: string, usage: Object, flushedCount: number}>}
 */
export async function compactMemory(formattedOldEntries, fromStep, toStep, rawOldEntries = []) {
  // ── Phase 1: Pre-compaction Memory Flush ────────────────────
  let flushedCount = 0;
  if (config.memoryFlushEnabled && rawOldEntries.length > 0) {
    flushedCount = flushMemories(rawOldEntries);
  }

  // ── Phase 2: LLM Summarization ──────────────────────────────
  const existingSummary = readContextSummary();

  const messages = [
    { role: 'system', content: COMPACTION_SYSTEM_PROMPT },
    {
      role: 'user',
      content: `${existingSummary ? `## Previous Summary (steps before ${fromStep})\n${existingSummary}\n\n---\n\n` : ''}## New Steps to Summarize (steps ${fromStep}-${toStep})\n${formattedOldEntries}\n\n---\n\nProduce a complete, updated summary covering ALL work from step 1 through step ${toStep}. The summary should be a REPLACEMENT for the previous summary, not an addition.`,
    },
  ];

  const response = await chatCompletion(messages, { temperature: 0.1 });

  const newSummary = response.content.trim();

  // Write the replacement summary with metadata
  writeContextSummary(
    `<!-- Compacted at step ${toStep}, ${new Date().toISOString()}, flushed ${flushedCount} memories -->\n${newSummary}`
  );

  return { summary: newSummary, usage: response.usage, flushedCount };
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
