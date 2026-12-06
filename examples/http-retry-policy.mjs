// A deterministic HTTP retry decision for a synthetic client workshop.
// This module does not send requests, sleep, follow redirects, or retry by itself.
const replayableMethods = new Set(['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE']);
const retryableStatuses = new Set([429, 502, 503, 504]);
const imfFixdate = /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), [0-9]{2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) [0-9]{4} [0-9]{2}:[0-9]{2}:[0-9]{2} GMT$/;
const stop = reason => ({ action: 'stop', reason });

function parseRetryAfter(raw, wallClockMs) {
  if (raw == null) return 0; // optional response header not present
  const value = raw.trim();
  if (/^[0-9]+$/.test(value)) return Number(value) * 1000;
  if (!imfFixdate.test(value)) return null;
  const deadline = Date.parse(value);
  if (!Number.isFinite(deadline) || new Date(deadline).toUTCString() !== value) return null;
  return Math.max(0, deadline - wallClockMs);
}

export function decideRetry({
  method,
  status,
  retryAfter = null,
  idempotencyKey = null,
  enforcesIdempotencyKey = false,
  attempt,
  maxAttempts = 3,
  remainingMs,
  wallClockMs,
  jitter,
}) {
  // The caller supplies monotonic time remaining, wall time for HTTP-date and a jitter sample.
  if (typeof method !== 'string' || !Number.isInteger(status) || status < 100 || status > 599 ||
      (retryAfter !== null && typeof retryAfter !== 'string') ||
      !Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10 ||
      !Number.isInteger(attempt) || attempt < 1 || attempt > maxAttempts ||
      !Number.isSafeInteger(remainingMs) || remainingMs < 0 ||
      !Number.isSafeInteger(wallClockMs) || wallClockMs < 0 ||
      !Number.isFinite(jitter) || jitter < 0 || jitter >= 1) {
    return stop('invalid evidence');
  }
  const contractReplay = ['POST', 'PATCH'].includes(method) && enforcesIdempotencyKey === true &&
    typeof idempotencyKey === 'string' && idempotencyKey.trim() !== '';
  if (!replayableMethods.has(method) && !contractReplay) return stop('request is not safe to replay');
  if (!retryableStatuses.has(status)) return stop('status is outside this retry policy');
  if (attempt === maxAttempts) return stop('attempt budget exhausted');

  const minimumDelay = parseRetryAfter(retryAfter, wallClockMs);
  if (minimumDelay === null) return stop('cannot interpret Retry-After');
  const backoffCap = Math.min(100 * (2 ** (attempt - 1)), 2000);
  const backoffDelay = Math.floor(jitter * (backoffCap + 1));
  const delayMs = Math.max(minimumDelay, backoffDelay);
  // Reserve one 100 ms attempt for this example rather than scheduling a retry at the deadline.
  if (delayMs + 100 > remainingMs) return stop('not enough time for another attempt');

  return { action: 'retry', delayMs };
}
