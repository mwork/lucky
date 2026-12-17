import assert from 'node:assert/strict';
import test from 'node:test';
import { BLESSING_LIBRARY, pickRandomBlessingLines } from '../src/config/blessing-library.js';

test('blessing library has multiple distinct sets of readable lines', () => {
  assert.ok(BLESSING_LIBRARY.length >= 8);
  const seen = new Set();
  for (const set of BLESSING_LIBRARY) {
    assert.ok(set.length >= 6 && set.length <= 8, `set length ${set.length}`);
    for (const line of set) {
      assert.equal(typeof line, 'string');
      assert.ok(line.length >= 4 && line.length <= 18, `line too long/short: ${line}`);
    }
    const key = set.join('\n');
    assert.equal(seen.has(key), false, 'duplicate blessing set');
    seen.add(key);
  }
});

test('pickRandomBlessingLines avoids the current text and stays deterministic with injected random', () => {
  const first = BLESSING_LIBRARY[0].join('\n');
  const picked = pickRandomBlessingLines(first, () => 0);
  assert.notEqual(picked.join('\n'), first);
  assert.deepEqual(picked, [...BLESSING_LIBRARY[1]]);

  const last = pickRandomBlessingLines('', () => 0.999);
  assert.deepEqual(last, [...BLESSING_LIBRARY[BLESSING_LIBRARY.length - 1]]);

  // 返回副本，外部修改不影响库
  picked[0] = 'changed';
  assert.notEqual(BLESSING_LIBRARY[1][0], 'changed');
});

test('pickRandomBlessingLines still returns a set when all lines match the avoided text', () => {
  const only = pickRandomBlessingLines('不存在的文案', () => 0);
  assert.ok(only.length >= 6);
  assert.equal(only.join('\n'), BLESSING_LIBRARY[0].join('\n'));
});
