// tests/browser/routing.test.js

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { route, explainRoute } from '../../src/routing/router.js';
import { getExposedTools, previewExposure } from '../../src/routing/toolManager.js';
import { getToolCategory, getCategories } from '../../src/routing/toolRegistry.js';

describe('Browser Routing', () => {
  it('should include browser in categories', () => {
    assert.ok(getCategories().includes('browser'));
  });

  it('should route browser tasks correctly', () => {
    const browserTasks = [
      'open website https://example.com',
      'click on the submit button',
      'take a screenshot of the page',
      'scrape the website content',
      'navigate to google.com',
      'browse to the dashboard',
      'open url https://api.example.com',
    ];

    for (const task of browserTasks) {
      const { category } = explainRoute(task, null, 5);
      assert.equal(category, 'browser', `Expected "${task}" to route to browser, got ${category}`);
    }
  });

  it('should NOT route non-browser tasks to browser', () => {
    const nonBrowserTasks = [
      'read the config file',
      'run npm install',
      'create a plan for the task',
      'remember this fact',
    ];

    for (const task of nonBrowserTasks) {
      const { category } = explainRoute(task, null, 5);
      assert.notEqual(category, 'browser', `Expected "${task}" NOT to route to browser`);
    }
  });

  it('should have sticky routing after browser success', () => {
    const category = route('continue working', { action: 'browser', error: false }, 10);
    assert.equal(category, 'browser');
  });

  it('should NOT stick to browser after error', () => {
    const category = route('fix the issue', { action: 'browser', error: true }, 10);
    // Should re-route based on scoring, not stick to browser
    assert.notEqual(category, 'browser');
  });

  it('should expose browser tool in browser category', () => {
    const tools = previewExposure('browser');
    assert.ok(tools.includes('browser'));
    assert.ok(tools.includes('think'));
    assert.ok(tools.includes('finish'));
    assert.equal(tools.length, 4); // browser + 3 anchors
  });

  it('should recognize browser tool category', () => {
    assert.equal(getToolCategory('browser'), 'browser');
  });
});
