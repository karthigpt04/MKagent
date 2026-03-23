// src/tools/browser/actions/hover.js

import { getPage } from '../session.js';
import { isXPath, notFoundHint } from '../utils/selectors.js';

export async function hover({ selector, timeout = 60000 }) {
  if (!selector) return 'Error: selector is required for hover action.';

  const page = await getPage();
  if (page.url() === 'about:blank') {
    return 'Error: Browser is on about:blank. Navigate to a URL first.';
  }

  try {
    const locator = isXPath(selector)
      ? page.locator(`xpath=${selector}`)
      : page.locator(selector);

    await locator.first().hover({ timeout });

    const title = await page.title();
    return `Hovered over "${selector}". Page: "${title}" (${page.url()})`;
  } catch (err) {
    if (err.message.includes('Timeout') || err.message.includes('waiting for')) {
      return notFoundHint(selector);
    }
    return `Hover failed on "${selector}": ${err.message}`;
  }
}
