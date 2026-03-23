// src/server.js
// Web server + SSE (Server-Sent Events) bridge for the Advanced Agent Loop.
// Wraps the existing runLoop() with a real-time web dashboard.
// ZERO external dependencies — uses only Node.js built-in http module.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { runLoop } from './loop.js';
import { setWorkspace, loadCheckpoint, readTask, getWorkspace } from './state.js';
import config from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const DEFAULT_PORT = parseInt(process.env.AGENT_PORT || '3000', 10);

// ── State ──────────────────────────────────────────────────────
let agentRunning = false;
let currentRunId = null;
let runHistory = [];
let liveSteps = [];
let sseClients = new Set();
let originalMaxSteps = 0;

function broadcast(type, data) {
  const msg = `data: ${JSON.stringify({ type, ...data })}\n\n`;
  for (const res of sseClients) {
    try { res.write(msg); } catch { sseClients.delete(res); }
  }
}

// ── HTTP Server ────────────────────────────────────────────────

function getMime(ext) {
  const map = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon' };
  return map[ext] || 'application/octet-stream';
}

function serveStatic(res, filePath) {
  if (!fs.existsSync(filePath)) { res.writeHead(404); res.end('Not Found'); return; }
  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': getMime(ext) });
  fs.createReadStream(filePath).pipe(res);
}

function jsonResponse(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => resolve(body));
  });
}

async function handleAPI(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);

  // SSE endpoint — persistent connection for real-time updates
  if (url.pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });
    res.write(`data: ${JSON.stringify({
      type: 'init',
      running: agentRunning,
      runId: currentRunId,
      steps: liveSteps,
      config: { model: config.model, contextWindow: config.contextWindow, maxSteps: originalMaxSteps || config.maxSteps },
    })}\n\n`);
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
    return;
  }

  // POST /api/run — start new agent run
  if (req.method === 'POST' && url.pathname === '/api/run') {
    const body = await readBody(req);
    try {
      const { task, workspace } = JSON.parse(body);
      if (!task) return jsonResponse(res, 400, { error: 'task is required' });
      if (agentRunning) return jsonResponse(res, 409, { error: 'Agent is already running. Stop it first.' });

      const ws = workspace || getWorkspace();
      startAgentRun(task, ws);
      jsonResponse(res, 200, { status: 'started', runId: currentRunId });
    } catch (e) {
      jsonResponse(res, 400, { error: e.message });
    }
    return;
  }

  // POST /api/stop — stop current run
  if (req.method === 'POST' && url.pathname === '/api/stop') {
    if (!agentRunning) return jsonResponse(res, 400, { error: 'No agent running' });
    config._stopRequested = true;
    broadcast('run_stopping', { runId: currentRunId });
    jsonResponse(res, 200, { status: 'stopping' });
    return;
  }

  // GET /api/status
  if (url.pathname === '/api/status') {
    let checkpoint = null;
    try { checkpoint = loadCheckpoint(); } catch {}
    jsonResponse(res, 200, {
      running: agentRunning,
      runId: currentRunId,
      steps: liveSteps.length,
      checkpoint,
      config: {
        model: config.model,
        contextWindow: config.contextWindow,
        maxSteps: originalMaxSteps || config.maxSteps,
        workspace: getWorkspace(),
      },
    });
    return;
  }

  // GET /api/history
  if (url.pathname === '/api/history') {
    jsonResponse(res, 200, { runs: runHistory.slice(-20) });
    return;
  }

  // GET /api/steps
  if (url.pathname === '/api/steps') {
    jsonResponse(res, 200, { steps: liveSteps });
    return;
  }

  // GET /api/screenshots
  if (url.pathname === '/api/screenshots') {
    const browserDir = path.join(getWorkspace(), '.agent', 'browser');
    let files = [];
    try {
      files = fs.readdirSync(browserDir)
        .filter(f => f.endsWith('.png'))
        .sort()
        .map(f => ({ name: f, path: `/api/screenshot/${f}` }));
    } catch {}
    jsonResponse(res, 200, { screenshots: files });
    return;
  }

  // GET /api/screenshot/:name
  if (url.pathname.startsWith('/api/screenshot/')) {
    const name = path.basename(url.pathname);
    const imgPath = path.join(getWorkspace(), '.agent', 'browser', name);
    if (fs.existsSync(imgPath) && name.endsWith('.png')) {
      serveStatic(res, imgPath);
    } else {
      res.writeHead(404); res.end('Not found');
    }
    return;
  }

  // GET /api/plan
  if (url.pathname === '/api/plan') {
    try {
      const plan = fs.readFileSync(path.join(getWorkspace(), '.agent', 'plan.md'), 'utf-8');
      jsonResponse(res, 200, { plan });
    } catch {
      jsonResponse(res, 200, { plan: '' });
    }
    return;
  }

  jsonResponse(res, 404, { error: 'Not found' });
}

// ── Agent Runner ───────────────────────────────────────────────

async function startAgentRun(task, workspace) {
  agentRunning = true;
  currentRunId = Date.now().toString(36);
  liveSteps = [];
  originalMaxSteps = config.maxSteps;

  // Save and restore config per-run — the loop mutates these for browser-heavy tasks
  const savedEnableStages = config.enableStages;
  const savedRequireSmokeTest = config.requireSmokeTest;
  const savedStopRequested = config._stopRequested;
  config._stopRequested = false;

  setWorkspace(workspace);

  const run = {
    id: currentRunId,
    task,
    status: 'running',
    steps: 0,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    result: null,
  };
  runHistory.push(run);

  broadcast('run_started', { runId: currentRunId, task, workspace });

  try {
    const result = await runLoop({
      task,
      workspace,
      onStep: (step, action, toolResult) => {
        try {
          const resultStr = String(toolResult || '');
          const stepData = {
            step,
            tool: action?.tool || 'unknown',
            thought: action?.thought || '',
            args: action?.args || {},
            result: resultStr.slice(0, 2000),
            timestamp: new Date().toISOString(),
            isError: resultStr.startsWith('Error') || resultStr.includes('failed') || resultStr.includes('error'),
            isBrowser: action?.tool === 'browser',
            browserAction: action?.tool === 'browser' ? action.args?.action : null,
          };
          liveSteps.push(stepData);
          run.steps = step;
          broadcast('step', stepData);
        } catch (cbErr) {
          console.error(`[onStep error] Step ${step}: ${cbErr.message}`);
        }
      },
    });

    run.status = result.exitReason === 'completed' ? 'completed' : result.exitReason;
    run.finishedAt = new Date().toISOString();
    run.result = result;
    broadcast('run_finished', { runId: currentRunId, result });
  } catch (err) {
    run.status = 'error';
    run.finishedAt = new Date().toISOString();
    run.result = { exitReason: 'error', summary: err.message };
    broadcast('run_error', { runId: currentRunId, error: err.message });
  } finally {
    agentRunning = false;
    // Restore config for next run
    config.enableStages = savedEnableStages;
    config.requireSmokeTest = savedRequireSmokeTest;
    config._stopRequested = false;
  }
}

// ── Start Server ───────────────────────────────────────────────

export function startServer(port = DEFAULT_PORT, workspace = process.cwd()) {
  setWorkspace(workspace);

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);

    // CORS preflight
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' });
      res.end();
      return;
    }

    // API routes
    if (url.pathname.startsWith('/api/')) {
      await handleAPI(req, res);
      return;
    }

    // Static files from public/
    let filePath = url.pathname === '/' ? '/index.html' : url.pathname;
    filePath = path.join(PUBLIC_DIR, filePath);

    // Security: prevent path traversal
    if (!path.resolve(filePath).startsWith(PUBLIC_DIR)) {
      res.writeHead(403); res.end('Forbidden'); return;
    }

    serveStatic(res, filePath);
  });

  server.listen(port, () => {
    console.log('');
    console.log('  ╔══════════════════════════════════════════════╗');
    console.log('  ║       Agent Loop Dashboard                   ║');
    console.log('  ╚══════════════════════════════════════════════╝');
    console.log(`  🚀 Dashboard:  http://localhost:${port}`);
    console.log(`  📁 Workspace:  ${workspace}`);
    console.log(`  🤖 Model:      ${config.model}`);
    console.log(`  🔌 SSE:        http://localhost:${port}/api/events`);
    console.log('');
  });

  return server;
}

// ── CLI Entry ──────────────────────────────────────────────────

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const args = process.argv.slice(2);
  let port = DEFAULT_PORT;
  let workspace = process.cwd();

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port' || args[i] === '-p') port = parseInt(args[++i], 10);
    else if (args[i] === '--workspace' || args[i] === '-w') workspace = path.resolve(args[++i]);
  }

  startServer(port, workspace);
}
