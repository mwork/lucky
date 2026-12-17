import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getAutoBlessingLines,
  parseBlessingLines,
  requestBlessingLines,
} from '../src/ui/BlessingApi.js';

test('parseBlessingLines strips fences, numbering and quotes and keeps Chinese lines only', () => {
  const raw = [
    '```text',
    '1. 愿你眼里有光，心中有暖。',
    '2、往后的日子，还长。',
    '- “所求皆如愿，所行化坦途。”',
    'Here is the blessing:',
    '',
    '愿你眼里有光，心中有暖。',
    '这是一句明显超过三十个字的祝福语，不应该被当作文案行保留下来，因为太长了。',
    '```',
  ].join('\n');
  assert.deepEqual(parseBlessingLines(raw), [
    '愿你眼里有光，心中有暖。',
    '往后的日子，还长。',
    '所求皆如愿，所行化坦途。',
  ]);
});

test('parseBlessingLines returns empty for non-string input', () => {
  assert.deepEqual(parseBlessingLines(null), []);
  assert.deepEqual(parseBlessingLines(''), []);
});

test('parseBlessingLines keeps bilingual pairs and normalizes the separator', () => {
  const raw = [
    '1. 愿你眼里有光，心中有暖。｜May your eyes hold light and your heart hold warmth.',
    '2、往后的日子，还长。 | There is still a long road ahead.',
    'Just an English translation line, ignore me.',
    '愿你被岁月温柔以待，',
  ].join('\n');
  assert.deepEqual(parseBlessingLines(raw), [
    '愿你眼里有光，心中有暖。 | May your eyes hold light and your heart hold warmth.',
    '往后的日子，还长。 | There is still a long road ahead.',
    '愿你被岁月温柔以待，',
  ]);
});

function mockSessionStorage(t) {
  const store = new Map();
  globalThis.sessionStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
  };
  t.after(() => { delete globalThis.sessionStorage; });
  return store;
}

function okResponse(lines) {
  return { ok: true, text: async () => lines.join('\n') };
}

test('requestBlessingLines returns parsed lines on success and empty array on failure', async (t) => {
  const lines = await requestBlessingLines({
    fetchImpl: async () => okResponse(['愿星光常伴左右', '愿你被岁月温柔以待']),
  });
  assert.deepEqual(lines, ['愿星光常伴左右', '愿你被岁月温柔以待']);

  assert.deepEqual(await requestBlessingLines({ fetchImpl: async () => ({ ok: false }) }), []);
  assert.deepEqual(await requestBlessingLines({ fetchImpl: async () => { throw new Error('offline'); } }), []);
});

test('requestBlessingLines aborts and falls back when the API is too slow', async () => {
  const slowFetch = (_url, { signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')));
  });
  const started = Date.now();
  const lines = await requestBlessingLines({ fetchImpl: slowFetch, timeoutMs: 30 });
  assert.deepEqual(lines, []);
  assert.ok(Date.now() - started < 2000);
});

test('getAutoBlessingLines caches a fresh result and reuses it unless forced', async (t) => {
  mockSessionStorage(t);
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return okResponse(['第一句祝福', '第二句祝福']);
  };

  const first = await getAutoBlessingLines({ fetchImpl, now: 1000 });
  assert.deepEqual(first, ['第一句祝福', '第二句祝福']);
  assert.equal(calls, 1);

  const cached = await getAutoBlessingLines({ fetchImpl, now: 1000 + 60 * 1000 });
  assert.deepEqual(cached, ['第一句祝福', '第二句祝福']);
  assert.equal(calls, 1);

  const forced = await getAutoBlessingLines({ fetchImpl, force: true, now: 1000 + 60 * 1000 });
  assert.deepEqual(forced, ['第一句祝福', '第二句祝福']);
  assert.equal(calls, 2);
});

test('getAutoBlessingLines falls back to stale cache first, then local default lines', async (t) => {
  const store = mockSessionStorage(t);
  store.set('galaxy_tree_blessing_api_v1', JSON.stringify({ lines: ['上次获取的祝福'], ts: 0 }));
  const failing = async () => ({ ok: false });

  const stale = await getAutoBlessingLines({ fetchImpl: failing, now: 60 * 60 * 1000 });
  assert.deepEqual(stale, ['上次获取的祝福']);

  store.clear();
  const fallback = await getAutoBlessingLines({
    fetchImpl: failing,
    fallbackLines: ['本地默认第一句', '本地默认第二句'],
    now: 1000,
  });
  assert.deepEqual(fallback, ['本地默认第一句', '本地默认第二句']);
});
