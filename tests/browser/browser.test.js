// tests/browser/browser.test.js
//
// Integration tests for the browser automation tool.
// Uses a local HTTP server serving test HTML fixtures.
//
// ENV VARS must be set BEFORE any module import to affect config.

// Set env vars first — before any imports touch config.js
process.env.AGENT_BROWSER_ENABLED = 'true';
process.env.AGENT_BROWSER_HEADLESS = 'true';
process.env.AGENT_BROWSER_BLOCKED_DOMAINS = 'none';  // disable blocking for tests
process.env.AGENT_BROWSER_ALLOWED_DOMAINS = '*';

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { setWorkspace } from '../../src/state.js';
import { navigate } from '../../src/tools/browser/actions/navigate.js';
import { click } from '../../src/tools/browser/actions/click.js';
import { type as typeAction } from '../../src/tools/browser/actions/type.js';
import { screenshot } from '../../src/tools/browser/actions/screenshot.js';
import { extract } from '../../src/tools/browser/actions/extract.js';
import { scroll } from '../../src/tools/browser/actions/scroll.js';
import { select } from '../../src/tools/browser/actions/select.js';
import { wait } from '../../src/tools/browser/actions/wait.js';
import { evalScript } from '../../src/tools/browser/actions/eval.js';
import { tabs } from '../../src/tools/browser/actions/tabs.js';
import { close } from '../../src/tools/browser/actions/close.js';
import { back } from '../../src/tools/browser/actions/back.js';
import { closeBrowser, isActive } from '../../src/tools/browser/session.js';

const TEST_WORKSPACE = path.join(process.cwd(), '.test-browser-workspace');

// ── Test HTML Fixtures ─────────────────────────────────────────

const TEST_HTML = `<!DOCTYPE html>
<html>
<head><title>Test Page</title>
<meta name="description" content="A test page for browser automation">
</head>
<body>
  <h1>Hello Agent</h1>
  <h2>Subtitle</h2>
  <p id="greeting">Welcome to the test page</p>

  <form id="login-form" action="/submit" method="POST">
    <input type="text" name="username" id="username" placeholder="Enter username">
    <input type="password" name="password" id="password" placeholder="Enter password">
    <select name="role" id="role">
      <option value="user">User</option>
      <option value="admin">Admin</option>
      <option value="editor">Editor</option>
    </select>
    <button type="submit" id="submit-btn">Login</button>
  </form>

  <div id="content">
    <a href="/page2">Go to page 2</a>
    <a href="/about">About us</a>
  </div>

  <div id="long-content" style="height: 3000px;">
    <p>This is long content for scrolling tests.</p>
  </div>

  <div id="dynamic" style="display:none;">Dynamic content loaded!</div>
  <button id="show-dynamic" onclick="document.getElementById('dynamic').style.display='block'">Show Dynamic</button>
</body>
</html>`;

const PAGE2_HTML = `<!DOCTYPE html>
<html><head><title>Page 2</title></head>
<body><h1>Page 2</h1><p>This is the second page.</p><a href="/">Back to home</a></body>
</html>`;

// ── Test Server ──────────────────────────────────────────────────

let server;
let serverUrl;

function createTestServer() {
  return new Promise((resolve) => {
    server = http.createServer((req, res) => {
      if (req.url === '/page2') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(PAGE2_HTML);
      } else {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(TEST_HTML);
      }
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      serverUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
}

// ── Tests ──────────────────────────────────────────────────────

describe('Browser Automation', () => {
  before(async () => {
    fs.mkdirSync(path.join(TEST_WORKSPACE, '.agent/browser'), { recursive: true });
    setWorkspace(TEST_WORKSPACE);
    await createTestServer();
  });

  after(async () => {
    await closeBrowser();
    server?.close();
    fs.rmSync(TEST_WORKSPACE, { recursive: true, force: true });
  });

  describe('navigate', () => {
    it('should navigate to a URL and return page info', async () => {
      const result = await navigate({ url: serverUrl });
      assert.ok(result.includes('Navigated to'), `Unexpected result: ${result}`);
      assert.ok(result.includes('Test Page'));
    });

    it('should reject invalid URLs', async () => {
      const result = await navigate({ url: 'not-a-url' });
      assert.ok(result.includes('Invalid URL'));
    });

    it('should require url parameter', async () => {
      const result = await navigate({});
      assert.ok(result.includes('Error') || result.includes('required'));
    });
  });

  describe('click', () => {
    it('should click an element by selector', async () => {
      await navigate({ url: serverUrl });
      const result = await click({ selector: '#show-dynamic' });
      assert.ok(result.includes('Clicked'), `Unexpected: ${result}`);
    });

    it('should report when element not found', async () => {
      const result = await click({ selector: '#nonexistent', timeout: 2000 });
      assert.ok(
        result.includes('not found') || result.includes('Timeout') || result.includes('Hints'),
        `Unexpected: ${result}`
      );
    });

    it('should require selector', async () => {
      const result = await click({});
      assert.ok(result.includes('Error'));
    });
  });

  describe('type', () => {
    it('should type text into an input', async () => {
      await navigate({ url: serverUrl });
      const result = await typeAction({ selector: '#username', text: 'testuser' });
      assert.ok(result.includes('Typed'), `Unexpected: ${result}`);
      assert.ok(result.includes('testuser'));
    });

    it('should clear field before typing by default', async () => {
      await navigate({ url: serverUrl });
      await typeAction({ selector: '#username', text: 'first' });
      await typeAction({ selector: '#username', text: 'second' });
      const value = await evalScript({ script: 'document.getElementById("username").value' });
      assert.ok(value.includes('second'), `Value should be 'second', got: ${value}`);
      assert.ok(!value.includes('first'));
    });
  });

  describe('screenshot', () => {
    it('should take a screenshot and save to file', async () => {
      await navigate({ url: serverUrl });
      const result = await screenshot({});
      assert.ok(result.includes('Screenshot saved'), `Unexpected: ${result}`);
      assert.ok(result.includes('.png'));
    });

    it('should support full page screenshots', async () => {
      const result = await screenshot({ fullPage: true });
      assert.ok(result.includes('Screenshot saved'));
    });
  });

  describe('extract', () => {
    it('should extract page summary without selector', async () => {
      await navigate({ url: serverUrl });
      const result = await extract({});
      assert.ok(result.includes('Test Page'), `Expected title, got: ${result}`);
      assert.ok(result.includes('Hello Agent'));
    });

    it('should extract elements with selector', async () => {
      const result = await extract({ selector: 'h1' });
      assert.ok(result.includes('Hello Agent'), `Unexpected: ${result}`);
    });

    it('should extract specific attributes', async () => {
      const result = await extract({ selector: 'a', attribute: 'href' });
      assert.ok(result.includes('/page2'), `Unexpected: ${result}`);
    });

    it('should handle no matching elements', async () => {
      const result = await extract({ selector: '.nonexistent' });
      assert.ok(result.includes('not found') || result.includes('Hints'));
    });
  });

  describe('scroll', () => {
    it('should scroll down', async () => {
      await navigate({ url: serverUrl });
      const result = await scroll({ direction: 'down', amount: 300 });
      assert.ok(result.includes('Scrolled down'), `Unexpected: ${result}`);
    });

    it('should scroll up', async () => {
      const result = await scroll({ direction: 'up', amount: 100 });
      assert.ok(result.includes('Scrolled up'));
    });
  });

  describe('select', () => {
    it('should select a dropdown option', async () => {
      await navigate({ url: serverUrl });
      const result = await select({ selector: '#role', value: 'admin' });
      assert.ok(result.includes('Selected'), `Unexpected: ${result}`);
    });
  });

  describe('wait', () => {
    it('should wait for an element to appear', async () => {
      await navigate({ url: serverUrl });
      const result = await wait({ selector: '#greeting' });
      assert.ok(result.includes('visible'), `Unexpected: ${result}`);
    });

    it('should wait for page load without selector', async () => {
      await navigate({ url: serverUrl });
      const result = await wait({});
      assert.ok(result.includes('load') || result.includes('Page'), `Unexpected: ${result}`);
    });
  });

  describe('eval', () => {
    it('should execute JavaScript in page context', async () => {
      await navigate({ url: serverUrl });
      const result = await evalScript({ script: 'document.title' });
      assert.ok(result.includes('Test Page'), `Unexpected: ${result}`);
    });

    it('should return structured data', async () => {
      const result = await evalScript({
        script: 'JSON.stringify({ links: document.querySelectorAll("a").length, title: document.title })',
      });
      assert.ok(result.includes('links'), `Unexpected: ${result}`);
    });

    it('should handle eval errors', async () => {
      const result = await evalScript({ script: 'undefinedVariable.property' });
      assert.ok(result.toLowerCase().includes('error'), `Unexpected: ${result}`);
    });
  });

  describe('back', () => {
    it('should navigate back', async () => {
      await navigate({ url: serverUrl });
      await navigate({ url: `${serverUrl}/page2` });
      const result = await back({});
      assert.ok(result.includes('back') || result.includes('Navigated'), `Unexpected: ${result}`);
    });
  });

  describe('tabs', () => {
    it('should list open tabs', async () => {
      await navigate({ url: serverUrl });
      const result = await tabs({ action: 'list' });
      assert.ok(result.includes('tab'), `Unexpected: ${result}`);
    });
  });

  describe('close', () => {
    it('should close the browser session', async () => {
      await navigate({ url: serverUrl });
      assert.ok(isActive());
      const result = await close();
      assert.ok(result.includes('closed') || result.includes('Closed'), `Unexpected: ${result}`);
      assert.ok(!isActive());
    });

    it('should handle closing when no session is active', async () => {
      const result = await close();
      assert.ok(result.includes('No browser'));
    });
  });
});
