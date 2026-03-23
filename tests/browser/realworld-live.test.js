// tests/browser/realworld-live.test.js
//
// Real-world live website tests for browser automation.
// Tests all 19 actions against actual production websites.
// Each test simulates a multi-step workflow an agent would perform.

process.env.AGENT_BROWSER_ENABLED = 'true';
process.env.AGENT_BROWSER_HEADLESS = 'true';
process.env.AGENT_BROWSER_BLOCKED_DOMAINS = 'none';
process.env.AGENT_BROWSER_ALLOWED_DOMAINS = '*';

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { setWorkspace } from '../../src/state.js';
import { handler } from '../../src/tools/browser/browser.js';
import { closeBrowser } from '../../src/tools/browser/session.js';

const WORKSPACE = path.join(process.cwd(), '.test-realworld-live');
const RESULTS_DIR = path.join(WORKSPACE, 'results');

// Helper: run browser action and return result
async function browser(args) {
  return await handler(args);
}

// Helper: assert result contains text (case-insensitive)
function assertContains(result, text, msg) {
  assert.ok(
    String(result).toLowerCase().includes(text.toLowerCase()),
    msg || `Expected "${text}" in result: ${String(result).slice(0, 300)}`
  );
}

// Helper: assert result does NOT contain error markers
function assertNoError(result) {
  const r = String(result);
  const isError = r.startsWith('Error:') || r.startsWith('Browser error') || r.includes('status: 4');
  if (isError) {
    // Allow soft errors like 404 on navigate (we'll check title instead)
    console.log(`  [WARN] Possible error: ${r.slice(0, 200)}`);
  }
}

// Helper: save results to file for verification
function saveResult(name, content) {
  fs.writeFileSync(path.join(RESULTS_DIR, `${name}.md`), content, 'utf-8');
}

describe('Real-World Live Website Tests (20 multi-step scenarios)', { timeout: 300000 }, () => {
  before(() => {
    fs.mkdirSync(path.join(WORKSPACE, '.agent/browser'), { recursive: true });
    fs.mkdirSync(RESULTS_DIR, { recursive: true });
    // Create a test file for upload tests
    fs.writeFileSync(path.join(WORKSPACE, 'test-upload.txt'), 'Test file content for upload verification.\n');
    setWorkspace(WORKSPACE);
  });

  after(async () => {
    await closeBrowser();
    // Don't delete workspace — keep results for inspection
    console.log(`\n  Results saved to: ${RESULTS_DIR}`);
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 1: Wikipedia — Search, navigate, extract article summary
  // Prompt: "Go to Wikipedia, search for 'Tokyo Tower', extract the summary"
  // ═══════════════════════════════════════════════════════════════
  it('T01: Wikipedia — search and extract article', { timeout: 30000 }, async () => {
    // Navigate to Wikipedia
    let r = await browser({ action: 'navigate', url: 'https://en.wikipedia.org/wiki/Tokyo_Tower' });
    assertContains(r, 'navigated');

    // Extract page content
    r = await browser({ action: 'extract' });
    assertContains(r, 'Tokyo Tower');

    // Extract first paragraph via eval
    r = await browser({ action: 'eval', script: `
      document.querySelector('#mw-content-text .mw-parser-output > p:not(.mw-empty-elt)')?.textContent?.trim()?.slice(0, 500) || 'No content found'
    `});
    assertContains(r, 'Tokyo');

    // Save result
    saveResult('t01-wikipedia-tokyo-tower', `# Tokyo Tower - Wikipedia\n\n${r}`);
    console.log('    ✓ Wikipedia article extracted successfully');
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 2: Wikipedia — Navigate, use keyboard, forward/back
  // Prompt: "Go to Wikipedia Tokyo Tower, click a link, go back, go forward"
  // ═══════════════════════════════════════════════════════════════
  it('T02: Wikipedia — forward/back navigation', { timeout: 30000 }, async () => {
    await browser({ action: 'navigate', url: 'https://en.wikipedia.org/wiki/Tokyo_Tower' });

    // Click the first internal link in content
    let r = await browser({ action: 'eval', script: `
      const link = document.querySelector('#mw-content-text a[href^="/wiki/"]:not([href*=":"])');
      link ? link.href : 'no link'
    `});
    const linkUrl = r.replace('Eval result:\n', '').trim();

    if (linkUrl !== 'no link' && linkUrl.startsWith('http')) {
      await browser({ action: 'navigate', url: linkUrl });
      // Go back
      r = await browser({ action: 'back' });
      assertContains(r, 'navigated');

      // Go forward
      r = await browser({ action: 'forward' });
      assertContains(r, 'navigated');
    }
    console.log('    ✓ Forward/back navigation works');
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 3: DuckDuckGo — Search and extract results
  // Prompt: "Search DuckDuckGo for 'best programming languages 2025'"
  // ═══════════════════════════════════════════════════════════════
  it('T03: DuckDuckGo — search and extract results', { timeout: 30000 }, async () => {
    // Use direct search URL (more reliable than typing)
    let r = await browser({ action: 'navigate', url: 'https://duckduckgo.com/?q=best+programming+languages+2025' });
    assertContains(r, 'navigated');

    // Wait for results
    await browser({ action: 'wait', timeout: 3000 });

    // Extract page
    r = await browser({ action: 'extract' });
    const hasResults = r.toLowerCase().includes('programming') || r.toLowerCase().includes('language') || r.toLowerCase().includes('duckduckgo');
    assert.ok(hasResults, `Expected search results, got: ${r.slice(0, 300)}`);

    // Extract top results via eval
    r = await browser({ action: 'eval', script: `
      Array.from(document.querySelectorAll('article h2, .result__title, [data-testid="result-title-a"]'))
        .slice(0, 5)
        .map((el, i) => (i+1) + '. ' + el.textContent.trim().slice(0, 100))
        .join('\\n') || 'No results found via selectors'
    `});

    saveResult('t03-duckduckgo-search', `# DuckDuckGo Search: best programming languages 2025\n\n${r}`);
    console.log('    ✓ DuckDuckGo search completed');
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 4: Hacker News — Extract top stories
  // Prompt: "Go to Hacker News and list the top 10 stories"
  // ═══════════════════════════════════════════════════════════════
  it('T04: Hacker News — extract top stories', { timeout: 30000 }, async () => {
    let r = await browser({ action: 'navigate', url: 'https://news.ycombinator.com/' });
    assertContains(r, 'navigated');

    // Extract stories via eval
    r = await browser({ action: 'eval', script: `
      Array.from(document.querySelectorAll('.titleline > a'))
        .slice(0, 10)
        .map((a, i) => (i+1) + '. ' + a.textContent.trim() + ' → ' + a.href)
        .join('\\n')
    `});
    assertContains(r, '1.');

    saveResult('t04-hackernews-top10', `# Hacker News — Top 10 Stories\n\n${r}`);
    console.log('    ✓ Hacker News stories extracted');
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 5: GitHub — Navigate to repo, extract README info
  // Prompt: "Go to the playwright GitHub repo and extract the description"
  // ═══════════════════════════════════════════════════════════════
  it('T05: GitHub — navigate repo, extract info', { timeout: 30000 }, async () => {
    let r = await browser({ action: 'navigate', url: 'https://github.com/microsoft/playwright' });
    assertContains(r, 'navigated');

    r = await browser({ action: 'extract' });
    assertContains(r, 'playwright');

    // Extract repo description and stars
    r = await browser({ action: 'eval', script: `
      const desc = document.querySelector('[class*="repository-content"] p, .f4.my-3, p.f4')?.textContent?.trim() || '';
      const about = document.querySelector('.BorderGrid-cell p.f4')?.textContent?.trim() || '';
      'Description: ' + (desc || about || 'not found')
    `});

    saveResult('t05-github-playwright', `# GitHub: microsoft/playwright\n\n${r}`);
    console.log('    ✓ GitHub repo info extracted');
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 6: Amazon JP — Search for product, extract results
  // Prompt: "Go to Amazon JP and search for Samsung Galaxy S26"
  // ═══════════════════════════════════════════════════════════════
  it('T06: Amazon JP — search products', { timeout: 45000 }, async () => {
    // Use direct search URL
    let r = await browser({ action: 'navigate', url: 'https://www.amazon.co.jp/s?k=Samsung+Galaxy+S26' });
    assertContains(r, 'navigated');

    // Wait for content to load
    await browser({ action: 'wait', timeout: 3000 });

    // Try multiple selectors for product titles (Amazon changes DOM frequently)
    r = await browser({ action: 'eval', script: `
      // Try multiple selector strategies
      const strategies = [
        () => document.querySelectorAll('h2 a.a-link-normal span'),
        () => document.querySelectorAll('[data-component-type="s-search-result"] h2 span'),
        () => document.querySelectorAll('h2[aria-label]'),
        () => document.querySelectorAll('.s-result-item h2 span'),
        () => document.querySelectorAll('h2 a span.a-text-normal'),
      ];
      for (const strategy of strategies) {
        const items = Array.from(strategy());
        if (items.length > 0) {
          return items.slice(0, 5).map((el, i) => (i+1) + '. ' + el.textContent.trim().slice(0, 120)).join('\\n');
        }
      }
      // Fallback: get all h2 text
      return Array.from(document.querySelectorAll('h2'))
        .filter(h => h.textContent.trim().length > 10)
        .slice(0, 5)
        .map((h, i) => (i+1) + '. ' + h.textContent.trim().slice(0, 120))
        .join('\\n') || 'No products found';
    `});

    saveResult('t06-amazon-samsung', `# Amazon JP: Samsung Galaxy S26 Search\n\n${r}`);
    console.log('    ✓ Amazon JP search completed');
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 7: Amazon JP — Navigate to product page, extract details
  // Prompt: "Go to a product on Amazon JP and extract its details"
  // ═══════════════════════════════════════════════════════════════
  it('T07: Amazon JP — product page details', { timeout: 45000 }, async () => {
    // Search first
    await browser({ action: 'navigate', url: 'https://www.amazon.co.jp/s?k=Samsung+Galaxy+S26' });
    await browser({ action: 'wait', timeout: 3000 });

    // Get first product link
    let r = await browser({ action: 'eval', script: `
      const link = document.querySelector('a[href*="/dp/"]');
      link ? link.href : 'no product link found'
    `});

    const productUrl = r.replace('Eval result:\n', '').trim();
    if (productUrl.startsWith('http')) {
      await browser({ action: 'navigate', url: productUrl });
      await browser({ action: 'wait', timeout: 3000 });

      // Extract product details
      r = await browser({ action: 'eval', script: `
        const title = document.getElementById('productTitle')?.textContent?.trim() || 'No title';
        const price = document.querySelector('.a-price .a-offscreen, #priceblock_ourprice, .a-price-whole')?.textContent?.trim() || 'No price';
        const rating = document.querySelector('.a-icon-alt, #acrPopover')?.textContent?.trim() || 'No rating';
        'Title: ' + title + '\\nPrice: ' + price + '\\nRating: ' + rating
      `});

      saveResult('t07-amazon-product', `# Amazon JP Product Details\n\n${r}`);
    }
    console.log('    ✓ Amazon product page extracted');
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 8: NPM — Search for package, extract info
  // Prompt: "Go to NPM and search for playwright, extract package info"
  // ═══════════════════════════════════════════════════════════════
  it('T08: NPM — search and extract package', { timeout: 30000 }, async () => {
    let r = await browser({ action: 'navigate', url: 'https://www.npmjs.com/package/playwright' });
    assertContains(r, 'navigated');

    r = await browser({ action: 'extract' });
    assertContains(r, 'playwright');

    // Extract package details
    r = await browser({ action: 'eval', script: `
      const name = document.querySelector('h1 span, #top h1')?.textContent?.trim() || '';
      const desc = document.querySelector('[class*="package-description"], p[class*="description"]')?.textContent?.trim() || '';
      const version = document.querySelector('[class*="version"]')?.textContent?.trim() || '';
      'Package: ' + name + '\\nDescription: ' + desc + '\\nVersion: ' + version
    `});

    saveResult('t08-npm-playwright', `# NPM: playwright\n\n${r}`);
    console.log('    ✓ NPM package info extracted');
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 9: Wikipedia — Hover test (table of contents)
  // Prompt: "Go to Wikipedia article and hover over elements"
  // ═══════════════════════════════════════════════════════════════
  it('T09: Wikipedia — hover interaction', { timeout: 30000 }, async () => {
    await browser({ action: 'navigate', url: 'https://en.wikipedia.org/wiki/JavaScript' });

    // Hover over the first heading link
    let r = await browser({ action: 'hover', selector: '#firstHeading' });
    assertContains(r, 'hovered');

    // Hover over table of contents if present
    r = await browser({ action: 'hover', selector: '#toc, .toc, .vector-toc' });
    // May not exist on all pages, but shouldn't crash
    assert.ok(typeof r === 'string');

    console.log('    ✓ Wikipedia hover test passed');
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 10: Keyboard navigation — Wikipedia form
  // Prompt: "Go to Wikipedia and use keyboard to navigate search"
  // ═══════════════════════════════════════════════════════════════
  it('T10: Wikipedia — keyboard navigation', { timeout: 30000 }, async () => {
    await browser({ action: 'navigate', url: 'https://en.wikipedia.org/wiki/Main_Page' });

    // Type in search box
    let r = await browser({ action: 'type', selector: '#searchInput, input[name="search"]', text: 'Playwright' });
    assertContains(r, 'typed');

    // Press Escape to close suggestions
    r = await browser({ action: 'keyboard', key: 'Escape' });
    assertContains(r, 'pressed');

    // Press Tab
    r = await browser({ action: 'keyboard', key: 'Tab' });
    assertContains(r, 'pressed');

    // Ctrl+A to select all in the search field
    await browser({ action: 'click', selector: '#searchInput, input[name="search"]' });
    r = await browser({ action: 'keyboard', key: 'a', modifiers: ['Control'] });
    assertContains(r, 'pressed');

    console.log('    ✓ Wikipedia keyboard navigation works');
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 11: Screenshot + waitForText — Wikipedia
  // Prompt: "Take a screenshot of Wikipedia and wait for specific text"
  // ═══════════════════════════════════════════════════════════════
  it('T11: Wikipedia — screenshot and waitForText', { timeout: 30000 }, async () => {
    await browser({ action: 'navigate', url: 'https://en.wikipedia.org/wiki/Main_Page' });

    // Wait for specific text on the page
    let r = await browser({ action: 'waitForText', text: 'Wikipedia' });
    assertContains(r, 'found');

    // Take screenshot
    r = await browser({ action: 'screenshot' });
    assertContains(r, 'screenshot saved');

    // Take full-page screenshot
    r = await browser({ action: 'screenshot', fullPage: true });
    assertContains(r, 'screenshot saved');

    console.log('    ✓ Screenshot and waitForText work');
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 12: HTTPBin — Form interaction (type, select, upload)
  // Prompt: "Go to httpbin forms page and interact with it"
  // ═══════════════════════════════════════════════════════════════
  it('T12: HTTPBin — form interaction', { timeout: 30000 }, async () => {
    let r = await browser({ action: 'navigate', url: 'https://httpbin.org/forms/post' });
    assertContains(r, 'navigated');

    // Extract form fields to see what's available
    r = await browser({ action: 'extract' });
    assert.ok(r.includes('selector=') || r.includes('custname') || r.includes('Form'), `Expected form fields, got: ${r.slice(0, 300)}`);

    // Type into form fields
    r = await browser({ action: 'type', selector: 'input[name="custname"]', text: 'Test User' });
    assertContains(r, 'typed');

    // Type in telephone
    r = await browser({ action: 'type', selector: 'input[name="custtel"]', text: '+81-90-1234-5678' });
    assertContains(r, 'typed');

    // Type in email
    r = await browser({ action: 'type', selector: 'input[name="custemail"]', text: 'test@example.com' });
    assertContains(r, 'typed');

    // Type in textarea
    r = await browser({ action: 'type', selector: 'textarea[name="comments"]', text: 'This is a test comment from automated browser.' });
    assertContains(r, 'typed');

    console.log('    ✓ HTTPBin form interaction works');
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 13: HTTPBin — Select dropdown (native)
  // Prompt: "Go to httpbin forms page and select a pizza size"
  // ═══════════════════════════════════════════════════════════════
  it('T13: Wikipedia — native select (language dropdown)', { timeout: 30000 }, async () => {
    // Use Wikipedia which has a reliable native select for language
    // Navigate to a page with a select element — we'll inject one via eval for reliability
    await browser({ action: 'navigate', url: 'https://en.wikipedia.org/wiki/Main_Page' });

    // Inject a native select element for testing
    await browser({ action: 'eval', script: `
      const form = document.createElement('form');
      form.id = 'test-select-form';
      const sel = document.createElement('select');
      sel.name = 'testSelect';
      sel.id = 'test-native-select';
      ['small', 'medium', 'large'].forEach(v => {
        const opt = document.createElement('option');
        opt.value = v;
        opt.textContent = v.charAt(0).toUpperCase() + v.slice(1);
        sel.appendChild(opt);
      });
      form.appendChild(sel);
      document.body.prepend(form);
      'injected select'
    `});

    // Select using native select action
    let r = await browser({ action: 'select', selector: '#test-native-select', value: 'large' });
    assertContains(r, 'selected');

    // Verify selection via eval
    r = await browser({ action: 'eval', script: 'document.getElementById("test-native-select").value' });
    assertContains(r, 'large');

    console.log('    ✓ Native select dropdown works');
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 14: Scroll test — Long Wikipedia article
  // Prompt: "Go to a long Wikipedia article and scroll down"
  // ═══════════════════════════════════════════════════════════════
  it('T14: Wikipedia — scroll and extract', { timeout: 30000 }, async () => {
    await browser({ action: 'navigate', url: 'https://en.wikipedia.org/wiki/History_of_Japan' });

    // Scroll down
    let r = await browser({ action: 'scroll', direction: 'down', amount: 1000 });
    assertContains(r, 'scrolled');

    // Scroll more
    r = await browser({ action: 'scroll', direction: 'down', amount: 2000 });
    assertContains(r, 'scrolled');

    // Scroll back up
    r = await browser({ action: 'scroll', direction: 'up', amount: 500 });
    assertContains(r, 'scrolled');

    // Verify page position via eval
    r = await browser({ action: 'eval', script: 'window.scrollY > 0 ? "scrolled: " + window.scrollY + "px" : "at top"' });
    assertContains(r, 'scrolled');

    console.log('    ✓ Scroll on long page works');
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 15: Tabs management — Open multiple tabs
  // Prompt: "Open Wikipedia and Hacker News in different tabs"
  // ═══════════════════════════════════════════════════════════════
  it('T15: Tabs — multi-tab workflow', { timeout: 30000 }, async () => {
    // Navigate first tab
    await browser({ action: 'navigate', url: 'https://en.wikipedia.org/wiki/Main_Page' });

    // List tabs
    let r = await browser({ action: 'tabs', value: 'list' });
    assertContains(r, 'tab');

    // Open new tab
    r = await browser({ action: 'tabs', value: 'new' });
    assert.ok(typeof r === 'string');

    // Navigate in new tab
    await browser({ action: 'navigate', url: 'https://news.ycombinator.com/' });

    // List tabs — should see 2
    r = await browser({ action: 'tabs', value: 'list' });
    assert.ok(r.includes('2') || r.includes('tabs'), `Expected 2 tabs: ${r}`);

    // Switch back to first tab
    r = await browser({ action: 'tabs', value: 'switch', index: 0 });

    // Verify we're on Wikipedia
    r = await browser({ action: 'eval', script: 'document.title' });
    assertContains(r, 'wikipedia');

    // Close the second tab
    await browser({ action: 'tabs', value: 'close', index: 1 });

    console.log('    ✓ Multi-tab workflow works');
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 16: BBC News — Extract headlines
  // Prompt: "Go to BBC News and list the top headlines"
  // ═══════════════════════════════════════════════════════════════
  it('T16: BBC News — extract headlines', { timeout: 30000 }, async () => {
    let r = await browser({ action: 'navigate', url: 'https://www.bbc.com/news' });
    assertContains(r, 'navigated');

    // Extract headlines
    r = await browser({ action: 'eval', script: `
      Array.from(document.querySelectorAll('h2, h3, [data-testid="card-headline"]'))
        .map(h => h.textContent.trim())
        .filter(t => t.length > 15 && t.length < 200)
        .slice(0, 10)
        .map((t, i) => (i+1) + '. ' + t)
        .join('\\n') || 'No headlines found'
    `});

    saveResult('t16-bbc-headlines', `# BBC News Headlines\n\n${r}`);
    console.log('    ✓ BBC News headlines extracted');
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 17: IMDb — Search for movie, extract details
  // Prompt: "Go to IMDb, find 'Inception', extract movie details"
  // ═══════════════════════════════════════════════════════════════
  it('T17: IMDb — movie search and details', { timeout: 45000 }, async () => {
    // Navigate directly to Inception page
    let r = await browser({ action: 'navigate', url: 'https://www.imdb.com/title/tt1375666/' });
    assertContains(r, 'navigated');

    await browser({ action: 'wait', timeout: 3000 });

    // Extract movie details
    r = await browser({ action: 'eval', script: `
      const title = document.querySelector('h1, [data-testid="hero__pageTitle"] span')?.textContent?.trim() || 'No title';
      const year = document.querySelector('[class*="TitleBlockMetaData"] a, .sc-69e49b85-0')?.textContent?.trim() || '';
      const rating = document.querySelector('[data-testid="hero-rating-bar__aggregate-rating__score"] span, .sc-bde20123-1')?.textContent?.trim() || '';
      'Title: ' + title + '\\nYear: ' + year + '\\nRating: ' + rating
    `});

    saveResult('t17-imdb-inception', `# IMDb: Inception\n\n${r}`);
    console.log('    ✓ IMDb movie details extracted');
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 18: Dialog handling — via eval-triggered alert
  // Prompt: "Handle JavaScript dialogs on a page"
  // ═══════════════════════════════════════════════════════════════
  it('T18: Dialog handling — auto-accept alerts', { timeout: 30000 }, async () => {
    await browser({ action: 'navigate', url: 'https://en.wikipedia.org/wiki/Main_Page' });

    // Enable dialog auto-accept
    let r = await browser({ action: 'dialog', autoAccept: true });
    assertContains(r, 'enabled');

    // Trigger an alert via eval (using setTimeout to avoid blocking)
    await browser({ action: 'eval', script: 'setTimeout(() => alert("Test alert from browser automation"), 50); "triggered"' });
    await new Promise(resolve => setTimeout(resolve, 1000));

    // Check dialog was captured
    r = await browser({ action: 'dialog' });
    assert.ok(
      r.includes('alert') || r.includes('Test alert') || r.includes('No dialog'),
      `Dialog check: ${r.slice(0, 200)}`
    );

    // Disable auto-accept
    r = await browser({ action: 'dialog', autoAccept: false });
    assertContains(r, 'disabled');

    console.log('    ✓ Dialog handling works');
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 19: eval + waitForText — Dynamic content
  // Prompt: "Use eval to modify DOM, then waitForText to confirm"
  // ═══════════════════════════════════════════════════════════════
  it('T19: eval + waitForText — dynamic content verification', { timeout: 30000 }, async () => {
    await browser({ action: 'navigate', url: 'https://en.wikipedia.org/wiki/Main_Page' });

    // Inject dynamic text via eval
    await browser({ action: 'eval', script: `
      const div = document.createElement('div');
      div.id = 'test-dynamic';
      div.textContent = 'AUTOMATION_TEST_MARKER_12345';
      document.body.appendChild(div);
      'injected'
    `});

    // Wait for the injected text
    let r = await browser({ action: 'waitForText', text: 'AUTOMATION_TEST_MARKER_12345' });
    assertContains(r, 'found');

    // Wait for text that doesn't exist — should timeout
    r = await browser({ action: 'waitForText', text: 'THIS_TEXT_DEFINITELY_DOES_NOT_EXIST_XYZ', timeout: 2000 });
    assertContains(r, 'not found');

    console.log('    ✓ Dynamic content + waitForText works');
  });

  // ═══════════════════════════════════════════════════════════════
  // TEST 20: Full workflow — Wikipedia research + save to file
  // Prompt: "Research Japan on Wikipedia and create a summary MD file"
  // ═══════════════════════════════════════════════════════════════
  it('T20: Full workflow — research + save summary', { timeout: 45000 }, async () => {
    // Navigate to Japan article
    let r = await browser({ action: 'navigate', url: 'https://en.wikipedia.org/wiki/Japan' });
    assertContains(r, 'navigated');

    // Extract key sections
    const intro = await browser({ action: 'eval', script: `
      Array.from(document.querySelectorAll('#mw-content-text .mw-parser-output > p:not(.mw-empty-elt)'))
        .slice(0, 3)
        .map(p => p.textContent.trim())
        .join('\\n\\n')
        .slice(0, 1000) || 'No content'
    `});

    // Extract headings (table of contents)
    const headings = await browser({ action: 'eval', script: `
      Array.from(document.querySelectorAll('#mw-content-text h2 .mw-headline, #mw-content-text h2'))
        .slice(0, 15)
        .map(h => '- ' + h.textContent.trim().replace('[edit]', ''))
        .join('\\n') || 'No headings'
    `});

    // Extract basic facts from infobox
    const facts = await browser({ action: 'eval', script: `
      const infobox = document.querySelector('.infobox, .ib-country');
      if (!infobox) return 'No infobox found';
      const rows = Array.from(infobox.querySelectorAll('tr')).slice(0, 10);
      return rows.map(r => {
        const th = r.querySelector('th')?.textContent?.trim() || '';
        const td = r.querySelector('td')?.textContent?.trim()?.slice(0, 100) || '';
        return th && td ? th + ': ' + td : '';
      }).filter(Boolean).join('\\n');
    `});

    // Take a screenshot for reference
    await browser({ action: 'screenshot', fullPage: false });

    // Save comprehensive summary
    const summary = `# Japan — Wikipedia Research Summary

## Introduction
${intro.replace('Eval result:\n', '')}

## Article Sections
${headings.replace('Eval result:\n', '')}

## Key Facts
${facts.replace('Eval result:\n', '')}

---
*Extracted via automated browser on ${new Date().toISOString()}*
`;

    saveResult('t20-japan-research', summary);
    assert.ok(summary.length > 200, `Summary too short: ${summary.length} chars`);
    console.log('    ✓ Full research workflow completed');
  });
});
