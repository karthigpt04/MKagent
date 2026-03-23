// src/tools/browser/actions/eval.js

import fs from 'node:fs';
import path from 'node:path';
import { getPage } from '../session.js';
import { getWorkspace } from '../../../state.js';
import { truncateText } from '../utils/sanitize.js';

const EVAL_LOG_FILE = '.agent/browser/eval-log.json';

function appendEvalLog(entry) {
  const abs = path.join(getWorkspace(), EVAL_LOG_FILE);
  let logs = [];
  try {
    if (fs.existsSync(abs)) {
      logs = JSON.parse(fs.readFileSync(abs, 'utf-8'));
    }
  } catch {}
  logs.push(entry);
  if (logs.length > 200) logs.splice(0, logs.length - 200);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, JSON.stringify(logs, null, 2), 'utf-8');
}

export async function evalScript({ script, timeout = 60000 }) {
  if (!script) return 'Error: script is required for eval action.';

  const page = await getPage();

  // Log the eval for audit
  appendEvalLog({
    script: script.slice(0, 500),
    timestamp: new Date().toISOString(),
    url: page.url(),
  });

  try {
    const result = await page.evaluate(script);

    // Serialize result
    let output;
    if (result === undefined) output = '(undefined)';
    else if (result === null) output = '(null)';
    else if (typeof result === 'object') output = JSON.stringify(result, null, 2);
    else output = String(result);

    return truncateText(`Eval result:\n${output}`);
  } catch (err) {
    return `Eval error: ${err.message}`;
  }
}
