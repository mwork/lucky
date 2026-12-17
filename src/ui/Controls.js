import { THEMES, THEME_ORDER } from '../config/themes.js';
import { normalizeImageFile } from '../storage/PhotoStore.js';
import { MAX_SHARE_PHOTOS, treeShareUrl } from '../storage/TreeShare.js';
import { TreeShareDialog } from './TreeShareDialog.js';
import { BlessingFinale } from './BlessingFinale.js';
import { getAutoBlessingLines } from './BlessingApi.js';
import { pickRandomBlessingLines } from '../config/blessing-library.js';
import {
  getFullscreenElement,
  isFullscreenSupported,
  enterFullscreen,
  exitFullscreen,
} from './MobileLandscape.js';

const GREETING_STORAGE_KEY = 'galaxy_tree_greeting';
const GREETING_POS_STORAGE_KEY = 'galaxy_tree_greeting_pos_v3';
// 桌面歌词：每行祝福语的显示时长（毫秒），到时切换下一行并循环
const POETRY_LINE_MS = 3000;
const BLESSING_STORAGE_KEY = 'galaxy_tree_blessing';
const DEFAULT_GREETING = 'For You, Always';

const DEFAULT_BLESSING = {
  to: '致 亲爱的你',
  lines: [
    '这一年，风雪兼程，辛苦了。',
    '那些咬牙走过的路，都算数。',
    '往后的日子，还长。',
    '愿你眼里有光，心中有暖，',
    '所求皆如愿，所行化坦途，',
    '累了，就停下来歇一歇。',
    '愿你被岁月温柔以待，',
    '愿星光常伴左右，岁岁平安。',
  ],
};

// 上一版默认文案（三行短句），读到后同样迁移为新默认
const LEGACY_DEFAULT_LINES = [
  '这一年风雪兼程，辛苦了。',
  '往后的路，',
  '愿星光常伴左右。',
];

// 旧版默认文案：识别到仍是旧默认值时改用新默认，保留用户真实改过的内容
const LEGACY_GREETING = 'Merry Christmas';
const LEGACY_BLESSING = {
  to: 'TO: 亲爱的你',
  lines: [
    '圣诞快乐！',
    '但愿这个冬天，爱与好运同在，',
    '在无法预料的未来里，',
    '我们平安就好。',
    '祝眉目舒展，顺问冬安。',
  ],
};

export class Controls {
  constructor({ experience, handController, photoStore, sharedTree, sound = null, onOpeningPlaybackChange }) {
    this.experience = experience;
    this.handController = handController;
    this.photoStore = photoStore;
    this.sound = sound;
    this.shared = Boolean(sharedTree);
    this.openingPlaying = false;
    this.onOpeningPlaybackChange = onOpeningPlaybackChange;

    this.greetingEl = document.getElementById('greeting');
    this.greetingTip = document.getElementById('greeting-tip');
    this.btnRotate = document.getElementById('btn-rotate');
    this.btnReplay = document.getElementById('btn-replay');
    this.btnMode = document.getElementById('btn-mode');
    this.btnPhotoFireworks = document.getElementById('btn-photo-fireworks');
    this.modeLabel = document.getElementById('mode-label');
    this.themeGroup = document.getElementById('theme-group');
    this.selectQuality = document.getElementById('select-quality');
    this.btnCam = document.getElementById('btn-cam');
    this.btnPhotos = document.getElementById('btn-photos');
    this.photoBadge = document.getElementById('photo-badge');
    this.btnBlessing = document.getElementById('btn-blessing');
    this.btnReset = document.getElementById('btn-reset');
    this.btnFull = document.getElementById('btn-full');
    this.btnToolbarHide = document.getElementById('btn-toolbar-hide');
    this.btnToolbarShow = document.getElementById('btn-toolbar-show');
    this.btnSound = document.getElementById('btn-sound');
    this.soundLabel = document.getElementById('sound-label');
    this.trackNameEl = document.getElementById('track-name');
    this.btnMusicNext = document.getElementById('btn-music-next');
    this.toolbarHidden = false;

    this.photoInput = document.getElementById('photo-input');
    this.photoModal = document.getElementById('photo-modal');
    this.photoModalTitle = document.getElementById('photo-modal-title');
    this.photoModalStatus = document.getElementById('photo-modal-status');
    this.btnPhotoClose = document.getElementById('btn-photo-close');
    this.btnPhotoUpload = document.getElementById('btn-photo-upload');
    this.btnPhotoClear = document.getElementById('btn-photo-clear');
    this.photoGrid = document.getElementById('photo-grid');

    this.camHud = document.getElementById('cam-hud');
    this.handReticle = document.getElementById('hand-reticle');
    this.btnCamCollapse = document.getElementById('btn-cam-collapse');
    this.btnCamClose = document.getElementById('btn-cam-close');
    this.camCollapsed = false;
    this._lastReticle = { visible: false, px: -1, py: -1, locked: false, pinching: false };
    this.gestureBadge = document.getElementById('gesture-badge');
    this.camProgress = document.getElementById('cam-progress');
    this.camProgressBar = document.getElementById('cam-progress-bar');
    this.camError = document.getElementById('cam-error');
    this.statusEl = document.getElementById('status');
    this.hintEl = document.getElementById('hint');

    this.introPoetry = document.getElementById('intro-poetry');
    this.poetryLetter = document.getElementById('poetry-letter');
    this.poetryLinesEl = document.getElementById('poetry-lines');
    this.poetryTimers = [];
    this.poetryRunId = 0;
    this.finale = new BlessingFinale(
      document.getElementById('blessing-finale'),
      () => this.experience.targetTheme,
      (type, detail) => this.sound?.playFireworkEvent(type, detail)
    );
    this.plainFireworksActive = false;
    this._fontPreloadKey = '';
    this._fontPreloadPromise = null;

    this.blessingModal = document.getElementById('blessing-modal');
    this.btnBlessingClose = document.getElementById('btn-blessing-close');
    this.inputBlessingBody = document.getElementById('input-blessing-body');
    this.inputBlessingSender = document.getElementById('input-blessing-sender');
    this.inputBlessingFirework = document.getElementById('input-blessing-firework');
    this.btnBlessingSave = document.getElementById('btn-blessing-save');
    this.btnBlessingApi = document.getElementById('btn-blessing-api');
    this.btnBlessingReset = document.getElementById('btn-blessing-reset');
    this.btnBlessingCancel = document.getElementById('btn-blessing-cancel');
    this.blessingApiStatus = document.getElementById('blessing-api-status');
    this._blessingApiPending = false;

    this.blessing = sharedTree ? sharedTree.blessing : this._loadBlessing();
    this._preloadBlessingFonts(this.blessing);

    this.themeButtons = new Map();
    this.editingGreeting = false;
    const storedGreeting = sharedTree ? sharedTree.greeting : localStorage.getItem(GREETING_STORAGE_KEY);
    this.savedGreeting = (storedGreeting && storedGreeting !== LEGACY_GREETING ? storedGreeting : '') || DEFAULT_GREETING;

    this._initGreeting();
    this._initThemeDots();
    this._initHintText();
    this._bindEvents();
    this.applyThemeUI(this.experience.themeId);
    this.syncRotateUI();
    this.syncModeUI();
    this.syncFullscreenUI();
    this.syncSoundUI();
    this.sound?.setOnChange?.(() => this.syncSoundUI());
    if (sharedTree) {
      document.body.classList.add('shared-mode');
      this.experience.setTheme(sharedTree.themeId);
      this.applyThemeUI(this.experience.themeId);
      this.btnBlessing.classList.add('hidden');
      this.greetingEl.removeAttribute('title');
      this.greetingEl.removeAttribute('aria-label');
      this.poetryLetter.removeAttribute('title');
      document.getElementById('photo-edit-actions').classList.add('hidden');
      const makeTree = document.getElementById('make-own-tree');
      makeTree.href = treeShareUrl();
      makeTree.classList.remove('hidden');
      for (const photo of sharedTree.photos) {
        this.experience.photoWall.addPhoto({ id: photo.id, dataUrl: photo.url });
      }
      this.refreshPhotoUI();
    } else {
      this.storedPhotosReady = this._loadStoredPhotos();
      new TreeShareDialog(() => ({
        greeting: this.savedGreeting,
        blessing: this.blessing,
        themeId: this.experience.themeId,
        photos: this.experience.photoWall.items.map((photo) => photo.dataUrl),
        captureTree: () => this.experience.captureTreePosterFrame(),
      }));
    }

    this.setToolbarHidden(true);
  }

  _loadBlessing() {
    try {
      const raw = localStorage.getItem(BLESSING_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const to = typeof parsed?.to === 'string' ? parsed.to : DEFAULT_BLESSING.to;
        const lines = Array.isArray(parsed?.lines)
          ? parsed.lines.filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim())
          : [];
        const joined = lines.join('\n');
        // 旧版默认文案，或等于当前静态默认的，都视为「没有自定义」→ 交给 API 自动获取
        const isLegacyDefault = (to === LEGACY_BLESSING.to && joined === LEGACY_BLESSING.lines.join('\n'))
          || joined === LEGACY_DEFAULT_LINES.join('\n')
          || joined === DEFAULT_BLESSING.lines.join('\n');
        const auto = parsed?.auto === true || !lines.length || isLegacyDefault;
        return {
          to: auto ? DEFAULT_BLESSING.to : to,
          lines: auto ? [] : lines,
          auto,
          sender: typeof parsed.sender === 'string' ? parsed.sender : '',
          fireworkText: typeof parsed.fireworkText === 'string' ? parsed.fireworkText : '',
        };
      }
    } catch {
      // 忽略损坏的本地缓存
    }
    return { to: DEFAULT_BLESSING.to, lines: [], auto: true };
  }

  _hasCustomBlessing() {
    const greeting = this.savedGreeting?.trim();
    const { to, lines, sender, fireworkText } = this.blessing;
    const recipient = to.trim();
    const message = lines.map(line => line.trim()).filter(Boolean).join('\n');
    return Boolean(
      sender?.trim() || fireworkText?.trim() ||
      (greeting && greeting !== DEFAULT_GREETING) ||
      (recipient && recipient !== DEFAULT_BLESSING.to) ||
      (message && message !== DEFAULT_BLESSING.lines.join('\n'))
    );
  }

  openBlessingModal() {
    if (this.shared) return;
    this.cancelIntroPoetry();
    this.inputBlessingBody.value = this.blessing.auto ? '' : (this.blessing.lines || []).join('\n');
    this.inputBlessingSender.value = this.blessing.sender || '';
    this.inputBlessingFirework.value = this.blessing.fireworkText || '';
    this._setBlessingApiStatus('');
    this.blessingModal.classList.remove('hidden');
    this.inputBlessingBody.focus();
  }

  closeBlessingModal() {
    this.blessingModal.classList.add('hidden');
  }

  _setBlessingApiStatus(text) {
    if (!this.blessingApiStatus) return;
    this.blessingApiStatus.textContent = text;
    this.blessingApiStatus.classList.toggle('hidden', !text);
  }

  _getBlessingChars(blessing = this.blessing) {
    const text = [blessing?.to, ...(blessing?.lines || []), blessing?.sender, blessing?.fireworkText || '愿星光常伴左右']
      .join('').replace(/\s+/g, '');
    return Array.from(new Set(text));
  }

  _preloadBlessingFonts(blessing = this.blessing) {
    const chars = this._getBlessingChars(blessing);
    const key = chars.join('');
    if (!key || !document.fonts?.load) {
      return Promise.resolve(false);
    }
    if (this._fontPreloadKey === key && this._fontPreloadPromise) {
      return this._fontPreloadPromise;
    }

    const promise = Promise.all(chars.map((ch) => document.fonts.load('400 24px "Long Cang"', ch)))
      .then((results) => {
        const faces = new Set();
        for (const list of results) {
          for (const face of list || []) {
            faces.add(face);
          }
        }
        const allLoaded = faces.size > 0 && Array.from(faces).every((face) => face.status === 'loaded');
        if (!allLoaded && this._fontPreloadPromise === promise) {
          this._fontPreloadKey = '';
          this._fontPreloadPromise = null;
        }
        return allLoaded;
      })
      .catch(() => {
        if (this._fontPreloadPromise === promise) {
          this._fontPreloadKey = '';
          this._fontPreloadPromise = null;
        }
        return false;
      });

    this._fontPreloadKey = key;
    this._fontPreloadPromise = promise;
    return promise;
  }

  _waitForBlessingFonts(blessing, timeoutMs = 2200) {
    const preload = this._preloadBlessingFonts(blessing);
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      }, timeoutMs);

      preload.then((ready) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(ready);
        }
      });
    });
  }

  cancelIntroPoetry() {
    if (!this.plainFireworksActive) this.finale.cancel();
    if (!this.experience.fireworkCountdown) this.experience.cancelCountdown();
    this._clearIntroPoetry();
    this._setOpeningPlaying(false);
  }

  _clearIntroPoetry() {
    this.poetryRunId += 1;
    for (const id of this.poetryTimers) {
      clearTimeout(id);
    }
    this.poetryTimers = [];
    if (!this.introPoetry) return;
    this.introPoetry.classList.add('hidden');
    this.introPoetry.classList.remove('is-visible', 'is-fading');
    this.poetryLinesEl.innerHTML = '';
  }

  _setOpeningPlaying(playing) {
    if (Boolean(this.openingPlaying) === playing) return;
    this.openingPlaying = playing;
    this.onOpeningPlaybackChange?.();
  }

  // 本次要播放的祝福行：自己填写过就用原文，没填则走开放接口，接口不可用回退本地祝福库
  async _resolvePoetryLines() {
    const own = (this.blessing.lines || []).map((line) => String(line)).filter(Boolean);
    if (own.length) return own;
    const lines = await getAutoBlessingLines({ fallbackLines: pickRandomBlessingLines() });
    return lines.map((line) => String(line)).filter(Boolean);
  }

  async playIntroPoetry() {
    if (
      !this.introPoetry || this.experience.mode !== 'TREE' || this.experience.photoFireworks.playing ||
      !this.blessingModal.classList.contains('hidden')
    ) return;
    this.cancelIntroPoetry();
    this._setOpeningPlaying(true);
    const runId = this.poetryRunId;

    const lines = await this._resolvePoetryLines();
    if (runId !== this.poetryRunId || !this.introPoetry) return;
    if (!lines.length) {
      this._setOpeningPlaying(false);
      return;
    }

    const resolvedBlessing = { ...this.blessing, lines };
    if (this.blessing.auto) this.blessing = resolvedBlessing;

    const preloadPromise = this._preloadBlessingFonts(resolvedBlessing);
    const fontReady = await this._waitForBlessingFonts(resolvedBlessing, 2200);
    if (runId !== this.poetryRunId || !this.introPoetry) return;

    this.introPoetry.classList.toggle('poetry-font-ready', fontReady);
    if (!fontReady) {
      preloadPromise.then((ready) => {
        if (
          ready &&
          runId === this.poetryRunId &&
          this.introPoetry &&
          !this.introPoetry.classList.contains('hidden')
        ) {
          this.introPoetry.classList.add('poetry-font-ready');
        }
      });
    }

    this.introPoetry.classList.remove('hidden', 'is-fading');
    requestAnimationFrame(() => {
      if (runId === this.poetryRunId) this.introPoetry.classList.add('is-visible');
    });

    // 桌面歌词：一次只显示一行，逐行播完一遍后淡出，不循环。
    let index = 0;
    const showLine = () => {
      if (runId !== this.poetryRunId || !this.introPoetry) return;
      if (index === 0) this._setOpeningPlaying(false);
      const lineDiv = document.createElement('div');
      lineDiv.className = 'poetry-line';
      lineDiv.textContent = lines[index];
      this.poetryLinesEl.replaceChildren(lineDiv);
      index += 1;
      if (index < lines.length) {
        const id = setTimeout(showLine, POETRY_LINE_MS);
        this.poetryTimers.push(id);
      } else {
        // 最后一行停留过后淡出并隐藏
        const fadeId = setTimeout(() => {
          if (runId !== this.poetryRunId || !this.introPoetry) return;
          this.introPoetry.classList.add('is-fading');
          this.introPoetry.classList.remove('is-visible');
          const hideId = setTimeout(() => {
            if (runId !== this.poetryRunId) return;
            this._clearIntroPoetry();
          }, 3000);
          this.poetryTimers.push(hideId);
        }, POETRY_LINE_MS);
        this.poetryTimers.push(fadeId);
      }
    };

    if (lines.length) {
      showLine();
    } else {
      this._setOpeningPlaying(false);
    }
  }

  _initGreeting() {
    this.greetingEl.textContent = this.savedGreeting;
    this._restoreGreetingPos();
    window.addEventListener('resize', () => this._clampGreetingPos());
  }

  _restoreGreetingPos() {
    try {
      const raw = localStorage.getItem(GREETING_POS_STORAGE_KEY);
      if (!raw) return;
      const pos = JSON.parse(raw);
      if (typeof pos?.x !== 'number' || typeof pos?.y !== 'number') return;
      this._applyGreetingPos(pos.x, pos.y);
    } catch {}
  }

  _applyGreetingPos(x, y) {
    this.greetingEl.classList.add('greeting-dragged');
    this.greetingEl.style.bottom = 'auto';
    this.greetingEl.style.left = `${x}px`;
    this.greetingEl.style.top = `${y}px`;
    this._clampGreetingPos();
  }

  _clampGreetingPos() {
    const el = this.greetingEl;
    if (!el.classList.contains('greeting-dragged')) return;
    const rect = el.getBoundingClientRect();
    const maxX = Math.max(8, window.innerWidth - rect.width - 8);
    const maxY = Math.max(8, window.innerHeight - rect.height - 8);
    const x = Math.min(Math.max(8, parseFloat(el.style.left) || 0), maxX);
    const y = Math.min(Math.max(8, parseFloat(el.style.top) || 0), maxY);
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y)}px`;
  }

  _bindGreetingDrag() {
    const el = this.greetingEl;
    let drag = null;
    el.addEventListener('pointerdown', (e) => {
      if (this.editingGreeting) return;
      if (e.button !== undefined && e.button !== 0) return;
      const rect = el.getBoundingClientRect();
      drag = { id: e.pointerId, startX: e.clientX, startY: e.clientY, left: rect.left, top: rect.top, moved: false };
      el.setPointerCapture?.(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      if (!drag.moved) {
        drag.moved = true;
        el.classList.add('greeting-dragging');
        this.greetingTip?.classList.remove('visible');
      }
      this._applyGreetingPos(drag.left + dx, drag.top + dy);
    });
    const endDrag = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const moved = drag.moved;
      drag = null;
      el.classList.remove('greeting-dragging');
      try { el.releasePointerCapture?.(e.pointerId); } catch {}
      if (moved) {
        // 拖动结束的 click 不触发编辑
        this._suppressGreetingClick = true;
        localStorage.setItem(GREETING_POS_STORAGE_KEY, JSON.stringify({
          x: parseFloat(el.style.left) || 0,
          y: parseFloat(el.style.top) || 0,
        }));
      }
    };
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
  }

  _initThemeDots() {
    this.themeGroup.innerHTML = '';
    for (const id of THEME_ORDER) {
      const theme = THEMES[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'theme-dot';
      btn.style.background = theme.swatch;
      btn.title = theme.name;
      btn.setAttribute('aria-label', `切换${theme.name}主题`);
      btn.dataset.themeId = id;
      btn.addEventListener('click', () => {
        this.experience.setTheme(id);
        this.applyThemeUI(id);
        this.sound?.playSfx('theme');
      });
      this.themeGroup.appendChild(btn);
      this.themeButtons.set(id, btn);
    }
  }

  _initHintText() {
    this._hintTipTimer = 0;
    this._autoplayHintActive = false;
    this._updateHintText = () => {
      this.viewportW = this.experience.canvas.clientWidth || window.innerWidth;
      this.viewportH = this.experience.canvas.clientHeight || window.innerHeight;
      // 底部常驻操作提示已移除，#hint 仅用于 toast 提示。
    };
    this._updateHintText();
    window.addEventListener('resize', this._updateHintText);
  }

  _showToast(message, durationMs = 2600) {
    if (!this.hintEl || !message) return;
    clearTimeout(this._hintTipTimer);
    this._autoplayHintActive = false;
    this.hintEl.textContent = message;
    this.hintEl.classList.add('is-toast');
    this._hintTipTimer = setTimeout(() => {
      this._autoplayHintActive = false;
      this.hintEl.classList.remove('is-toast');
      this._updateHintText?.();
    }, durationMs);
  }

  showAutoplayHint() {
    if (!this.sound?.isPendingUnlock) return;
    this._showToast('音乐已默认开启 · 点击任意处开始播放', 4200);
    this._autoplayHintActive = true;
  }

  _showFullscreenFallbackTip() {
    const ua = navigator?.userAgent || '';
    const message = /MicroMessenger/i.test(ua)
      ? '微信内不支持网页全屏，请点右上角「···」用浏览器打开'
      : /iPhone|iPod/i.test(ua)
        ? 'iPhone 浏览器不支持按钮全屏，可「添加到主屏幕」或隐藏工具栏'
        : '当前浏览器不支持网页全屏';
    this._showToast(message, 4500);
  }

  applyThemeUI(themeId) {
    const theme = THEMES[themeId];
    if (!theme) return;
    const root = document.documentElement.style;
    root.setProperty('--accent', theme.accent);
    root.setProperty('--accent-soft', theme.accentSoft);
    root.setProperty('--greeting-color', theme.textColor);
    root.setProperty('--greeting-shadow', theme.textShadow);
    root.setProperty('--poetry-cool', theme.coolAccent || '#9ec9ff');

    for (const [id, btn] of this.themeButtons) {
      btn.classList.toggle('active', id === themeId);
    }
  }

  syncQualityUI(id, auto = false) {
    if (this.selectQuality) this.selectQuality.value = id;
    if (auto) {
      const label = { low: '流畅', medium: '标准', high: '精细' }[id] || id;
      this._showToast(`帧率偏低，已自动切换到「${label}」画质，可在设置中手动调整`, 3600);
    }
  }

  syncRotateUI() {
    const auto = this.experience.autoRotate;
    this.btnRotate.textContent = auto ? '❚❚ 暂停' : '▶ 旋转';
    this.btnRotate.classList.toggle('active', !auto);
    this.btnRotate.setAttribute('aria-label', auto ? '暂停自动旋转' : '继续自动旋转');
  }

  syncModeUI() {
    const isScatter = this.experience.mode === 'SCATTER';
    const isFocus = this.experience.mode === 'FOCUS';
    const hideGreeting = isScatter || isFocus;
    this._syncGreetingVisibility();
    if (hideGreeting && this.openingPlaying) {
      this.cancelIntroPoetry();
    }
    this.modeLabel.textContent = isScatter ? '聚合成树' : '星云散开';
    this.btnMode.classList.toggle('active', hideGreeting);
  }

  _syncGreetingVisibility() {
    const hidden = this.experience.mode !== 'TREE' || this.experience.photoFireworks.hasPhotos;
    if (hidden && this.editingGreeting) this._finishEditGreeting(true);
    this.greetingEl.inert = hidden;
    this.greetingEl.classList.toggle('greeting-hidden', hidden);
  }

  updateStatus({ count, ms, mode, theme, fps }) {
    const modeText =
      mode === 'SCATTER' ? '星云态' : mode === 'FOCUS' ? '照片聚焦' : '圣诞树';
    const fpsPart = fps ? ` · ${fps} FPS` : '';
    const timePart = ms !== undefined ? ` · ${ms} ms` : '';
    this.statusEl.textContent = `${count.toLocaleString()} 粒子 · ${theme} · ${modeText}${fpsPart}${timePart}`;
  }

  syncPhotoFireworksUI(playing, failed) {
    this.btnPhotoFireworks.classList.toggle('active', playing);
    this.btnPhotoFireworks.setAttribute('aria-pressed', String(playing));
    this.btnPhotoFireworks.textContent = playing ? '停止烟花' : '烟花秀';
    this._syncGreetingVisibility();
    if (!playing && this.plainFireworksActive) {
      this.plainFireworksActive = false;
      this.finale.cancel();
    }
    if (failed) {
      this.openPhotoModal();
      this._setPhotoModalStatus('这些照片暂时无法读取，烟花秀没有播放。');
    }
  }

  playFireworksWithoutPhotos(complete) {
    this.plainFireworksActive = true;
    this.finale.play(this.blessing, complete, { standalone: true });
  }

  async _loadStoredPhotos() {
    if (!this.photoStore) return;
    await this.photoStore.init();
    const list = await this.photoStore.getAll();
    for (const item of list) {
      this.experience.photoWall.addPhoto(item);
    }
    this.refreshPhotoUI();
  }

  _setPhotoModalStatus(message) {
    if (!this.photoModalStatus) return;
    this.photoModalStatus.textContent = message || '';
    this.photoModalStatus.classList.toggle('hidden', !message);
  }

  refreshPhotoUI() {
    const items = this.experience.photoWall.items;
    const count = items.length;
    this.photoBadge.textContent = String(count);
    this.photoBadge.classList.toggle('hidden', count === 0);

    if (this.photoModalTitle) {
      this.photoModalTitle.textContent = this.shared
        ? '星河照片挂件'
        : `星河照片挂件（${count} / ${MAX_SHARE_PHOTOS}）`;
    }
    if (!this.shared) {
      if (this.btnPhotoUpload) {
        this.btnPhotoUpload.disabled = count >= MAX_SHARE_PHOTOS;
      }
      if (count >= MAX_SHARE_PHOTOS && !this.photoModalStatus?.textContent) {
        this._setPhotoModalStatus(
          `每位用户最多上传 ${MAX_SHARE_PHOTOS} 张照片，如需更换请先删除已有照片。`
        );
      } else if (
        count < MAX_SHARE_PHOTOS &&
        this.photoModalStatus?.textContent?.includes('如需更换请先删除')
      ) {
        this._setPhotoModalStatus('');
      }
    }

    this.photoGrid.innerHTML = '';
    if (!count) {
      const empty = document.createElement('div');
      empty.className = 'photo-empty';
      empty.textContent = '暂无挂件照片，点击「上传照片」即可添加到圣诞树。';
      this.photoGrid.appendChild(empty);
      return;
    }

    for (const item of items) {
      const card = document.createElement('div');
      card.className = 'photo-thumb-card';
      card.title = '点击在 3D 场景中聚焦观赏';

      const img = document.createElement('img');
      img.src = item.dataUrl;
      img.alt = '照片挂件';

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'photo-thumb-del';
      del.textContent = '×';
      del.title = '删除照片';
      del.addEventListener('click', async (e) => {
        e.stopPropagation();
        await this.photoStore?.remove(item.id);
        this.experience.photoWall.removePhoto(item.id);
        if (this.experience.focusedPhotoId === item.id) {
          this.experience.exitFocus();
        }
        this.refreshPhotoUI();
      });

      card.addEventListener('click', () => {
        if (!this.experience.photoWall.visible) {
          this.experience.photoWall.setVisible(true);
        }
        this.closePhotoModal();
        this.experience.focusPhoto(item.id);
        this.syncModeUI();
      });

      card.appendChild(img);
      if (!this.shared) card.appendChild(del);
      this.photoGrid.appendChild(card);
    }
  }

  openPhotoModal() {
    this._setPhotoModalStatus('');
    this.refreshPhotoUI();
    this.photoModal.classList.remove('hidden');
  }

  closePhotoModal() {
    this.photoModal.classList.add('hidden');
  }

  setCamCollapsed(collapsed) {
    this.camCollapsed = Boolean(collapsed);
    this.camHud?.classList.toggle('is-collapsed', this.camCollapsed);
    this.handController?.setPreviewVisible(!this.camCollapsed);
    if (this.btnCamCollapse) {
      this.btnCamCollapse.textContent = this.camCollapsed ? '展开' : '收起';
      this.btnCamCollapse.setAttribute('aria-label', this.camCollapsed ? '展开摄像头画面' : '收起摄像头画面');
    }
  }

  handleCamState({ active, loading, message, error, progress }) {
    const isActive = Boolean(active);
    this.btnCam.classList.toggle('active', isActive);
    document.body.classList.toggle('gesture-active', isActive);
    this.experience.setGesturePerformanceMode(isActive);
    if (isActive) {
      this.handController?.setPreviewVisible(!this.camCollapsed);
    } else {
      this.updateReticle({ visible: false });
    }
    if (active || loading || error) {
      this.camHud.classList.remove('hidden');
    } else {
      this.camHud.classList.add('hidden');
    }
    if (this.camProgress && this.camProgressBar) {
      if (loading && typeof progress === 'number') {
        this.camProgress.classList.remove('hidden');
        this.camProgressBar.style.width = `${Math.max(4, Math.min(100, progress))}%`;
      } else {
        this.camProgress.classList.add('hidden');
        this.camProgressBar.style.width = '0%';
      }
    }
    if (error) {
      this.setCamCollapsed(false);
      this.camError.textContent = error;
      this.camError.classList.remove('hidden');
      this.gestureBadge.textContent = '手势不可用';
      this.gestureBadge.classList.remove('active');
    } else {
      this.camError.classList.add('hidden');
      if (message) {
        this.gestureBadge.textContent = message;
      }
    }
  }

  handleGestureLabel(text, detected) {
    this.gestureBadge.textContent = text;
    this.gestureBadge.classList.toggle('active', Boolean(detected));
    if (!detected) {
      this.updateReticle({ visible: false });
    }
  }

  updateReticle({ visible, x = 0.5, y = 0.5, locked = false, pinching = false }) {
    if (!this.handReticle) return;
    const prev = this._lastReticle;
    if (!visible) {
      if (!prev.visible) return;
      prev.visible = false;
      prev.locked = false;
      prev.pinching = false;
      this.handReticle.classList.add('hidden');
      this.handReticle.classList.remove('is-locked', 'is-pinching');
      return;
    }

    if (!prev.visible) {
      this.handReticle.classList.remove('hidden');
    }
    const nextLocked = Boolean(locked);
    if (nextLocked !== prev.locked) {
      this.handReticle.classList.toggle('is-locked', nextLocked);
      prev.locked = nextLocked;
    }
    const nextPinching = Boolean(pinching);
    if (nextPinching !== prev.pinching) {
      this.handReticle.classList.toggle('is-pinching', nextPinching);
      prev.pinching = nextPinching;
    }
    const px = (x * this.viewportW).toFixed(1);
    const py = (y * this.viewportH).toFixed(1);
    if (!prev.visible || px !== prev.px || py !== prev.py) {
      this.handReticle.style.translate = `calc(${px}px - 50%) calc(${py}px - 50%)`;
      prev.px = px;
      prev.py = py;
    }
    prev.visible = true;
  }

  _beginEditGreeting() {
    if (this.shared || this.editingGreeting) return;
    this.editingGreeting = true;
    this.savedGreeting = this.greetingEl.textContent.trim() || DEFAULT_GREETING;
    this.greetingEl.contentEditable = 'true';
    this.greetingEl.focus();

    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(this.greetingEl);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  _finishEditGreeting(save) {
    if (!this.editingGreeting) return;
    this.editingGreeting = false;
    this.greetingEl.contentEditable = 'false';

    if (save) {
      const next = this.greetingEl.textContent.replace(/\s+/g, ' ').trim();
      this.savedGreeting = next || DEFAULT_GREETING;
      this.greetingEl.textContent = this.savedGreeting;
      localStorage.setItem(GREETING_STORAGE_KEY, this.savedGreeting);
    } else {
      this.greetingEl.textContent = this.savedGreeting;
    }
  }

  syncFullscreenUI() {
    if (!this.btnFull) return;
    const active = Boolean(getFullscreenElement());
    this.btnFull.classList.toggle('active', active);
    this.btnFull.textContent = active ? '退出全屏' : '全屏';
    this.btnFull.setAttribute('aria-label', active ? '退出全屏' : '切换全屏');
  }

  syncSoundUI() {
    const playing = Boolean(this.sound?.isPlaying);
    const pending = Boolean(this.sound?.isPendingUnlock);
    const on = playing || pending;
    const trackName = this.sound?.currentTrack?.name || '';
    if (this.btnSound) {
      this.btnSound.classList.toggle('active', playing);
      this.btnSound.classList.toggle('pending', pending);
      if (this.soundLabel) this.soundLabel.textContent = playing ? '播放中' : pending ? '开启' : '已关闭';
      this.btnSound.setAttribute('aria-pressed', String(on));
      this.btnSound.setAttribute(
        'aria-label',
        playing ? '关闭音乐与音效' : pending ? '音乐已默认开启，点击开始播放' : '开启音乐与音效'
      );
      this.btnSound.title = pending
        ? `音乐已默认开启，点击开始播放${trackName ? ` · ${trackName}` : ''} (M)`
        : `${playing ? '关闭' : '开启'}音乐与音效${trackName ? ` · ${trackName}` : ''} (M)`;
    }
    if (playing && this._autoplayHintActive && this.hintEl?.classList.contains('is-toast')) {
      this._autoplayHintActive = false;
      clearTimeout(this._hintTipTimer);
      this.hintEl.classList.remove('is-toast');
      this._updateHintText?.();
    }
    if (this.btnMusicNext) {
      this.btnMusicNext.title = `切换内置曲目${trackName ? `：${trackName}` : ''} (N)`;
    }
    if (this.trackNameEl) this.trackNameEl.textContent = trackName || '—';
  }

  async _switchTrack() {
    const track = await this.sound?.nextTrack();
    if (track?.name) this._showToast(`正在播放：${track.name}`);
  }

  _toggleFullscreen() {
    if (getFullscreenElement()) {
      exitFullscreen();
      return;
    }
    if (!isFullscreenSupported()) {
      this._showFullscreenFallbackTip();
      return;
    }
    enterFullscreen().then((ok) => {
      if (!ok) this._showFullscreenFallbackTip();
    });
  }

  setToolbarHidden(hidden) {
    const toolbar = this.btnToolbarHide.closest('.toolbar');
    const moveFocus = hidden ? toolbar.contains(document.activeElement) : document.activeElement === this.btnToolbarShow;
    this.toolbarHidden = Boolean(hidden);
    toolbar.inert = this.toolbarHidden;
    document.body.classList.toggle('toolbar-hidden', this.toolbarHidden);
    this.btnToolbarShow.classList.toggle('hidden', !this.toolbarHidden);
    if (moveFocus) {
      if (hidden) document.getElementById('scene')?.focus({ preventScroll: true });
      else this.btnToolbarHide.focus({ preventScroll: true });
    }
  }

  startFireworks() {
    if (this.experience.photoFireworks.playing || !this.experience.startPhotoFireworks()) return;
    this.cancelIntroPoetry();
    if (this.experience.mobile || this.viewportW <= 820) this.setToolbarHidden(true);
  }

  _bindEvents() {
    this.btnRotate.addEventListener('click', () => {
      this.experience.setAutoRotate(!this.experience.autoRotate);
      this.syncRotateUI();
    });

    this.btnReplay?.addEventListener('click', () => {
      this.experience.replayIntro();
      this.syncModeUI();
    });

    this.btnMode.addEventListener('click', () => {
      const nextMode = this.experience.mode === 'TREE' ? 'SCATTER' : 'TREE';
      this.experience.setMode(nextMode);
      this.syncModeUI();
      this.sound?.playSfx(nextMode === 'SCATTER' ? 'explode' : 'gather');
    });
    this.btnPhotoFireworks.addEventListener('click', () => {
      if (this.experience.photoFireworks.playing) {
        this.experience.photoFireworks.stop();
        return;
      }
      this.startFireworks();
    });

    this.selectQuality.addEventListener('change', (e) => {
      this.experience._autoQuality = false;
      this.experience.setQuality(e.target.value);
    });

    this.btnCam.addEventListener('click', () => {
      this.handController.toggle();
    });

    this.btnCamCollapse?.addEventListener('click', () => {
      this.setCamCollapsed(!this.camCollapsed);
    });

    this.btnCamClose.addEventListener('click', () => {
      this.handController.stop();
    });

    this.btnPhotos?.addEventListener('click', () => this.openPhotoModal());
    this.btnBlessing?.addEventListener('click', () => this.openBlessingModal());
    this.poetryLetter?.addEventListener('click', () => this.openBlessingModal());
    this.btnBlessingClose?.addEventListener('click', () => this.closeBlessingModal());
    this.btnBlessingCancel?.addEventListener('click', () => this.closeBlessingModal());
    this.blessingModal?.addEventListener('click', (e) => {
      if (e.target === this.blessingModal) this.closeBlessingModal();
    });
    this.btnBlessingReset?.addEventListener('click', () => {
      this.inputBlessingBody.value = '';
      this.inputBlessingSender.value = '';
      this.inputBlessingFirework.value = '';
      this._setBlessingApiStatus('已清空，保存后将由 API 自动获取祝福');
    });
    this.btnBlessingApi?.addEventListener('click', async () => {
      if (this._blessingApiPending) return;
      this._blessingApiPending = true;
      if (this.btnBlessingApi) this.btnBlessingApi.disabled = true;
      this._setBlessingApiStatus('正在从开放接口获取祝福…');
      const lines = await getAutoBlessingLines({ force: true, fallbackLines: [] });
      this._blessingApiPending = false;
      if (this.btnBlessingApi) this.btnBlessingApi.disabled = false;
      if (!this.blessingModal || this.blessingModal.classList.contains('hidden')) return;
      if (!lines.length) {
        const localLines = pickRandomBlessingLines(this.inputBlessingBody.value);
        this.inputBlessingBody.value = localLines.join('\n');
        this._setBlessingApiStatus('在线接口暂不可用，已从本地祝福库随机挑选一份');
        return;
      }
      this.inputBlessingBody.value = lines.join('\n');
      this._setBlessingApiStatus('已从开放接口获取，可继续修改后再保存');
    });
    this.btnBlessingSave?.addEventListener('click', () => {
      const lines = this.inputBlessingBody.value
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      const auto = !lines.length;
      this.blessing = {
        to: DEFAULT_BLESSING.to,
        lines: auto ? [] : lines,
        auto,
        sender: this.inputBlessingSender.value.trim(),
        fireworkText: this.inputBlessingFirework.value.trim(),
      };
      localStorage.setItem(BLESSING_STORAGE_KEY, JSON.stringify(this.blessing));
      this.closeBlessingModal();
      if (this.experience.mode !== 'TREE') this.experience.setMode('TREE');
      if (this.experience.introCompleted) this.playIntroPoetry();
    });
    this.btnPhotoClose?.addEventListener('click', () => this.closePhotoModal());
    this.photoModal?.addEventListener('click', (e) => {
      if (e.target === this.photoModal) this.closePhotoModal();
    });

    this.btnPhotoUpload?.addEventListener('click', () => this.photoInput.click());
    this.photoInput?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (!files.length) return;
      const remaining = Math.max(0, MAX_SHARE_PHOTOS - this.experience.photoWall.items.length);
      if (remaining <= 0) {
        this._setPhotoModalStatus(
          `每位用户最多上传 ${MAX_SHARE_PHOTOS} 张照片，请先删除部分照片后再上传。`
        );
        this.refreshPhotoUI();
        return;
      }
      const accepted = files.slice(0, remaining);
      const skipped = files.length - accepted.length;
      let added = 0;
      for (const file of accepted) {
        if (this.experience.photoWall.items.length >= MAX_SHARE_PHOTOS) break;
        try {
          const normalized = await normalizeImageFile(file);
          const item = {
            id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            ...normalized,
          };
          await this.photoStore?.add(item);
          this.experience.photoWall.addPhoto(item);
          added++;
        } catch (err) {
          console.warn('Upload photo skipped:', err);
        }
      }
      if (skipped > 0) {
        this._setPhotoModalStatus(
          `每位用户最多上传 ${MAX_SHARE_PHOTOS} 张照片，已添加前 ${added} 张（超出 ${skipped} 张未导入）。`
        );
      } else {
        this._setPhotoModalStatus('');
      }
      if (!this.experience.photoWall.visible) {
        this.experience.photoWall.setVisible(true);
      }
      this.refreshPhotoUI();
    });

    this.btnPhotoClear?.addEventListener('click', async () => {
      await this.photoStore?.clear();
      this.experience.photoWall.clear();
      if (this.experience.mode === 'FOCUS') {
        this.experience.exitFocus();
      }
      this._setPhotoModalStatus('');
      this.refreshPhotoUI();
    });

    this.btnReset.addEventListener('click', () => {
      const prevMode = this.experience.mode;
      this.experience.resetView();
      this.syncModeUI();
      if (prevMode !== 'TREE') this.sound?.playSfx('gather');
    });

    this.btnFull.addEventListener('click', () => this._toggleFullscreen());
    document.addEventListener('fullscreenchange', () => this.syncFullscreenUI());
    document.addEventListener('webkitfullscreenchange', () => this.syncFullscreenUI());
    // × 与「设置」都用 pointerdown 切换：抢在画布 setPointerCapture 之前处理，
    // 避免快速连点时 click 被重定向到画布导致抽屉无法收起
    const toolbarEl = this.btnToolbarHide.closest('.toolbar');
    this.btnToolbarHide?.addEventListener('pointerdown', () => this.setToolbarHidden(true));
    this.btnToolbarHide?.addEventListener('click', () => {
      if (!this.toolbarHidden) this.setToolbarHidden(true);
    });
    this.btnToolbarShow?.addEventListener('pointerdown', () => this.setToolbarHidden(!this.toolbarHidden));
    this.btnToolbarShow?.addEventListener('click', () => {
      if (this.toolbarHidden) this.setToolbarHidden(false);
    });

    // 右上角热区：点击展开设置；点击其他区域自动收起（弹窗打开时除外）
    document.addEventListener('pointerdown', (e) => {
      const t = e.target;
      if (this.toolbarHidden) {
        if (document.body.classList.contains('intro-pending')) return;
        if (t.closest('.photo-modal, .tree-share-dialog, .cam-hud, .greeting, .intro-poetry, .landscape-toggle')) return;
        const w = this.experience.canvas.clientWidth || window.innerWidth;
        if (e.clientX >= w - 96 && e.clientY <= 96) {
          this.setToolbarHidden(false);
        }
        return;
      }
      if (toolbarEl.contains(t) || this.btnToolbarShow.contains(t)) return;
      if (t.closest('.photo-modal, .tree-share-dialog, .cam-hud, .greeting, .greeting-tip, .intro-poetry')) return;
      this.setToolbarHidden(true);
    }, true);
    this.btnSound?.addEventListener('click', () => this.sound?.toggle());
    this.btnMusicNext?.addEventListener('click', () => this._switchTrack());

    if (this.greetingTip && !this.shared && window.matchMedia('(hover: hover)').matches) {
      const showTip = () => {
        if (this.editingGreeting || this.greetingEl.classList.contains('greeting-hidden')) return;
        const rect = this.greetingEl.getBoundingClientRect();
        this.greetingTip.style.left = `${Math.round(rect.left + rect.width / 2 - this.greetingTip.offsetWidth / 2)}px`;
        this.greetingTip.style.top = `${Math.round(rect.bottom + 6)}px`;
        this.greetingTip.classList.add('visible');
      };
      const hideTip = () => this.greetingTip.classList.remove('visible');
      this.greetingEl.addEventListener('pointerenter', showTip);
      this.greetingEl.addEventListener('pointerleave', hideTip);
      this.greetingEl.addEventListener('click', hideTip);
      window.addEventListener('resize', hideTip);
    }

    this._bindGreetingDrag();
    this.greetingEl.addEventListener('click', () => {
      if (this._suppressGreetingClick) {
        this._suppressGreetingClick = false;
        return;
      }
      this._beginEditGreeting();
    });
    this.greetingEl.addEventListener('blur', () => this._finishEditGreeting(true));
    this.greetingEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this._finishEditGreeting(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this._finishEditGreeting(false);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (this.editingGreeting || document.getElementById('tree-share-dialog').open) return;
      if (e.key === 'Escape') {
        if (!this.toolbarHidden) {
          this.setToolbarHidden(true);
          return;
        }
        if (this.blessingModal && !this.blessingModal.classList.contains('hidden')) {
          this.closeBlessingModal();
          return;
        }
        if (!this.photoModal.classList.contains('hidden')) {
          this.closePhotoModal();
          return;
        }
        if (this.experience.photoFireworks.playing) {
          this.experience.photoFireworks.stop();
          return;
        }
        if (this.experience.mode === 'FOCUS') {
          this.experience.exitFocus();
          this.syncModeUI();
        }
        return;
      }
      const tag = document.activeElement?.tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;

      const k = e.key.toLowerCase();
      if (e.code === 'Space') {
        if (tag === 'BUTTON' && document.activeElement.matches(':focus-visible')) return;
        e.preventDefault();
        this.experience.setAutoRotate(!this.experience.autoRotate);
        this.syncRotateUI();
      } else if (k === 'x' || k === '2') {
        const nextMode = this.experience.mode === 'TREE' ? 'SCATTER' : 'TREE';
        this.experience.setMode(nextMode);
        this.syncModeUI();
        this.sound?.playSfx(nextMode === 'SCATTER' ? 'explode' : 'gather');
      } else if (k === 't' || k === '1') {
        const prevMode = this.experience.mode;
        this.experience.setMode('TREE');
        this.syncModeUI();
        if (prevMode !== 'TREE') this.sound?.playSfx('gather');
      } else if (k === 'r') {
        const prevMode = this.experience.mode;
        this.experience.resetView();
        this.syncModeUI();
        if (prevMode !== 'TREE') this.sound?.playSfx('gather');
      } else if (k === 'i') {
        this.experience.replayIntro();
        this.syncModeUI();
      } else if (k === 'g') {
        if (this.experience.photoWall.hasVisiblePhotos()) {
          this.experience.grabNearestPhoto(0, 0);
          this.syncModeUI();
        } else {
          this.openPhotoModal();
        }
      } else if (k === 'f') {
        this._toggleFullscreen();
      } else if (k === 'h') {
        this.setToolbarHidden(!this.toolbarHidden);
      } else if (k === 'm') {
        this.sound?.toggle();
      } else if (k === 'n') {
        this._switchTrack();
      }
    });
  }
}
