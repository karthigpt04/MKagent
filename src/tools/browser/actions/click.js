// src/tools/browser/actions/click.js

import { getPage } from '../session.js';
import { isXPath, notFoundHint } from '../utils/selectors.js';

export async function click({ selector, timeout = 60000 }) {
  if (!selector) return 'Error: selector is required for click action.';

  const page = await getPage();

  // Guard: don't try to click on blank page
  const currentUrl = page.url();
  if (currentUrl === 'about:blank') {
    return 'Error: Browser is on about:blank. You must navigate to a URL first before clicking. Use browser navigate action first.';
  }

  try {
    const locator = isXPath(selector)
      ? page.locator(`xpath=${selector}`)
      : page.locator(selector);

    await locator.first().click({ timeout });

    // Wait briefly for any navigation/rendering
    await page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});

    const title = await page.title();
    const url = page.url();
    return `Clicked "${selector}". Page: "${title}" (${url})`;
  } catch (err) {
    if (err.message.includes('Timeout') || err.message.includes('waiting for')) {
      return notFoundHint(selector);
    }
    return `Click failed on "${selector}": ${err.message}`;
  }
}
