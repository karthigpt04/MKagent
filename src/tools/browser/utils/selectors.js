// src/tools/browser/utils/selectors.js
//
// Selector helpers for browser automation.

/**
 * Determine if a selector is XPath or CSS.
 */
export function isXPath(selector) {
  return selector.startsWith('//') || selector.startsWith('(//');
}

/**
 * Build a human-readable description of what we're looking for,
 * useful in error messages.
 */
export function describeSelector(selector) {
  if (!selector) return 'the page';
  if (isXPath(selector)) return `XPath: ${selector}`;
  if (selector.startsWith('#')) return `element with id "${selector.slice(1)}"`;
  if (selector.startsWith('.')) return `element with class "${selector.slice(1)}"`;
  if (selector.includes('[')) return `element matching "${selector}"`;
  return `"${selector}" element`;
}

/**
 * Get a helpful hint when an element isn't found.
 */
export function notFoundHint(selector) {
  const selectorStr = String(selector || '');
  const hints = [
    `Element not found: ${describeSelector(selector)}`,
    'Hints:',
  ];

  // Specific hint for nth-of-type / nth-child failures (very common on Amazon, search results)
  if (selectorStr.includes('nth-of-type') || selectorStr.includes('nth-child') || selectorStr.includes('nth(')) {
    hints.push(
      '- :nth-of-type selectors often fail on complex pages. USE THIS INSTEAD:',
      '  browser eval with script: "document.querySelectorAll(\'div[data-component-type=s-search-result] a[href*=/dp/]\')" to get all product links, then pick the Nth URL.',
      '  Example: {"action":"eval","script":"Array.from(document.querySelectorAll(\'div[data-component-type=s-search-result] h2 a\')).map((a,i)=>`${i+1}. ${a.textContent.trim()} -> ${a.href}`).slice(0,10).join(\'\\n\')"}',
      '  Then navigate directly to the URL you want.',
    );
  }

  hints.push(
    '- Use browser extract (without selector) to see page structure',
    '- Use browser screenshot to see the current page state',
    '- Check if the page has finished loading (use browser wait)',
    '- The element might be inside an iframe or shadow DOM',
    '- Try a simpler selector: input[type="search"], input[type="text"], or just "input"',
    '- For search: navigate directly to the search URL (e.g. site.com/search?q=query) instead of finding the search input',
    '- Use browser eval to run JS and inspect the DOM directly — this is the most reliable way to find elements',
  );

  return hints.join('\n');
}
