import { setTimeout as sleep } from 'node:timers/promises';
import { decideRetry } from './http-retry-policy.mjs';

const maximumBytes = 2048;

async function readText(response) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > maximumBytes) {
        await reader.cancel();
        throw new RangeError('Workshop response exceeds 2048 bytes');
      }
      text += decoder.decode(value, {stream: true});
    }
  } finally {
    reader.releaseLock();
  }
}

// Deliberately bounded to safe GET requests against an explicit local fixture.
export async function fetchWithBudget(input, {budgetMs, signal: caller, onBackoff = () => {}}) {
  const url = new URL(input);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' ||
      Number(url.port) < 1024 || url.username || url.password) {
    throw new TypeError('An explicit local loopback fixture port is required');
  }
  if (!Number.isInteger(budgetMs) || budgetMs < 1 || budgetMs > 10_000) {
    throw new RangeError('Workshop budget must be 1 to 10000 ms');
  }

  const timeout = new AbortController();
  const signal = caller ? AbortSignal.any([caller, timeout.signal]) : timeout.signal;
  const end = performance.now() + budgetMs;
  const timeoutReason = new DOMException('End-to-end request deadline exceeded', 'TimeoutError');
  const timer = setTimeout(() => timeout.abort(timeoutReason), budgetMs);
  try {
    for (let attempt = 1; ; attempt++) {
      if (performance.now() >= end) timeout.abort(timeoutReason);
      signal.throwIfAborted();
      const response = await fetch(url, {method: 'GET', redirect: 'error', signal});
      const remainingMs = Math.max(0, Math.floor(end - performance.now()));
      const decision = decideRetry({
        method: 'GET', status: response.status, retryAfter: response.headers.get('retry-after'),
        attempt, remainingMs, wallClockMs: Date.now(), jitter: 0,
      });
      if (decision.action !== 'retry') {
        const text = await readText(response);
        if (performance.now() >= end) timeout.abort(timeoutReason);
        signal.throwIfAborted();
        return {status: response.status, text, attempts: attempt};
      }
      // Do not retain an unread error body or start another request while waiting.
      await response.body?.cancel();
      onBackoff({attempt, delayMs: decision.delayMs});
      await sleep(decision.delayMs, undefined, {signal});
    }
  } catch (error) {
    signal.throwIfAborted();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
