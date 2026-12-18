import assert from 'node:assert/strict';
import test from 'node:test';
import { ThemeRotation, THEME_ROTATION_INTERVAL_MS } from '../src/ui/ThemeRotation.js';

const ORDER = ['a', 'b', 'c'];

function createHarness({ blocked = false } = {}) {
  const timers = new Map();
  const cycles = [];
  let seq = 0;
  let blockedNow = blocked;
  const rotation = new ThemeRotation({
    order: ORDER,
    intervalMs: THEME_ROTATION_INTERVAL_MS,
    onCycle: (id) => cycles.push(id),
    isBlocked: () => blockedNow,
    setTimer: (fn, ms) => {
      const id = ++seq;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimer: (id) => timers.delete(id),
  });
  return {
    rotation,
    cycles,
    setBlocked(value) { blockedNow = value; },
    pending() { return timers.size; },
    tick(ms = THEME_ROTATION_INTERVAL_MS) {
      const entries = [...timers.entries()];
      timers.clear();
      for (const [, timer] of entries) timer.fn();
    },
  };
}

test('轮询默认间隔为 30 秒', () => {
  assert.equal(THEME_ROTATION_INTERVAL_MS, 30000);
});

test('每隔一个间隔切到下一种配色，走完一轮后回到第一种', () => {
  const { rotation, cycles, tick } = createHarness();
  rotation.start();
  tick();
  tick();
  tick();
  assert.deepEqual(cycles, ['b', 'c', 'a']);
});

test('手动选过配色后从该配色继续轮询，并重新开始计时', () => {
  const { rotation, cycles, tick } = createHarness();
  rotation.start();
  rotation.setCurrent('c');
  tick();
  assert.deepEqual(cycles, ['a']);
  assert.equal(rotation.currentId, 'a');
});

test('setCurrent 忽略未知配色，保留当前轮询位置', () => {
  const { rotation, cycles, tick } = createHarness();
  rotation.start();
  rotation.setCurrent('unknown');
  tick();
  assert.deepEqual(cycles, ['b']);
});

test('被阻塞时跳过本次切换，等下一轮再切', () => {
  const { rotation, cycles, setBlocked, tick } = createHarness();
  rotation.start();
  setBlocked(true);
  tick();
  assert.deepEqual(cycles, []);
  setBlocked(false);
  tick();
  assert.deepEqual(cycles, ['b']);
});

test('stop 之后不再切换，start 之后恢复', () => {
  const { rotation, cycles, pending, tick } = createHarness();
  rotation.start();
  assert.equal(pending(), 1);
  rotation.stop();
  assert.equal(pending(), 0);
  tick();
  assert.deepEqual(cycles, []);
  rotation.start();
  tick();
  assert.deepEqual(cycles, ['b']);
});

test('toggle 在开启与暂停之间切换', () => {
  const { rotation } = createHarness();
  assert.equal(rotation.toggle(), true);
  assert.equal(rotation.enabled, true);
  assert.equal(rotation.toggle(), false);
  assert.equal(rotation.enabled, false);
});

test('空主题列表时启动无效，不会报错', () => {
  const rotation = new ThemeRotation({ order: [] });
  rotation.start();
  assert.equal(rotation.enabled, false);
});
