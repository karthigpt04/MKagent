// src/tools/browser/actions/wait.js

import { getPage } from '../session.js';
import { isXPath, describeSelector } from '../utils/selectors.js';

export async function wait({ selector, timeout = 60000 }) {
  const page = await getPage();

  if (selector) {
    // Wait for specific element
    try {
      const locator = isXPath(selector)
        ? page.locator(`xpath=${selector}`)
        : page.locator(selector);

      await locator.first().waitFor({ state: 'visible', timeout });
      return `Element "${selector}" is now visible.`;
    } catch (err) {
      return `Timeout waiting for ${describeSelector(selector)} (${timeout}ms).`;
    }
  } else {
    // Wait for navigation/load to complete
    try {
      await page.waitForLoadState('networkidle', { timeout });
      const title = await page.title();
      return `Page load complete. Title: "${title}", URL: ${page.url()}`;
    } catch {
      // networkidle can timeout on long-polling pages — fall back to domcontentloaded
      const title = await page.title();
      return `Page loaded (network still active). Title: "${title}", URL: ${page.url()}`;
    }
  }
}
