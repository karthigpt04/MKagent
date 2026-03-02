// advanced-agent-loop/src/llm.js
// Minimal LLM client for vLLM / OpenAI-compatible endpoints.
// Zero dependencies — uses Node's native fetch.

import config from './config.js';

// Status codes that are safe to retry once (transient server-side issues)
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
const RETRY_DELAY_MS = 2000;

/**
 * Send a chat completion request.
 * Retries once on transient HTTP errors (429, 5xx) before throwing.
 * @param {Array<{role:string, content:string}>} messages
 * @param {Object} opts - Override config for this call
 * @returns {Promise<{content:string, usage:{prompt_tokens:number, completion_tokens:number, total_tokens:number}}>}
 */
export async function chatCompletion(messages, opts = {}) {
  const url = `${opts.baseURL || config.baseURL}/chat/completions`;
  const body = {
    model: opts.model || config.model,
    messages,
    temperature: opts.temperature ?? config.temperature,
    max_tokens: opts.maxOutputTokens || config.maxOutputTokens,
    stream: false,
  };

  const requestOpts = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${opts.apiKey || config.apiKey}`,
    },
    body: JSON.stringify(body),
  };

  let res = await fetch(url, requestOpts);

  // Single retry for transient errors — avoids killing a long session on a blip
  if (!res.ok && RETRYABLE_STATUS.has(res.status)) {
    await new Promise(r => setTimeout(r, RETRY_DELAY_MS));
    res = await fetch(url, requestOpts);
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`LLM request failed (${res.status}): ${text.slice(0, 500)}`);
  }

  const data = await res.json();
  const choice = data.choices?.[0];
  if (!choice) throw new Error('LLM returned no choices');

  return {
    content: choice.message?.content || '',
    usage: data.usage || { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    finishReason: choice.finish_reason || 'stop',
  };
}

/**
 * Count characters across messages array (cheap token proxy).
 */
export function countMessageChars(messages) {
  return messages.reduce((sum, m) => sum + (m.content?.length || 0), 0);
}
