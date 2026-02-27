// advanced-agent-loop/src/memory.js
// Working memory management — the sliding window of recent steps.
// Keeps the last N steps in full detail. Older steps get compacted.

import config from './config.js';

/**
 * @typedef {Object} MemoryEntry
 * @property {number} step
 * @property {string} action - Tool name or 'think'
 * @property {Object} args - Tool arguments
 * @property {string} result - Tool result or thought content
 * @property {boolean} error - Whether the action errored
 * @property {number} timestamp
 */

/**
 * WorkingMemory manages the agent's short-term recall.
 * It's the "last N steps" that go into the LLM context in full detail.
 */
export class WorkingMemory {
  /** @param {MemoryEntry[]} entries */
  constructor(entries = []) {
    this.entries = entries;
  }

  /** Add a new step to working memory. */
  push(entry) {
    this.entries.push(entry);
  }

  /** Get the last N entries (the active working window). */
  getRecent(n = config.workingMemoryWindow) {
    return this.entries.slice(-n);
  }

  /** Get entries that are OUTSIDE the working window (candidates for compaction). */
  getOld(n = config.workingMemoryWindow) {
    if (this.entries.length <= n) return [];
    return this.entries.slice(0, this.entries.length - n);
  }

  /** Remove old entries after compaction (keep only the working window). */
  trimToWindow(n = config.workingMemoryWindow) {
    if (this.entries.length > n) {
      this.entries = this.entries.slice(-n);
    }
  }

  /** Total character count across all entries. */
  totalChars() {
    return this.entries.reduce((sum, e) => {
      return sum + (e.result?.length || 0) + (JSON.stringify(e.args)?.length || 0);
    }, 0);
  }

  /** Check if compaction is needed. */
  needsCompaction() {
    const oldEntries = this.getOld();
    if (oldEntries.length === 0) return false;

    const oldChars = oldEntries.reduce((sum, e) => sum + (e.result?.length || 0), 0);
    return oldChars > config.compactionThresholdChars;
  }

  /** Serialize for checkpoint. */
  toJSON() {
    return this.entries;
  }

  /** Restore from checkpoint. */
  static fromJSON(data) {
    return new WorkingMemory(data || []);
  }

  /** Format old entries for LLM summarization. */
  formatForCompaction(oldEntries) {
    return oldEntries.map(e => {
      const argsStr = e.args ? JSON.stringify(e.args).slice(0, 200) : '';
      const resultStr = (e.result || '').slice(0, 500);
      return `Step ${e.step}: ${e.action}(${argsStr}) → ${e.error ? 'ERROR: ' : ''}${resultStr}`;
    }).join('\n');
  }

  /** Format recent entries for the LLM prompt. */
  formatForContext() {
    return this.getRecent().map(e => {
      const header = `### Step ${e.step}: ${e.action}`;
      let body = '';
      if (e.args && Object.keys(e.args).length > 0) {
        body += `**Args:** ${JSON.stringify(e.args)}\n`;
      }
      if (e.result) {
        const display = e.result.length > 2000 ? e.result.slice(0, 2000) + '\n... [truncated]' : e.result;
        body += `**Result:** ${e.error ? '❌ ERROR: ' : ''}${display}`;
      }
      return `${header}\n${body}`;
    }).join('\n\n');
  }
}
