// advanced-agent-loop/src/config.js
// Central configuration — all tunables in one place.
// Designed for the longest-running, most stable autonomous agent loop.

const config = {
  // ── LLM Provider ──────────────────────────────────────────────
  provider: 'vllm',
  baseURL: process.env.AGENT_BASE_URL || 'http://172.30.140.91:9080/v1',
  model: process.env.AGENT_MODEL || 'plezan/MiniMax-M2.1-REAP-50-W4A16',
  apiKey: process.env.AGENT_API_KEY || 'EMPTY',
  contextWindow: parseInt(process.env.AGENT_CONTEXT_WINDOW || '65536', 10),
  maxOutputTokens: parseInt(process.env.AGENT_MAX_OUTPUT || '8192', 10),
  temperature: parseFloat(process.env.AGENT_TEMPERATURE || '0.2'),

  // ── Loop Budgets ──────────────────────────────────────────────
  maxSteps: parseInt(process.env.AGENT_MAX_STEPS || '500', 10),       // Doubled: long-running loop
  maxTotalChars: parseInt(process.env.AGENT_MAX_CHARS || '10000000', 10), // 10M chars ≈ 2M tokens

  // ── Memory & Compaction ───────────────────────────────────────
  workingMemoryWindow: parseInt(process.env.AGENT_MEMORY_WINDOW || '12', 10),      // keep last N steps
  compactionThresholdChars: parseInt(process.env.AGENT_COMPACT_THRESHOLD || '20000', 10),
  compactionIntervalSteps: parseInt(process.env.AGENT_COMPACT_INTERVAL || '15', 10),
  memoryFlushEnabled: true,    // Pre-compaction memory flush (OpenClaw-inspired)
  memoryHeartbeatInterval: parseInt(process.env.AGENT_HEARTBEAT || '10', 10),      // save heartbeat every N steps

  // ── Focus & Anti-Drift ────────────────────────────────────────
  focusReminderInterval: parseInt(process.env.AGENT_FOCUS_INTERVAL || '6', 10),
  maxConsecutiveErrors: parseInt(process.env.AGENT_MAX_ERRORS || '5', 10),
  maxSameToolErrors: parseInt(process.env.AGENT_MAX_SAME_ERRORS || '3', 10),

  // ── Identity Layer (OpenClaw SOUL.md System) ──────────────────
  soulFile: 'SOUL.md',                        // Agent identity — who it is
  agentsFile: 'AGENTS.md',                    // Operating protocol — how it works
  userFile: 'USER.md',                        // User profile — who it serves
  memoryFile: 'MEMORY.md',                    // Curated long-term memory

  // ── Agent State Directory ─────────────────────────────────────
  agentDir: '.agent',
  taskFile: '.agent/task.md',
  planFile: '.agent/plan.md',
  progressFile: '.agent/progress.md',
  contextSummaryFile: '.agent/context-summary.md',
  checkpointFile: '.agent/checkpoint.json',
  focusChainFile: '.agent/focus-chain.md',     // Human-editable focus chain

  // ── Persistent Memory ─────────────────────────────────────────
  memoryDir: '.agent/memory',                  // Daily logs + structured memories
  filesTouchedFile: '.agent/memory/files-touched.json',
  commandsRunFile: '.agent/memory/commands-run.json',
  learningsFile: '.agent/memory/learnings.md',

  // ── Skills System ─────────────────────────────────────────────
  skillsDir: '.agent/skills',                  // Agent-created skills live here

  // ── Human-in-the-loop (Mode 3: approval gate) ────────────────
  // Populated at runtime by --approval CLI flag. Empty = gate disabled.
  approvalGateTools: [],

  // ── Tool Limits ───────────────────────────────────────────────
  maxToolOutputChars: 400_000,
  maxTerminalLines: 1000,
  maxFileReadLines: 500,
};

export default config;
