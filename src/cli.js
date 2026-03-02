#!/usr/bin/env node
// advanced-agent-loop/src/cli.js
// CLI entry point — parse args, set workspace, bootstrap identity, run the loop.

import { runLoop } from './loop.js';
import { setWorkspace, loadCheckpoint, readTask } from './state.js';
import config from './config.js';
import { DEFAULT_GATED_TOOLS } from './approval.js';
import fs from 'node:fs';
import path from 'node:path';

const HELP = `
Advanced Agent Loop v2.0 — The longest-running, most stable autonomous agent.
Featuring: SOUL.md identity, persistent memory, dynamic skills, focus chains.

Usage:
  agent "Build a REST API with Express"       Run a new task in current directory
  agent --resume                              Resume from checkpoint
  agent --task-file task.txt                  Read task from file
  agent --workspace /path/to/project "task"   Specify workspace directory

Options:
  --resume, -r          Resume from .agent/checkpoint.json
  --workspace, -w DIR   Set workspace directory (default: cwd)
  --task-file, -f FILE  Read task description from file
  --max-steps N         Override max steps (default: ${config.maxSteps})
  --approval [tools]    Pause for human approval before gated tool calls
                          No argument  → gates: run_command, write_file, edit_file
                          With list    → e.g. --approval run_command,write_file
  --help, -h            Show this help
  --dry-run             Show what would happen without executing

Identity Layer:
  SOUL.md               Agent personality and identity (auto-created)
  AGENTS.md             Operating protocol and rules (auto-created)
  USER.md               User preferences learned over time
  MEMORY.md             Curated long-term knowledge

Persistence:
  .agent/memory/        Daily logs (YYYY-MM-DD.md), learnings, file tracking
  .agent/skills/        Agent-created reusable tools (.md files)
  .agent/checkpoint.json Crash recovery state
  .agent/plan.md        Task plan with progress tracking
  .agent/focus-chain.md Human-editable priority steering

Environment:
  AGENT_BASE_URL        LLM endpoint (default: ${config.baseURL})
  AGENT_MODEL           Model name (default: ${config.model})
  AGENT_MAX_STEPS       Max loop steps (default: ${config.maxSteps})
  AGENT_CONTEXT_WINDOW  Context window size (default: ${config.contextWindow})
`;

async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--help') || args.includes('-h') || args.length === 0) {
    console.log(HELP);
    process.exit(0);
  }

  // Parse arguments
  let resume = false;
  let workspace = process.cwd();
  let taskFile = null;
  let task = null;
  let dryRun = false;
  const positional = [];

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--resume': case '-r':
        resume = true;
        break;
      case '--workspace': case '-w':
        workspace = path.resolve(args[++i]);
        break;
      case '--task-file': case '-f':
        taskFile = args[++i];
        break;
      case '--max-steps':
        config.maxSteps = parseInt(args[++i], 10);
        break;
      case '--approval': case '-a': {
        // Optional next arg: comma-separated tool list. If it starts with '-' it's
        // another flag, not a tool list — use the default set instead.
        const nextArg = args[i + 1];
        if (nextArg && !nextArg.startsWith('-')) {
          config.approvalGateTools = nextArg.split(',').map(t => t.trim()).filter(Boolean);
          i++;
        } else {
          config.approvalGateTools = [...DEFAULT_GATED_TOOLS];
        }
        break;
      }
      case '--dry-run':
        dryRun = true;
        break;
      default:
        positional.push(args[i]);
    }
  }

  // Set workspace
  setWorkspace(workspace);
  console.error(`Workspace: ${workspace}`);

  // Determine task
  if (resume) {
    const cp = loadCheckpoint();
    if (cp && cp.step > 0) {
      task = readTask();
      console.error(`Resuming from step ${cp.step}`);
    } else {
      console.error('No checkpoint found. Start a new task instead.');
      process.exit(1);
    }
  } else if (taskFile) {
    const abs = path.resolve(workspace, taskFile);
    if (!fs.existsSync(abs)) {
      console.error(`Task file not found: ${abs}`);
      process.exit(1);
    }
    task = fs.readFileSync(abs, 'utf-8').trim();
  } else if (positional.length > 0) {
    task = positional.join(' ');
  }

  if (!task) {
    console.error('No task provided. Use: agent "your task" or agent --resume');
    process.exit(1);
  }

  // Dry run: show what would happen
  if (dryRun) {
    console.log('=== DRY RUN ===');
    console.log(`Task: ${task}`);
    console.log(`Workspace: ${workspace}`);
    console.log(`Max steps: ${config.maxSteps}`);
    console.log(`Model: ${config.model}`);
    console.log(`Resume: ${resume}`);
    console.log('');
    console.log('Identity files: SOUL.md, AGENTS.md, USER.md, MEMORY.md');
    console.log('Memory dir: .agent/memory/');
    console.log('Skills dir: .agent/skills/');
    console.log('Features: pre-compaction flush, post-compaction recovery, dynamic skills');
    if (config.approvalGateTools.length > 0) {
      console.log(`Approval gate: ${config.approvalGateTools.join(', ')}`);
    }
    process.exit(0);
  }

  // Banner
  console.error('╔══════════════════════════════════════════════════╗');
  console.error('║         VK Coder Advanced Agent Loop v2.0        ║');
  console.error('║  SOUL.md Identity | Persistent Memory | Skills   ║');
  console.error('║  No framework. Pure loop. Maximum stability.     ║');
  console.error('╚══════════════════════════════════════════════════╝');
  console.error(`Task: ${task.slice(0, 100)}${task.length > 100 ? '...' : ''}`);
  console.error(`Max steps: ${config.maxSteps} | Model: ${config.model}`);
  const approvalLabel = config.approvalGateTools.length > 0
    ? `approval gate [${config.approvalGateTools.join(', ')}]`
    : 'no approval gate';
  console.error(`Features: identity layer, memory flush, skill creation, focus chain, ${approvalLabel}`);
  console.error('');

  // Run
  const startTime = Date.now();

  const result = await runLoop({
    task,
    workspace,
    resume,
    onStep: (step, action, toolResult) => {
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
      const truncResult = toolResult.slice(0, 80).replace(/\n/g, ' ');
      console.error(`  [${elapsed}s] Step ${step}: ${action.tool}(${JSON.stringify(action.args).slice(0, 60)}) → ${truncResult}`);
    },
  });

  // Final report
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.error('');
  console.error('═══════════════════════════════════════════════════');
  console.error(`Exit: ${result.exitReason}`);
  console.error(`Steps: ${result.totalSteps}`);
  console.error(`Time: ${elapsed}s`);
  console.error(`Chars: ${result.totalCharsUsed.toLocaleString()}`);
  console.error(`Compactions: ${result.compactionCount}`);
  console.error(`Memories flushed: ${result.memoriesFlushed}`);
  console.error(`Skills created: ${result.skillsCreated}`);
  console.error('═══════════════════════════════════════════════════');
  console.error(`Summary: ${result.summary}`);

  // Exit code
  process.exit(result.exitReason === 'completed' ? 0 : 1);
}

main().catch(err => {
  console.error(`Fatal: ${err.message}`);
  console.error(err.stack);
  process.exit(2);
});
