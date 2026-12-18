import assert from 'node:assert/strict';
import test from 'node:test';
import { matchVoiceCommand, VoiceController } from '../src/interaction/VoiceController.js';

test('matches Chinese voice commands to scene actions', () => {
  const cases = [
    ['放烟花！', 'fireworks'],
    ['帮我停止烟花', 'stop-fireworks'],
    ['变成圣诞树', 'mode-tree'],
    ['圣诞树', 'mode-tree'],
    ['星云', 'mode-scatter'],
    ['星云散开', 'mode-scatter'],
    ['暂停旋转', 'pause-rotate'],
    ['继续旋转', 'start-rotate'],
    ['重置视角', 'reset-view'],
    ['重播开场', 'replay-intro'],
    ['切歌', 'next-track'],
    ['暂停音乐', 'music-off'],
    ['播放音乐', 'music-on'],
    ['打开照片', 'open-photos'],
    ['关闭照片', 'close-photos'],
    ['编辑祝福', 'open-blessing'],
    ['换主题', 'next-theme'],
    ['关闭语音', 'stop-voice'],
    ['开始轮播', 'start-theme-rotation'],
    ['开启配色轮播', 'start-theme-rotation'],
    ['停止轮播', 'stop-theme-rotation'],
    ['暂停配色轮播', 'stop-theme-rotation'],
  ];
  for (const [phrase, id] of cases) {
    assert.equal(matchVoiceCommand(phrase)?.id, id, phrase);
  }
  assert.equal(matchVoiceCommand('把主题换成紫色')?.themeId, 'violetNebula');
  assert.equal(matchVoiceCommand('换成冰蓝极光')?.themeId, 'auroraIce');
  assert.equal(matchVoiceCommand('你好'), null);
  assert.equal(matchVoiceCommand(''), null);
});

function createFakeRecognition() {
  const instances = [];
  class FakeRecognition {
    constructor() {
      this.started = false;
      this.starts = 0;
      this.aborted = false;
      instances.push(this);
    }
    start() {
      this.started = true;
      this.starts += 1;
      this.onstart?.();
    }
    abort() {
      this.aborted = true;
      this.onend?.();
    }
    emitResult(transcript, isFinal = true) {
      this.onresult?.({
        resultIndex: 0,
        results: [{ isFinal, 0: { transcript } }],
      });
    }
  }
  return { FakeRecognition, instances };
}

test('starts listening, dispatches matched commands and deduplicates repeats', async () => {
  const { FakeRecognition, instances } = createFakeRecognition();
  let clock = 1000;
  const states = [];
  const transcripts = [];
  const commands = [];
  const voice = new VoiceController({
    recognitionCtor: FakeRecognition,
    now: () => clock,
    onStateChange: (state) => states.push(state),
    onTranscript: (payload) => transcripts.push(payload),
    onCommand: (command) => commands.push(command),
  });

  await voice.start();
  assert.equal(instances.length, 1);
  assert.equal(instances[0].lang, 'zh-CN');
  assert.equal(instances[0].continuous, true);
  assert.equal(voice.isActive, true);
  assert.equal(states.at(-1).active, true);

  instances[0].emitResult('放烟花', false);
  assert.equal(commands.length, 0);
  assert.equal(transcripts.at(-1).final, false);

  instances[0].emitResult('放烟花', true);
  assert.deepEqual(commands.map((c) => c.id), ['fireworks']);

  clock += 600;
  instances[0].emitResult('放烟花', true);
  assert.equal(commands.length, 1);

  clock += 700;
  instances[0].emitResult('暂停音乐', true);
  assert.deepEqual(commands.map((c) => c.id), ['fireworks', 'music-off']);

  voice.stop();
  assert.equal(voice.isActive, false);
  assert.equal(instances[0].aborted, true);
  assert.equal(states.at(-1).active, false);
});

test('reports permission errors and stops cleanly', async () => {
  const { FakeRecognition, instances } = createFakeRecognition();
  const states = [];
  const voice = new VoiceController({
    recognitionCtor: FakeRecognition,
    onStateChange: (state) => states.push(state),
  });
  await voice.start();
  instances[0].onerror({ error: 'not-allowed' });
  assert.equal(voice.isActive, false);
  assert.equal(voice.enabled, false);
  assert.match(states.at(-1).error, /麦克风权限/);
});

test('an error state can be dismissed by the close button or the voice toggle, then toggled again to retry', async () => {
  const { FakeRecognition, instances } = createFakeRecognition();
  const states = [];
  const voice = new VoiceController({
    recognitionCtor: FakeRecognition,
    onStateChange: (state) => states.push(state),
  });
  await voice.start();
  instances[0].onerror({ error: 'network' });
  assert.equal(states.at(-1).error, '语音识别服务连接失败，请检查网络后重试。');
  assert.equal(voice.hasErrorState, true);

  // 报错停留时点「语音」按钮：先收起面板，不立刻重试
  assert.equal(await voice.toggle(), false);
  assert.equal(voice.hasErrorState, false);
  assert.deepEqual(
    { active: states.at(-1).active, loading: states.at(-1).loading, error: states.at(-1).error },
    { active: false, loading: false, error: '' }
  );
  assert.equal(instances.length, 1);

  // 再点一次重新开始，新开一个识别实例
  await voice.toggle();
  assert.equal(instances.length, 2);
  instances[1].onerror({ error: 'network' });
  assert.equal(voice.hasErrorState, true);

  // 面板上的 × 走 stop()，同样要清掉报错状态
  voice.stop();
  assert.equal(voice.hasErrorState, false);
  assert.equal(states.at(-1).error, '');
  assert.equal(states.at(-1).active, false);
});

test('reports unsupported browsers without throwing', async () => {
  const states = [];
  const voice = new VoiceController({
    recognitionCtor: null,
    onStateChange: (state) => states.push(state),
  });
  await voice.start();
  assert.equal(voice.isActive, false);
  assert.match(states.at(-1).error, /不支持语音识别/);
});

test('restarts automatically after the browser ends a continuous session', async () => {
  const { FakeRecognition, instances } = createFakeRecognition();
  const voice = new VoiceController({
    recognitionCtor: FakeRecognition,
    restartDelayMs: 5,
  });
  await voice.start();
  assert.equal(instances.length, 1);
  const first = instances[0];
  first.onend();
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(instances.length, 1);
  assert.equal(first.starts, 2);
  assert.equal(voice.isActive, true);
  voice.stop();
});
