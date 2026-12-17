import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BLESSING_LIBRARY,
  isLegacyChineseLibraryBlessing,
  pickRandomBlessingLines,
} from '../src/config/blessing-library.js';
import { parseBlessingLine } from '../src/config/blessing-format.js';

test('blessing library has multiple distinct sets of readable bilingual lines', () => {
  assert.ok(BLESSING_LIBRARY.length >= 8);
  const seen = new Set();
  for (const set of BLESSING_LIBRARY) {
    assert.ok(set.length >= 6 && set.length <= 8, `set length ${set.length}`);
    for (const line of set) {
      assert.equal(typeof line, 'string');
      const { zh, en } = parseBlessingLine(line);
      assert.ok(zh.length >= 4 && zh.length <= 18, `zh line too long/short: ${zh}`);
      assert.ok(en.length >= 8 && en.length <= 72, `en line too long/short: ${en}`);
      assert.match(en, /[A-Za-z]/);
      // 分享校验每条上限 80 字符，整行（中文 | 英文）不应超限
      assert.ok(Array.from(line).length <= 80, `line exceeds share limit: ${line}`);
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

test('legacy Chinese-only library sets are recognized for auto migration', () => {
  const oldSet = BLESSING_LIBRARY[0].map((line) => parseBlessingLine(line).zh);
  assert.equal(isLegacyChineseLibraryBlessing(oldSet), true);
  assert.equal(isLegacyChineseLibraryBlessing(BLESSING_LIBRARY[0]), false);
  assert.equal(isLegacyChineseLibraryBlessing(['我自己写的祝福']), false);
  assert.equal(isLegacyChineseLibraryBlessing([]), false);
});
