// 语音控制：使用浏览器原生 SpeechRecognition（Web Speech API），无需第三方接口与密钥。
// 仅支持 Chrome / Edge 等实现了 Web Speech API 的浏览器，需要 HTTPS 或 localhost 与麦克风权限。

export const VOICE_LANG = 'zh-CN';
const COMMAND_COOLDOWN_MS = 1200;
const RESTART_DELAY_MS = 280;

export function normalizeVoiceText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\s,，。.、!！?？;；:：'"“”‘’()（）【】\[\]《》<>·~_\-—…]/g, '');
}

const COMMAND_RULES = [
  { id: 'stop-voice', label: '关闭语音', pattern: /关闭语音|停止语音|退出语音|关掉语音|关闭麦克风|别听了|停止聆听|不用听了/ },
  { id: 'stop-fireworks', label: '停止烟花', pattern: /停止烟花|关闭烟花|别放烟花|停烟花|关掉烟花|关烟花/ },
  { id: 'fireworks', label: '烟花秀', pattern: /放烟花|烟花秀|看烟花|烟花/ },
  { id: 'pause-rotate', label: '暂停旋转', pattern: /暂停旋转|停止旋转|暂停转动|停止转动|别转了|不要转|停下旋转/ },
  { id: 'start-rotate', label: '继续旋转', pattern: /继续旋转|开始旋转|自动旋转|旋转起来|转起来/ },
  { id: 'toggle-rotate', label: '切换旋转', pattern: /旋转/ },
  { id: 'mode-tree', label: '圣诞树', pattern: /圣诞树|聚树|聚成树|聚合成树|聚合|成树|变成树|回到树|聚起来/ },
  { id: 'mode-scatter', label: '星云', pattern: /星云|散开|散落|银河/ },
  { id: 'reset-view', label: '重置视角', pattern: /重置视角|重置镜头|重置相机|恢复视角|复位|回正|重置/ },
  { id: 'replay-intro', label: '重播开场', pattern: /重播开场|重播|重新开始|重新播放|再来一次|开场动画/ },
  { id: 'next-track', label: '切歌', pattern: /切歌|下一首|换一首|换首歌|下一曲|换歌/ },
  { id: 'music-off', label: '关闭音乐', pattern: /关闭音乐|停止音乐|暂停音乐|关掉音乐|关音乐|静音/ },
  { id: 'music-on', label: '开启音乐', pattern: /开启音乐|打开音乐|播放音乐|放音乐|来点音乐|开音乐/ },
  { id: 'music-toggle', label: '切换音乐', pattern: /音乐/ },
  { id: 'close-photos', label: '关闭照片', pattern: /关闭照片|收起照片|关掉照片/ },
  { id: 'open-photos', label: '打开照片', pattern: /打开照片|管理照片|照片管理|看照片|照片/ },
  { id: 'open-blessing', label: '编辑祝福', pattern: /编辑祝福|修改祝福|祝福/ },
  { id: 'stop-theme-rotation', label: '停止配色轮播', pattern: /停止.*轮播|暂停.*轮播|关闭.*轮播|别.*轮播|不要.*轮播/ },
  { id: 'start-theme-rotation', label: '开始配色轮播', pattern: /开始.*轮播|开启.*轮播|恢复.*轮播|轮播/ },
  { id: 'theme', label: '紫罗兰星云', themeId: 'violetNebula', pattern: /紫色|紫罗兰|紫/ },
  { id: 'theme', label: '经典绿金', themeId: 'classicEmerald', pattern: /绿色|绿金|绿/ },
  { id: 'theme', label: '冰蓝极光', themeId: 'auroraIce', pattern: /冰蓝|极光|蓝色|蓝/ },
  { id: 'theme', label: '粉金星河', themeId: 'pinkGold', pattern: /粉金|粉色|粉/ },
  { id: 'theme', label: '落日鎏金', themeId: 'sunsetAmber', pattern: /落日|鎏金|琥珀|晚霞/ },
  { id: 'theme', label: '月华银霜', themeId: 'moonlightSilver', pattern: /月华|银霜|银色|月光/ },
  { id: 'theme', label: '玫瑰香槟', themeId: 'roseChampagne', pattern: /玫瑰|香槟/ },
  { id: 'next-theme', label: '切换主题', pattern: /换主题|切换主题|下一个主题|下一主题|换配色|切换配色|主题/ },
];

/** 把一句识别文本匹配成控制指令；匹配不到返回 null。 */
export function matchVoiceCommand(text) {
  const normalized = normalizeVoiceText(text);
  if (!normalized) return null;
  for (const rule of COMMAND_RULES) {
    if (!rule.pattern.test(normalized)) continue;
    return {
      id: rule.id,
      label: rule.label,
      ...(rule.themeId ? { themeId: rule.themeId } : {}),
    };
  }
  return null;
}

function getSpeechRecognitionCtor() {
  return globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition || null;
}

function friendlyError(code) {
  if (code === 'not-allowed' || code === 'service-not-allowed') {
    return '未获得麦克风权限，请在浏览器地址栏允许麦克风后重试。';
  }
  if (code === 'audio-capture') return '未检测到可用麦克风，请检查设备后重试。';
  if (code === 'network') return '语音识别服务连接失败，请检查网络后重试。';
  return '语音识别出错，请稍后重试。';
}

export class VoiceController {
  constructor({
    onStateChange = () => {},
    onTranscript = () => {},
    onCommand = () => {},
    lang = VOICE_LANG,
    recognitionCtor = null,
    restartDelayMs = RESTART_DELAY_MS,
    now = () => Date.now(),
  } = {}) {
    this.onStateChange = onStateChange;
    this.onTranscript = onTranscript;
    this.onCommand = onCommand;
    this.lang = lang;
    this.recognitionCtor = recognitionCtor;
    this.restartDelayMs = restartDelayMs;
    this.now = now;

    this.recognition = null;
    this.enabled = false;
    this.starting = false;
    this.listening = false;
    this.hasErrorState = false;
    this.restartTimer = 0;
    this.lastCommandKey = '';
    this.lastCommandAt = 0;
  }

  get isSupported() {
    return Boolean(this.recognitionCtor || getSpeechRecognitionCtor());
  }

  get isActive() {
    return Boolean(this.enabled && this.listening);
  }

  async toggle() {
    if (this.enabled || this.starting || this.hasErrorState) {
      this.stop();
      return false;
    }
    await this.start();
    return this.enabled;
  }

  async start() {
    if (this.enabled || this.starting) return;
    const Ctor = this.recognitionCtor || getSpeechRecognitionCtor();
    if (!Ctor) {
      this.hasErrorState = true;
      this.onStateChange({
        active: false,
        loading: false,
        message: '',
        error: '当前浏览器不支持语音识别，请使用最新版 Chrome 或 Edge，并允许麦克风权限。',
      });
      return;
    }
    this.recognitionCtorResolved = Ctor;
    this.enabled = true;
    this.starting = true;
    this.hasErrorState = false;
    this.lastCommandKey = '';
    this.lastCommandAt = 0;
    this.onStateChange({ active: false, loading: true, message: '正在请求麦克风权限…', error: '' });
    this._createRecognition();
    this._startRecognition();
  }

  stop() {
    this.enabled = false;
    this.starting = false;
    this.listening = false;
    this.hasErrorState = false;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = 0;
    }
    this._disposeRecognition();
    // 无论之前是在聆听、请求权限还是报错停留，都通知界面清空状态并收起面板
    this.onStateChange({ active: false, loading: false, message: '', error: '' });
  }

  _createRecognition() {
    const Ctor = this.recognitionCtorResolved || this.recognitionCtor || getSpeechRecognitionCtor();
    const rec = new Ctor();
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      if (!this.enabled) return;
      this.starting = false;
      this.listening = true;
      this.onStateChange({ active: true, loading: false, message: '正在聆听，请说指令', error: '' });
    };

    rec.onresult = (event) => {
      if (!this.enabled) return;
      let interim = '';
      let finalText = '';
      const results = event?.results || [];
      for (let i = event?.resultIndex || 0; i < results.length; i += 1) {
        const result = results[i];
        const transcript = result?.[0]?.transcript || '';
        if (result?.isFinal) finalText += transcript;
        else interim += transcript;
      }
      const shown = (finalText || interim).trim();
      if (shown) {
        this.onTranscript({ text: shown, final: Boolean(finalText.trim()) });
      }
      const commandText = finalText.trim();
      if (!commandText) return;
      const command = matchVoiceCommand(commandText);
      if (!command) return;
      const key = `${command.id}:${command.themeId || ''}`;
      const at = this.now();
      if (key === this.lastCommandKey && at - this.lastCommandAt < COMMAND_COOLDOWN_MS) return;
      this.lastCommandKey = key;
      this.lastCommandAt = at;
      this.onCommand({ ...command, transcript: commandText });
    };

    rec.onerror = (event) => {
      const code = event?.error || 'unknown';
      if (code === 'no-speech' || code === 'aborted') return;
      if (!this.enabled) return;
      this._fail(friendlyError(code));
    };

    rec.onend = () => {
      this.listening = false;
      if (!this.enabled) return;
      this.starting = false;
      if (this.restartTimer) clearTimeout(this.restartTimer);
      this.restartTimer = setTimeout(() => {
        this.restartTimer = 0;
        if (this.enabled) this._startRecognition();
      }, this.restartDelayMs);
    };

    this.recognition = rec;
  }

  _startRecognition() {
    if (!this.enabled || !this.recognition) return;
    try {
      this.recognition.start();
    } catch (err) {
      if (err?.name === 'InvalidStateError') return;
      this._fail('无法启动语音识别，请稍后重试。');
    }
  }

  _fail(message) {
    this.enabled = false;
    this.starting = false;
    this.listening = false;
    this.hasErrorState = true;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = 0;
    }
    this._disposeRecognition();
    this.onStateChange({ active: false, loading: false, message: '', error: message });
  }

  _disposeRecognition() {
    const rec = this.recognition;
    this.recognition = null;
    if (!rec) return;
    rec.onstart = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      rec.abort?.();
    } catch {
      // 忽略浏览器在未启动状态下的 abort 异常
    }
  }
}
