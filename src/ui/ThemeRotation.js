/**
 * 主题配色轮播：每隔固定时间自动切到下一种配色，依次走完所有主题后回到第一套。
 * 手动选过配色后会重新计时，保证手动选中的颜色至少完整停留一轮。
 */

export const THEME_ROTATION_INTERVAL_MS = 30000;

export class ThemeRotation {
  constructor({
    order = [],
    intervalMs = THEME_ROTATION_INTERVAL_MS,
    onCycle = () => {},
    isBlocked = () => false,
    // 用箭头函数包一层：浏览器里 setTimeout 直接挂在实例上再以 this 调用会抛 Illegal invocation
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (id) => clearTimeout(id),
  } = {}) {
    this.order = [...order];
    this.intervalMs = intervalMs;
    this.onCycle = onCycle;
    this.isBlocked = isBlocked;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.index = 0;
    this.timer = 0;
    this.enabled = false;
  }

  get currentId() {
    return this.order[this.index] || '';
  }

  /** 同步当前生效的主题（手动切换或外部改主题时调用） */
  setCurrent(themeId) {
    const index = this.order.indexOf(themeId);
    if (index >= 0) this.index = index;
  }

  start() {
    if (this.enabled || !this.order.length) return;
    this.enabled = true;
    this._schedule();
  }

  stop() {
    this.enabled = false;
    this._clear();
  }

  toggle() {
    if (this.enabled) this.stop();
    else this.start();
    return this.enabled;
  }

  /** 重新开始计时（手动切换主题后调用） */
  reset() {
    if (!this.enabled) return;
    this._clear();
    this._schedule();
  }

  _schedule() {
    this._clear();
    this.timer = this.setTimer(() => {
      this.timer = 0;
      if (!this.enabled) return;
      // 播放烟花、开场等需要保持画面稳定的阶段先不换色，等下一轮再切
      if (this.isBlocked()) {
        this._schedule();
        return;
      }
      this.index = (this.index + 1) % this.order.length;
      this.onCycle(this.currentId);
      this._schedule();
    }, this.intervalMs);
  }

  _clear() {
    if (!this.timer) return;
    this.clearTimer(this.timer);
    this.timer = 0;
  }
}
