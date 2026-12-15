import assert from 'node:assert/strict';
import test from 'node:test';

// A display-only budget; database, transport and security limits are separate.
function previewText(text, limit, Segmenter = globalThis.Intl?.Segmenter) {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError('Invalid limit');
  if (typeof Segmenter !== 'function') return { text, truncated: null };

  let used = 0;
  for (const { index } of new Segmenter(undefined, { granularity: 'grapheme' }).segment(text)) {
    if (used === limit) return { text: text.slice(0, index) + '…', truncated: true };
    used += 1;
  }
  return { text, truncated: false };
}

test('does not split a combining mark or a joined emoji sequence', () => {
  assert.deepEqual(previewText('e\u0301⚙️ ready', 1), { text: 'e\u0301…', truncated: true });
  assert.deepEqual(previewText('👩‍💻 ready', 1), { text: '👩‍💻…', truncated: true });
});

test('counts a regional indicator pair as one cluster and adds no marker at the limit', () => {
  assert.deepEqual(previewText('🇮🇳x', 1), { text: '🇮🇳…', truncated: true });
  assert.deepEqual(previewText('🇮🇳', 1), { text: '🇮🇳', truncated: false });
});

test('handles empty input and a zero budget without accepting invalid limits', () => {
  assert.deepEqual(previewText('', 0), { text: '', truncated: false });
  assert.deepEqual(previewText('x', 0), { text: '…', truncated: true });
  assert.throws(() => previewText('x', -1), RangeError);
  assert.throws(() => previewText('x', 0.5), RangeError);
});

test('leaves text unchanged when accurate segmentation is unavailable', () => {
  assert.deepEqual(previewText('👩‍💻 ready', 1, null), { text: '👩‍💻 ready', truncated: null });
});
