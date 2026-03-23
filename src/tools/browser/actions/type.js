// src/tools/browser/actions/type.js

import { getPage } from '../session.js';
import { isXPath, notFoundHint } from '../utils/selectors.js';

export async function type({ selector, text, clear = true, pressEnter = false, timeout = 60000 }) {
  if (!selector) return 'Error: selector is required for type action.';
  if (text === undefined || text === null) return 'Error: text is required for type action.';

  const page = await getPage();

  // Guard: don't try to type on blank page
  if (page.url() === 'about:blank') {
    return 'Error: Browser is on about:blank. You must navigate to a URL first before typing. Use browser navigate action first.';
  }

  try {
    const locator = isXPath(selector)
      ? page.locator(`xpath=${selector}`)
      : page.locator(selector);

    const el = locator.first();

    if (clear) {
      // Try fill() first (works on standard input/textarea/contenteditable)
      let fillWorked = false;
      try {
        await el.fill(String(text), { timeout });
        fillWorked = true;
      } catch (fillErr) {
        // fill() fails on non-editable or custom elements — fall through to keyboard fallback
      }

      // Verify fill() actually set the value; if not, use keyboard fallback
      if (fillWorked) {
        const currentValue = await el.evaluate(node => {
          if ('value' in node) return node.value;
          if (node.isContentEditable) return node.textContent || '';
          return node.innerText || '';
        }).catch(() => '');
        if (!currentValue.includes(String(text).slice(0, 20))) {
          fillWorked = false; // value didn't stick — framework may intercept
        }
      }

      if (!fillWorked) {
        // Keyboard fallback: click, select all, delete, then type character-by-character
        await el.click({ timeout });
        await page.keyboard.press('Control+a');
        await page.keyboard.press('Backspace');
        await page.keyboard.type(String(text), { delay: 30 });
      }
    } else {
      await el.click({ timeout });
      await page.keyboard.type(String(text));
    }

    // Press Enter after typing (useful for search forms)
    if (pressEnter) {
      const urlBefore = page.url();
      await page.keyboard.press('Enter');
      // Wait for navigation or network idle
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      const urlAfter = page.url();
      const urlChanged = urlBefore !== urlAfter;

      const preview = String(text).slice(0, 50);
      if (urlChanged) {
        const title = await page.title();
        return `Typed "${preview}${text.length > 50 ? '...' : ''}" into "${selector}" and pressed Enter. Navigated to: ${urlAfter} (title: "${title}").`;
      } else {
        return `Typed "${preview}${text.length > 50 ? '...' : ''}" into "${selector}" and pressed Enter, but URL did not change (still ${urlAfter}). The site may use JS-based search. Try navigating directly to the search URL instead (e.g. site.com/search?q=${encodeURIComponent(String(text))}).`;
      }
    }

    const preview = String(text).slice(0, 50);
    return `Typed "${preview}${text.length > 50 ? '...' : ''}" into "${selector}".`;
  } catch (err) {
    if (err.message.includes('Timeout') || err.message.includes('waiting for')) {
      return notFoundHint(selector);
    }
    return `Type failed on "${selector}": ${err.message}`;
  }
}
