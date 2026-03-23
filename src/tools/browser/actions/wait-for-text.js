// src/tools/browser/actions/wait-for-text.js

import { getPage } from '../session.js';

export async function waitForText({ text, timeout = 15000 }) {
  if (!text) return 'Error: text is required for waitForText action. Example: "Added to cart"';

  const page = await getPage();
  if (page.url() === 'about:blank') {
    return 'Error: Browser is on about:blank. Navigate to a URL first.';
  }

  try {
    // Use Playwright's text locator — matches visible text content
    await page.getByText(text, { exact: false }).first().waitFor({
      state: 'visible',
      timeout,
    });
    const title = await page.title();
    return `Text "${text.slice(0, 100)}" found on page. Title: "${title}" (${page.url()})`;
  } catch (err) {
    return `Text "${text.slice(0, 100)}" not found within ${timeout}ms. The text may not exist on this page, or it may be hidden. Try extract to see current page content.`;
  }
}
