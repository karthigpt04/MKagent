// advanced-agent-loop/src/approval.js
// Mode 3 Human-in-the-loop: approval gate for dangerous tool calls.
//
// When --approval is passed, the agent pauses before executing any gated tool
// and asks the human: approve / reject / stop.
//
// - Approve  → tool runs normally, loop continues
// - Reject   → tool is skipped, rejection reason is injected as runtimeGuidance
//              so the agent understands why and tries a different approach
// - Stop     → checkpoint is saved, agent exits cleanly
//
// Zero overhead when no tools are gated (config.approvalGateTools is empty).

import { createInterface } from 'node:readline/promises';

// Default set of tools considered "dangerous" (have side effects worth reviewing)
export const DEFAULT_GATED_TOOLS = ['run_command', 'write_file', 'edit_file'];

/**
 * Check whether a tool should be approval-gated.
 * @param {string} toolName
 * @param {string[]} gatedTools
 * @returns {boolean}
 */
export function isGated(toolName, gatedTools) {
  return gatedTools.includes(toolName);
}

/**
 * Build a human-readable summary of what a tool is about to do.
 * Keeps output tight — no need to show 500 lines of file content.
 * @param {string} tool
 * @param {Object} args
 * @returns {string}
 */
function formatDetails(tool, args) {
  switch (tool) {
    case 'run_command':
      return `Command : ${args.command || '(none)'}`;

    case 'write_file': {
      const lines = (args.content || '').split('\n');
      const preview = lines.slice(0, 6).join('\n');
      const more = lines.length > 6 ? `\n  ... (${lines.length - 6} more lines)` : '';
      return `Path    : ${args.path}\nContent :\n${preview}${more}`;
    }

    case 'edit_file':
      return (
        `Path    : ${args.path}\n` +
        `Replace : ${String(args.oldString || '').split('\n')[0].slice(0, 80)}\n` +
        `With    : ${String(args.newString || '').split('\n')[0].slice(0, 80)}`
      );

    default:
      return `Args    : ${JSON.stringify(args).slice(0, 200)}`;
  }
}

/**
 * Pause the loop and ask the human whether to proceed with a tool call.
 *
 * Returns one of three outcomes:
 *   { approved: true }                          — run the tool
 *   { approved: false, reason: string }         — skip the tool, inject reason
 *   { approved: false, stop: true }             — save checkpoint and exit
 *
 * If stdin is not a TTY (piped / non-interactive), auto-approves with a warning
 * so the loop never hangs in automated environments.
 *
 * @param {string} tool     - Tool name about to be called
 * @param {Object} args     - Tool arguments
 * @param {number} step     - Current loop step (for display)
 * @returns {Promise<{approved: boolean, stop?: boolean, reason?: string}>}
 */
export async function requestApproval(tool, args, step) {
  // Non-interactive environment (piped stdin) — auto-approve, never block
  if (!process.stdin.isTTY) {
    process.stderr.write(`[approval-gate] stdin is not a TTY — auto-approving ${tool}\n`);
    return { approved: true };
  }

  const details = formatDetails(tool, args);
  const sep = '─'.repeat(52);

  process.stderr.write('\n');
  process.stderr.write(`${sep}\n`);
  process.stderr.write(` APPROVAL REQUIRED  —  Step ${step}\n`);
  process.stderr.write(`${sep}\n`);
  process.stderr.write(` Tool   : ${tool}\n`);
  details.split('\n').forEach(line => {
    process.stderr.write(` ${line}\n`);
  });
  process.stderr.write(`${sep}\n`);
  process.stderr.write(' [y] Approve   [n] Reject   [s] Stop agent\n');
  process.stderr.write(`${sep}\n`);

  const rl = createInterface({ input: process.stdin, output: process.stderr });

  try {
    const raw = await rl.question(' Choice [y/n/s]: ');
    const choice = raw.trim().toLowerCase();

    if (choice === 's') {
      return { approved: false, stop: true };
    }

    if (choice === 'y' || choice === '') {
      process.stderr.write('\n');
      return { approved: true };
    }

    // 'n' — ask for an optional reason so the agent gets useful feedback
    const reason = await rl.question(' Reason (optional, Enter to skip): ');
    process.stderr.write('\n');
    return { approved: false, stop: false, reason: reason.trim() };

  } finally {
    rl.close();
  }
}
