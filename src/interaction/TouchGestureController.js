// 触摸手势控制：在 3D 画布上用单指长按与 2 / 3 / 4 指滑动触发场景指令。
// GestureRecognizer 只做纯逻辑识别（便于单测），TouchGestureController 负责接入 pointer 事件。

export const GESTURE_CONFIG = {
  longPressMs: 650,
  longPressMovePx: 12,
  swipeMinDistancePx: 48,
  swipeMaxDurationMs: 1500,
  allowedPointerTypes: ['touch', 'pen'],
};

export const GESTURE_ACTIONS = [
  { type: 'longpress', fingers: 1, direction: '', label: '单指长按', command: { id: 'fireworks', label: '放烟花' } },

  { type: 'swipe', fingers: 2, direction: 'up', label: '双指上滑', command: { id: 'mode-tree', label: '圣诞树' } },
  { type: 'swipe', fingers: 2, direction: 'down', label: '双指下滑', command: { id: 'mode-scatter', label: '星云' } },
  { type: 'swipe', fingers: 2, direction: 'left', label: '双指左滑', command: { id: 'prev-theme', label: '上一主题' } },
  { type: 'swipe', fingers: 2, direction: 'right', label: '双指右滑', command: { id: 'next-theme', label: '下一主题' } },

  { type: 'swipe', fingers: 3, direction: 'up', label: '三指上滑', command: { id: 'fireworks', label: '放烟花' } },
  { type: 'swipe', fingers: 3, direction: 'down', label: '三指下滑', command: { id: 'stop-fireworks', label: '停止烟花' } },
  { type: 'swipe', fingers: 3, direction: 'left', label: '三指左滑', command: { id: 'next-track', label: '切歌' } },
  { type: 'swipe', fingers: 3, direction: 'right', label: '三指右滑', command: { id: 'music-toggle', label: '音乐开关' } },

  { type: 'swipe', fingers: 4, direction: 'up', label: '四指上滑', command: { id: 'reset-view', label: '重置视角' } },
  { type: 'swipe', fingers: 4, direction: 'down', label: '四指下滑', command: { id: 'replay-intro', label: '重播开场' } },
  { type: 'swipe', fingers: 4, direction: 'left', label: '四指左滑', command: { id: 'pause-rotate', label: '暂停旋转' } },
  { type: 'swipe', fingers: 4, direction: 'right', label: '四指右滑', command: { id: 'start-rotate', label: '继续旋转' } },
];

/** 把一次识别出的手势转成与语音指令同构的命令；没有对应动作返回 null。 */
export function resolveGestureCommand(gesture = {}) {
  const { type = 'swipe', fingers, direction = '' } = gesture;
  const action = GESTURE_ACTIONS.find(
    (item) =>
      item.type === type &&
      item.fingers === fingers &&
      (type === 'longpress' || item.direction === direction)
  );
  if (!action) return null;
  return {
    ...action.command,
    gestureType: type,
    fingers,
    direction: type === 'swipe' ? direction : '',
    gestureLabel: action.label,
  };
}

export class GestureRecognizer {
  constructor({ onGesture = () => {}, config = {}, now = () => Date.now() } = {}) {
    this.onGesture = onGesture;
    this.config = { ...GESTURE_CONFIG, ...config };
    this.now = now;
    this.reset();
  }

  reset() {
    this.pointers = new Map();
    this.press = null;
    this.swipe = null;
    this.blocked = false;
  }

  _centroid() {
    let sx = 0;
    let sy = 0;
    for (const p of this.pointers.values()) {
      sx += p.x;
      sy += p.y;
    }
    const n = this.pointers.size || 1;
    return { x: sx / n, y: sy / n };
  }

  pointerDown({ id, x, y, pointerType = 'touch' } = {}) {
    if (!this.config.allowedPointerTypes.includes(pointerType)) return;
    if (this.pointers.has(id)) return;
    const prevCount = this.pointers.size;
    this.pointers.set(id, { x, y });
    const count = this.pointers.size;

    if (prevCount === 0) {
      this.blocked = false;
      this.swipe = null;
      this.press = { x, y, t: this.now(), moved: false, fired: false };
      return;
    }

    // 第二根及以后的手指落下：取消单指长按，多指滑动从这里重新起算
    this.press = null;
    if (this.swipe?.fired) {
      // 同一个连续手势里不再发第二条指令
      this.blocked = true;
      this.swipe = null;
      return;
    }
    if (this.blocked) return;
    if (count > 4) {
      this.blocked = true;
      this.swipe = null;
      return;
    }
    const c = this._centroid();
    this.swipe = { fingers: count, startX: c.x, startY: c.y, t: this.now(), fired: false };
  }

  pointerMove({ id, x, y } = {}) {
    const p = this.pointers.get(id);
    if (!p) return;
    p.x = x;
    p.y = y;
    const count = this.pointers.size;

    if (count === 1 && this.press && !this.press.fired) {
      if (Math.hypot(x - this.press.x, y - this.press.y) > this.config.longPressMovePx) {
        this.press.moved = true;
      }
      return;
    }

    if (this.blocked || !this.swipe || this.swipe.fired || this.swipe.fingers !== count) return;
    if (this.now() - this.swipe.t > this.config.swipeMaxDurationMs) {
      this.swipe = null;
      return;
    }
    const c = this._centroid();
    const dx = c.x - this.swipe.startX;
    const dy = c.y - this.swipe.startY;
    if (Math.hypot(dx, dy) < this.config.swipeMinDistancePx) return;

    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const direction = horizontal ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    const fingers = this.swipe.fingers;
    this.swipe.fired = true;
    this.onGesture({ type: 'swipe', fingers, direction });
  }

  /** 检查单指长按是否到时；浏览器里由定时器调用，单测里手动推进时间。 */
  tick(now = this.now()) {
    const press = this.press;
    if (!press || press.fired || press.moved) return false;
    if (this.pointers.size !== 1) return false;
    if (now - press.t < this.config.longPressMs) return false;
    press.fired = true;
    this.onGesture({ type: 'longpress', fingers: 1, direction: '' });
    return true;
  }

  pointerUp({ id, cancelled = false } = {}) {
    if (!this.pointers.has(id)) return;
    if (!cancelled && this.pointers.size === 1) this.tick();
    this.pointers.delete(id);
    if (this.pointers.size === 0) {
      this.reset();
      return;
    }
    // 多指过程中有人抬起：本轮不再识别，直到所有手指离开
    this.press = null;
    this.swipe = null;
    this.blocked = true;
  }
}

export class TouchGestureController {
  constructor({
    target = typeof window !== 'undefined' ? window : null,
    canvas = null,
    onCommand = () => {},
    shouldIgnore = () => false,
    mapPoint = (x, y) => ({ x, y }),
    now = () => Date.now(),
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (id) => clearTimeout(id),
    config = {},
  } = {}) {
    this.target = target;
    this.canvas = canvas || (typeof document !== 'undefined' ? document.getElementById('scene') : null);
    this.onCommand = onCommand;
    this.shouldIgnore = shouldIgnore;
    this.mapPoint = mapPoint;
    this.now = now;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.config = { ...GESTURE_CONFIG, ...config };
    this.enabled = false;
    this.longPressTimer = 0;

    this.recognizer = new GestureRecognizer({
      config: this.config,
      now,
      onGesture: (gesture) => this._emit(gesture),
    });

    this._onPointerDown = (e) => this._handlePointerDown(e);
    this._onPointerMove = (e) => this._handlePointerMove(e);
    this._onPointerUp = (e) => this._handlePointerUp(e, false);
    this._onPointerCancel = (e) => this._handlePointerUp(e, true);
  }

  start() {
    if (this.enabled || !this.target) return;
    this.enabled = true;
    const options = { capture: true, passive: true };
    this.target.addEventListener('pointerdown', this._onPointerDown, options);
    this.target.addEventListener('pointermove', this._onPointerMove, options);
    this.target.addEventListener('pointerup', this._onPointerUp, options);
    this.target.addEventListener('pointercancel', this._onPointerCancel, options);
  }

  stop() {
    if (!this.enabled || !this.target) return;
    this.enabled = false;
    const options = { capture: true };
    this.target.removeEventListener('pointerdown', this._onPointerDown, options);
    this.target.removeEventListener('pointermove', this._onPointerMove, options);
    this.target.removeEventListener('pointerup', this._onPointerUp, options);
    this.target.removeEventListener('pointercancel', this._onPointerCancel, options);
    this._clearLongPressTimer();
    this.recognizer.reset();
  }

  _clearLongPressTimer() {
    if (!this.longPressTimer) return;
    this.clearTimer(this.longPressTimer);
    this.longPressTimer = 0;
  }

  _handlePointerDown(e) {
    if (!this.enabled || !e) return;
    if (this.canvas && e.target !== this.canvas) return;
    const pointerType = e.pointerType || 'touch';
    if (!this.config.allowedPointerTypes.includes(pointerType)) return;
    if (this.shouldIgnore()) return;

    const pt = this.mapPoint(e.clientX, e.clientY);
    const prevCount = this.recognizer.pointers.size;
    this.recognizer.pointerDown({ id: e.pointerId, x: pt.x, y: pt.y, pointerType });

    if (this.recognizer.pointers.size > 1) {
      this._clearLongPressTimer();
    } else if (this.recognizer.pointers.size === 1 && prevCount === 0) {
      this._clearLongPressTimer();
      this.longPressTimer = this.setTimer(() => {
        this.longPressTimer = 0;
        this.recognizer.tick(this.now());
      }, this.config.longPressMs);
    }
  }

  _handlePointerMove(e) {
    if (!this.enabled || !e) return;
    const pt = this.mapPoint(e.clientX, e.clientY);
    this.recognizer.pointerMove({ id: e.pointerId, x: pt.x, y: pt.y });
  }

  _handlePointerUp(e, cancelled) {
    if (!this.enabled || !e) return;
    this._clearLongPressTimer();
    this.recognizer.pointerUp({ id: e.pointerId, cancelled });
  }

  _emit(gesture) {
    const command = resolveGestureCommand(gesture);
    if (!command) return;
    this.onCommand(command);
  }
}
