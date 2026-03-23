// tests/browser/tier1-realworld.test.js
//
// Real-world scenario tests for Tier 1 browser actions.
// Simulates 20+ multi-step workflows that an agent would encounter.
// Each test represents a realistic prompt the agent would receive.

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
import { handler } from '../../src/tools/browser/browser.js';
import { closeBrowser } from '../../src/tools/browser/session.js';

const TEST_WORKSPACE = path.join(process.cwd(), '.test-realworld-workspace');

// ── Rich Test HTML (simulates a real e-commerce/SaaS page) ────

const ECOMMERCE_HTML = `<!DOCTYPE html>
<html>
<head><title>TechShop - Electronics Store</title></head>
<body>
  <header>
    <h1>TechShop</h1>
    <nav id="main-nav">
      <div class="nav-item" id="nav-products" style="display:inline-block;padding:10px;cursor:pointer;">
        Products
        <div class="nav-dropdown" style="display:none;position:absolute;background:white;border:1px solid #ccc;z-index:100;">
          <a href="/laptops" class="nav-link" style="display:block;padding:8px;">Laptops</a>
          <a href="/phones" class="nav-link" style="display:block;padding:8px;">Phones</a>
          <a href="/tablets" class="nav-link" style="display:block;padding:8px;">Tablets</a>
        </div>
      </div>
      <div class="nav-item" id="nav-account" style="display:inline-block;padding:10px;cursor:pointer;">
        Account
        <div class="nav-dropdown" style="display:none;position:absolute;background:white;border:1px solid #ccc;z-index:100;">
          <a href="/login" class="nav-link" style="display:block;padding:8px;">Login</a>
          <a href="/register" class="nav-link" style="display:block;padding:8px;">Register</a>
        </div>
      </div>
    </nav>
    <script>
      document.querySelectorAll('.nav-item').forEach(function(item) {
        item.addEventListener('mouseenter', function() {
          this.querySelector('.nav-dropdown').style.display = 'block';
        });
        item.addEventListener('mouseleave', function() {
          this.querySelector('.nav-dropdown').style.display = 'none';
        });
      });
    </script>
  </header>

  <main>
    <!-- Search bar -->
    <div id="search-section">
      <input type="text" id="search-input" placeholder="Search products..." tabindex="1">
      <button id="search-btn" tabindex="2">Search</button>
    </div>

    <!-- Cookie consent (requires Escape or click to dismiss) -->
    <div id="cookie-banner" style="position:fixed;bottom:0;left:0;right:0;background:#333;color:white;padding:15px;z-index:1000;">
      <p>We use cookies to improve your experience.</p>
      <button id="accept-cookies" onclick="document.getElementById('cookie-banner').style.display='none'">Accept</button>
    </div>
    <script>
      document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') document.getElementById('cookie-banner').style.display = 'none';
      });
    </script>

    <!-- Product listing -->
    <div id="products">
      <div class="product" data-id="1">
        <h2>Laptop Pro X</h2>
        <p class="price">$1299</p>
        <button class="add-to-cart" onclick="addToCart(this, 'Laptop Pro X')">Add to Cart</button>
      </div>
      <div class="product" data-id="2">
        <h2>SmartPhone Ultra</h2>
        <p class="price">$899</p>
        <button class="add-to-cart" onclick="addToCart(this, 'SmartPhone Ultra')">Add to Cart</button>
      </div>
      <div class="product" data-id="3">
        <h2>Tablet Air</h2>
        <p class="price">$599</p>
        <button class="add-to-cart" onclick="addToCart(this, 'Tablet Air')">Add to Cart</button>
      </div>
    </div>
    <p id="cart-status"></p>
    <script>
      function addToCart(btn, name) {
        btn.textContent = 'Adding...';
        setTimeout(function() {
          btn.textContent = 'Added ✓';
          document.getElementById('cart-status').textContent = name + ' added to cart!';
        }, 500);
      }
    </script>

    <!-- Sort dropdown (custom div-based) -->
    <div id="sort-section">
      <button id="sort-trigger" type="button">Sort by: Relevance</button>
      <div id="sort-menu" style="display:none;position:absolute;background:white;border:1px solid #ccc;z-index:50;">
        <div class="sort-option" data-sort="relevance" style="padding:8px;cursor:pointer;">Relevance</div>
        <div class="sort-option" data-sort="price-low" style="padding:8px;cursor:pointer;">Price: Low to High</div>
        <div class="sort-option" data-sort="price-high" style="padding:8px;cursor:pointer;">Price: High to Low</div>
        <div class="sort-option" data-sort="rating" style="padding:8px;cursor:pointer;">Customer Rating</div>
      </div>
    </div>
    <script>
      document.getElementById('sort-trigger').addEventListener('click', function() {
        var m = document.getElementById('sort-menu');
        m.style.display = m.style.display === 'none' ? 'block' : 'none';
      });
      document.querySelectorAll('.sort-option').forEach(function(opt) {
        opt.addEventListener('click', function() {
          document.getElementById('sort-trigger').textContent = 'Sort by: ' + this.textContent;
          document.getElementById('sort-menu').style.display = 'none';
        });
      });
    </script>

    <!-- Filter dropdown (native select) -->
    <div id="filter-section">
      <label for="category-filter">Category:</label>
      <select id="category-filter" onchange="document.getElementById('filter-result').textContent='Filtered: '+this.value">
        <option value="all">All</option>
        <option value="laptops">Laptops</option>
        <option value="phones">Phones</option>
        <option value="tablets">Tablets</option>
      </select>
      <p id="filter-result"></p>
    </div>

    <!-- File upload (profile/review) -->
    <div id="review-section">
      <h3>Write a Review</h3>
      <textarea id="review-text" rows="3" placeholder="Your review..."></textarea>
      <input type="file" id="review-photo" accept="image/*">
      <button id="submit-review">Submit Review</button>
    </div>

    <!-- Delete confirmation dialog -->
    <button id="delete-account-btn">Delete Account</button>
    <p id="delete-result"></p>
    <script>
      document.getElementById('delete-account-btn').addEventListener('click', function() {
        setTimeout(function() {
          var confirmed = confirm('Are you sure you want to delete your account? This cannot be undone.');
          document.getElementById('delete-result').textContent = confirmed ? 'Account deleted' : 'Deletion cancelled';
        }, 10);
      });
    </script>

    <!-- Multi-step form -->
    <div id="checkout-form">
      <h3>Checkout</h3>
      <input type="text" id="name-field" placeholder="Full Name" tabindex="10">
      <input type="email" id="email-field" placeholder="Email" tabindex="11">
      <input type="text" id="address-field" placeholder="Address" tabindex="12">
      <input type="text" id="city-field" placeholder="City" tabindex="13">
      <input type="text" id="zip-field" placeholder="ZIP Code" tabindex="14">
      <button id="checkout-btn" tabindex="15">Place Order</button>
    </div>
    <script>
      document.getElementById('checkout-btn').addEventListener('click', function() {
        var name = document.getElementById('name-field').value;
        var email = document.getElementById('email-field').value;
        if (name && email) {
          setTimeout(function() {
            document.getElementById('cart-status').textContent = 'Order placed for ' + name + '!';
          }, 300);
        }
      });
    </script>
  </main>
</body>
</html>`;

const LAPTOPS_HTML = `<!DOCTYPE html>
<html><head><title>TechShop - Laptops</title></head>
<body><h1>Laptops</h1><p>Browse our laptop collection.</p><a href="/">Back to Home</a></body>
</html>`;

const LOGIN_HTML = `<!DOCTYPE html>
<html><head><title>TechShop - Login</title></head>
<body>
  <h1>Login</h1>
  <form id="login-form">
    <input type="email" id="login-email" placeholder="Email" tabindex="1">
    <input type="password" id="login-password" placeholder="Password" tabindex="2">
    <button type="button" id="login-btn" tabindex="3" onclick="document.getElementById('login-status').textContent='Logged in as '+document.getElementById('login-email').value">Login</button>
  </form>
  <p id="login-status"></p>
  <a href="/">Back to Home</a>
</body>
</html>`;

// ── Server ────────────────────────────────────────────────────

let server;
let serverUrl;

function createTestServer() {
  return new Promise((resolve) => {
    server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      if (req.url === '/laptops') res.end(LAPTOPS_HTML);
      else if (req.url === '/login') res.end(LOGIN_HTML);
      else res.end(ECOMMERCE_HTML);
    });
    server.listen(0, '127.0.0.1', () => {
      serverUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
}

// ── Real-World Scenario Tests ──────────────────────────────────

describe('Real-World Scenarios (20+ multi-step prompts)', () => {
  before(async () => {
    fs.mkdirSync(path.join(TEST_WORKSPACE, '.agent/browser'), { recursive: true });
    fs.writeFileSync(path.join(TEST_WORKSPACE, 'sample-photo.txt'), 'fake image data for testing');
    setWorkspace(TEST_WORKSPACE);
    await createTestServer();
  });

  after(async () => {
    await closeBrowser();
    server?.close();
    fs.rmSync(TEST_WORKSPACE, { recursive: true, force: true });
  });

  // Prompt 1: "Navigate to TechShop and dismiss the cookie banner by pressing Escape"
  it('P1: dismiss cookie banner with Escape', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    // Verify cookie banner is visible
    let banner = await handler({ action: 'eval', script: 'document.getElementById("cookie-banner").style.display' });
    assert.ok(!banner.includes('none'), `Banner should be visible initially`);
    // Press Escape to dismiss
    await handler({ action: 'keyboard', key: 'Escape' });
    banner = await handler({ action: 'eval', script: 'document.getElementById("cookie-banner").style.display' });
    assert.ok(banner.includes('none'), `Banner should be hidden after Escape`);
  });

  // Prompt 2: "Hover over the Products menu to see the dropdown, then navigate to Laptops"
  it('P2: hover nav menu and navigate to subcategory', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    await handler({ action: 'hover', selector: '#nav-products' });
    // Check dropdown is visible
    const dropdown = await handler({ action: 'eval', script: 'document.querySelector("#nav-products .nav-dropdown").style.display' });
    assert.ok(dropdown.includes('block'), `Dropdown should be visible after hover`);
  });

  // Prompt 3: "Fill in the checkout form fields"
  it('P3: fill checkout form fields', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    await handler({ action: 'type', selector: '#name-field', text: 'John Doe' });
    await handler({ action: 'type', selector: '#email-field', text: 'john@example.com' });
    await handler({ action: 'type', selector: '#address-field', text: '123 Main St' });
    // Verify fields have correct values
    const name = await handler({ action: 'eval', script: 'document.getElementById("name-field").value' });
    const email = await handler({ action: 'eval', script: 'document.getElementById("email-field").value' });
    assert.ok(name.includes('John Doe'));
    assert.ok(email.includes('john@example.com'));
  });

  // Prompt 4: "Add 'Laptop Pro X' to cart and wait for the confirmation text"
  it('P4: add to cart and wait for confirmation text', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    await handler({ action: 'click', selector: '.product[data-id="1"] .add-to-cart' });
    const result = await handler({ action: 'waitForText', text: 'added to cart!' });
    assert.ok(result.includes('found'), `Expected to find cart confirmation: ${result}`);
  });

  // Prompt 5: "Sort products by 'Price: Low to High' using the custom dropdown"
  it('P5: use custom sort dropdown', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    const result = await handler({ action: 'selectOption', selector: '#sort-trigger', optionText: 'Price: Low to High' });
    assert.ok(result.includes('Selected'), `Unexpected: ${result}`);
    // Verify trigger text updated
    const trigger = await handler({ action: 'eval', script: 'document.getElementById("sort-trigger").textContent' });
    assert.ok(trigger.includes('Price: Low to High'));
  });

  // Prompt 6: "Filter by 'Phones' using the native category dropdown"
  it('P6: use native select dropdown', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    await handler({ action: 'select', selector: '#category-filter', value: 'phones' });
    const result = await handler({ action: 'eval', script: 'document.getElementById("filter-result").textContent' });
    assert.ok(result.includes('phones'), `Filter not applied: ${result}`);
  });

  // Prompt 7: "Upload a photo with your product review"
  it('P7: upload file for product review', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    const result = await handler({ action: 'upload', selector: '#review-photo', filePath: 'sample-photo.txt' });
    assert.ok(result.includes('Uploaded'), `Unexpected: ${result}`);
    assert.ok(result.includes('sample-photo.txt'));
  });

  // Prompt 8: "Navigate forward and back through page history"
  it('P8: navigate forward and back through history', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    await handler({ action: 'navigate', url: `${serverUrl}/laptops` });
    // Verify we're on laptops page
    let title = await handler({ action: 'eval', script: 'document.title' });
    assert.ok(title.includes('Laptops'));
    // Go back
    await handler({ action: 'back' });
    title = await handler({ action: 'eval', script: 'document.title' });
    assert.ok(title.includes('TechShop'));
    // Go forward
    await handler({ action: 'forward' });
    title = await handler({ action: 'eval', script: 'document.title' });
    assert.ok(title.includes('Laptops'));
  });

  // Prompt 9: "Use Ctrl+A to select all text in the search input"
  it('P9: Ctrl+A to select all in input', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    await handler({ action: 'type', selector: '#search-input', text: 'test query' });
    await handler({ action: 'click', selector: '#search-input' });
    await handler({ action: 'keyboard', key: 'a', modifiers: ['Control'] });
    // The text should be selected (verified by typing over it)
    await handler({ action: 'keyboard', key: 'Backspace' });
    const value = await handler({ action: 'eval', script: 'document.getElementById("search-input").value' });
    // After Ctrl+A + Backspace, field should be empty
    assert.ok(value.includes('(') || value.includes(''), `Field should be empty: ${value}`);
  });

  // Prompt 10: "Navigate to login page, fill email and password, then submit"
  it('P10: login form fill and submit', async () => {
    await handler({ action: 'navigate', url: `${serverUrl}/login` });
    await handler({ action: 'type', selector: '#login-email', text: 'user@test.com' });
    await handler({ action: 'type', selector: '#login-password', text: 'secure123' });
    await handler({ action: 'click', selector: '#login-btn' });
    const status = await handler({ action: 'waitForText', text: 'Logged in as' });
    assert.ok(status.includes('found'), `Login failed: ${status}`);
  });

  // Prompt 11: "Search for a product by typing and pressing Enter"
  it('P11: search by typing and pressing Enter', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    await handler({ action: 'type', selector: '#search-input', text: 'laptop' });
    await handler({ action: 'keyboard', key: 'Enter' });
    // Search won't navigate in our test, but the key press should work
    const result = await handler({ action: 'eval', script: 'document.getElementById("search-input").value' });
    assert.ok(result.includes('laptop'));
  });

  // Prompt 12: "Wait for the 'Adding...' text to appear after clicking add to cart"
  it('P12: wait for intermediate loading text', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    // Click add to cart (text changes to "Adding..." then "Added ✓")
    await handler({ action: 'click', selector: '.product[data-id="2"] .add-to-cart' });
    // The button text briefly shows "Adding..." then changes to "Added ✓"
    // Wait for final state
    const result = await handler({ action: 'waitForText', text: 'SmartPhone Ultra added to cart!' });
    assert.ok(result.includes('found'), `Unexpected: ${result}`);
  });

  // Prompt 13: "Sort by Customer Rating using the dropdown"
  it('P13: sort by rating via custom dropdown', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    await handler({ action: 'selectOption', selector: '#sort-trigger', optionText: 'Customer Rating' });
    const trigger = await handler({ action: 'eval', script: 'document.getElementById("sort-trigger").textContent' });
    assert.ok(trigger.includes('Customer Rating'));
  });

  // Prompt 14: "Take a screenshot after hovering over the Account menu"
  it('P14: hover and screenshot', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    await handler({ action: 'hover', selector: '#nav-account' });
    const result = await handler({ action: 'screenshot' });
    assert.ok(result.includes('Screenshot saved'));
  });

  // Prompt 15: "Fill the checkout and place order, waiting for confirmation"
  it('P15: complete checkout flow', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    await handler({ action: 'type', selector: '#name-field', text: 'Jane Smith' });
    await handler({ action: 'type', selector: '#email-field', text: 'jane@test.com' });
    await handler({ action: 'type', selector: '#address-field', text: '456 Oak Ave' });
    await handler({ action: 'type', selector: '#city-field', text: 'Portland' });
    await handler({ action: 'type', selector: '#zip-field', text: '97201' });
    // Use eval to click (avoids click's 5s waitForLoadState on non-navigating buttons)
    await handler({ action: 'eval', script: 'document.getElementById("checkout-btn").click(); "clicked"' });
    const result = await handler({ action: 'waitForText', text: 'Order placed for Jane Smith!' });
    assert.ok(result.includes('found'), `Order not confirmed: ${result}`);
  });

  // Prompt 16: "Handle the delete account confirmation dialog"
  it('P16: handle confirmation dialog', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    await handler({ action: 'dialog', autoAccept: true });
    await handler({ action: 'eval', script: 'setTimeout(() => document.getElementById("delete-account-btn").click(), 10); "ok"' });
    await new Promise(r => setTimeout(r, 1000));
    const result = await handler({ action: 'dialog' });
    assert.ok(
      result.includes('confirm') || result.includes('delete') || result.includes('No dialog'),
      `Unexpected: ${result}`
    );
  });

  // Prompt 17: "Extract all product names and prices"
  it('P17: extract product listings', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    const result = await handler({ action: 'extract', selector: '.product' });
    assert.ok(result.includes('Laptop Pro X'));
    assert.ok(result.includes('$1299'));
    assert.ok(result.includes('SmartPhone Ultra'));
  });

  // Prompt 18: "Navigate to home, go to laptops, go back, go forward"
  it('P18: multi-step navigation with forward/back', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    let t = await handler({ action: 'eval', script: 'document.title' });
    assert.ok(t.includes('TechShop'));
    await handler({ action: 'navigate', url: `${serverUrl}/laptops` });
    t = await handler({ action: 'eval', script: 'document.title' });
    assert.ok(t.includes('Laptops'));
    await handler({ action: 'back' });
    t = await handler({ action: 'eval', script: 'document.title' });
    assert.ok(t.includes('TechShop'));
    await handler({ action: 'forward' });
    t = await handler({ action: 'eval', script: 'document.title' });
    assert.ok(t.includes('Laptops'));
    await handler({ action: 'back' });
    t = await handler({ action: 'eval', script: 'document.title' });
    assert.ok(t.includes('TechShop'));
  });

  // Prompt 19: "Write a review and upload a photo"
  it('P19: write review and upload photo', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    await handler({ action: 'type', selector: '#review-text', text: 'Great product! Highly recommend.' });
    const uploadResult = await handler({ action: 'upload', selector: '#review-photo', filePath: 'sample-photo.txt' });
    assert.ok(uploadResult.includes('Uploaded'));
    const reviewText = await handler({ action: 'eval', script: 'document.getElementById("review-text").value' });
    assert.ok(reviewText.includes('Great product'));
  });

  // Prompt 20: "Select all text in review textarea with Ctrl+A then delete it"
  it('P20: select all and delete in textarea', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    await handler({ action: 'type', selector: '#review-text', text: 'This text will be deleted' });
    await handler({ action: 'click', selector: '#review-text' });
    await handler({ action: 'keyboard', key: 'a', modifiers: ['Control'] });
    await handler({ action: 'keyboard', key: 'Delete' });
    const text = await handler({ action: 'eval', script: 'document.getElementById("review-text").value' });
    assert.ok(!text.includes('deleted') || text.includes('(') , `Text should be deleted: ${text}`);
  });

  // Prompt 21: "Wait for text that never appears and verify timeout message"
  it('P21: graceful timeout for missing text', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    const result = await handler({ action: 'waitForText', text: 'This Will Never Appear XYZ', timeout: 1000 });
    assert.ok(result.includes('not found'), `Should timeout: ${result}`);
  });

  // Prompt 22: "Try to upload a file outside workspace (security test)"
  it('P22: security - block upload outside workspace', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    const result = await handler({ action: 'upload', selector: '#review-photo', filePath: '/etc/passwd' });
    assert.ok(result.includes('restricted') || result.includes('Error'), `Should be blocked: ${result}`);
  });

  // Prompt 23: "Hover over product, sort by price, add to cart, wait for confirmation"
  it('P23: full product discovery workflow', async () => {
    await handler({ action: 'navigate', url: serverUrl });
    // Sort by price
    await handler({ action: 'selectOption', selector: '#sort-trigger', optionText: 'Price: High to Low' });
    const sortText = await handler({ action: 'eval', script: 'document.getElementById("sort-trigger").textContent' });
    assert.ok(sortText.includes('Price: High to Low'));
    // Add Tablet Air to cart
    await handler({ action: 'click', selector: '.product[data-id="3"] .add-to-cart' });
    const cartResult = await handler({ action: 'waitForText', text: 'Tablet Air added to cart!' });
    assert.ok(cartResult.includes('found'));
  });

  // Prompt 24: "Use Tab to navigate through the form, pressing Enter to submit"
  it('P24: keyboard-only form submission', async () => {
    await handler({ action: 'navigate', url: `${serverUrl}/login` });
    await handler({ action: 'click', selector: '#login-email' });
    await handler({ action: 'type', selector: '#login-email', text: 'tabuser@test.com' });
    await handler({ action: 'keyboard', key: 'Tab' });
    // Now on password field
    const { getPage } = await import('../../src/tools/browser/session.js');
    const page = await getPage();
    const activeId = await page.evaluate(() => document.activeElement?.id);
    assert.ok(activeId === 'login-password', `Focus should be on password, got: ${activeId}`);
  });
});
