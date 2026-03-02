// advanced-agent-loop/src/tools.js
// Tool definitions and execution engine.
// Tools are the agent's hands — each returns a string result.
// Now includes memory tools, skill creation, and identity management.

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import config from './config.js';
import { getWorkspace, trackFileRead, trackFileWrite, trackCommand, appendLearning } from './state.js';
import { saveMemory, searchMemory } from './memory-store.js';
import { createSkill, isSkillTool, executeSkill } from './skills.js';

// ── Tool Registry ──────────────────────────────────────────────

export const TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'read_file',
      description: 'Read the contents of a file. Returns file content as text.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Relative path from workspace root' },
          startLine: { type: 'integer', description: 'Start line (1-based). Omit for full file.', default: 1 },
          endLine: { type: 'integer', description: 'End line (1-based, inclusive). Omit for full file.', default: -1 },
        },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'write_file',
      description: 'Create or overwrite a file with the given content.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Relative path from workspace root' },
          content: { type: 'string', description: 'Full file content to write' },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'edit_file',
      description: 'Replace an exact string in a file with a new string. The old string must match exactly (including whitespace).',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Relative path from workspace root' },
          oldString: { type: 'string', description: 'Exact text to find (must match uniquely)' },
          newString: { type: 'string', description: 'Replacement text' },
        },
        required: ['path', 'oldString', 'newString'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_command',
      description: 'Execute a shell command in the workspace directory. Returns stdout + stderr.',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'Shell command to run' },
          timeout: { type: 'integer', description: 'Timeout in ms (default: 30000)', default: 30000 },
        },
        required: ['command'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_dir',
      description: 'List files and directories at the given path. Directories end with /.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Relative path from workspace root (default: ".")', default: '.' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_files',
      description: 'Search for a text pattern across files using grep. Returns matching file paths and lines.',
      parameters: {
        type: 'object',
        properties: {
          pattern: { type: 'string', description: 'Search pattern (regex supported)' },
          path: { type: 'string', description: 'Directory to search in (default: ".")', default: '.' },
          filePattern: { type: 'string', description: 'Glob pattern for files (e.g. "*.js")', default: '' },
        },
        required: ['pattern'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_plan',
      description: 'Update the agent plan file (.agent/plan.md) with new content. Use this to track progress, mark tasks complete, or add new subtasks.',
      parameters: {
        type: 'object',
        properties: {
          content: { type: 'string', description: 'Full markdown content for the plan file' },
        },
        required: ['content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_learning',
      description: 'Record a learning or note for future reference. Use when you discover something important about the project.',
      parameters: {
        type: 'object',
        properties: {
          note: { type: 'string', description: 'The learning or note to record' },
        },
        required: ['note'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'think',
      description: 'Internal reasoning step with no side effects. Use this to reason through a complex problem, weigh options, plan a multi-step sequence, or analyse an error before acting. The content is recorded in working memory so you can build on it in subsequent steps. Use think when the problem is genuinely complex — do NOT use it as a stalling tactic.',
      parameters: {
        type: 'object',
        properties: {
          content: {
            type: 'string',
            description: 'Your reasoning, analysis, or plan. Be thorough — this is your private scratchpad. No files are read or written.',
          },
        },
        required: ['content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'finish',
      description: 'Signal that the task is complete. Provide a summary of what was accomplished.',
      parameters: {
        type: 'object',
        properties: {
          summary: { type: 'string', description: 'Summary of what was accomplished' },
        },
        required: ['summary'],
      },
    },
  },
  // ── Memory Tools ──────────────────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'save_memory',
      description: 'Save an important fact, discovery, or decision to persistent memory. Use this when you learn something important that should survive context compaction.',
      parameters: {
        type: 'object',
        properties: {
          content: { type: 'string', description: 'What to remember' },
          type: { type: 'string', description: 'Memory type: world (facts), experience (what happened), decision (choices made), opinion (preferences), gotcha (warnings)', default: 'experience' },
          tags: { type: 'string', description: 'Comma-separated tags for searchability', default: '' },
        },
        required: ['content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_memory',
      description: 'Search across all persistent memory files (daily logs, MEMORY.md, learnings) for a keyword or pattern.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search pattern (supports regex)' },
          type: { type: 'string', description: 'Optional: filter by memory type (world, experience, decision, opinion, gotcha)', default: '' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_memory',
      description: 'Update the curated MEMORY.md file with important long-term knowledge. This is the agent\'s permanent knowledge base.',
      parameters: {
        type: 'object',
        properties: {
          section: { type: 'string', description: 'Which section to update: "Project Facts", "Architecture Decisions", "Gotchas & Warnings", or "Useful Commands"' },
          content: { type: 'string', description: 'Content to add to the section (will be appended as a bullet point)' },
        },
        required: ['section', 'content'],
      },
    },
  },
  // ── Skill Tools ───────────────────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'create_skill',
      description: 'Create a new reusable skill/tool that will be available in future steps. Use when you find yourself repeating a pattern. Skills are saved as markdown files in .agent/skills/.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Skill name (alphanumeric + underscores)' },
          description: { type: 'string', description: 'What the skill does (shown in tool list)' },
          parameters: { type: 'string', description: 'Markdown parameter list, e.g. "- path: string — File path\\n- pattern: string — Search pattern"' },
          implementation: { type: 'string', description: 'JavaScript code for the skill handler. Has access to: args, workspace, fs, path, execSync, readFile(path), writeFile(path, content)' },
          type: { type: 'string', description: 'Skill type: javascript (code), command (shell), knowledge (reference)', default: 'javascript' },
        },
        required: ['name', 'description', 'implementation'],
      },
    },
  },
  // ── Identity Tools ────────────────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'update_identity',
      description: 'Update the USER.md file with newly discovered information about the user or their preferences.',
      parameters: {
        type: 'object',
        properties: {
          section: { type: 'string', description: 'Which section: "Preferences", "Project Context", or "Communication Style"' },
          content: { type: 'string', description: 'Content to add to the section' },
        },
        required: ['section', 'content'],
      },
    },
  },
];

// ── Tool Execution ─────────────────────────────────────────────

/**
 * Execute a tool call and return the result string.
 * Handles both builtin tools and dynamically-loaded skills.
 * @param {string} name - Tool name
 * @param {Object} args - Tool arguments
 * @returns {{result: string, error: boolean}}
 */
export function executeTool(name, args) {
  try {
    // Check if it's a dynamically-loaded skill
    if (isSkillTool(name)) {
      return executeSkill(name, args);
    }

    const result = TOOL_HANDLERS[name]?.(args);
    if (result === undefined) {
      return {
        result: withToolGuidance(name, `Unknown tool: ${name}`),
        error: true,
      };
    }
    return { result: truncateResult(result), error: false };
  } catch (err) {
    return { result: withToolGuidance(name, `Tool error (${name}): ${err.message}`), error: true };
  }
}

function withToolGuidance(toolName, rawResult) {
  const text = String(rawResult || '');
  const guidance = classifyToolGuidance(toolName, text);
  if (!guidance) return text;
  return `${text}\n\n[Tool Guidance]\nRetryable: ${guidance.retryable ? 'yes' : 'no'}\nHint: ${guidance.hint}`;
}

function classifyToolGuidance(toolName, text) {
  const lower = text.toLowerCase();

  if (lower.includes('unknown tool')) {
    return {
      retryable: false,
      hint: 'Do NOT retry the same call. Use one of the available tools listed in the system prompt.',
    };
  }

  if (toolName === 'read_file' && lower.includes('eisdir')) {
    return {
      retryable: false,
      hint: 'Target is a directory, not a file. Use list_dir on that path, then read an actual file path.',
    };
  }

  if (toolName === 'read_file' && lower.includes('file not found')) {
    return {
      retryable: false,
      hint: 'Path does not exist. Use list_dir/search_files first and then retry with the resolved path.',
    };
  }

  if (toolName.startsWith('skill_') && lower.includes('already been declared')) {
    return {
      retryable: false,
      hint: 'Skill implementation has a declaration conflict. Do NOT retry unchanged; edit/recreate the skill code first.',
    };
  }

  if (toolName === 'run_command' && lower.includes('exit code')) {
    return {
      retryable: false,
      hint: 'Command failed. Inspect stderr/stdout in this result and modify the command or inputs before retrying.',
    };
  }

  if (lower.includes('timed out') || lower.includes('timeout')) {
    return {
      retryable: true,
      hint: 'Likely transient timeout. Retry once or simplify/split the operation if it keeps failing.',
    };
  }

  return null;
}

function truncateResult(text) {
  if (text.length <= config.maxToolOutputChars) return text;
  const half = Math.floor(config.maxToolOutputChars / 2);
  return text.slice(0, half) + `\n\n... [truncated ${text.length - config.maxToolOutputChars} chars] ...\n\n` + text.slice(-half);
}

// ── Tool Handlers ──────────────────────────────────────────────

const TOOL_HANDLERS = {
  read_file({ path: relPath, startLine, endLine }) {
    const abs = path.resolve(getWorkspace(), relPath);
    if (!fs.existsSync(abs)) return `File not found: ${relPath}`;

    const content = fs.readFileSync(abs, 'utf-8');
    trackFileRead(relPath);

    const lines = content.split('\n');
    const start = Math.max(1, startLine || 1) - 1;
    const end = (!endLine || endLine < 0) ? lines.length : Math.min(endLine, lines.length);
    const selected = lines.slice(start, end);

    if (selected.length > config.maxFileReadLines) {
      const kept = Math.floor(config.maxFileReadLines / 2);
      return [
        ...selected.slice(0, kept),
        `\n... [${selected.length - config.maxFileReadLines} lines omitted] ...\n`,
        ...selected.slice(-kept),
      ].join('\n');
    }

    return selected.map((line, i) => `${start + i + 1} | ${line}`).join('\n');
  },

  write_file({ path: relPath, content }) {
    const abs = path.resolve(getWorkspace(), relPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf-8');
    trackFileWrite(relPath);
    return `File written: ${relPath} (${content.length} chars)`;
  },

  edit_file({ path: relPath, oldString, newString }) {
    const abs = path.resolve(getWorkspace(), relPath);
    if (!fs.existsSync(abs)) return `File not found: ${relPath}`;

    const content = fs.readFileSync(abs, 'utf-8');
    const occurrences = content.split(oldString).length - 1;

    if (occurrences === 0) return `String not found in ${relPath}. Check exact whitespace/indentation.`;
    if (occurrences > 1) return `String found ${occurrences} times in ${relPath}. Must match exactly once. Add more context.`;

    const updated = content.replace(oldString, newString);
    fs.writeFileSync(abs, updated, 'utf-8');
    trackFileWrite(relPath);
    return `File edited: ${relPath} (1 replacement made)`;
  },

  run_command({ command, timeout }) {
    const timeoutMs = timeout || 30000;
    try {
      const output = execSync(command, {
        cwd: getWorkspace(),
        encoding: 'utf-8',
        timeout: timeoutMs,
        maxBuffer: 10 * 1024 * 1024,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      trackCommand(command, 0, output);
      const lines = output.split('\n');
      if (lines.length > config.maxTerminalLines) {
        const kept = Math.floor(config.maxTerminalLines / 2);
        return [
          ...lines.slice(0, kept),
          `\n... [${lines.length - config.maxTerminalLines} lines omitted] ...\n`,
          ...lines.slice(-kept),
        ].join('\n');
      }
      return output || '(no output)';
    } catch (err) {
      const output = (err.stdout || '') + (err.stderr || '');
      trackCommand(command, err.status || 1, output);
      return `Exit code ${err.status || 1}:\n${output.slice(0, 5000)}`;
    }
  },

  list_dir({ path: relPath }) {
    const abs = path.resolve(getWorkspace(), relPath || '.');
    if (!fs.existsSync(abs)) return `Directory not found: ${relPath || '.'}`;

    const entries = fs.readdirSync(abs, { withFileTypes: true });
    return entries
      .map(e => e.isDirectory() ? `${e.name}/` : e.name)
      .sort()
      .join('\n');
  },

  search_files({ pattern, path: relPath, filePattern }) {
    const dir = path.resolve(getWorkspace(), relPath || '.');
    const cmd = `grep -rn --include='${filePattern || '*'}' '${pattern.replace(/'/g, "'\\''")}' '${dir}' 2>/dev/null | head -50`;
    try {
      const output = execSync(cmd, { encoding: 'utf-8', timeout: 10000, maxBuffer: 5 * 1024 * 1024 });
      return output || 'No matches found.';
    } catch {
      return 'No matches found.';
    }
  },

  update_plan({ content }) {
    const abs = path.resolve(getWorkspace(), config.planFile);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf-8');
    return 'Plan updated.';
  },

  add_learning({ note }) {
    appendLearning(note);
    return `Learning recorded: ${note.slice(0, 100)}`;
  },

  think({ content }) {
    // No side effects — reasoning is stored in working memory via the args field.
    // Return a brief confirmation so the loop can record the step cleanly.
    return `Thought recorded (${String(content || '').length} chars). Proceed with your next action.`;
  },

  finish({ summary }) {
    return `__FINISH__:${summary}`;
  },

  // ── Memory Tool Handlers ──────────────────────────────────────

  save_memory({ content, type, tags }) {
    const tagList = tags ? tags.split(',').map(t => t.trim()).filter(Boolean) : [];
    return saveMemory(content, type || 'experience', tagList);
  },

  search_memory({ query, type }) {
    return searchMemory(query, { type: type || undefined });
  },

  update_memory({ section, content }) {
    const memFile = path.resolve(getWorkspace(), config.memoryFile);
    if (!fs.existsSync(memFile)) {
      return `MEMORY.md not found. Run bootstrapIdentity() first.`;
    }

    const existing = fs.readFileSync(memFile, 'utf-8');
    const sectionHeader = `## ${section}`;

    if (!existing.includes(sectionHeader)) {
      // Add new section
      const updated = existing + `\n${sectionHeader}\n- ${content}\n`;
      fs.writeFileSync(memFile, updated, 'utf-8');
      return `Added new section "${section}" to MEMORY.md`;
    }

    // Find the section and append after "(none yet)" or at end of section
    const lines = existing.split('\n');
    const newLines = [];
    let inSection = false;
    let inserted = false;

    for (const line of lines) {
      if (line.startsWith('## ') && inSection) {
        // End of target section — insert before next section header
        if (!inserted) {
          newLines.push(`- ${content}`);
          inserted = true;
        }
        inSection = false;
      }

      if (line.includes(sectionHeader)) {
        inSection = true;
      }

      // Skip "(none yet)" placeholder
      if (inSection && line.includes('(none yet)')) {
        newLines.push(`- ${content}`);
        inserted = true;
        continue;
      }

      newLines.push(line);
    }

    // If we were in the section at EOF
    if (inSection && !inserted) {
      newLines.push(`- ${content}`);
    }

    fs.writeFileSync(memFile, newLines.join('\n'), 'utf-8');
    return `Updated "${section}" in MEMORY.md: ${content.slice(0, 80)}`;
  },

  // ── Skill Tool Handlers ───────────────────────────────────────

  create_skill({ name, description, parameters, implementation, type }) {
    return createSkill({ name, description, parameters, implementation, type: type || 'javascript' });
  },

  // ── Identity Tool Handlers ────────────────────────────────────

  update_identity({ section, content }) {
    const userFile = path.resolve(getWorkspace(), config.userFile);
    if (!fs.existsSync(userFile)) {
      return `USER.md not found. Run bootstrapIdentity() first.`;
    }

    const existing = fs.readFileSync(userFile, 'utf-8');
    const sectionHeader = `## ${section}`;

    if (!existing.includes(sectionHeader)) {
      const updated = existing + `\n${sectionHeader}\n- ${content}\n`;
      fs.writeFileSync(userFile, updated, 'utf-8');
      return `Added new section "${section}" to USER.md`;
    }

    const lines = existing.split('\n');
    const newLines = [];
    let inSection = false;
    let inserted = false;

    for (const line of lines) {
      if (line.startsWith('## ') && inSection) {
        if (!inserted) {
          newLines.push(`- ${content}`);
          inserted = true;
        }
        inSection = false;
      }

      if (line.includes(sectionHeader)) {
        inSection = true;
      }

      if (inSection && (line.includes('(none discovered yet)') || line.includes('(will be filled') || line.includes('(observing'))) {
        newLines.push(`- ${content}`);
        inserted = true;
        continue;
      }

      newLines.push(line);
    }

    if (inSection && !inserted) {
      newLines.push(`- ${content}`);
    }

    fs.writeFileSync(userFile, newLines.join('\n'), 'utf-8');
    return `Updated "${section}" in USER.md: ${content.slice(0, 80)}`;
  },
};
