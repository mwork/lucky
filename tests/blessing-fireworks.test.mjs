import assert from 'node:assert/strict';
import test from 'node:test';
import { BlessingFinale } from '../src/ui/BlessingFinale.js';
import { Controls } from '../src/ui/Controls.js';
import { sanitizeManifest } from '../supabase/functions/tree-share/validation.mjs';

test('keeps optional firework text in shared blessings and bounds both fields', () => {
  const shareId = '12345678-1234-4123-8123-123456789abc';
  const blessing = { to: '给你', lines: ['圣诞快乐'] };
  const manifest = { photos: [], files: [], blessing };
  assert.deepEqual(sanitizeManifest(manifest, shareId).blessing, blessing);

  manifest.blessing = {
    ...blessing,
    sender: '  小雪  ',
    fireworkText: '  愿你 天天开心' + '！'.repeat(24),
  };
  assert.deepEqual(sanitizeManifest(manifest, shareId).blessing, {
    ...blessing,
    sender: '小雪',
    fireworkText: ('愿你 天天开心' + '！'.repeat(24)).slice(0, 24),
  });

  manifest.blessing = { ...blessing, sender: '雪'.repeat(20), fireworkText: ' ' };
  assert.deepEqual(sanitizeManifest(manifest, shareId).blessing, {
    ...blessing,
    sender: '雪'.repeat(16),
  });
});

test('the show without photos mixes single and consecutive bursts half a second apart', (t) => {
  t.mock.method(Math, 'random', () => 0.5);
  const noop = () => {};
  let frame;
  globalThis.requestAnimationFrame = (render) => { frame = render; return 1; };
  globalThis.cancelAnimationFrame = () => { frame = null; };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });

  for (const [width, height, count, minRadius] of [[390, 844, 8, 90], [1280, 720, 10, 155]]) {
    let now = 0;
    let radius = 0;
    const flashes = new Map();
    const ctx = {
      createRadialGradient: () => ({ addColorStop: noop }),
      measureText: () => ({ width: 30 }),
      getImageData: () => ({ data: [] }),
      setTransform: noop, clearRect: noop, fillRect: noop, fillText: noop, strokeText: noop,
      beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop,
      drawImage(_sprite, left, top, diameter) {
        const x = Math.round(left + diameter / 2);
        const y = Math.round(top + diameter / 2);
        if (diameter >= 40 && !flashes.has(`${x},${y}`)) flashes.set(`${x},${y}`, { x, y, now });
        if (now === 1080 && this.strokeStyle === '#ffc877') {
          const first = flashes.values().next().value;
          radius = Math.max(radius, Math.hypot(x - first.x, y - first.y));
        }
      },
    };
    const canvas = { getContext: () => ctx, setAttribute: noop };
    globalThis.window = { innerWidth: width, innerHeight: height, matchMedia: () => ({ matches: false }) };
    globalThis.document = { createElement: () => canvas };
    const finale = new BlessingFinale(canvas, () => ({ accent: '#ffd082', textColor: '#fff7e2' }));
    const complete = t.mock.fn();
    Controls.prototype.playFireworksWithoutPhotos.call({ finale, blessing: {} }, complete);

    for (; frame && now <= 15000; now += 40) frame(now);

    const sideBursts = [...flashes.values()].filter((flash) => flash.x !== width / 2);
    assert.equal(sideBursts.length, count);
    assert.ok(radius > minRadius, `Burst radius ${radius} should exceed ${minRadius}`);
    for (let index = 1; index < sideBursts.length; index++) {
      const gap = sideBursts[index].now - sideBursts[index - 1].now;
      assert.ok(gap >= 460 && gap <= 540, `Unexpected gap of ${gap} ms`);
    }
    const sides = sideBursts.map(({ x }) => x < width / 2 ? 'L' : 'R').join('');
    for (const pattern of ['LL', 'RR', 'LRL', 'RLR']) {
      assert.ok(sides.includes(pattern), `Missing ${pattern} in ${sides}`);
    }
    assert.equal(complete.mock.callCount(), 1);
  }
});

function mockOpening(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const element = () => {
    const el = {
      children: [],
      textContent: '',
      classList: { add: t.mock.fn(), remove() {}, toggle() {}, contains: () => true },
      appendChild(child) { this.children.push(child); },
      replaceChildren(child) { this.children = child ? [child] : []; },
      remove() {},
    };
    let html = '';
    Object.defineProperty(el, 'innerHTML', {
      get: () => html,
      set(value) { html = value; if (!value) this.children = []; },
    });
    return el;
  };
  globalThis.document = { createElement: element };
  globalThis.localStorage = { getItem: () => null };
  globalThis.requestAnimationFrame = () => {};
  t.after(() => {
    delete globalThis.document;
    delete globalThis.localStorage;
    delete globalThis.requestAnimationFrame;
  });

  return Object.assign(Object.create(Controls.prototype), {
    blessing: { to: '致 亲爱的你', lines: ['第一行', '第二行', '第三行'] },
    blessingModal: element(),
    introPoetry: element(),
    poetryLinesEl: element(),
    poetryRunId: 0,
    poetryTimers: [],
    experience: {
      mode: 'TREE', photoFireworks: { playing: false }, cancelCountdown() {},
      photoWall: { items: [] },
      startCountdown: t.mock.fn(), startPhotoFireworks: t.mock.fn(),
    },
    finale: { cancel() {}, play: t.mock.fn() },
    _preloadBlessingFonts: async () => true,
    _waitForBlessingFonts: async () => true,
  });
}

function advanceLine(t) {
  // 下一行的定时器在 tick 过程中创建，分两次推进
  t.mock.timers.tick(3000);
  t.mock.timers.tick(1);
}

test('桌面歌词一次只显示一行，逐行播完不循环', async (t) => {
  const controls = mockOpening(t);
  await controls.playIntroPoetry();

  assert.equal(controls.poetryLinesEl.children.length, 1);
  assert.equal(controls.poetryLinesEl.children[0].textContent, '第一行');
  advanceLine(t);
  assert.equal(controls.poetryLinesEl.children[0].textContent, '第二行');
  advanceLine(t);
  assert.equal(controls.poetryLinesEl.children[0].textContent, '第三行');
  // 播完最后一行后淡出，不再回到第一行
  advanceLine(t);
  const startedFading = controls.introPoetry.classList.add.mock.calls
    .some((call) => call.arguments[0] === 'is-fading');
  assert.equal(startedFading, true);
  assert.equal(controls.poetryLinesEl.children[0].textContent, '第三行');
  // 淡出 3 秒后清空并隐藏
  t.mock.timers.tick(3000);
  t.mock.timers.tick(1);
  assert.equal(controls.poetryLinesEl.children.length, 0);
  assert.equal(controls.finale.play.mock.callCount(), 0);
});

test('祝福按行过滤空行，首行出现后结束开场播放状态，播完不阻塞工具栏', async (t) => {
  const controls = mockOpening(t);
  controls.blessing = { to: '', lines: ['愿安好', '', '再相逢'] };
  const playback = [];
  controls.onOpeningPlaybackChange = () => playback.push(controls.openingPlaying);
  await controls.playIntroPoetry();

  assert.equal(controls.poetryLinesEl.children.length, 1);
  assert.equal(controls.poetryLinesEl.children[0].textContent, '愿安好');
  advanceLine(t);
  assert.equal(controls.poetryLinesEl.children[0].textContent, '再相逢');
  t.mock.timers.tick(9000);
  assert.equal(controls.finale.play.mock.callCount(), 0);
  assert.deepEqual(playback, [true, false]);
});

test('中英对照祝福在中文下方渲染英文小字', async (t) => {
  const controls = mockOpening(t);
  controls.blessing = { to: '', lines: ['愿你眼里有光。 | May your eyes hold light.'] };
  await controls.playIntroPoetry();

  const line = controls.poetryLinesEl.children[0];
  assert.equal(line.children.length, 2);
  assert.equal(line.children[0].className, 'poetry-line-zh');
  assert.equal(line.children[0].textContent, '愿你眼里有光。');
  assert.equal(line.children[1].className, 'poetry-line-en');
  assert.equal(line.children[1].textContent, 'May your eyes hold light.');
});

test('取消开场会停止逐行播放并清空祝福', async (t) => {
  const controls = mockOpening(t);
  const playback = [];
  controls.onOpeningPlaybackChange = () => playback.push(controls.openingPlaying);
  await controls.playIntroPoetry();
  controls.cancelIntroPoetry();
  const cleared = controls.poetryLinesEl.children.length === 0;
  t.mock.timers.tick(9000);
  assert.equal(cleared, true);
  assert.equal(controls.poetryLinesEl.children.length, 0);
  assert.deepEqual(playback, [true, false]);
  assert.equal(controls.finale.play.mock.callCount(), 0);
});
