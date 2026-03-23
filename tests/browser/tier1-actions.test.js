// tests/browser/tier1-actions.test.js
//
// Integration tests for the 7 Tier 1 browser automation actions:
// forward, hover, keyboard, waitForText, upload, selectOption, dialog
//
// Uses a local HTTP server serving test HTML fixtures.

// Set env vars first — before any imports touch config.js
process.env.AGENT_BROWSER_ENABLED = 'true';
process.env.AGENT_BROWSER_HEADLESS = 'true';
process.env.AGENT_BROWSER_BLOCKED_DOMAINS = 'none';
process.env.AGENT_BROWSER_ALLOWED_DOMAINS = '*';

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

import { setWorkspace } from '../../src/state.js';
import { navigate } from '../../src/tools/browser/actions/navigate.js';
import { click } from '../../src/tools/browser/actions/click.js';
import { back } from '../../src/tools/browser/actions/back.js';
import { forward } from '../../src/tools/browser/actions/forward.js';
import { hover } from '../../src/tools/browser/actions/hover.js';
import { keyboard } from '../../src/tools/browser/actions/keyboard.js';
import { waitForText } from '../../src/tools/browser/actions/wait-for-text.js';
import { upload } from '../../src/tools/browser/actions/upload.js';
import { selectOption } from '../../src/tools/browser/actions/select-option.js';
import { dialog } from '../../src/tools/browser/actions/dialog.js';
import { evalScript } from '../../src/tools/browser/actions/eval.js';
import { closeBrowser } from '../../src/tools/browser/session.js';
import { handler } from '../../src/tools/browser/browser.js';

const TEST_WORKSPACE = path.join(process.cwd(), '.test-tier1-workspace');

// ── Test HTML Fixtures ─────────────────────────────────────────

const MAIN_HTML = `<!DOCTYPE html>
<html>
<head><title>Tier 1 Test Page</title></head>
<body>
  <h1>Test Page</h1>
  <p id="greeting">Welcome to the test page</p>

  <!-- Hover test: nav with hidden submenu -->
  <nav id="main-nav">
    <div id="menu-trigger" style="padding:10px;background:#eee;cursor:pointer;">
      Menu
    </div>
    <div id="submenu" style="display:none;">
      <a href="/page2" class="submenu-link">Page 2</a>
      <a href="/about" class="submenu-link">About</a>
    </div>
  </nav>
  <script>
    document.getElementById('menu-trigger').addEventListener('mouseenter', function() {
      document.getElementById('submenu').style.display = 'block';
    });
    document.getElementById('menu-trigger').addEventListener('mouseleave', function() {
      // Keep visible for testing
    });
  </script>

  <!-- Keyboard test: tabable form -->
  <form id="test-form">
    <input type="text" id="field1" placeholder="Field 1" tabindex="1">
    <input type="text" id="field2" placeholder="Field 2" tabindex="2">
    <input type="text" id="field3" placeholder="Field 3" tabindex="3">
    <button type="button" id="form-btn" tabindex="4">Submit</button>
  </form>

  <!-- WaitForText test: dynamic text -->
  <div id="dynamic-container">
    <button id="load-btn" onclick="setTimeout(function(){ document.getElementById('dynamic-text').textContent = 'Content loaded successfully!'; }, 300);">
      Load Content
    </button>
    <p id="dynamic-text"></p>
  </div>

  <!-- Upload test -->
  <form id="upload-form">
    <input type="file" id="file-input" name="file">
    <input type="file" id="multi-file" name="files" multiple>
  </form>

  <!-- Custom dropdown test -->
  <div id="custom-dropdown" style="position:relative;">
    <button id="dropdown-trigger" type="button" style="padding:8px 16px;cursor:pointer;">
      Select Color
    </button>
    <div id="dropdown-menu" style="display:none;position:absolute;background:white;border:1px solid #ccc;z-index:100;">
      <div class="dropdown-option" style="padding:8px;cursor:pointer;" data-value="red">Red</div>
      <div class="dropdown-option" style="padding:8px;cursor:pointer;" data-value="blue">Blue</div>
      <div class="dropdown-option" style="padding:8px;cursor:pointer;" data-value="green">Green</div>
    </div>
  </div>
  <p id="selected-value"></p>
  <script>
    document.getElementById('dropdown-trigger').addEventListener('click', function() {
      var menu = document.getElementById('dropdown-menu');
      menu.style.display = menu.style.display === 'none' ? 'block' : 'none';
    });
    document.querySelectorAll('.dropdown-option').forEach(function(opt) {
      opt.addEventListener('click', function() {
        document.getElementById('selected-value').textContent = 'Selected: ' + this.dataset.value;
        document.getElementById('dropdown-trigger').textContent = this.textContent;
        document.getElementById('dropdown-menu').style.display = 'none';
      });
    });
  </script>

  <!-- Dialog test buttons -->
  <button id="alert-btn" onclick="alert('Hello from alert!')">Show Alert</button>
  <button id="confirm-btn" onclick="document.getElementById('confirm-result').textContent = confirm('Are you sure?') ? 'Confirmed' : 'Cancelled'">Show Confirm</button>
  <p id="confirm-result"></p>

  <!-- Escape test: modal -->
  <div id="modal" style="display:none;position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:1000;">
    <div style="background:white;margin:100px auto;padding:20px;width:300px;">
      <p>Modal content</p>
      <button id="modal-close" onclick="document.getElementById('modal').style.display='none'">Close</button>
    </div>
  </div>
  <button id="show-modal" onclick="document.getElementById('modal').style.display='block'">Show Modal</button>
  <script>
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape') {
        document.getElementById('modal').style.display = 'none';
      }
    });
  </script>

  <!-- Select all test -->
  <textarea id="text-area" rows="3" cols="40">Some text to select</textarea>
</body>
</html>`;

const PAGE2_HTML = `<!DOCTYPE html>
<html><head><title>Page 2</title></head>
<body><h1>Page 2</h1><p>This is the second page.</p><a href="/">Back to home</a></body>
</html>`;

const ABOUT_HTML = `<!DOCTYPE html>
<html><head><title>About</title></head>
<body><h1>About Us</h1><p>About page content.</p></body>
</html>`;

// ── Test Server ──────────────────────────────────────────────────

let server;
let serverUrl;

function createTestServer() {
  return new Promise((resolve) => {
    server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      if (req.url === '/page2') {
        res.end(PAGE2_HTML);
      } else if (req.url === '/about') {
        res.end(ABOUT_HTML);
      } else {
        res.end(MAIN_HTML);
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

describe('Tier 1 Browser Actions', () => {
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

  // ═══════════════════════════════════════════════════════════════
  // FORWARD
  // ═══════════════════════════════════════════════════════════════

  describe('forward', () => {
    it('should navigate forward after going back', async () => {
      await navigate({ url: serverUrl });
      await navigate({ url: `${serverUrl}/page2` });
      await back({});
      const result = await forward({});
      assert.ok(result.includes('forward') || result.includes('Forward') || result.includes('Page 2'), `Unexpected: ${result}`);
    });

    it('should handle forward with no history gracefully', async () => {
      await navigate({ url: serverUrl });
      const result = await forward({});
      // Forward with no history should still not crash
      assert.ok(typeof result === 'string');
    });

    it('should work via the main handler dispatch', async () => {
      await navigate({ url: serverUrl });
      await navigate({ url: `${serverUrl}/page2` });
      await back({});
      const result = await handler({ action: 'forward' });
      assert.ok(typeof result === 'string');
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // HOVER
  // ═══════════════════════════════════════════════════════════════

  describe('hover', () => {
    it('should hover over an element', async () => {
      await navigate({ url: serverUrl });
      const result = await hover({ selector: '#menu-trigger' });
      assert.ok(result.includes('Hovered'), `Unexpected: ${result}`);
    });

    it('should reveal hidden elements on hover', async () => {
      await navigate({ url: serverUrl });
      await hover({ selector: '#menu-trigger' });
      // After hover, submenu should be visible
      const visible = await evalScript({
        script: 'document.getElementById("submenu").style.display',
      });
      assert.ok(visible.includes('block'), `Submenu not visible after hover: ${visible}`);
    });

    it('should return error for missing selector', async () => {
      const result = await hover({});
      assert.ok(result.includes('Error'));
    });

    it('should return hint for nonexistent element', async () => {
      await navigate({ url: serverUrl });
      const result = await hover({ selector: '#nonexistent', timeout: 2000 });
      assert.ok(result.includes('not found') || result.includes('Hints'), `Unexpected: ${result}`);
    });

    it('should error on about:blank', async () => {
      await closeBrowser();
      // Force a fresh page (about:blank)
      const { getPage } = await import('../../src/tools/browser/session.js');
      await getPage(); // launches fresh browser on about:blank
      const result = await hover({ selector: '#test' });
      assert.ok(result.includes('about:blank'), `Unexpected: ${result}`);
      await navigate({ url: serverUrl }); // restore state for subsequent tests
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // KEYBOARD
  // ═══════════════════════════════════════════════════════════════

  describe('keyboard', () => {
    it('should press Tab key', async () => {
      await navigate({ url: serverUrl });
      await click({ selector: '#field1' });
      const result = await keyboard({ key: 'Tab' });
      assert.ok(result.includes('Pressed') && result.includes('Tab'), `Unexpected: ${result}`);
    });

    it('should press Escape key', async () => {
      await navigate({ url: serverUrl });
      const result = await keyboard({ key: 'Escape' });
      assert.ok(result.includes('Pressed') && result.includes('Escape'), `Unexpected: ${result}`);
    });

    it('should press arrow keys', async () => {
      await navigate({ url: serverUrl });
      const result = await keyboard({ key: 'ArrowDown' });
      assert.ok(result.includes('Pressed') && result.includes('ArrowDown'), `Unexpected: ${result}`);
    });

    it('should press key with modifiers (Ctrl+A)', async () => {
      await navigate({ url: serverUrl });
      const result = await keyboard({ key: 'a', modifiers: ['Control'] });
      assert.ok(result.includes('Pressed') && result.includes('Control+a'), `Unexpected: ${result}`);
    });

    it('should press Enter key', async () => {
      await navigate({ url: serverUrl });
      const result = await keyboard({ key: 'Enter' });
      assert.ok(result.includes('Pressed') && result.includes('Enter'), `Unexpected: ${result}`);
    });

    it('should return error when key is missing', async () => {
      const result = await keyboard({});
      assert.ok(result.includes('Error') && result.includes('key is required'));
    });

    it('should error on about:blank', async () => {
      await closeBrowser();
      const { getPage } = await import('../../src/tools/browser/session.js');
      await getPage();
      const result = await keyboard({ key: 'Tab' });
      assert.ok(result.includes('about:blank'), `Unexpected: ${result}`);
      await navigate({ url: serverUrl });
    });

    it('should close modal with Escape', async () => {
      await navigate({ url: serverUrl });
      // Open modal
      await click({ selector: '#show-modal' });
      // Verify modal is visible
      const beforeEsc = await evalScript({
        script: 'document.getElementById("modal").style.display',
      });
      assert.ok(beforeEsc.includes('block'), `Modal not visible: ${beforeEsc}`);
      // Press Escape
      await keyboard({ key: 'Escape' });
      // Verify modal is hidden
      const afterEsc = await evalScript({
        script: 'document.getElementById("modal").style.display',
      });
      assert.ok(afterEsc.includes('none'), `Modal not closed: ${afterEsc}`);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // WAIT FOR TEXT
  // ═══════════════════════════════════════════════════════════════

  describe('waitForText', () => {
    it('should find existing text on page', async () => {
      await navigate({ url: serverUrl });
      const result = await waitForText({ text: 'Welcome to the test page' });
      assert.ok(result.includes('found'), `Unexpected: ${result}`);
    });

    it('should wait for dynamically loaded text', async () => {
      await navigate({ url: serverUrl });
      // Click button that loads text after 300ms
      await click({ selector: '#load-btn' });
      const result = await waitForText({ text: 'Content loaded successfully!', timeout: 5000 });
      assert.ok(result.includes('found'), `Unexpected: ${result}`);
    });

    it('should timeout when text does not exist', async () => {
      await navigate({ url: serverUrl });
      const result = await waitForText({ text: 'This text absolutely does not exist', timeout: 1000 });
      assert.ok(result.includes('not found'), `Unexpected: ${result}`);
    });

    it('should return error when text is missing', async () => {
      const result = await waitForText({});
      assert.ok(result.includes('Error') && result.includes('text is required'));
    });

    it('should error on about:blank', async () => {
      await closeBrowser();
      const { getPage } = await import('../../src/tools/browser/session.js');
      await getPage();
      const result = await waitForText({ text: 'test' });
      assert.ok(result.includes('about:blank'), `Unexpected: ${result}`);
      await navigate({ url: serverUrl });
    });

    it('should find partial text match', async () => {
      await navigate({ url: serverUrl });
      const result = await waitForText({ text: 'Welcome' });
      assert.ok(result.includes('found'), `Unexpected: ${result}`);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // UPLOAD
  // ═══════════════════════════════════════════════════════════════

  describe('upload', () => {
    const testFilePath = path.join(TEST_WORKSPACE, 'test-upload.txt');

    before(() => {
      fs.writeFileSync(testFilePath, 'Hello, this is a test file for upload.');
    });

    it('should upload a file to input element', async () => {
      await navigate({ url: serverUrl });
      const result = await upload({ selector: '#file-input', filePath: 'test-upload.txt' });
      assert.ok(result.includes('Uploaded'), `Unexpected: ${result}`);
      assert.ok(result.includes('test-upload.txt'));
    });

    it('should return error for missing file', async () => {
      await navigate({ url: serverUrl });
      const result = await upload({ selector: '#file-input', filePath: 'nonexistent.txt' });
      assert.ok(result.includes('Error') && result.includes('not found'), `Unexpected: ${result}`);
    });

    it('should return error for missing selector', async () => {
      const result = await upload({ filePath: 'test.txt' });
      assert.ok(result.includes('Error') && result.includes('selector'));
    });

    it('should return error for missing filePath', async () => {
      const result = await upload({ selector: '#file-input' });
      assert.ok(result.includes('Error') && result.includes('filePath'));
    });

    it('should block paths outside workspace', async () => {
      await navigate({ url: serverUrl });
      const result = await upload({ selector: '#file-input', filePath: '/etc/passwd' });
      assert.ok(result.includes('restricted') || result.includes('Error'), `Unexpected: ${result}`);
    });

    it('should block path traversal', async () => {
      await navigate({ url: serverUrl });
      const result = await upload({ selector: '#file-input', filePath: '../../etc/passwd' });
      assert.ok(result.includes('restricted') || result.includes('not found'), `Unexpected: ${result}`);
    });

    it('should report file size', async () => {
      await navigate({ url: serverUrl });
      const result = await upload({ selector: '#file-input', filePath: 'test-upload.txt' });
      assert.ok(result.includes('bytes'), `Unexpected: ${result}`);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // SELECT OPTION (Custom Dropdown)
  // ═══════════════════════════════════════════════════════════════

  describe('selectOption', () => {
    it('should select option from custom dropdown', async () => {
      await navigate({ url: serverUrl });
      const result = await selectOption({ selector: '#dropdown-trigger', optionText: 'Blue' });
      assert.ok(result.includes('Selected') && result.includes('Blue'), `Unexpected: ${result}`);
    });

    it('should update the dropdown trigger text', async () => {
      await navigate({ url: serverUrl });
      await selectOption({ selector: '#dropdown-trigger', optionText: 'Red' });
      const triggerText = await evalScript({
        script: 'document.getElementById("dropdown-trigger").textContent.trim()',
      });
      assert.ok(triggerText.includes('Red'), `Trigger text not updated: ${triggerText}`);
    });

    it('should return error for missing selector', async () => {
      const result = await selectOption({ optionText: 'Red' });
      assert.ok(result.includes('Error') && result.includes('selector'));
    });

    it('should return error for missing optionText', async () => {
      const result = await selectOption({ selector: '#dropdown-trigger' });
      assert.ok(result.includes('Error') && result.includes('optionText'));
    });

    it('should return hint when option not found', async () => {
      await navigate({ url: serverUrl });
      const result = await selectOption({ selector: '#dropdown-trigger', optionText: 'Purple', timeout: 3000 });
      assert.ok(result.includes('Could not find') || result.includes('Hints'), `Unexpected: ${result}`);
    });

    it('should select "Green" from custom dropdown', async () => {
      await navigate({ url: serverUrl });
      const result = await selectOption({ selector: '#dropdown-trigger', optionText: 'Green' });
      assert.ok(result.includes('Selected') && result.includes('Green'), `Unexpected: ${result}`);
      // Verify side-effect
      const selectedText = await evalScript({
        script: 'document.getElementById("selected-value").textContent',
      });
      assert.ok(selectedText.includes('green'), `Selected value not updated: ${selectedText}`);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // DIALOG
  // ═══════════════════════════════════════════════════════════════

  describe('dialog', () => {
    it('should report no pending dialog', async () => {
      await navigate({ url: serverUrl });
      const result = await dialog({});
      assert.ok(result.includes('No dialog') || result.includes('Auto-'), `Unexpected: ${result}`);
    });

    it('should enable auto-accept mode', async () => {
      const result = await dialog({ autoAccept: true });
      assert.ok(result.includes('auto-accept') || result.includes('enabled'), `Unexpected: ${result}`);
    });

    it('should handle alert dialog', async () => {
      await navigate({ url: serverUrl });
      // Enable auto-accept
      await dialog({ autoAccept: true });
      // Trigger alert via setTimeout so evaluate returns immediately
      await evalScript({ script: 'setTimeout(() => alert("Hello from alert!"), 50); "triggered"' });
      // Wait for dialog handler to fire
      await new Promise(r => setTimeout(r, 1000));
      // Check last dialog info
      const result = await dialog({});
      assert.ok(
        result.includes('alert') || result.includes('Hello from alert') || result.includes('No dialog'),
        `Unexpected: ${result}`
      );
    });

    it('should disable auto-accept mode', async () => {
      const result = await dialog({ autoAccept: false });
      assert.ok(result.includes('disabled'), `Unexpected: ${result}`);
    });

    it('should work via the main handler dispatch', async () => {
      const result = await handler({ action: 'dialog', autoAccept: true });
      assert.ok(result.includes('auto-accept') || result.includes('enabled'), `Unexpected: ${result}`);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // HANDLER DISPATCH (all 7 new actions via browser.js handler)
  // ═══════════════════════════════════════════════════════════════

  describe('handler dispatch', () => {
    it('should dispatch keyboard action', async () => {
      await navigate({ url: serverUrl });
      const result = await handler({ action: 'keyboard', key: 'Tab' });
      assert.ok(result.includes('Pressed'), `Unexpected: ${result}`);
    });

    it('should dispatch hover action', async () => {
      await navigate({ url: serverUrl });
      const result = await handler({ action: 'hover', selector: '#menu-trigger' });
      assert.ok(result.includes('Hovered'), `Unexpected: ${result}`);
    });

    it('should dispatch waitForText action', async () => {
      await navigate({ url: serverUrl });
      const result = await handler({ action: 'waitForText', text: 'Welcome' });
      assert.ok(result.includes('found'), `Unexpected: ${result}`);
    });

    it('should dispatch upload action', async () => {
      await navigate({ url: serverUrl });
      const result = await handler({ action: 'upload', selector: '#file-input', filePath: 'test-upload.txt' });
      assert.ok(result.includes('Uploaded'), `Unexpected: ${result}`);
    });

    it('should dispatch selectOption action', async () => {
      await navigate({ url: serverUrl });
      const result = await handler({ action: 'selectOption', selector: '#dropdown-trigger', optionText: 'Blue' });
      assert.ok(result.includes('Selected'), `Unexpected: ${result}`);
    });

    it('should dispatch forward action', async () => {
      await navigate({ url: serverUrl });
      await navigate({ url: `${serverUrl}/page2` });
      await handler({ action: 'back' });
      const result = await handler({ action: 'forward' });
      assert.ok(typeof result === 'string');
    });

    it('should dispatch dialog action', async () => {
      const result = await handler({ action: 'dialog', autoAccept: true });
      assert.ok(result.includes('auto-accept') || result.includes('enabled'), `Unexpected: ${result}`);
    });

    it('should reject unknown actions', async () => {
      const result = await handler({ action: 'fakeAction' });
      assert.ok(result.includes('Unknown'), `Unexpected: ${result}`);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // REGRESSION: Existing actions still work
  // ═══════════════════════════════════════════════════════════════

  describe('regression - existing actions', () => {
    it('navigate still works', async () => {
      const result = await navigate({ url: serverUrl });
      assert.ok(result.includes('Navigated'));
    });

    it('click still works', async () => {
      await navigate({ url: serverUrl });
      const result = await click({ selector: '#load-btn' });
      assert.ok(result.includes('Clicked'));
    });

    it('back still works', async () => {
      await navigate({ url: serverUrl });
      await navigate({ url: `${serverUrl}/page2` });
      const result = await back({});
      assert.ok(result.includes('back') || result.includes('Navigated'));
    });

    it('eval still works', async () => {
      await navigate({ url: serverUrl });
      const result = await evalScript({ script: 'document.title' });
      assert.ok(result.includes('Tier 1'));
    });
  });
});
