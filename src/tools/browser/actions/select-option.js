// src/tools/browser/actions/select-option.js

import { getPage } from '../session.js';
import { isXPath, notFoundHint } from '../utils/selectors.js';

export async function selectOption({ selector, optionText, timeout = 60000 }) {
  if (!selector) return 'Error: selector is required for selectOption action. Provide the CSS selector of the dropdown trigger element.';
  if (!optionText) return 'Error: optionText is required for selectOption action. Provide the visible text of the option to select.';

  const page = await getPage();
  if (page.url() === 'about:blank') {
    return 'Error: Browser is on about:blank. Navigate to a URL first.';
  }

  try {
    const triggerLocator = isXPath(selector)
      ? page.locator(`xpath=${selector}`)
      : page.locator(selector);

    // Step 1: Click the dropdown trigger to open it
    await triggerLocator.first().click({ timeout });

    // Step 2: Wait briefly for dropdown options to render
    await page.waitForTimeout(500);

    // Step 3: Find and click the option by visible text
    const optionLocator = page.getByText(optionText, { exact: false }).first();
    await optionLocator.waitFor({ state: 'visible', timeout: 5000 });
    await optionLocator.click();

    // Wait for any resulting navigation/rendering
    await page.waitForLoadState('domcontentloaded', { timeout: 3000 }).catch(() => {});

    const title = await page.title();
    return `Selected "${optionText}" from dropdown "${selector}". Page: "${title}" (${page.url()})`;
  } catch (err) {
    if (err.message.includes('Timeout') || err.message.includes('waiting for')) {
      return `Could not find option "${optionText}" in dropdown "${selector}". Hints:\n` +
        '- Use extract to see what options are available after clicking the dropdown\n' +
        '- The dropdown may need a hover before click\n' +
        '- Try using click on the trigger first, then a separate click on the option';
    }
    return `selectOption failed on "${selector}": ${err.message}`;
  }
}
