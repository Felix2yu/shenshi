/**
 * 触屏手势：滑动操作与长按菜单。
 *
 * 只在粗指针（手指）上启用 —— 桌面端有拖拽排序与悬停操作条，再叠一层滑动会互相打架。
 * 一次触摸只能有一种归宿：横向位移超过阈值算滑动，停在原地够久算长按，
 * 移动一点点就两者都取消，避免「手抖一下就勾掉一条任务」。
 *
 * 刻意不用 Pointer Events 之外的新 API（iOS 没有 Background Sync 那类花活），
 * 也不引入手势库：这里要的就是两个阈值判断，自己写二十行比接一个库更好维护。
 */

const SWIPE_DISTANCE = 64; // 触发滑动的横向距离（px）
const SWIPE_RATIO = 1.6; // 横向位移要显著大于纵向，否则判定为滚动
const LONG_PRESS_MS = 480;
const MOVE_TOLERANCE = 8; // 超过这个位移就不再是长按

export interface RowTouchOptions {
  /** 右滑：完成或恢复。 */
  onSwipeRight?: () => void;
  /** 左滑：更多操作（打开行菜单）。 */
  onSwipeLeft?: () => void;
  /** 长按：同样打开行菜单，顶替 iOS 上不派发的 contextmenu。 */
  onLongPress?: () => void;
  enabled: boolean;
}

export interface RowTouchState {
  /** 当前横向偏移，用于行的跟手位移（正为右）。 */
  offset: number;
  /** 是否已经越过阈值——越过就把背景提示点亮。 */
  armed: boolean;
  handlers: {
    onTouchStart: (e: TouchEvent) => void;
    onTouchMove: (e: TouchEvent) => void;
    onTouchEnd: () => void;
    onTouchCancel: () => void;
  };
  /** 刚刚发生过手势，紧随其后的 click 应当被吃掉。 */
  consumeClick: () => boolean;
}

/**
 * Svelte 版：options 用 getter 传入 —— 处理器在触摸发生时才取值，
 * 永远读到最新的 enabled / 回调，不依赖「重新创建处理器」。
 * 返回的 destroy 由组件在卸载时调用（清掉挂着的长按定时器）。
 */
export function createRowTouch(options: () => RowTouchOptions): {
  offset: number;
  armed: boolean;
  handlers: {
    onTouchStart: (e: TouchEvent) => void;
    onTouchMove: (e: TouchEvent) => void;
    onTouchEnd: () => void;
    onTouchCancel: () => void;
  };
  consumeClick: () => boolean;
  destroy: () => void;
} {
  let offset = $state(0);
  let armed = $state(false);
  const state = {
    x0: 0,
    y0: 0,
    active: false, // 已判定为横向滑动
    longPressed: false,
    timer: 0 as number
  };

  const clearTimer = () => {
    if (state.timer) {
      window.clearTimeout(state.timer);
      state.timer = 0;
    }
  };

  const reset = () => {
    clearTimer();
    state.active = false;
    offset = 0;
    armed = false;
  };

  const onTouchStart = (e: TouchEvent) => {
    const { enabled, onLongPress } = options();
    if (!enabled || e.touches.length !== 1) return;
    const t = e.touches[0];
    state.x0 = t.clientX;
    state.y0 = t.clientY;
    state.longPressed = false;
    clearTimer();
    if (onLongPress) {
      state.timer = window.setTimeout(() => {
        state.longPressed = true;
        // 长按期间不许再触发滑动，两者互斥。
        state.active = false;
        onLongPress();
      }, LONG_PRESS_MS);
    }
  };

  const onTouchMove = (e: TouchEvent) => {
    const { enabled, onSwipeLeft, onSwipeRight } = options();
    if (!enabled || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - state.x0;
    const dy = t.clientY - state.y0;

    if (!state.active) {
      // 还没定性：位移太小什么也不做，纵向为主则交给列表滚动。
      if (Math.abs(dx) < MOVE_TOLERANCE && Math.abs(dy) < MOVE_TOLERANCE) return;
      if (Math.abs(dy) * SWIPE_RATIO > Math.abs(dx)) {
        clearTimer();
        return;
      }
      state.active = true;
      // 定性为滑动后，长按作废。
      clearTimer();
      state.longPressed = false;
    }

    // 只放行注册的那一侧：没注册右滑就拉不动，避免给出「能拖但没反应」的错觉。
    const goRight = dx > 0 && !!onSwipeRight;
    const goLeft = dx < 0 && !!onSwipeLeft;
    const damped = goRight || goLeft ? dx : dx * 0.2;
    offset = damped;
    armed = Math.abs(damped) >= SWIPE_DISTANCE;
  };

  const onTouchEnd = () => {
    const { enabled, onSwipeLeft, onSwipeRight } = options();
    if (!enabled) return;
    clearTimer();
    if (state.longPressed) {
      reset();
      return;
    }
    if (state.active && Math.abs(offset) >= SWIPE_DISTANCE) {
      if (offset > 0) onSwipeRight?.();
      else onSwipeLeft?.();
    }
    reset();
  };

  const onTouchCancel = () => {
    if (!options().enabled) return;
    reset();
  };

  const consumeClick = () => {
    if (state.longPressed) {
      state.longPressed = false;
      return true;
    }
    return false;
  };

  return {
    get offset() {
      return offset;
    },
    get armed() {
      return armed;
    },
    handlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel },
    consumeClick,
    destroy: clearTimer
  };
}

/** 是否手指操作（决定要不要启用滑动与长按）。 */
export function coarsePointer(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(pointer: coarse)').matches;
}

/* ---------------------------------------------------------------- 下拉刷新 */

const PULL_TRIGGER = 64; // 松手后真的刷新的位移
const PULL_MAX = 96; // 指示器最多下拉这么多（越拉越费劲）

export interface PullToRefresh {
  /** 当前下拉位移，用于指示器高度与「松手刷新」文案。 */
  distance: number;
  refreshing: boolean;
  handlers: {
    onTouchStart: (e: TouchEvent) => void;
    onTouchMove: (e: TouchEvent) => void;
    onTouchEnd: () => void;
  };
}

/**
 * 下拉刷新。
 *
 * 装成主屏幕应用后没有地址栏，也就没有刷新按钮 —— 杀进程再开是唯一出路，
 * 这在手机上太重了。这里给列表一个下拉手势，刷的是「重新拉一次数据」。
 *
 * 只在容器已滚到顶部时接管：否则一下拉就刷新，正常滚到底再滚回来的路上会被误触发。
 */
/**
 * Svelte 版下拉刷新。onRefresh / enabled 走 getter，事件发生时取最新值。
 * distance / refreshing 是 $state，模板里读即可（指示器高度与文案跟着走）。
 */
export function createPullToRefresh(opts: {
  onRefresh: () => void | Promise<void>;
  enabled: boolean;
}): {
  distance: number;
  refreshing: boolean;
  handlers: {
    onTouchStart: (e: TouchEvent) => void;
    onTouchMove: (e: TouchEvent) => void;
    onTouchEnd: () => Promise<void>;
  };
} {
  let distance = $state(0);
  let refreshing = $state(false);
  const start = { y: 0, armed: false };

  const onTouchStart = (e: TouchEvent) => {
    if (!opts.enabled || refreshing || e.touches.length !== 1) return;
    const el = e.currentTarget as HTMLElement;
    start.y = e.touches[0].clientY;
    start.armed = el.scrollTop <= 0;
  };

  const onTouchMove = (e: TouchEvent) => {
    if (!opts.enabled || refreshing || !start.armed || e.touches.length !== 1) return;
    const el = e.currentTarget as HTMLElement;
    // 中途滚下去就不算了：那是用户改主意要滚动，不是要刷新。
    if (el.scrollTop > 0) {
      start.armed = false;
      distance = 0;
      return;
    }
    const dy = e.touches[0].clientY - start.y;
    if (dy <= 0) {
      distance = 0;
      return;
    }
    // 阻尼：越往下越拉不动，和系统的橡皮筋一个手感。
    distance = Math.min(dy * 0.5, PULL_MAX);
  };

  const onTouchEnd = async () => {
    if (!opts.enabled || refreshing) return;
    const d = distance;
    start.armed = false;
    if (d < PULL_TRIGGER) {
      distance = 0;
      return;
    }
    refreshing = true;
    distance = PULL_TRIGGER;
    try {
      await opts.onRefresh();
    } finally {
      refreshing = false;
      distance = 0;
    }
  };

  return {
    get distance() {
      return distance;
    },
    get refreshing() {
      return refreshing;
    },
    handlers: { onTouchStart, onTouchMove, onTouchEnd }
  };
}

/** 是否已达触发阈值（指示器据此切换文案）。 */
export function pullArmed(distance: number): boolean {
  return distance >= PULL_TRIGGER;
}
