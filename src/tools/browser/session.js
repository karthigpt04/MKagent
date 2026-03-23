// src/tools/browser/session.js
//
// Browser session singleton — manages a persistent Playwright browser
// that survives across agent steps. Lazy-launched on first use,
// auto-cleaned on process exit.

import fs from 'node:fs';
import path from 'node:path';
import { getWorkspace } from '../../state.js';
import config from '../../config.js';

let _browser = null;
let _context = null;
let _page = null;
let _launched = false;
let _lastUsedStep = 0;
let _dialogCallback = null;

/**
 * Set a callback for dialog events. Called by dialog.js action.
 * Avoids circular imports (dialog.js imports session.js, not vice versa).
 */
export function setDialogCallback(fn) { _dialogCallback = fn; }

const SESSION_FILE = '.agent/browser/session.json';
const SCREENSHOT_DIR = '.agent/browser';

function resolve(relPath) {
  return path.join(getWorkspace(), relPath);
}

function ensureBrowserDir() {
  const dir = resolve(SCREENSHOT_DIR);
  fs.mkdirSync(dir, { recursive: true });
}

function writeSessionFile(data) {
  ensureBrowserDir();
  fs.writeFileSync(resolve(SESSION_FILE), JSON.stringify(data, null, 2), 'utf-8');
}

function readSessionFile() {
  const abs = resolve(SESSION_FILE);
  if (!fs.existsSync(abs)) return null;
  try {
    return JSON.parse(fs.readFileSync(abs, 'utf-8'));
  } catch {
    return null;
  }
}

function clearSessionFile() {
  const abs = resolve(SESSION_FILE);
  if (fs.existsSync(abs)) {
    try { fs.unlinkSync(abs); } catch {}
  }
}

/**
 * Launch or return existing browser + page.
 * Lazy: only launches on first call.
 */
export async function getPage() {
  if (_page && !_page.isClosed()) {
    return _page;
  }

  if (!config.browserEnabled) {
    throw new Error('Browser automation is disabled. Set AGENT_BROWSER_ENABLED=true to enable.');
  }

  const { chromium } = await import('playwright-core');

  // Try to find an installed browser
  let executablePath;
  try {
    // playwright-core doesn't bundle browsers — find system chromium
    const possiblePaths = [
      // Playwright managed browsers
      ...(process.env.PLAYWRIGHT_BROWSERS_PATH
        ? [path.join(process.env.PLAYWRIGHT_BROWSERS_PATH, 'chromium-*/chrome-linux/chrome')]
        : []),
      // Common Linux paths
      '/usr/bin/chromium-browser',
      '/usr/bin/chromium',
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      // Snap
      '/snap/bin/chromium',
    ];

    for (const p of possiblePaths) {
      if (p.includes('*')) {
        // Glob pattern — find first match
        const { execSync } = await import('node:child_process');
        try {
          const found = execSync(`ls ${p} 2>/dev/null`, { encoding: 'utf-8' }).trim().split('\n')[0];
          if (found && fs.existsSync(found)) {
            executablePath = found;
            break;
          }
        } catch {}
      } else if (fs.existsSync(p)) {
        executablePath = p;
        break;
      }
    }
  } catch {}

  const launchOpts = {
    headless: config.browserHeadless !== false,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      `--window-size=${config.browserViewportWidth || 1280},${config.browserViewportHeight || 720}`,
    ],
  };

  if (executablePath) {
    launchOpts.executablePath = executablePath;
  }

  try {
    _browser = await chromium.launch(launchOpts);
  } catch (err) {
    // If no browser found, give helpful error
    if (err.message.includes('Executable doesn\'t exist') || err.message.includes('browserType.launch')) {
      throw new Error(
        'No browser found. Install one with:\n' +
        '  npx playwright install chromium\n' +
        'Or install system chromium:\n' +
        '  sudo apt install chromium-browser'
      );
    }
    throw err;
  }

  _context = await _browser.newContext({
    viewport: {
      width: config.browserViewportWidth || 1280,
      height: config.browserViewportHeight || 720,
    },
    userAgent: 'AgentLoop/1.0 (Autonomous Browser)',
    acceptDownloads: false,
  });

  _page = await _context.newPage();
  _launched = true;

  // Default dialog handler — auto-accept to prevent page freezing
  _page.on('dialog', async (dlg) => {
    if (_dialogCallback) {
      await _dialogCallback(dlg);
    } else {
      await dlg.accept().catch(() => {});
    }
  });

  // Track session
  let pid = null;
  try { pid = _browser.process()?.pid || null; } catch {}
  writeSessionFile({
    pid,
    startedAt: new Date().toISOString(),
    lastUsedStep: _lastUsedStep,
    currentUrl: 'about:blank',
  });

  return _page;
}

/**
 * Get all pages (tabs) in the current context.
 */
export async function getPages() {
  if (!_context) return [];
  return _context.pages();
}

/**
 * Create a new page (tab).
 */
export async function newPage() {
  if (!_context) {
    await getPage(); // launch if needed
  }
  const maxPages = config.browserMaxPages || 5;
  const pages = _context.pages();
  if (pages.length >= maxPages) {
    throw new Error(`Max tabs (${maxPages}) reached. Close a tab first.`);
  }
  _page = await _context.newPage();
  return _page;
}

/**
 * Switch to an existing tab by index.
 */
export async function switchToPage(index) {
  if (!_context) throw new Error('No browser session active.');
  const pages = _context.pages();
  if (index < 0 || index >= pages.length) {
    throw new Error(`Tab index ${index} out of range (0-${pages.length - 1}).`);
  }
  _page = pages[index];
  return _page;
}

/**
 * Get the currently active page.
 */
export function getCurrentPage() {
  return _page;
}

/**
 * Update the last used step counter.
 */
export function touchSession(step) {
  _lastUsedStep = step;
  const session = readSessionFile();
  if (session) {
    session.lastUsedStep = step;
    session.currentUrl = _page?.url() || session.currentUrl;
    writeSessionFile(session);
  }
}

/**
 * Check if browser is currently active.
 */
export function isActive() {
  return _launched && _browser !== null && _browser.isConnected();
}

/**
 * Get screenshot directory path.
 */
export function getScreenshotDir() {
  ensureBrowserDir();
  return resolve(SCREENSHOT_DIR);
}

/**
 * Close everything cleanly.
 */
export async function closeBrowser() {
  const errors = [];

  try {
    if (_page && !_page.isClosed()) await _page.close().catch(() => {});
  } catch (e) { errors.push(e.message); }

  try {
    if (_context) await _context.close().catch(() => {});
  } catch (e) { errors.push(e.message); }

  try {
    if (_browser) await _browser.close().catch(() => {});
  } catch (e) { errors.push(e.message); }

  _page = null;
  _context = null;
  _browser = null;
  _launched = false;

  clearSessionFile();

  return errors.length ? `Closed with warnings: ${errors.join('; ')}` : 'Browser session closed.';
}

// ── Process cleanup ──────────────────────────────────────────────
// Ensure browser is killed even on crash/SIGTERM

function cleanup() {
  if (_browser) {
    try { _browser.close(); } catch {}
  }
  clearSessionFile();
}

process.on('exit', cleanup);
process.on('SIGTERM', () => { cleanup(); process.exit(0); });
process.on('SIGINT', () => { cleanup(); process.exit(0); });
