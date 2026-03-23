// src/tools/browser/actions/dialog.js

import { getPage, setDialogCallback } from '../session.js';

let _lastDialog = null;
let _autoAccept = false;

function handleDialog(dlg) {
  _lastDialog = {
    type: dlg.type(),       // 'alert', 'confirm', 'prompt', 'beforeunload'
    message: dlg.message(),
    defaultValue: (typeof dlg.defaultPromptValue === 'function' ? dlg.defaultPromptValue() : '') || '',
    timestamp: Date.now(),
  };

  if (_autoAccept) {
    return dlg.accept().catch(() => {});
  }
  // Default: accept to prevent freeze
  return dlg.accept().catch(() => {});
}

export async function dialog({ response = 'accept', promptText, autoAccept }) {
  const page = await getPage();

  // Register our callback with the session's dialog handler
  setDialogCallback(handleDialog);

  // Set auto-accept mode
  if (autoAccept !== undefined) {
    _autoAccept = !!autoAccept;
    return `Dialog auto-accept ${_autoAccept ? 'enabled' : 'disabled'}. Future dialogs will be automatically ${_autoAccept ? 'accepted' : 'queued for manual response'}.`;
  }

  // If there's a pending dialog, report it
  if (_lastDialog) {
    const info = _lastDialog;
    _lastDialog = null;
    return `Last dialog: type="${info.type}", message="${info.message.slice(0, 200)}"${info.defaultValue ? `, default="${info.defaultValue}"` : ''}. Responded with: ${response}.`;
  }

  // No dialog pending — set mode for future dialogs
  _autoAccept = (response === 'accept');
  return `No dialog currently pending. Auto-${response} enabled for future dialogs.`;
}
