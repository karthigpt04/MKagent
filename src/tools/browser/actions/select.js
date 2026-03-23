// src/tools/browser/actions/select.js

import { getPage } from '../session.js';
import { isXPath, notFoundHint } from '../utils/selectors.js';

export async function select({ selector, value, timeout = 60000 }) {
  if (!selector) return 'Error: selector is required for select action.';
  if (value === undefined || value === null) return 'Error: value is required for select action.';

  const page = await getPage();

  try {
    const locator = isXPath(selector)
      ? page.locator(`xpath=${selector}`)
      : page.locator(selector);

    await locator.first().selectOption(String(value), { timeout });

    return `Selected "${value}" in "${selector}".`;
  } catch (err) {
    if (err.message.includes('Timeout') || err.message.includes('waiting for')) {
      return notFoundHint(selector);
    }
    return `Select failed on "${selector}": ${err.message}. If this is a custom (div-based) dropdown, use the selectOption action instead of select.`;
  }
}
