import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GESTURE_ACTIONS,
  GESTURE_CONFIG,
  GestureRecognizer,
  TouchGestureController,
  resolveGestureCommand,
} from '../src/interaction/TouchGestureController.js';

test('resolves each gesture action to a scene command and rejects unknown gestures', () => {
  for (const action of GESTURE_ACTIONS) {
    const resolved = resolveGestureCommand({
      type: action.type,
      fingers: action.fingers,
      direction: action.direction,
    });
    assert.equal(resolved?.id, action.command.id, action.label);
    assert.equal(resolved?.gestureLabel, action.label);
    assert.equal(resolved?.gestureType, action.type);
  }
  assert.equal(resolveGestureCommand({ type: 'swipe', fingers: 2, direction: 'up' })?.id, 'mode-tree');
  assert.equal(resolveGestureCommand({ type: 'swipe', fingers: 2, direction: 'down' })?.id, 'mode-scatter');
  assert.equal(resolveGestureCommand({ type: 'swipe', fingers: 2, direction: 'left' })?.id, 'prev-theme');
  assert.equal(resolveGestureCommand({ type: 'swipe', fingers: 2, direction: 'right' })?.id, 'next-theme');
  assert.equal(resolveGestureCommand({ type: 'swipe', fingers: 3, direction: 'down' })?.id, 'stop-fireworks');
  assert.equal(resolveGestureCommand({ type: 'swipe', fingers: 3, direction: 'left' })?.id, 'next-track');
  assert.equal(resolveGestureCommand({ type: 'swipe', fingers: 3, direction: 'right' })?.id, 'music-toggle');
  assert.equal(resolveGestureCommand({ type: 'swipe', fingers: 4, direction: 'up' })?.id, 'reset-view');
  assert.equal(resolveGestureCommand({ type: 'swipe', fingers: 4, direction: 'down' })?.id, 'replay-intro');
  assert.equal(resolveGestureCommand({ type: 'swipe', fingers: 4, direction: 'left' })?.id, 'pause-rotate');
  assert.equal(resolveGestureCommand({ type: 'swipe', fingers: 4, direction: 'right' })?.id, 'start-rotate');
  assert.equal(resolveGestureCommand({ type: 'longpress', fingers: 1 })?.id, 'fireworks');
  assert.equal(resolveGestureCommand({ type: 'swipe', fingers: 1, direction: 'up' }), null);
  assert.equal(resolveGestureCommand({ type: 'swipe', fingers: 5, direction: 'up' }), null);
  assert.equal(resolveGestureCommand({ type: 'swipe', fingers: 2, direction: 'diagonal' }), null);
  assert.equal(resolveGestureCommand(), null);
});

function createRecognizer() {
  const events = [];
  let now = 0;
  const recognizer = new GestureRecognizer({
    onGesture: (gesture) => events.push(gesture),
    now: () => now,
  });
  return {
    recognizer,
    events,
    setNow(value) { now = value; },
    advance(ms) { now += ms; },
  };
}

test('long press fires once after threshold when the finger stays still', () => {
  const { recognizer, events, setNow } = createRecognizer();
  recognizer.pointerDown({ id: 1, x: 100, y: 100 });
  setNow(GESTURE_CONFIG.longPressMs - 50);
  assert.equal(recognizer.tick(), false);
  setNow(GESTURE_CONFIG.longPressMs);
  assert.equal(recognizer.tick(), true);
  assert.deepEqual(events, [{ type: 'longpress', fingers: 1, direction: '' }]);
  assert.equal(recognizer.tick(), false);
  recognizer.pointerUp({ id: 1 });
  assert.equal(events.length, 1);
});

test('long press is cancelled by movement, a second finger, early release or cancel', () => {
  // 移动超过阈值
  {
    const { recognizer, events, setNow } = createRecognizer();
    recognizer.pointerDown({ id: 1, x: 100, y: 100 });
    recognizer.pointerMove({ id: 1, x: 100 + GESTURE_CONFIG.longPressMovePx + 4, y: 100 });
    setNow(800);
    assert.equal(recognizer.tick(), false);
    recognizer.pointerUp({ id: 1 });
    assert.equal(events.length, 0);
  }
  // 小范围抖动仍算长按
  {
    const { recognizer, events, setNow } = createRecognizer();
    recognizer.pointerDown({ id: 1, x: 100, y: 100 });
    recognizer.pointerMove({ id: 1, x: 105, y: 103 });
    setNow(660);
    assert.equal(recognizer.tick(), true);
    assert.equal(events.length, 1);
  }
  // 中途加入第二根手指
  {
    const { recognizer, events, setNow } = createRecognizer();
    recognizer.pointerDown({ id: 1, x: 100, y: 100 });
    setNow(200);
    recognizer.pointerDown({ id: 2, x: 180, y: 100 });
    setNow(800);
    assert.equal(recognizer.tick(), false);
    assert.equal(events.length, 0);
  }
  // 未到时间就抬手
  {
    const { recognizer, events, setNow } = createRecognizer();
    recognizer.pointerDown({ id: 1, x: 100, y: 100 });
    setNow(300);
    recognizer.pointerUp({ id: 1 });
    setNow(900);
    assert.equal(recognizer.tick(), false);
    assert.equal(events.length, 0);
  }
  // 按住到时间后在抬手时补发一次
  {
    const { recognizer, events, setNow } = createRecognizer();
    recognizer.pointerDown({ id: 1, x: 100, y: 100 });
    setNow(700);
    recognizer.pointerUp({ id: 1 });
    assert.equal(events.length, 1);
    assert.equal(events[0].type, 'longpress');
  }
  // pointercancel 不补发
  {
    const { recognizer, events, setNow } = createRecognizer();
    recognizer.pointerDown({ id: 1, x: 100, y: 100 });
    setNow(700);
    recognizer.pointerUp({ id: 1, cancelled: true });
    assert.equal(events.length, 0);
  }
});

function swipeWith(fingers, dx, dy) {
  const { recognizer, events, setNow } = createRecognizer();
  for (let i = 0; i < fingers; i += 1) {
    recognizer.pointerDown({ id: i + 1, x: 200 + i * 40, y: 300 });
  }
  // 分几步移动，同步平移所有手指
  for (let step = 1; step <= 3; step += 1) {
    for (let i = 0; i < fingers; i += 1) {
      recognizer.pointerMove({
        id: i + 1,
        x: 200 + i * 40 + (dx * step) / 3,
        y: 300 + (dy * step) / 3,
      });
    }
    setNow(step * 100);
  }
  for (let i = 0; i < fingers; i += 1) recognizer.pointerUp({ id: i + 1 });
  return events;
}

test('two three and four finger swipes resolve in all four directions', () => {
  const expected = {
    2: { up: 'mode-tree', down: 'mode-scatter', left: 'prev-theme', right: 'next-theme' },
    3: { up: 'fireworks', down: 'stop-fireworks', left: 'next-track', right: 'music-toggle' },
    4: { up: 'reset-view', down: 'replay-intro', left: 'pause-rotate', right: 'start-rotate' },
  };
  const deltas = {
    up: [0, -GESTURE_CONFIG.swipeMinDistancePx - 12],
    down: [0, GESTURE_CONFIG.swipeMinDistancePx + 12],
    left: [-GESTURE_CONFIG.swipeMinDistancePx - 12, 0],
    right: [GESTURE_CONFIG.swipeMinDistancePx + 12, 0],
  };
  for (const fingers of [2, 3, 4]) {
    for (const direction of ['up', 'down', 'left', 'right']) {
      const events = swipeWith(fingers, deltas[direction][0], deltas[direction][1]);
      assert.equal(events.length, 1, `${fingers} finger ${direction}`);
      assert.deepEqual(events[0], { type: 'swipe', fingers, direction });
      assert.equal(resolveGestureCommand(events[0])?.id, expected[fingers][direction]);
    }
  }
});

test('swipe fires only once per continuous gesture and ignores tiny or slow drags', () => {
  const { recognizer, events, setNow } = createRecognizer();
  recognizer.pointerDown({ id: 1, x: 200, y: 300 });
  recognizer.pointerDown({ id: 2, x: 260, y: 300 });
  // 少量移动不触发
  recognizer.pointerMove({ id: 1, x: 200, y: 280 });
  recognizer.pointerMove({ id: 2, x: 260, y: 280 });
  assert.equal(events.length, 0);
  // 越过阈值触发一次
  recognizer.pointerMove({ id: 1, x: 200, y: 220 });
  recognizer.pointerMove({ id: 2, x: 260, y: 220 });
  assert.equal(events.length, 1);
  assert.equal(events[0].direction, 'up');
  // 继续滑动不重复触发
  recognizer.pointerMove({ id: 1, x: 200, y: 140 });
  recognizer.pointerMove({ id: 2, x: 260, y: 140 });
  assert.equal(events.length, 1);

  // 超时后的缓慢滑动不触发
  const slow = createRecognizer();
  slow.recognizer.pointerDown({ id: 1, x: 200, y: 300 });
  slow.recognizer.pointerDown({ id: 2, x: 260, y: 300 });
  slow.setNow(GESTURE_CONFIG.swipeMaxDurationMs + 100);
  slow.recognizer.pointerMove({ id: 1, x: 200, y: 200 });
  slow.recognizer.pointerMove({ id: 2, x: 260, y: 200 });
  assert.equal(slow.events.length, 0);
});

test('lifting or adding a finger mid-sequence blocks stray commands until all fingers are up', () => {
  const { recognizer, events, setNow } = createRecognizer();
  recognizer.pointerDown({ id: 1, x: 200, y: 300 });
  recognizer.pointerDown({ id: 2, x: 260, y: 300 });
  recognizer.pointerDown({ id: 3, x: 320, y: 300 });
  // 一根手指先抬起
  recognizer.pointerUp({ id: 3 });
  // 剩余两根继续滑动也不触发
  setNow(200);
  recognizer.pointerMove({ id: 1, x: 200, y: 200 });
  recognizer.pointerMove({ id: 2, x: 260, y: 200 });
  assert.equal(events.length, 0);
  recognizer.pointerUp({ id: 1 });
  recognizer.pointerUp({ id: 2 });

  // 全部抬起后重新开始正常识别
  setNow(300);
  recognizer.pointerDown({ id: 10, x: 200, y: 300 });
  recognizer.pointerDown({ id: 11, x: 260, y: 300 });
  recognizer.pointerMove({ id: 10, x: 200, y: 220 });
  recognizer.pointerMove({ id: 11, x: 260, y: 220 });
  assert.equal(events.length, 1);
  assert.equal(events[0].fingers, 2);

  // 第五根手指：本轮不识别
  const five = createRecognizer();
  for (let i = 0; i < 5; i += 1) five.recognizer.pointerDown({ id: i + 1, x: 100 + i * 50, y: 300 });
  for (let i = 0; i < 5; i += 1) five.recognizer.pointerMove({ id: i + 1, x: 100 + i * 50, y: 200 });
  assert.equal(five.events.length, 0);
});

test('adding a third finger re-baselines the swipe and ignores mouse pointers', () => {
  const { recognizer, events } = createRecognizer();
  recognizer.pointerDown({ id: 1, x: 200, y: 300, pointerType: 'mouse' });
  assert.equal(recognizer.pointers.size, 0);

  recognizer.pointerDown({ id: 1, x: 200, y: 300, pointerType: 'touch' });
  recognizer.pointerDown({ id: 2, x: 260, y: 300, pointerType: 'touch' });
  recognizer.pointerMove({ id: 1, x: 200, y: 270 });
  recognizer.pointerMove({ id: 2, x: 260, y: 270 });
  assert.equal(events.length, 0);
  // 第三根手指加入，基线重置
  recognizer.pointerDown({ id: 3, x: 320, y: 270, pointerType: 'touch' });
  recognizer.pointerMove({ id: 1, x: 200, y: 200 });
  recognizer.pointerMove({ id: 2, x: 260, y: 200 });
  recognizer.pointerMove({ id: 3, x: 320, y: 200 });
  assert.equal(events.length, 1);
  assert.deepEqual(events[0], { type: 'swipe', fingers: 3, direction: 'up' });
});

function createFakeTarget() {
  const listeners = new Map();
  return {
    listeners,
    addEventListener(type, fn, options) {
      listeners.set(type, { fn, options });
    },
    removeEventListener(type, fn) {
      if (listeners.get(type)?.fn === fn) listeners.delete(type);
    },
    dispatch(type, event) {
      const entry = listeners.get(type);
      if (!entry) return;
      entry.fn(event);
    },
  };
}

function createFakeTimers() {
  const timers = new Map();
  let idSeq = 1;
  return {
    timers,
    setTimer(fn, ms) {
      const id = idSeq++;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimer(id) {
      timers.delete(id);
    },
    flushByDelay(ms) {
      for (const [id, timer] of [...timers]) {
        if (timer.ms !== ms) continue;
        timers.delete(id);
        timer.fn();
      }
    },
  };
}

test('controller binds pointer events, requires canvas target and emits resolved commands', () => {
  const target = createFakeTarget();
  const canvas = { id: 'scene' };
  const timers = createFakeTimers();
  const commands = [];
  let now = 0;
  const controller = new TouchGestureController({
    target,
    canvas,
    onCommand: (command) => commands.push(command),
    now: () => now,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  controller.start();
  assert.equal(target.listeners.get('pointerdown')?.options?.capture, true);
  assert.equal(target.listeners.get('pointermove')?.options?.capture, true);
  assert.equal(target.listeners.get('pointerup')?.options?.capture, true);
  assert.equal(target.listeners.get('pointercancel')?.options?.capture, true);

  // 非画布起点：忽略
  target.dispatch('pointerdown', { target: { id: 'toolbar' }, pointerId: 1, pointerType: 'touch', clientX: 10, clientY: 10 });
  assert.equal(timers.timers.size, 0);
  // 鼠标：忽略
  target.dispatch('pointerdown', { target: canvas, pointerId: 1, pointerType: 'mouse', clientX: 10, clientY: 10 });
  assert.equal(timers.timers.size, 0);

  // 触摸长按：定时器到点后发出指令
  target.dispatch('pointerdown', { target: canvas, pointerId: 1, pointerType: 'touch', clientX: 10, clientY: 10 });
  assert.equal(timers.timers.size, 1);
  assert.equal([...timers.timers.values()][0].ms, GESTURE_CONFIG.longPressMs);
  now = GESTURE_CONFIG.longPressMs + 10;
  timers.flushByDelay(GESTURE_CONFIG.longPressMs);
  assert.equal(commands.length, 1);
  assert.equal(commands[0].id, 'fireworks');
  assert.equal(commands[0].gestureLabel, '单指长按');
  assert.equal(commands[0].gestureType, 'longpress');
  target.dispatch('pointerup', { target: canvas, pointerId: 1, pointerType: 'touch' });
  assert.equal(commands.length, 1);

  // 双指右滑 → 下一主题
  now = 1000;
  target.dispatch('pointerdown', { target: canvas, pointerId: 2, pointerType: 'touch', clientX: 200, clientY: 300 });
  target.dispatch('pointerdown', { target: canvas, pointerId: 3, pointerType: 'touch', clientX: 260, clientY: 300 });
  assert.equal(timers.timers.size, 0);
  target.dispatch('pointermove', { pointerId: 2, clientX: 280, clientY: 300 });
  target.dispatch('pointermove', { pointerId: 3, clientX: 340, clientY: 300 });
  assert.equal(commands.length, 2);
  assert.equal(commands[1].id, 'next-theme');
  assert.equal(commands[1].gestureLabel, '双指右滑');
  assert.equal(commands[1].direction, 'right');

  // stop 后移除监听并清掉未触发的长按定时器
  target.dispatch('pointerup', { pointerId: 2 });
  target.dispatch('pointerup', { pointerId: 3 });
  target.dispatch('pointerdown', { target: canvas, pointerId: 4, pointerType: 'touch', clientX: 50, clientY: 50 });
  assert.equal(timers.timers.size, 1);
  controller.stop();
  assert.equal(timers.timers.size, 0);
  assert.equal(target.listeners.size, 0);
  target.dispatch('pointerdown', { target: canvas, pointerId: 5, pointerType: 'touch', clientX: 50, clientY: 50 });
  assert.equal(commands.length, 2);
});

test('controller honours shouldIgnore and rotates swipe direction for landscape-rotated pages', () => {
  const target = createFakeTarget();
  const canvas = { id: 'scene' };
  const timers = createFakeTimers();
  const commands = [];
  let ignored = true;
  const controller = new TouchGestureController({
    target,
    canvas,
    shouldIgnore: () => ignored,
    mapPoint: (x, y) => ({ x: y, y: -x }),
    onCommand: (command) => commands.push(command),
    now: () => 0,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  controller.start();

  target.dispatch('pointerdown', { target: canvas, pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100 });
  assert.equal(controller.recognizer.pointers.size, 0);
  ignored = false;

  // 页面横屏旋转后：屏幕上向右滑 = 界面内向上滑 → 圣诞树
  target.dispatch('pointerdown', { target: canvas, pointerId: 1, pointerType: 'touch', clientX: 200, clientY: 300 });
  target.dispatch('pointerdown', { target: canvas, pointerId: 2, pointerType: 'touch', clientX: 200, clientY: 360 });
  target.dispatch('pointermove', { pointerId: 1, clientX: 270, clientY: 300 });
  target.dispatch('pointermove', { pointerId: 2, clientX: 270, clientY: 360 });
  assert.equal(commands.length, 1);
  assert.equal(commands[0].id, 'mode-tree');
  assert.equal(commands[0].direction, 'up');
});
