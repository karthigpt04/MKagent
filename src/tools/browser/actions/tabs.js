// src/tools/browser/actions/tabs.js

import { getPages, newPage, switchToPage, getCurrentPage } from '../session.js';

export async function tabs({ action = 'list', index }) {
  switch (action) {
    case 'list': {
      const pages = await getPages();
      if (pages.length === 0) return 'No tabs open.';

      const current = getCurrentPage();
      const list = await Promise.all(pages.map(async (p, i) => {
        const title = await p.title().catch(() => '(untitled)');
        const url = p.url();
        const marker = p === current ? ' ← active' : '';
        return `${i}: "${title}" (${url})${marker}`;
      }));

      return `${pages.length} tab(s) open:\n${list.join('\n')}`;
    }

    case 'new': {
      const page = await newPage();
      const pages = await getPages();
      return `New tab opened (tab ${pages.length - 1}). ${pages.length} total tabs.`;
    }

    case 'switch': {
      if (index === undefined || index === null) {
        return 'Error: index is required for tabs switch action.';
      }
      const page = await switchToPage(Number(index));
      const title = await page.title();
      return `Switched to tab ${index}: "${title}" (${page.url()})`;
    }

    case 'close': {
      const current = getCurrentPage();
      if (!current || current.isClosed()) return 'No active tab to close.';

      const pages = await getPages();
      if (pages.length <= 1) return 'Cannot close the last tab. Use browser close to end the session.';

      const closingUrl = current.url();
      await current.close();

      // Switch to the last remaining tab
      const remaining = await getPages();
      if (remaining.length > 0) {
        await switchToPage(remaining.length - 1);
      }

      return `Closed tab (${closingUrl}). ${remaining.length} tab(s) remaining.`;
    }

    default:
      return `Unknown tabs action: "${action}". Use: list, new, switch, close.`;
  }
}
