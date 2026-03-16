// advanced-agent-loop/src/llm.js
// Minimal LLM client for vLLM / OpenAI-compatible endpoints.
// Zero dependencies — uses Node's native fetch.

import config from './config.js';

// Status codes that are safe to retry (transient server-side issues)
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
const RETRY_DELAY_MS = 2000;
const MAX_RETRIES = 3;

/**
 * fetch() wrapper with exponential backoff.
 * Retries on network errors (fetch failed / ECONNRESET / ETIMEDOUT) and
 * on retryable HTTP status codes (429, 5xx).
 */
async function fetchWithRetry(url, opts) {
  let lastErr;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      await new Promise(r => setTimeout(r, RETRY_DELAY_MS * attempt));
    }
    try {
      const res = await fetch(url, opts);
      // HTTP-level retryable error — retry unless this is the last attempt
      if (!res.ok && RETRYABLE_STATUS.has(res.status) && attempt < MAX_RETRIES - 1) {
        lastErr = new Error(`HTTP ${res.status}`);
        continue;
      }
      return res;
    } catch (err) {
      // Network error (fetch failed, ECONNRESET, etc.) — retry
      lastErr = err;
    }
  }
  throw lastErr;
}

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
    // Disable extended thinking for Qwen/QwQ/DeepSeek/MiniMax when requested.
    // Without this, thinking tokens can consume the entire output budget before JSON is emitted.
    ...(process.env.AGENT_NO_THINKING === '1' && { chat_template_kwargs: { enable_thinking: false } }),
  };

  const requestOpts = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  };

  const apiKey = opts.apiKey ?? config.apiKey;
  if (apiKey) {
    requestOpts.headers.Authorization = `Bearer ${apiKey}`;
    requestOpts.headers['X-API-KEY'] = apiKey;
  }

  const res = await fetchWithRetry(url, requestOpts);

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`LLM request failed (${res.status}): ${text.slice(0, 500)}`);
  }

  const data = await res.json();
  const choice = data.choices?.[0];
  if (!choice) throw new Error('LLM returned no choices');

  // Some thinking/reasoning models return content as an array of blocks
  // (e.g. {type:"thinking", thinking:"..."} + {type:"text", text:"..."})
  // Others separate reasoning into a `reasoning_content` field.
  let content = choice.message?.content;
  if (Array.isArray(content)) {
    // Keep only text blocks; skip thinking/reasoning blocks
    content = content
      .filter(block => block.type === 'text')
      .map(block => block.text || '')
      .join('');
  } else if (!content && choice.message?.reasoning_content) {
    // Fallback: some vLLM builds put the full output (thinking + action) in reasoning_content
    content = choice.message.reasoning_content;
  }

  return {
    content: content || '',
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
