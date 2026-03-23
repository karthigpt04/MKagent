// src/tools/browser/actions/keyboard.js

import { getPage } from '../session.js';

export async function keyboard({ key, modifiers = [], timeout = 60000 }) {
  if (!key) return 'Error: key is required for keyboard action. Examples: Tab, Escape, ArrowDown, Enter, Backspace, a, 1';

  const page = await getPage();
  if (page.url() === 'about:blank') {
    return 'Error: Browser is on about:blank. Navigate to a URL first.';
  }

  try {
    // Build key combination string: "Control+Shift+A" or just "Tab"
    const combo = [...modifiers, key].join('+');
    await page.keyboard.press(combo);

    const title = await page.title();
    const url = page.url();
    return `Pressed "${combo}". Page: "${title}" (${url})`;
  } catch (err) {
    return `Keyboard press failed for "${key}": ${err.message}`;
  }
}
