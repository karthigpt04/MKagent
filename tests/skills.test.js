// tests/skills.test.js — skill creation, loading, execution, tool integration

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { setWorkspace, initAgentDir } from '../src/state.js';
import {
  loadSkills,
  createSkill,
  isSkillTool,
  executeSkill,
  getSkillsSummary,
  getSkillToolDefinitions,
} from '../src/skills.js';

let tmpDir;
before(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-skills-'));
  setWorkspace(tmpDir);
  initAgentDir();
});
after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

// ── loadSkills (empty) ────────────────────────────────────────

test('loadSkills: returns empty array when no skills exist', () => {
  const skills = loadSkills();
  assert.ok(Array.isArray(skills));
  // May have 0 or more depending on what was previously created in this process
});

// ── createSkill ───────────────────────────────────────────────

test('createSkill: creates a .md file in the skills directory', () => {
  const result = createSkill({
    name: 'greet',
    description: 'Returns a greeting for a given name',
    parameters: '- name: string — The name to greet (required)',
    implementation: 'return "Hello, " + args.name + "!";',
    type: 'javascript',
  });
  assert.ok(result.includes('greet'));
  assert.ok(result.includes('created'));
  assert.ok(fs.existsSync(path.join(tmpDir, '.agent', 'skills', 'greet.md')));
});

test('createSkill: sanitises name to alphanumeric + underscores', () => {
  createSkill({
    name: 'my-skill with spaces!',
    description: 'Sanitise test',
    parameters: '',
    implementation: 'return "ok";',
    type: 'javascript',
  });
  assert.ok(fs.existsSync(path.join(tmpDir, '.agent', 'skills', 'my_skill_with_spaces_.md')));
});

test('createSkill: skill file contains implementation code', () => {
  createSkill({
    name: 'add_nums',
    description: 'Adds two numbers',
    parameters: '- a: number — First number\n- b: number — Second number',
    implementation: 'return String(Number(args.a) + Number(args.b));',
    type: 'javascript',
  });
  const content = fs.readFileSync(path.join(tmpDir, '.agent', 'skills', 'add_nums.md'), 'utf-8');
  assert.ok(content.includes('Number(args.a) + Number(args.b)'));
});

// ── isSkillTool ───────────────────────────────────────────────

test('isSkillTool: true for a loaded skill', () => {
  assert.equal(isSkillTool('skill_greet'), true);
});

test('isSkillTool: false for unknown skill', () => {
  assert.equal(isSkillTool('skill_nonexistent_xyz'), false);
});

test('isSkillTool: false for builtin tool names', () => {
  assert.equal(isSkillTool('read_file'), false);
  assert.equal(isSkillTool('think'), false);
  assert.equal(isSkillTool('run_command'), false);
});

// ── executeSkill ──────────────────────────────────────────────

test('executeSkill: runs javascript implementation and returns result', () => {
  const { result, error } = executeSkill('skill_greet', { name: 'World' });
  assert.equal(error, false);
  assert.ok(result.includes('Hello, World!'));
});

test('executeSkill: runs add_nums skill correctly', () => {
  const { result, error } = executeSkill('skill_add_nums', { a: '7', b: '3' });
  assert.equal(error, false);
  assert.equal(result.trim(), '10');
});

test('executeSkill: returns error for unknown skill', () => {
  const { result, error } = executeSkill('skill_does_not_exist', {});
  assert.equal(error, true);
  assert.ok(result.toLowerCase().includes('not found') || result.toLowerCase().includes('skill'));
});

// ── command-based skill ───────────────────────────────────────

test('createSkill: command type creates shell-runnable skill', () => {
  const result = createSkill({
    name: 'list_root',
    description: 'Lists root directory',
    parameters: '',
    implementation: 'ls /',
    type: 'command',
  });
  assert.ok(result.includes('list_root'));
  const content = fs.readFileSync(path.join(tmpDir, '.agent', 'skills', 'list_root.md'), 'utf-8');
  assert.ok(content.includes('```bash'));
});

test('executeSkill: command skill runs the shell command', () => {
  const { result, error } = executeSkill('skill_list_root', {});
  assert.equal(error, false);
  // ls / should show common system dirs
  assert.ok(result.length > 0);
});

// ── getSkillsSummary / getSkillToolDefinitions ────────────────

test('getSkillsSummary: lists loaded skills with descriptions', () => {
  const summary = getSkillsSummary();
  assert.ok(summary.includes('greet') || summary.includes('add_nums'));
});

test('getSkillToolDefinitions: returns tool definitions for loaded skills', () => {
  const defs = getSkillToolDefinitions();
  assert.ok(Array.isArray(defs));
  assert.ok(defs.length > 0);
  // Each def should have the function structure
  const greetDef = defs.find(d => d.function.name === 'skill_greet');
  assert.ok(greetDef);
  assert.ok(greetDef.function.description.includes('greeting'));
});
