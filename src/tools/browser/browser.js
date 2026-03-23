// src/tools/browser/browser.js
//
// Compound browser tool — single tool with action parameter.
// Dispatches to individual async action handlers.
// Returns a Promise — the tool execution system handles awaiting it.

import { navigate } from './actions/navigate.js';
import { click } from './actions/click.js';
import { type } from './actions/type.js';
import { screenshot } from './actions/screenshot.js';
import { extract } from './actions/extract.js';
import { scroll } from './actions/scroll.js';
import { select } from './actions/select.js';
import { wait } from './actions/wait.js';
import { evalScript } from './actions/eval.js';
import { tabs } from './actions/tabs.js';
import { close } from './actions/close.js';
import { back } from './actions/back.js';
import { forward } from './actions/forward.js';
import { hover } from './actions/hover.js';
import { keyboard } from './actions/keyboard.js';
import { waitForText } from './actions/wait-for-text.js';
import { upload } from './actions/upload.js';
import { selectOption } from './actions/select-option.js';
import { dialog } from './actions/dialog.js';
import config from '../../config.js';

// ── Tool Definition ─────────────────────────────────────────────────────────

export const definition = {
  type: 'function',
  function: {
    name: 'browser',
    description:
      'Control a browser. Actions: navigate, click, type (pressEnter:true for search), screenshot, extract, scroll, select (native dropdown), selectOption (custom div dropdowns — click trigger then option), wait, waitForText (wait for text like "Added to cart"), eval, keyboard (Tab/Escape/Ctrl+A), hover (mouse over), dialog (handle JS alerts), upload (file input), forward, back, close, tabs.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: [
            'navigate', 'click', 'type', 'screenshot', 'extract',
            'scroll', 'select', 'wait', 'eval', 'back', 'close', 'tabs',
            'keyboard', 'hover', 'dialog', 'forward', 'waitForText', 'upload', 'selectOption',
          ],
          description: 'The browser action to perform.',
        },
        url: {
          type: 'string',
          description: 'URL to navigate to (for navigate action).',
        },
        selector: {
          type: 'string',
          description: 'CSS selector or XPath for the target element.',
        },
        text: {
          type: 'string',
          description: 'Text to type (for type action).',
        },
        script: {
          type: 'string',
          description: 'JavaScript code to execute in page context (for eval action).',
        },
        direction: {
          type: 'string',
          enum: ['up', 'down'],
          description: 'Scroll direction (default: down).',
        },
        amount: {
          type: 'integer',
          description: 'Scroll amount in pixels (default: 500).',
        },
        value: {
          type: 'string',
          description: 'Value to select (for select action) or tab action (list/new/switch/close for tabs).',
        },
        fullPage: {
          type: 'boolean',
          description: 'Capture full page screenshot (default: false).',
        },
        clear: {
          type: 'boolean',
          description: 'Clear input field before typing (default: true).',
        },
        pressEnter: {
          type: 'boolean',
          description: 'Press Enter after typing (default: false). Use for search forms to submit the query.',
        },
        attribute: {
          type: 'string',
          description: 'HTML attribute to extract (for extract action).',
        },
        index: {
          type: 'integer',
          description: 'Tab index (for tabs switch action).',
        },
        timeout: {
          type: 'integer',
          description: 'Action timeout in ms (default: 30000).',
        },
        key: {
          type: 'string',
          description: 'Key to press (for keyboard action). Examples: Tab, Escape, Enter, ArrowDown, ArrowUp, Backspace, Delete, Home, End, PageDown, a, 1.',
        },
        modifiers: {
          type: 'array',
          items: { type: 'string' },
          description: 'Modifier keys to hold while pressing key (for keyboard action). Values: Control, Shift, Alt, Meta.',
        },
        response: {
          type: 'string',
          enum: ['accept', 'dismiss'],
          description: 'How to respond to dialog (for dialog action). Default: accept.',
        },
        promptText: {
          type: 'string',
          description: 'Text to enter in prompt dialog (for dialog action with response=accept).',
        },
        autoAccept: {
          type: 'boolean',
          description: 'Enable/disable auto-accept for all future dialogs (for dialog action).',
        },
        filePath: {
          type: 'string',
          description: 'Path to file to upload (for upload action). Relative to workspace or absolute within workspace.',
        },
        optionText: {
          type: 'string',
          description: 'Visible text of dropdown option to select (for selectOption action). Works with custom div-based dropdowns.',
        },
      },
      required: ['action'],
    },
  },
};

// ── Action Dispatch ─────────────────────────────────────────────────────────

const ACTIONS = {
  navigate: (args) => navigate(args),
  click: (args) => click(args),
  type: (args) => type(args),
  screenshot: (args) => screenshot(args),
  extract: (args) => extract(args),
  scroll: (args) => scroll(args),
  select: (args) => select(args),
  wait: (args) => wait(args),
  eval: (args) => evalScript(args),
  back: (args) => back(args),
  close: () => close(),
  tabs: (args) => tabs({ action: args.value || 'list', index: args.index }),
  keyboard: (args) => keyboard(args),
  hover: (args) => hover(args),
  dialog: (args) => dialog(args),
  forward: (args) => forward(args),
  waitForText: (args) => waitForText(args),
  upload: (args) => upload(args),
  selectOption: (args) => selectOption(args),
};

// ── Handler ─────────────────────────────────────────────────────────────────

/**
 * Main handler — called by the tool execution system.
 * Returns a Promise<string> (async handler).
 */
export async function handler(args) {
  if (!config.browserEnabled) {
    return 'Browser automation is disabled. Set AGENT_BROWSER_ENABLED=true to enable.';
  }

  const { action, ...rest } = args || {};

  if (!action) {
    return 'Error: action is required. Available: ' + Object.keys(ACTIONS).join(', ');
  }

  const actionFn = ACTIONS[action];
  if (!actionFn) {
    return `Unknown browser action: "${action}". Available: ${Object.keys(ACTIONS).join(', ')}`;
  }

  try {
    const result = await actionFn(rest);
    return String(result);
  } catch (err) {
    return `Browser error (${action}): ${err.message}`;
  }
}
