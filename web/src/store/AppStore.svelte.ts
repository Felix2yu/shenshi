/**
 * 「慎始」全局 store（Svelte 5 runes 版）。
 *
 * 由 React 版 AppProvider 迁移而来：useState → $state 类字段、useCallback →
 * 类方法（调用时读 this，永远拿到最新值）、useEffect → 构造器里的 $effect.root。
 * 组件侧用法不变：`const store = useStore();` —— 但**不要解构状态字段**
 * （解构会把响应式读取降成一次性取值），一律 `store.xxx` 访问。
 */
import { untrack } from 'svelte';
import { SvelteSet, SvelteURLSearchParams } from 'svelte/reactivity';

import {
  ApiError,
  api,
  isNetworkError,
  setUnauthorizedHandler,
  type TaskQuery,
  type TaskSort
} from '../api/client';
import { addDays, todayStr } from '../lib/date';
import {
  EMPTY_FILTER,
  bundleToQuery,
  isFilterActive,
  parseSavedQuery,
  type TaskFilter
} from '../lib/filter';
import {
  buildLocalTask,
  clearLocalTasks,
  clearOutbox,
  dropLocalTask,
  enqueue,
  getLocalTasks,
  isTempTaskId,
  localTaskMatches,
  nextTempId,
  pendingCount,
  postToSW,
  putLocalTask,
  replayOutbox,
  type LocalTask
} from '../lib/offline';
import { playChime, playTick, pushNotification } from '../lib/notify.svelte';
import {
  fontScaleOf,
  type Activity,
  type BatchAction,
  type Bootstrap,
  type DailyFocus,
  type Folder,
  type List,
  type ReminderHit,
  type RepeatMeta,
  type SavedFilter,
  type Selection,
  type Settings,
  type SmartKey,
  type Stats,
  type Subtask,
  type Tag,
  type Task,
  type TaskPatch,
  type ThemeMode,
  type UndoState,
  type ViewKind
} from '../types';

export interface Toast {
  id: number;
  kind: 'ok' | 'error' | 'info';
  message: string;
}

interface ConfirmState {
  id: number;
  title: string;
  message: string;
  confirmText: string;
  danger: boolean;
  resolve: (ok: boolean) => void;
}

export interface FocusState {
  taskId: number | null;
  minutes: number;
  running: boolean;
  endsAt: number | null;
  remaining: number;
}

interface StoreShape {
  loading: boolean;
  boot: Bootstrap | null;
  tasks: Task[];
  tasksLoading: boolean;
  selection: Selection;
  view: ViewKind;
  keyword: string;
  /** 工具栏筛选条件。收敛在 store 里，是为了让「保存的筛选」这类入口能直接改写它。 */
  filters: TaskFilter;
  settings: Settings;
  /** 用户选择的明暗模式，含「自动」。 */
  themeMode: ThemeMode;
  /** 实际生效的外观：把「自动」解析为跟随系统后的结果。 */
  resolvedTheme: 'light' | 'dark';
  toasts: Toast[];
  reminders: ReminderHit[];
  stats: Stats | null;
  repeatMeta: RepeatMeta | null;
  selectedTaskId: number | null;
  selectedIds: number[];
  multiSelect: boolean;
  focus: FocusState;
  confirmState: ConfirmState | null;
  folders: Folder[];
  lists: List[];
  tags: Tag[];
  counts: Record<string, number>;
  todayFocusIds: number[];
  /** 累计全量任务索引：每次拉取的任务都并入，跨视图保留。今日重点用它反查标题，
   *  避免焦点任务不在当前视图 tasks 子集里时 tasks.find 失败、误报「未选定今日重点」。 */
  taskIndex: Record<number, Task>;
  savedFilters: SavedFilter[];
  /** 最近一次删除是否还能挽回；null 表示尚未问过服务端。 */
  undo: UndoState | null;
  activities: Activity[];
  activitiesLoaded: boolean;
  /** 每次写操作对账后自增。日历、统计等自持数据的视图据此重新拉取。 */
  version: number;
  /** 统计接口最近一次加载是否失败。与「还没加载」区分开，避免把故障显示成空态。 */
  statsError: boolean;
  /** 浏览器报的在线状态。只作提示用——它说有网卡，不代表服务在跑。 */
  online: boolean;
  /** 离线队列里待同步的条数。 */
  pendingSync: number;
  /** 重新统计队列长度。往队列入队之后调它，界面上「N 条待同步」才跟着变。 */
  refreshOfflineState: () => Promise<void>;
  /** 联网后把队列重放一遍。返回是否真的送出去了（true 时界面已对账）。 */
  syncNow: () => Promise<boolean>;
  /** 已经有装好的新版本，等用户点「更新」。 */
  updateReady: boolean;
  /** 等待中这一版的标识；UI 用它记住「这一版已经关掉过了」。 */
  updateKey: string | null;
  /** 切到新版本：让等待中的 SW 立刻接管，然后整页重载。 */
  applyUpdate: () => Promise<void>;
  /** 设置里的「彻底清除」：删光缓存与离线数据、注销 SW 后重载。 */
  hardReset: () => Promise<void>;
  /** 是否由 Service Worker 接管（装到主屏幕 / 程序坞后为真）。 */
  offlineReady: boolean;

  select: (s: Selection) => void;
  selectSmart: (key: SmartKey) => void;
  setView: (v: ViewKind) => void;
  setKeyword: (k: string) => void;
  setFilters: (f: TaskFilter) => void;
  resetFilters: () => void;
  setSelectedTask: (id: number | null) => void;
  /** 外部塞给快速添加框的一句话（?add= 深链），被取走后即清空。 */
  quickAddSeed: string | null;
  consumeQuickAddSeed: () => void;
  setMultiSelect: (on: boolean) => void;
  toggleSelected: (id: number) => void;
  clearSelected: () => void;

  refreshTasks: () => Promise<void>;
  refreshBoot: () => Promise<void>;
  reconcile: () => void;

  createTask: (patch: TaskPatch) => Promise<Task | null>;
  updateTask: (id: number, patch: TaskPatch) => Promise<Task | null>;
  deleteTask: (id: number) => Promise<void>;
  toggleTask: (id: number) => Promise<{ task: Task; nextTask: Task | null } | null>;
  moveTask: (
    id: number,
    body: { listId?: number; dueDate?: string | null; dueTime?: string | null }
  ) => Promise<void>;
  skipTask: (id: number) => Promise<void>;
  /** 复制一份任务：结构照搬，状态归零。 */
  duplicateTask: (id: number) => Promise<Task | null>;
  batch: (action: BatchAction, extra?: { listId?: number; dueDate?: string }) => Promise<void>;
  /**
   * 清空已完成任务。传 listId 表示只清该清单内的。
   * 这会把「剩多少件」直接归零，调用方必须先做过二次确认。
   */
  purgeCompleted: (listId?: number) => Promise<number>;
  reorderTasks: (ids: number[]) => Promise<void>;

  /** 把最近一次删除恢复回来。 */
  undoDelete: () => Promise<void>;
  /** 主动放弃撤销机会：此刻附件才真正从磁盘上消失。 */
  dropUndo: () => Promise<void>;

  loadActivities: () => Promise<void>;
  clearActivities: () => Promise<void>;

  saveFilter: (name: string) => Promise<SavedFilter | null>;
  applySavedFilter: (f: SavedFilter) => void;
  renameSavedFilter: (id: number, name: string) => Promise<void>;
  deleteSavedFilter: (id: number) => Promise<void>;

  /** 启用访问口令后，会话失效时置为 true，由 App 渲染解锁界面。 */
  locked: boolean;
  /** 用口令换取会话；成功即整页重载，把失效期间的请求补回来。 */
  unlock: (token: string) => Promise<boolean>;

  addSubtask: (
    taskId: number,
    title: string,
    opts?: { parentId?: number; dueDate?: string | null }
  ) => Promise<void>;
  updateSubtask: (
    id: number,
    patch: { title?: string; done?: boolean; dueDate?: string | null; reminders?: number[] }
  ) => Promise<void>;
  deleteSubtask: (id: number) => Promise<void>;
  /** 建立任务间关联（related / blocked_by）。 */
  addTaskLink: (
    taskId: number,
    linkedTaskId: number,
    kind: 'related' | 'blocked_by'
  ) => Promise<void>;
  /** 删除一条任务间关联。 */
  removeTaskLink: (linkId: number) => Promise<void>;

  createFolder: (name: string, color?: string, parentId?: number) => Promise<Folder | null>;
  updateFolder: (
    id: number,
    patch: Partial<{
      name: string;
      color: string;
      collapsed: boolean;
      archived: boolean;
      parentId: number | null;
      moveToRoot: boolean;
    }>
  ) => Promise<boolean>;
  deleteFolder: (id: number) => Promise<void>;
  reorderFolders: (ids: number[]) => Promise<void>;
  createList: (name: string, folderId?: number, color?: string) => Promise<List | null>;
  updateList: (
    id: number,
    patch: Partial<{
      name: string;
      color: string;
      icon: string;
      folderId: number;
      moveToRoot: boolean;
      archived: boolean;
      starred: boolean;
    }>
  ) => Promise<boolean>;
  deleteList: (id: number) => Promise<void>;
  reorderLists: (ids: number[]) => Promise<void>;

  ensureTags: (names: string[]) => Promise<Tag[] | null>;
  createTag: (name: string, color?: string) => Promise<Tag | null>;
  updateTag: (id: number, patch: { name?: string; color?: string }) => Promise<boolean>;
  deleteTag: (id: number) => Promise<void>;

  saveSettings: (patch: Settings) => Promise<void>;
  sortBy: TaskSort;
  setSortBy: (v: TaskSort) => void;
  toast: (message: string, kind?: Toast['kind']) => void;
  dismissToast: (id: number) => void;

  dismissReminder: (key: string) => void;
  snoozeReminder: (hit: ReminderHit, minutes: number) => Promise<void>;

  loadStats: (days?: number) => Promise<void>;
  setTodayFocus: (ids: number[]) => Promise<void>;
  registerTasks: (ts: Task[]) => void;

  startFocus: (taskId: number | null, minutes: number) => void;
  stopFocus: (completed: boolean) => Promise<void>;
  tickFocus: () => void;

  confirm: (opts: {
    title: string;
    message: string;
    confirmText?: string;
    danger?: boolean;
  }) => Promise<boolean>;
  resolveConfirm: (ok: boolean) => void;
}

const DEFAULT_SELECTION: Selection = { kind: 'smart', key: 'today' };

/**
 * 在子任务树里找 id 对应的那条（逐层下探）。
 * 树已放开到任意层级，只扫顶层必然漏。
 */
function findSubtask(subs: Subtask[], id: number): Subtask | undefined {
  for (const s of subs) {
    if (s.id === id) return s;
    const hit = findSubtask(s.children, id);
    if (hit) return hit;
  }
  return undefined;
}

/**
 * 把局部更新应用到一棵子任务树，返回新树与新的完成度计数。
 *
 * 离线勾选子任务时用：勾选得立刻看见，进度条也得跟着动。
 * 只改 done 不重算计数的话，「3/7」会停在那儿不动 —— 用户会以为勾没生效，
 * 于是再点一次，结果把没做完的又标成做完了。
 *
 * 顺序刻意是「先改树、再整体重算」而不是边改边累加：递归里同时做两件事，
 * 计数与树迟早会对不上，而那种偏差只在特定嵌套深度下才显形，极难排查。
 */
function applySubtaskPatch(
  subs: Subtask[],
  id: number,
  patch: { title?: string; done?: boolean; dueDate?: string | null; reminders?: number[] }
): { subs: Subtask[]; done: number; open: number } {
  const next = subs.map((s) => {
    if (s.id === id) return { ...s, ...patch };
    return { ...s, children: applySubtaskPatch(s.children, id, patch).subs };
  });
  const counts = countSubs(next);
  return { subs: next, done: counts.done, open: counts.open };
}

/** 数一棵子任务树里的完成/未完成总数（口径同服务端：各层都算）。 */
function countSubs(subs: Subtask[]): { done: number; open: number } {
  let done = 0;
  let open = 0;
  for (const s of subs) {
    if (s.done) done += 1;
    else open += 1;
    const inner = countSubs(s.children);
    done += inner.done;
    open += inner.open;
  }
  return { done, open };
}

/** 两条本地任务表是否等价（按 id + 内容判重）。用于避免无谓的状态更新。 */
function sameLocalTasks(a: LocalTask[], b: LocalTask[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((t, i) => {
    const o = b[i];
    return (
      o.id === t.id && o.updatedAt === t.updatedAt && o.title === t.title && o.status === t.status
    );
  });
}

/**
 * 把离线新建、尚未同步的任务并进当前列表。
 *
 * 放在这里而不是让 SW 去合并：这类任务的视图归属由「它是在哪儿建的」决定（见
 * LocalTask.origin），只有页面知道当时的 selection。SW 拿不到这个上下文。
 * 排序按创建时间倒序放在最前——离线记下的事通常是刚发生、且正想再看一眼的。
 */
function mergeLocalTasks(
  base: Task[],
  locals: LocalTask[],
  selection: Selection,
  keyword: string
): Task[] {
  if (!locals.length) return base;
  const kw = keyword.trim();
  const extra = locals
    .filter((l) => localTaskMatches(l, selection))
    .filter((t) => (kw ? `${t.title}\n${t.notes}`.toLowerCase().includes(kw.toLowerCase()) : true))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return extra.length ? [...extra, ...base] : base;
}

function queryFor(selection: Selection, keyword: string, sortBy: TaskSort): TaskQuery {
  if (keyword.trim()) return { q: keyword.trim(), status: 'all', sortBy };
  switch (selection.kind) {
    case 'smart':
      return { smart: selection.key, sortBy };
    case 'folder':
      return { folderId: selection.id, sortBy };
    case 'list':
      return { listId: selection.id, sortBy };
    case 'tag':
      return { tagId: selection.id, sortBy };
    case 'search':
      return { q: selection.q, status: 'all', sortBy };
  }
}

/**
 * 把 list 中出现在 ids 里的元素按 ids 的顺序摆回它们原本占用的位置，其余元素保持不动。
 * 用于拖拽排序的乐观更新——只重排被拖动的那一批，不扰乱其他任务与分组的相对次序。
 */
function reorderById<T extends { id: number }>(list: T[], ids: number[]): T[] {
  const pos = new Map(ids.map((id, i) => [id, i]));
  const slots: number[] = [];
  list.forEach((item, i) => {
    if (pos.has(item.id)) slots.push(i);
  });
  if (slots.length < 2) return list;
  const picked = slots
    .map((i) => list[i])
    .sort((a, b) => (pos.get(a.id) ?? 0) - (pos.get(b.id) ?? 0));
  const next = [...list];
  slots.forEach((slot, k) => {
    next[slot] = picked[k];
  });
  return next;
}

/**
 * 分组树的重排。分组可嵌套，一次拖拽的 ids 可能属于任意一层，
 * 所以先在某一层里找：命中 ≥2 个就重排这一层，否则下沉到子分组继续找。
 */
function reorderFoldersInTree(tree: Folder[], ids: number[]): Folder[] {
  const pos = new Map(ids.map((id, i) => [id, i]));
  const slots: number[] = [];
  tree.forEach((f, i) => {
    if (pos.has(f.id)) slots.push(i);
  });
  if (slots.length >= 2) {
    const picked = slots
      .map((i) => tree[i])
      .sort((a, b) => (pos.get(a.id) ?? 0) - (pos.get(b.id) ?? 0));
    const next = [...tree];
    slots.forEach((slot, k) => {
      next[slot] = picked[k];
    });
    return next;
  }
  return tree.map((f) =>
    f.children && f.children.length ? { ...f, children: reorderFoldersInTree(f.children, ids) } : f
  );
}

/**
 * 在分组树里定位一个节点并替换它。折叠、改名等单节点更新要走这里，
 * 否则只改到根级数组，子分组会「点了没反应」。
 */
function mapFolderInTree(tree: Folder[], id: number, fn: (f: Folder) => Folder): Folder[] {
  return tree.map((f) => {
    if (f.id === id) return fn(f);
    if (f.children && f.children.length)
      return { ...f, children: mapFolderInTree(f.children, id, fn) };
    return f;
  });
}

/**
 * 「这条提醒已经弹过桌面通知」的记账集合。
 *
 * 必须落盘：只记在内存里的话，刷新一次页面就等于从头开始，服务端台账里那些
 * 「尚未处理」的提醒会被当成新提醒重新弹一遍——用户看到的是同一件事反复轰炸。
 * 键沿用去重口径 `ackId|fireAt`。
 */
const NOTIFIED_KEY = 'shenshi-reminders-notified';
/** 上限只是防止长年累月把 localStorage 撑大，超出按先进先出丢最早的。 */
const NOTIFIED_MAX = 400;

/** 单例：Provider 全应用只有一个，没必要每个渲染都去读一次存储。 */
let notifiedKeys: Set<string> | null = null;

function notified(): Set<string> {
  if (notifiedKeys) return notifiedKeys;
  const s = new SvelteSet<string>();
  notifiedKeys = s;
  try {
    const raw = localStorage.getItem(NOTIFIED_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (Array.isArray(parsed)) for (const k of parsed) s.add(String(k));
  } catch {
    // 读不出来就当没弹过：多弹一次远比永久不再弹好。
  }
  return s;
}

/** Set 的插入序就是先后序，从头截断即先进先出。 */
function rememberNotified(keys: string[]): void {
  if (!keys.length) return;
  const s = notified();
  for (const k of keys) s.add(k);
  while (s.size > NOTIFIED_MAX) {
    const oldest = s.values().next().value;
    if (oldest === undefined) break;
    s.delete(oldest);
  }
  try {
    localStorage.setItem(NOTIFIED_KEY, JSON.stringify([...s]));
  } catch {
    /* 隐私模式或配额满：退化成本次页面内去重 */
  }
}

function forgetNotified(key: string): void {
  if (!notified().delete(key)) return;
  try {
    localStorage.setItem(NOTIFIED_KEY, JSON.stringify([...notified()]));
  } catch {
    /* 同上 */
  }
}

/** 「彻底清除缓存并重载」连这份记账一起抹掉，否则清完之后 overdue 的老提醒不再提示。 */
function clearNotified(): void {
  notifiedKeys = null;
  try {
    localStorage.removeItem(NOTIFIED_KEY);
  } catch {
    /* 清不掉也不该拦住彻底清除的其余步骤 */
  }
}

class AppStore implements StoreShape {
  // ---------- 响应式状态（$state） ----------
  loading = $state(true);
  boot = $state<Bootstrap | null>(null);
  tasks = $state<Task[]>([]);
  tasksLoading = $state(false);
  // 累计全量任务索引：跨视图保留每个见过的任务，供今日重点反查标题，
  // 避免焦点任务不在当前视图 tasks 子集里时 tasks.find 失败、误报「未选定今日重点」。
  taskIndex = $state<Record<number, Task>>({});
  selection = $state<Selection>(DEFAULT_SELECTION);
  view = $state<ViewKind>('list');
  keyword = $state('');
  /** 工具栏筛选条件。收敛在 store 里，是为了让「保存的筛选」这类入口能直接改写它。 */
  filters = $state<TaskFilter>(EMPTY_FILTER);
  settings = $state<Settings>({});
  /** 系统外观偏好。「自动」档以它为准，并在运行期跟随系统切换（不用刷新页面）。 */
  systemDark = $state(
    typeof window !== 'undefined' && !!window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );
  toasts = $state<Toast[]>([]);
  reminders = $state<ReminderHit[]>([]);
  /** 外部塞给快速添加框的一句话（?add= 深链），被 QuickAdd 取走即清空。 */
  quickAddSeed = $state<string | null>(null);
  stats = $state<Stats | null>(null);
  statsError = $state(false);
  repeatMeta = $state<RepeatMeta | null>(null);
  savedFilters = $state<SavedFilter[]>([]);
  /** 浏览器报的在线状态。只作提示用——它说有网卡，不代表服务在跑。 */
  online = $state(typeof navigator === 'undefined' ? true : navigator.onLine);
  /** 离线队列里待同步的条数。 */
  pendingSync = $state(0);
  /** 离线新建、尚未同步的任务（负数临时 id）。 */
  localTasks = $state<LocalTask[]>([]);
  /** 已经有装好的新版本，等用户点「更新」。 */
  updateReady = $state(false);
  /** 等待中这一版的标识；UI 用它记住「这一版已经关掉过了」。 */
  updateKey = $state<string | null>(null);
  /** 是否由 Service Worker 接管（装到主屏幕 / 程序坞后为真）。 */
  offlineReady = $state(typeof navigator !== 'undefined' && !!navigator.serviceWorker?.controller);
  /** 最近一次删除是否还能挽回；null 表示尚未问过服务端。 */
  undo = $state<UndoState | null>(null);
  activities = $state<Activity[]>([]);
  activitiesLoaded = $state(false);
  /** 每次写操作对账后自增。日历、统计等自持数据的视图据此重新拉取。 */
  version = $state(0);
  selectedTaskId = $state<number | null>(null);
  selectedIds = $state<number[]>([]);
  multiSelect = $state(false);
  confirmState = $state<ConfirmState | null>(null);
  /** 启用访问口令后，会话失效时置为 true，由页面渲染解锁界面。 */
  locked = $state(false);
  focus = $state<FocusState>({
    taskId: null,
    minutes: 25,
    running: false,
    endsAt: null,
    remaining: 25 * 60
  });

  // ---------- 普通字段（非响应式，等价 React 版的 useRef） ----------
  toastSeq = 0;
  confirmSeq = 0;
  reconcileTimer: number | null = null;
  /** 提醒的跨标签页广播通道，由下方 effect 装配/销毁。 */
  remindChannel: BroadcastChannel | null = null;
  /** 列表请求序号：搜索/切换视图时会有多个请求并发在途，
   *  只允许"最新那次"写回结果，否则先发的慢响应会覆盖后发的快响应（搜索结果串台）。 */
  tasksSeq = 0;
  /** 在途请求句柄：序号负责"结果不串台"，句柄负责"旧请求真的被取消"（省带宽也省服务端）。 */
  tasksAbort: AbortController | null = null;
  /** 首屏那次并行拉取是否已发生（见下方「视图 / 选择变化时拉取任务」effect）。 */
  firstTasksFetched = false;
  /** 进入搜索前记下原选择：清空关键词后要回到原来的清单，而不是停留在「搜索」这个伪清单上。 */
  preSearch: Selection = DEFAULT_SELECTION;
  /** 专注计时的秒级节拍（startFocus 启动、stopFocus 清掉）。 */
  focusTimer: number | null = null;
  /** 注册到浏览器的 SW registration，供「更新」「彻底清除」使用。 */
  swReg: ServiceWorkerRegistration | null = null;

  // ---------- 派生值（原 React 版的渲染期计算 / useMemo） ----------

  /** 用户选择的明暗模式，含「自动」。 */
  get themeMode(): ThemeMode {
    return this.settings.theme ?? 'auto';
  }

  /** 实际生效的外观：把「自动」解析为跟随系统后的结果。 */
  get resolvedTheme(): 'light' | 'dark' {
    return this.themeMode === 'auto' ? (this.systemDark ? 'dark' : 'light') : this.themeMode;
  }

  /** 排序方式随设置持久化。默认「智能」，由到期日与优先级主导；
   *  只有切到「手动」时，用户拖拽出的 sort_order 才会真正决定顺序。 */
  get sortBy(): TaskSort {
    return (this.settings.sortBy as TaskSort) || 'smart';
  }

  /** 设置里的「显示已完成」接线到查询结果：关闭时日常视图隐藏已完成任务，
   *  「已完成 / 最近完成」这两个本来就是看完成记录的视图不受影响。 */
  get showCompleted(): boolean {
    return this.settings.showCompleted !== '0';
  }

  get folders(): Folder[] {
    return this.boot?.folders ?? [];
  }

  get lists(): List[] {
    return this.boot?.lists ?? [];
  }

  get tags(): Tag[] {
    return this.boot?.tags ?? [];
  }

  get counts(): Record<string, number> {
    return this.boot?.counts ?? {};
  }

  get todayFocusIds(): number[] {
    const raw = this.settings.dailyFocus;
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as DailyFocus;
      return parsed.date === todayStr() ? parsed.ids : [];
    } catch {
      return [];
    }
  }

  // ---------- 提示与错误 ----------

  toast = (message: string, kind: Toast['kind'] = 'ok') => {
    const id = ++this.toastSeq;
    this.toasts = [...this.toasts, { id, kind, message }];
    window.setTimeout(
      () => {
        this.toasts = this.toasts.filter((t) => t.id !== id);
      },
      kind === 'error' ? 5200 : 3200
    );
  };

  dismissToast = (id: number) => {
    this.toasts = this.toasts.filter((t) => t.id !== id);
  };

  handleError = (e: unknown, fallback = '操作失败') => {
    // 「连不上」不等于「服务没启动」：有这套离线能力之后，断网也会走到这里。
    // 不说清楚是哪一种，用户会跑去重启一个其实好好跑着的服务。
    if (isNetworkError(e)) {
      this.toast(
        typeof navigator !== 'undefined' && !navigator.onLine
          ? '当前离线，该操作需要联网'
          : '服务没响应，请确认「慎始」正在运行',
        'error'
      );
      return;
    }
    const msg = e instanceof ApiError ? e.message : fallback;
    this.toast(msg, 'error');
  };

  // ---------- 会话 ----------

  unlock = async (token: string) => {
    try {
      await api.login(token);
    } catch {
      return false;
    }
    this.locked = false;
    // 整页重载：会话失效期间失败的那些请求，靠逐个补拉不划算。
    window.location.reload();
    return true;
  };

  // ---------- 数据拉取 ----------

  refreshBoot = async () => {
    try {
      const b = await api.bootstrap();
      this.boot = b;
      this.settings = { ...this.settings, ...b.settings };
      // 角标与撤销槽位同批返回：删除之后不需要额外一次请求，提示条就能亮起来。
      this.savedFilters = b.savedFilters ?? [];
      this.undo = b.undo ?? null;
    } catch (e) {
      this.handleError(e, '加载基础数据失败');
    }
  };

  /**
   * 刷新待同步条数与本地任务表。
   *
   * 两者都只在离线动作之后才可能变，所以比对相同就保持原引用不动：
   * localTasks 一变，下方「视图 / 选择变化时拉取任务」的 effect 就会重跑，
   * 保持原引用就省掉一次无谓的列表请求。
   */
  refreshOfflineState = async () => {
    const [pending, locals] = await Promise.all([pendingCount(), getLocalTasks()]);
    this.pendingSync = pending;
    if (!sameLocalTasks(this.localTasks, locals)) this.localTasks = locals;
  };

  refreshTasks = async () => {
    const seq = ++this.tasksSeq;
    this.tasksAbort?.abort();
    const ctrl = new AbortController();
    this.tasksAbort = ctrl;
    this.tasksLoading = true;
    try {
      // 这几项在 await 之前读取：它们的变化会经由下方 effect 触发重拉。
      const query = queryFor(this.selection, this.keyword, this.sortBy);
      const r = await api.listTasks(query, ctrl.signal);
      if (seq !== this.tasksSeq) return;
      const doneView =
        this.selection.kind === 'smart' &&
        (this.selection.key === 'done' || this.selection.key === 'recentdone');
      const base =
        !this.showCompleted && !doneView ? r.tasks.filter((t) => t.status !== 'done') : r.tasks;
      // 离线时这个请求由 SW 回退到缓存，里面不含本机离线新建的那几条，补回来。
      this.tasks = mergeLocalTasks(base, this.localTasks, this.selection, this.keyword);
    } catch (e) {
      if (seq !== this.tasksSeq) return;
      // 被主动取消的请求不是错误：下一次请求已经在路上。
      if (ctrl.signal.aborted) return;
      this.handleError(e, '加载任务失败');
    } finally {
      if (seq === this.tasksSeq) this.tasksLoading = false;
    }
  };

  /** 写操作后统一做一次去抖对账：刷新角标、必要时刷新列表。 */
  reconcile = () => {
    if (this.reconcileTimer) window.clearTimeout(this.reconcileTimer);
    this.reconcileTimer = window.setTimeout(() => {
      void this.refreshBoot();
      void this.refreshTasks();
      this.version += 1;
    }, 220);
  };

  /**
   * 把离线队列重放一遍。
   *
   * 刻意不依赖 Background Sync：Safari 至今没有 SyncManager，iOS/macOS 上
   * 「等浏览器叫醒你」这条路是不存在的。重放由页面自己驱动——
   * online 事件、切回前台、以及一道兜底定时，三条路都通向这里。
   */
  syncNow = async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
    const report = await replayOutbox();
    await this.refreshOfflineState();
    if (report.replayed > 0) {
      // 重放期间服务端可能已经被别处改动过（而且本机刚补进去几条），
      // 所以必须整体对账一次，不能只相信队列送出去的那些。
      this.reconcile();
    }
    if (report.dropped > 0) {
      this.toast(`有 ${report.dropped} 项离线操作已失效，已丢弃`, 'error');
    }
    if (report.replayed > 0 && report.created > 0) {
      this.toast(`已同步 ${report.replayed} 项离线操作`);
    }
    return report.replayed > 0;
  };

  loadStats = async (days = 30) => {
    try {
      this.stats = await api.stats(days);
      this.statsError = false;
    } catch (e) {
      this.statsError = true;
      this.handleError(e, '加载统计失败');
    }
  };

  // ---------- Service Worker ----------

  /** 点更新：让等待中的新 SW 立刻接管，然后重载。 */
  applyUpdate = async () => {
    const reg = this.swReg;
    if (reg?.waiting) {
      await new Promise<void>((resolve) => {
        const onChange = () => {
          if (navigator.serviceWorker.controller) resolve();
        };
        navigator.serviceWorker.addEventListener('controllerchange', onChange, { once: true });
        // 发不出去也要照常收尾：等的是一枚可能刚被浏览器回收的 worker，
        // 抛错绝不能把下面那个 2 秒兜底和 reload 一起吞掉。
        try {
          reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
        } catch {
          /* 消息没送成，靠兜底定时器收场 */
        }
        // 兜底：万一消息没送达，2 秒后照样重载，别把用户卡在旧版本上。
        setTimeout(() => resolve(), 2000);
      });
    }
    // 新 SW 接管后整页重载：旧 JS 已经把状态写进了内存，不重载会和新版本对不上。
    window.location.reload();
  };

  /** 设置里的「彻底清除」：删光缓存与离线数据、注销 SW 后重载。 */
  hardReset = async () => {
    // 「彻底清除」连桌面通知「弹过了」的记账一起抹掉，
    // 否则清完之后 overdue 的老提醒不再提示。
    clearNotified();
    try {
      await postToSW({ type: 'CLEAR_CACHES' });
      await clearOutbox();
      await clearLocalTasks();
      const regs = await navigator.serviceWorker?.getRegistrations?.();
      await Promise.all((regs ?? []).map((r) => r.unregister()));
      if (typeof caches !== 'undefined') {
        const names = await caches.keys();
        await Promise.all(names.map((n) => caches.delete(n)));
      }
    } catch {
      /* 清不干净也要让页面重新开始，下面照常重载 */
    }
    window.location.reload();
  };

  // ---------- 选择与视图 ----------

  select = (s: Selection) => {
    this.selection = s;
    // 侧栏点击隐含「去看这个清单」：不切回列表视图的话，在看板/日历下点
    // 「今天」会毫无反馈（active 判定要求 view === 'list'），快捷键会切、鼠标却不会。
    this.view = 'list';
    this.keyword = '';
    this.selectedTaskId = null;
    this.selectedIds = [];
    this.multiSelect = false;
  };

  selectSmart = (key: SmartKey) => this.select({ kind: 'smart', key });

  setView = (v: ViewKind) => {
    this.view = v;
  };

  setKeyword = (k: string) => {
    this.keyword = k;
    if (k.trim()) {
      if (this.selection.kind !== 'search') this.preSearch = this.selection;
      this.selection = { kind: 'search', q: k.trim() };
      return;
    }
    this.selection = this.preSearch;
  };

  setFilters = (f: TaskFilter) => {
    this.filters = f;
  };

  resetFilters = () => {
    this.filters = EMPTY_FILTER;
  };

  setSelectedTask = (id: number | null) => {
    this.selectedTaskId = id;
  };

  consumeQuickAddSeed = () => {
    this.quickAddSeed = null;
  };

  setMultiSelect = (on: boolean) => {
    this.multiSelect = on;
  };

  toggleSelected = (id: number) => {
    this.selectedIds = this.selectedIds.includes(id)
      ? this.selectedIds.filter((x) => x !== id)
      : [...this.selectedIds, id];
  };

  clearSelected = () => {
    // 清选择与退多选必须成对：只清 selectedIds 会把界面卡在多选模式，
    // Esc 按下毫无反应（与 select()/batch() 的成对先例口径一致）。
    this.selectedIds = [];
    this.multiSelect = false;
  };

  // ---------- 拖拽排序 ----------

  /** 列表内拖拽排序：先乐观重排，再落库；失败则回滚重拉。 */
  reorderTasks = async (ids: number[]) => {
    if (ids.length < 2) return;
    this.tasks = reorderById(this.tasks, ids);
    try {
      await api.reorderTasks(ids);
    } catch (e) {
      this.handleError(e, '排序失败');
      void this.refreshTasks();
    }
  };

  /** 侧栏分组拖拽排序。ids 可以指向根级，也可以是某一层子分组。 */
  reorderFolders = async (ids: number[]) => {
    if (ids.length < 2) return;
    if (this.boot)
      this.boot = { ...this.boot, folders: reorderFoldersInTree(this.boot.folders, ids) };
    try {
      await api.reorderFolders(ids);
    } catch (e) {
      this.handleError(e, '排序失败');
      void this.refreshBoot();
    }
  };

  /** 侧栏清单拖拽排序。 */
  reorderLists = async (ids: number[]) => {
    if (ids.length < 2) return;
    if (this.boot) this.boot = { ...this.boot, lists: reorderById(this.boot.lists, ids) };
    try {
      await api.reorderLists(ids);
    } catch (e) {
      this.handleError(e, '排序失败');
      void this.refreshBoot();
    }
  };

  // ---------- 任务写操作 ----------

  patchLocalTask = (updated: Task) => {
    this.tasks = this.tasks.map((t) => (t.id === updated.id ? updated : t));
  };

  /**
   * 断网时新建任务：造一条带临时 id 的本地任务存起来，同时把 create 排进队列。
   * 联网重放成功前它不占服务端 id，也就还不会被别的设备看到——这是有意为之。
   */
  private createTaskOffline = async (patch: TaskPatch): Promise<Task | null> => {
    const tempId = await nextTempId();
    const local = buildLocalTask({
      id: tempId,
      patch,
      lists: this.boot?.lists ?? [],
      inboxListId: this.boot?.inboxListId ?? 0,
      origin:
        this.selection.kind === 'smart'
          ? { kind: 'smart', key: this.selection.key }
          : {
              kind: this.selection.kind,
              id: this.selection.kind === 'search' ? undefined : this.selection.id
            }
    });
    await putLocalTask(local);
    await enqueue({ kind: 'create', taskId: tempId, tempId, patch });
    await this.refreshOfflineState();
    this.tasks = [local, ...this.tasks];
    this.taskIndex = { ...this.taskIndex, [tempId]: local };
    this.toast(`已离线记下「${local.title}」· 联网后自动同步`);
    return local;
  };

  createTask = async (patch: TaskPatch) => {
    try {
      // 新建任务的归属：要让任务**留在当前视图里**，否则用户看到的是一条 toast
      // 加一个空列表，第一反应是"没记上"。凡当前视图的约束能被表达的，就直接写进任务：
      // 标签视图补标签、逾期视图补过期日、高优先级补优先级、收藏补星标。
      if (patch.listId === undefined && this.selection.kind === 'list')
        patch.listId = this.selection.id;
      if (this.selection.kind === 'tag' && patch.tagIds === undefined)
        patch.tagIds = [this.selection.id];
      if (
        patch.dueDate === undefined &&
        patch.listId === undefined &&
        this.selection.kind === 'smart'
      ) {
        // 智能清单：能靠日期/属性推断的补上（任务默认就是"今天做"的）
        if (this.selection.key === 'today') patch.dueDate = todayStr();
        else if (this.selection.key === 'tomorrow') patch.dueDate = addDays(todayStr(), 1);
        else if (this.selection.key === 'week' || this.selection.key === 'next7')
          patch.dueDate = todayStr();
        else if (this.selection.key === 'overdue') patch.dueDate = addDays(todayStr(), -1);
        else if (this.selection.key === 'high' && patch.priority === undefined) patch.priority = 3;
        else if (this.selection.key === 'starred' && patch.starred === undefined)
          patch.starred = true;
      }
      const t = await api.createTask(patch);
      // 分组 / 搜索等推断不出归属的视图如实说明它去了哪里（否则任务"即刻消失"）
      const home = this.selection.kind === 'list' ? '' : t.listName;
      this.toast(home ? `已记下「${t.title}」· 存入「${home}」` : `已记下「${t.title}」`);
      this.reconcile();
      return t;
    } catch (e) {
      if (isNetworkError(e)) return this.createTaskOffline(patch);
      this.handleError(e, '创建任务失败');
      return null;
    }
  };

  /**
   * 离线时改一条任务。
   *
   * 两条分支：改的是离线新建的任务（负数 id）就直接改本地那份，不必再排一条队列；
   * 改的是服务端已有的任务则既改本地（让界面立刻反映）又排一条 patch。
   */
  private updateTaskOffline = async (id: number, patch: TaskPatch): Promise<Task | null> => {
    const isNew = isTempTaskId(id);
    if (isNew) {
      const current = this.localTasks.find((t) => t.id === id);
      if (!current) return null;
      // subtasks 故意不并进来：TaskPatch 里那是「一串草稿」，
      // 而 Task.subtasks 是带 id / 父子关系的成品结构。离线这条路也不支持改子任务
      // （addSubtask 仍走在线接口），硬拼只会造出半成品。
      const { subtasks: _drafts, ...fields } = patch;
      const next: LocalTask = { ...current, ...fields, id };
      if (patch.tagIds) {
        next.tags = patch.tagIds
          .map((tid) => (this.boot?.tags ?? []).find((t) => t.id === tid))
          .filter((t): t is Tag => !!t);
      }
      next.updatedAt = new Date().toISOString();
      await putLocalTask(next);
      await this.refreshOfflineState();
      this.tasks = this.tasks.map((t) => (t.id === id ? next : t));
      return next;
    }
    this.tasks = this.tasks.map((t) => {
      if (t.id !== id) return t;
      const { subtasks: _drafts, ...fields } = patch;
      const merged: Task = { ...t, ...fields, id };
      if (patch.tagIds) {
        merged.tags = patch.tagIds
          .map((tid) => (this.boot?.tags ?? []).find((g) => g.id === tid))
          .filter((g): g is Tag => !!g);
      }
      if (patch.status === 'done') merged.completedAt = t.completedAt ?? new Date().toISOString();
      if (patch.status === 'todo' || patch.status === 'in_progress') merged.completedAt = null;
      return merged;
    });
    await enqueue({ kind: 'patch', taskId: id, patch });
    await this.refreshOfflineState();
    this.toast('改动已离线保存，联网后同步');
    return null;
  };

  updateTask = async (id: number, patch: TaskPatch) => {
    // 并发保护：把本机看到的版本带上去。若另一台设备在这期间改过同一条，
    // 服务端回 409，我们据此提示「已被改过」而不是默默覆盖。
    const current = this.tasks.find((t) => t.id === id);
    try {
      const t = await api.updateTask(id, patch, current ? String(current.version) : undefined);
      this.patchLocalTask(t);
      this.reconcile();
      return t;
    } catch (e) {
      if (isNetworkError(e)) return this.updateTaskOffline(id, patch);
      if (e instanceof ApiError && e.status === 409) {
        this.toast('这条已在别处被修改，正在取回最新内容', 'info');
        void this.refreshTasks();
        return null;
      }
      this.handleError(e, '更新任务失败');
      return null;
    }
  };

  /** 从界面各处移除一条任务：列表、索引、详情、多选——五处必须一起清。 */
  private removeTaskLocally = (id: number) => {
    this.tasks = this.tasks.filter((t) => t.id !== id);
    if (id in this.taskIndex) {
      const n = { ...this.taskIndex };
      delete n[id];
      this.taskIndex = n;
    }
    this.selectedIds = this.selectedIds.filter((x) => x !== id);
  };

  deleteTask = async (id: number) => {
    try {
      await api.deleteTask(id);
      this.removeTaskLocally(id);
      if (this.selectedTaskId === id) this.selectedTaskId = null;
      this.toast('已删除');
      this.reconcile();
    } catch (e) {
      if (isNetworkError(e)) {
        // 离线新建的任务还没落到服务端，删掉本地那份即可，不必排队列。
        if (isTempTaskId(id)) {
          await dropLocalTask(id);
          await this.refreshOfflineState();
          this.removeTaskLocally(id);
          if (this.selectedTaskId === id) this.selectedTaskId = null;
          this.toast('已删除');
          return;
        }
        this.removeTaskLocally(id);
        if (this.selectedTaskId === id) this.selectedTaskId = null;
        await enqueue({ kind: 'delete', taskId: id });
        await this.refreshOfflineState();
        this.toast('已离线删除，联网后同步');
        return;
      }
      this.handleError(e, '删除失败');
    }
  };

  /**
   * 离线完成 / 恢复。
   *
   * 排进队列的是「置位」而不是「翻转」：离线这段时间里服务端状态完全可能被别人
   * 改过，重放时再翻转一次就会得到与用户意图相反的结果。重复任务的顺延由服务端
   * 的幂等完成接口在重放那一刻补上，所以离线时先不预告「下一次安排在几号」。
   */
  private toggleTaskOffline = async (
    id: number,
    /** 乐观翻转之前的完成态：调用方已把 this.tasks 翻过一次，现场再读会得到反值。
     *  React 版闭包恰好持有翻转前的快照，Svelte 版 this.tasks 是活状态，必须显式传。 */
    wasDone?: boolean
  ): Promise<{ task: Task; nextTask: Task | null } | null> => {
    const cur = this.tasks.find((t) => t.id === id);
    if (!cur) return null;
    const completed = wasDone !== undefined ? !wasDone : cur.status !== 'done';

    if (isTempTaskId(id)) {
      // 离线新建的任务：origin 是它的归属依据，改状态时不能丢。
      const next: LocalTask = {
        ...(cur as LocalTask),
        status: completed ? 'done' : 'todo',
        completedAt: completed ? new Date().toISOString() : null,
        updatedAt: new Date().toISOString()
      };
      await putLocalTask(next);
      await this.refreshOfflineState();
      this.tasks = this.tasks.map((t) => (t.id === id ? next : t));
      this.toast(completed ? '已完成 · 联网后同步' : '已恢复 · 联网后同步');
      return { task: next, nextTask: null };
    }

    this.tasks = this.tasks.map((t) =>
      t.id === id
        ? {
            ...t,
            status: completed ? 'done' : 'todo',
            completedAt: completed ? new Date().toISOString() : null,
            updatedAt: new Date().toISOString()
          }
        : t
    );
    await enqueue({ kind: 'done', taskId: id, completed });
    await this.refreshOfflineState();
    if (completed && this.settings.soundOn !== '0') playTick();
    this.toast(completed ? '已完成 · 联网后同步' : '已恢复 · 联网后同步');
    return { task: { ...cur, status: completed ? 'done' : 'todo' }, nextTask: null };
  };

  toggleTask = async (id: number) => {
    const cur = this.tasks.find((t) => t.id === id);
    const wasDone = cur?.status === 'done';
    if (cur) {
      // 乐观翻转，让勾选零延迟；随后用服务端结果覆盖。
      this.tasks = this.tasks.map((t) =>
        t.id === id ? { ...t, status: t.status === 'done' ? 'todo' : 'done' } : t
      );
    }
    try {
      const res = await api.toggleTask(id);
      this.patchLocalTask(res.task);
      if (res.completed) {
        if (this.settings.soundOn !== '0') playTick();
        if (res.nextTask) {
          this.toast(`已完成，下一次安排在 ${res.nextTask.dueDate ?? '—'}`);
        } else {
          this.toast('已完成 · 敬终');
        }
      }
      this.reconcile();
      return res;
    } catch (e) {
      if (isNetworkError(e)) return this.toggleTaskOffline(id, wasDone);
      this.handleError(e, '操作失败');
      void this.refreshTasks();
      return null;
    }
  };

  moveTask = async (
    id: number,
    body: { listId?: number; dueDate?: string | null; dueTime?: string | null }
  ) => {
    try {
      const t = await api.moveTask(id, body);
      this.patchLocalTask(t);
      this.reconcile();
    } catch (e) {
      if (isNetworkError(e)) {
        this.tasks = this.tasks.map((t) => {
          if (t.id !== id) return t;
          const list = (this.boot?.lists ?? []).find((l) => l.id === (body.listId ?? t.listId));
          return {
            ...t,
            listId: body.listId ?? t.listId,
            listName: list?.name ?? t.listName,
            listColor: list?.color ?? t.listColor,
            folderId: list?.folderId ?? t.folderId,
            dueDate: body.dueDate === undefined ? t.dueDate : body.dueDate,
            dueTime: body.dueTime === undefined ? t.dueTime : body.dueTime
          };
        });
        if (isTempTaskId(id)) {
          await this.updateTaskOffline(id, {
            listId: body.listId,
            dueDate: body.dueDate,
            dueTime: body.dueTime
          });
        } else {
          await enqueue({ kind: 'move', taskId: id, move: body });
          await this.refreshOfflineState();
        }
        this.toast('已离线改期，联网后同步');
        return;
      }
      this.handleError(e, '移动失败');
    }
  };

  /** 跳过重复任务的本次发生：不记为完成，只把日期推到下一次。 */
  skipTask = async (id: number) => {
    try {
      const t = await api.skipTask(id);
      this.patchLocalTask(t);
      this.toast(t.dueDate ? `已跳过本次，下一次在 ${t.dueDate}` : '已跳过本次');
      this.reconcile();
    } catch (e) {
      this.handleError(e, '跳过失败');
      void this.refreshTasks();
    }
  };

  batch = async (action: BatchAction, extra?: { listId?: number; dueDate?: string }) => {
    if (!this.selectedIds.length) return;
    try {
      const r = await api.batch(this.selectedIds, action, extra);
      // 「完成」是幂等的集合操作（已在服务端改为只对未完成项生效），
      // 文案要与实际动作对应，不能一律含糊成"已处理"。
      const label =
        action === 'complete'
          ? '已完成'
          : action === 'reopen'
            ? '已恢复'
            : action === 'delete'
              ? '已删除'
              : action === 'archive'
                ? '已归档'
                : action === 'unarchive'
                  ? '已取消归档'
                  : '已处理';
      this.toast(`${label} ${r.affected} 项`);
      this.selectedIds = [];
      this.multiSelect = false;
      this.reconcile();
    } catch (e) {
      this.handleError(e, '批量操作失败');
    }
  };

  /** 复制任务：副本落在原任务之后，标题带「（副本）」以便一眼分辨。 */
  duplicateTask = async (id: number) => {
    try {
      const t = await api.duplicateTask(id);
      this.toast(`已复制为「${t.title}」`);
      this.reconcile();
      return t;
    } catch (e) {
      this.handleError(e, '复制任务失败');
      return null;
    }
  };

  /**
   * 清空已完成任务。只清当前清单还是清全部，由调用方决定并负责二次确认——
   * 这是一条真的会删数据的路，store 不该自作主张。
   */
  purgeCompleted = async (listId?: number) => {
    try {
      const r = await api.purgeCompleted(listId);
      if (r.affected > 0) this.toast(`已清空 ${r.affected} 项已完成任务`);
      else this.toast('没有可以清空的已完成任务', 'info');
      this.reconcile();
      return r.affected;
    } catch (e) {
      this.handleError(e, '清空失败');
      return 0;
    }
  };

  // ---------- 撤销与操作历史 ----------

  undoDelete = async () => {
    try {
      const r = await api.undo();
      this.toast(`已恢复 ${r.restored} 项`);
      this.reconcile();
    } catch (e) {
      this.handleError(e, '撤销失败');
      // 槽位可能刚好过期，重新问一次服务端把提示条收起来。
      void api
        .undoState()
        .then((u) => {
          this.undo = u;
        })
        .catch(() => undefined);
    }
  };

  dropUndo = async () => {
    this.undo = null;
    try {
      await api.dropUndo();
    } catch {
      /* 放弃撤销不是关键路径，失败也不打扰用户 */
    }
  };

  loadActivities = async () => {
    try {
      const r = await api.listActivities();
      this.activities = r.activities ?? [];
      this.activitiesLoaded = true;
    } catch (e) {
      this.handleError(e, '加载操作历史失败');
    }
  };

  clearActivities = async () => {
    try {
      await api.clearActivities();
      this.activities = [];
    } catch (e) {
      this.handleError(e, '清空历史失败');
    }
  };

  // ---------- 保存的筛选条件 ----------

  saveFilter = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) {
      this.toast('请给这组条件起个名字', 'error');
      return null;
    }
    if (!isFilterActive(this.filters)) {
      this.toast('当前没有生效的筛选条件', 'info');
      return null;
    }
    try {
      // 连同「在哪儿看、怎么看、怎么排」一起存：只存筛选条件的话，
      // 套用时清单和排序还是当前这一份，用户会以为没生效。
      const f = await api.createSavedFilter({
        name: trimmed,
        query: bundleToQuery(this.filters, {
          selection: this.selection,
          view: this.view,
          sortBy: this.sortBy
        })
      });
      this.savedFilters = [...this.savedFilters, f];
      this.toast(`已保存筛选「${f.name}」`);
      return f;
    } catch (e) {
      this.handleError(e, '保存筛选失败');
      return null;
    }
  };

  applySavedFilter = (f: SavedFilter) => {
    const { filter, scope } = parseSavedQuery(f.query);
    this.filters = filter;
    if (scope) {
      // 作用域缺失的旧记录只改筛选，不动当前的清单与视图——
      // 凭空跳走比不跳更糟，用户会丢掉正在看的东西。
      this.selection = scope.selection;
      this.view = scope.view;
      if (scope.sortBy && scope.sortBy !== this.sortBy)
        void this.saveSettings({ sortBy: scope.sortBy as TaskSort });
    }
    this.toast(`已套用筛选「${f.name}」`);
  };

  renameSavedFilter = async (id: number, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    this.savedFilters = this.savedFilters.map((f) => (f.id === id ? { ...f, name: trimmed } : f));
    try {
      await api.updateSavedFilter(id, { name: trimmed });
    } catch (e) {
      this.handleError(e, '重命名失败');
      void this.refreshBoot();
    }
  };

  deleteSavedFilter = async (id: number) => {
    this.savedFilters = this.savedFilters.filter((f) => f.id !== id);
    try {
      await api.deleteSavedFilter(id);
    } catch (e) {
      this.handleError(e, '删除筛选失败');
      void this.refreshBoot();
    }
  };

  // ---------- 子任务 ----------

  /** 递归找「哪条任务的子树里含有这条子任务」——子任务可以嵌套，不能只扫顶层。 */
  private findTaskBySubtaskId = (list: Task[], id: number): Task | undefined =>
    list.find((t) => {
      const hit = (subs: Task['subtasks']): boolean =>
        subs.some((s) => s.id === id || hit(s.children));
      return hit(t.subtasks);
    });

  addSubtask = async (
    taskId: number,
    title: string,
    opts?: { parentId?: number; dueDate?: string | null }
  ) => {
    try {
      await api.addSubtask(taskId, title, opts);
      const t = await api.getTask(taskId);
      this.patchLocalTask(t);
    } catch (e) {
      this.handleError(e, '新增子任务失败');
    }
  };

  updateSubtask = async (
    id: number,
    patch: { title?: string; done?: boolean; dueDate?: string | null; reminders?: number[] }
  ) => {
    if (!this.online) {
      // 离线：本地先生效（勾选必须零延迟），再入队。
      // 子任务树可能有多层，逐层找、找到就改，并把完成度按新状态重算——
      // 进度条与勾选状态对不上是这类乐观更新最容易露的破绽。
      this.tasks = this.tasks.map((t) => {
        if (!findSubtask(t.subtasks, id)) return t;
        const r = applySubtaskPatch(t.subtasks, id, patch);
        return { ...t, subtasks: r.subs, subtaskDone: r.done, subtaskOpen: r.open };
      });
      await enqueue({ kind: 'subtask', taskId: 0, subtask: { id, patch } });
      await this.refreshOfflineState();
      this.toast('已记录 · 联网后同步');
      return;
    }
    try {
      await api.updateSubtask(id, patch);
      // 子任务归属父任务，重新取一次父任务即可拿到最新进度。
      const parent = this.findTaskBySubtaskId(this.tasks, id);
      if (parent) this.patchLocalTask(await api.getTask(parent.id));
    } catch (e) {
      this.handleError(e, '更新子任务失败');
    }
  };

  deleteSubtask = async (id: number) => {
    try {
      await api.deleteSubtask(id);
      const parent = this.findTaskBySubtaskId(this.tasks, id);
      if (parent) this.patchLocalTask(await api.getTask(parent.id));
    } catch (e) {
      this.handleError(e, '删除子任务失败');
    }
  };

  // ---------- 任务间关联 ----------

  addTaskLink = async (taskId: number, linkedTaskId: number, kind: 'related' | 'blocked_by') => {
    try {
      await api.addTaskLink(taskId, linkedTaskId, kind);
      this.patchLocalTask(await api.getTask(taskId));
    } catch (e) {
      this.handleError(e, '建立关联失败');
    }
  };

  removeTaskLink = async (linkId: number) => {
    // 删的是「视角」里的一条边；删完把当前任务刷新一遍即可。
    const owner = this.tasks.find((t) => t.links?.some((l) => l.id === linkId));
    try {
      await api.deleteTaskLink(linkId);
      if (owner) this.patchLocalTask(await api.getTask(owner.id));
    } catch (e) {
      this.handleError(e, '删除关联失败');
    }
  };

  // ---------- 组织 ----------

  createFolder = async (name: string, color?: string, parentId?: number) => {
    try {
      const f = await api.createFolder({ name, color, parentId });
      await this.refreshBoot();
      this.toast(`已创建分组「${f.name}」`);
      return f;
    } catch (e) {
      this.handleError(e, '创建分组失败');
      return null;
    }
  };

  updateFolder = async (
    id: number,
    patch: Partial<{
      name: string;
      color: string;
      collapsed: boolean;
      archived: boolean;
      parentId: number | null;
      moveToRoot: boolean;
    }>
  ) => {
    // 折叠是高频交互，先本地生效再落库（之后不会 refreshBoot，这条路径是唯一来源）。
    if (patch.collapsed !== undefined && this.boot) {
      this.boot = {
        ...this.boot,
        folders: mapFolderInTree(this.boot.folders, id, (f) => ({
          ...f,
          collapsed: patch.collapsed!
        }))
      };
    }
    try {
      await api.updateFolder(id, patch);
      if (patch.collapsed === undefined) await this.refreshBoot();
      return true;
    } catch (e) {
      this.handleError(e, '更新分组失败');
      await this.refreshBoot();
      return false;
    }
  };

  deleteFolder = async (id: number) => {
    try {
      await api.deleteFolder(id);
      if (this.selection.kind === 'folder' && this.selection.id === id)
        this.selection = DEFAULT_SELECTION;
      await this.refreshBoot();
      this.toast('分组已删除，其中清单与子分组提到上一层');
    } catch (e) {
      this.handleError(e, '删除分组失败');
    }
  };

  createList = async (name: string, folderId?: number, color?: string) => {
    try {
      const l = await api.createList({ name, folderId, color });
      await this.refreshBoot();
      this.selection = { kind: 'list', id: l.id };
      this.toast(`已创建清单「${l.name}」`);
      return l;
    } catch (e) {
      this.handleError(e, '创建清单失败');
      return null;
    }
  };

  updateList = async (
    id: number,
    patch: Partial<{
      name: string;
      color: string;
      icon: string;
      folderId: number;
      moveToRoot: boolean;
      archived: boolean;
      starred: boolean;
    }>
  ) => {
    // 收藏是单点交互，先本地翻转再落库；失败时把原值拨回去，不让 UI 说谎。
    // 用 holder 对象承载：回滚发生在 await 之后，直接读 boot 会拿到已翻转的值。
    const prev: { value: { starred: boolean; archived: boolean } | null } = { value: null };
    if ((patch.starred !== undefined || patch.archived !== undefined) && this.boot) {
      const cur = this.boot.lists.find((l) => l.id === id);
      if (cur) prev.value = { starred: cur.starred, archived: cur.archived };
      this.boot = {
        ...this.boot,
        lists: this.boot.lists.map((l) =>
          l.id === id
            ? {
                ...l,
                starred: patch.starred ?? l.starred,
                archived: patch.archived ?? l.archived
              }
            : l
        )
      };
    }
    try {
      await api.updateList(id, patch);
      await this.refreshBoot();
      return true;
    } catch (e) {
      this.handleError(e, '更新清单失败');
      if (prev.value && this.boot) {
        const back = prev.value;
        this.boot = {
          ...this.boot,
          lists: this.boot.lists.map((l) =>
            l.id === id ? { ...l, starred: back.starred, archived: back.archived } : l
          )
        };
      }
      return false;
    }
  };

  deleteList = async (id: number) => {
    try {
      await api.deleteList(id);
      if (this.selection.kind === 'list' && this.selection.id === id)
        this.selection = DEFAULT_SELECTION;
      await this.refreshBoot();
      this.toast('清单已删除');
    } catch (e) {
      this.handleError(e, '删除清单失败');
    }
  };

  ensureTags = async (names: string[]) => {
    try {
      const r = await api.ensureTags(names);
      if (this.boot) this.boot = { ...this.boot, tags: r.tags };
      return r.tags.filter((t) => names.includes(t.name));
    } catch (e) {
      this.handleError(e, '创建标签失败');
      // null 表示「没建成」：调用方据此中止建任务，避免预览有标签、落库却丢了。
      return null;
    }
  };

  createTag = async (name: string, color?: string) => {
    try {
      const t = await api.createTag({ name, color });
      await this.refreshBoot();
      return t;
    } catch (e) {
      this.handleError(e, '创建标签失败');
      return null;
    }
  };

  updateTag = async (id: number, patch: { name?: string; color?: string }) => {
    try {
      await api.updateTag(id, patch);
      await this.refreshBoot();
      void this.refreshTasks();
      return true;
    } catch (e) {
      this.handleError(e, '更新标签失败');
      return false;
    }
  };

  deleteTag = async (id: number) => {
    try {
      await api.deleteTag(id);
      if (this.selection.kind === 'tag' && this.selection.id === id)
        this.selection = DEFAULT_SELECTION;
      await this.refreshBoot();
      void this.refreshTasks();
    } catch (e) {
      this.handleError(e, '删除标签失败');
    }
  };

  // ---------- 今日重点 ----------

  setTodayFocus = async (ids: number[]) => {
    await this.saveSettings({ dailyFocus: JSON.stringify({ date: todayStr(), ids }) });
  };

  /** 把一批任务并入全量索引。晨省快照（overdue/today/inbox）里勾选的任务
   *  不经过主界面 tasks，需显式注册，今日重点才能显示真实标题。 */
  registerTasks = (ts: Task[]) => {
    let changed = false;
    const next = { ...this.taskIndex };
    for (const t of ts) {
      if (next[t.id] !== t) {
        next[t.id] = t;
        changed = true;
      }
    }
    if (changed) this.taskIndex = next;
  };

  // ---------- 提醒处理 ----------

  dismissReminder = (key: string) => {
    this.reminders = this.reminders.filter((h) => `${h.ackId}|${h.fireAt}` !== key);
    // 回执推迟到「用户处理」这一刻：轮询收到即 ack 的旧口径会让 snooze 无处安放。
    const sep = key.indexOf('|');
    if (sep > 0) {
      const ackId = Number(key.slice(0, sep));
      const fireAt = key.slice(sep + 1);
      if (Number.isFinite(ackId) && ackId !== 0 && fireAt) {
        void api.ackReminder(ackId, fireAt).catch(() => undefined);
      }
    }
    this.remindChannel?.postMessage({ type: 'dismiss', key });
  };

  snoozeReminder = async (hit: ReminderHit, minutes: number) => {
    const key = `${hit.ackId}|${hit.fireAt}`;
    try {
      await api.snoozeReminder(hit.ackId, hit.fireAt, minutes);
    } catch (e) {
      // 服务端没记上就不能本地假装推迟：否则到期后轮询会把它默默带回来。
      this.handleError(e, '设置稍后提醒失败');
      return;
    }
    this.reminders = this.reminders.filter((h) => `${h.ackId}|${h.fireAt}` !== key);
    // 到期重弹要重新通知：抹掉「弹过了」的记号，交给下一次轮询当新提醒。
    forgetNotified(key);
    this.remindChannel?.postMessage({ type: 'snooze', key });
    this.toast(`${minutes} 分钟后再提醒`);
  };

  // ---------- 专注 ----------

  startFocus = (taskId: number | null, minutes: number) => {
    this.focus = {
      taskId,
      minutes,
      running: true,
      endsAt: Date.now() + minutes * 60_000,
      remaining: minutes * 60
    };
    // 秒级节拍挂在这里（原 React 版是 [focus.running] 的 effect）：
    // 只有 startFocus / stopFocus 会翻转 running，用方法管定时器可避免
    // focus 每秒一变就把 interval 拆了重建。
    if (this.focusTimer) window.clearInterval(this.focusTimer);
    this.focusTimer = window.setInterval(() => this.tickFocus(), 1000);
  };

  stopFocus = async (completed: boolean) => {
    // 先取快照再复位：复位后 focus.taskId 已是 null，记录专注必须用开始时那条任务。
    const snap = this.focus;
    const elapsed = snap.minutes * 60 - snap.remaining;
    if (this.focusTimer) {
      window.clearInterval(this.focusTimer);
      this.focusTimer = null;
    }
    this.focus = { taskId: null, minutes: 25, running: false, endsAt: null, remaining: 25 * 60 };
    if (completed && elapsed >= 60) {
      try {
        await api.addFocus({ taskId: snap.taskId, minutes: Math.round(elapsed / 60) });
        this.toast(`专注 ${Math.round(elapsed / 60)} 分钟已记录`);
        void this.loadStats();
      } catch (e) {
        this.handleError(e, '记录专注失败');
      }
    }
  };

  tickFocus = () => {
    const f = this.focus;
    if (!f.running || !f.endsAt) return;
    this.focus = { ...f, remaining: Math.max(0, Math.round((f.endsAt - Date.now()) / 1000)) };
  };

  // ---------- 确认框 ----------

  confirm = (opts: { title: string; message: string; confirmText?: string; danger?: boolean }) =>
    new Promise<boolean>((resolve) => {
      this.confirmState = {
        id: ++this.confirmSeq,
        title: opts.title,
        message: opts.message,
        confirmText: opts.confirmText ?? '确定',
        danger: opts.danger ?? false,
        resolve
      };
    });

  resolveConfirm = (ok: boolean) => {
    this.confirmState?.resolve(ok);
    this.confirmState = null;
  };

  // ---------- 设置 ----------

  saveSettings = async (patch: Settings) => {
    const next = { ...this.settings, ...patch };
    this.settings = next;
    try {
      const clean: Record<string, string> = {};
      for (const [k, v] of Object.entries(next)) if (typeof v === 'string') clean[k] = v;
      await api.saveSettings(clean);
    } catch (e) {
      this.handleError(e, '保存设置失败');
    }
  };

  setSortBy = (v: TaskSort) => void this.saveSettings({ sortBy: v });

  // 排序变化的重拉不在此单设 effect：sortBy 是 refreshTasks 的依赖，
  // 下方「视图 / 选择变化时拉取任务」的 effect 已随其变化触发 —— 再挂一条就是
  // 一次改排序打两个请求（09-24 审查 G14 的遗留，勿再加回）。

  // ---------- 装配：全部长活 effect 集中在这里 ----------

  constructor() {
    $effect.root(() => {
      // 累计任务索引：每次 tasks 变化并入（读 prev 走 untrack，避免把
      // taskIndex 自己写成依赖 —— 写入相同引用不会触发，但没必要多跑一轮）。
      $effect(() => {
        const tasks = this.tasks;
        const prev = untrack(() => this.taskIndex);
        let changed = false;
        const next = { ...prev };
        for (const t of tasks) {
          if (next[t.id] !== t) {
            next[t.id] = t;
            changed = true;
          }
        }
        if (changed) this.taskIndex = next;
      });

      // 服务端启用访问口令后，任何 401 都直接把界面切到解锁态，
      // 而不是让各个视图各自弹一条「请求失败」。
      $effect(() => {
        setUnauthorizedHandler(() => {
          this.locked = true;
        });
        return () => setUnauthorizedHandler(null);
      });

      // 初次装配：待同步条数与本地任务表。
      $effect(() => {
        void this.refreshOfflineState();
      });

      // 联网后送队列。刚进来先等一拍，让首次加载的请求先落地，免得两边抢带宽。
      $effect(() => {
        if (!this.online) return;
        const t = window.setTimeout(() => void this.syncNow(), 1200);
        return () => window.clearTimeout(t);
      });

      // 从后台切回前台时补一次。iOS 上从「已切走」的状态恢复，online 事件经常根本不触发。
      // pendingSync 在监听器（嵌套回调）里读：执行时才取值，不构成 effect 依赖。
      $effect(() => {
        const onVisible = () => {
          if (document.visibilityState === 'visible' && navigator.onLine && this.pendingSync > 0) {
            void this.syncNow();
          }
        };
        document.addEventListener('visibilitychange', onVisible);
        return () => document.removeEventListener('visibilitychange', onVisible);
      });

      // 兜底：online 事件也未必每次都准。iOS 从后台切回、弱网反复切换时都常见
      // 「其实已经联网，却没有 online 事件」的情况，所以另有一道定期重试。
      $effect(() => {
        const t = window.setInterval(() => {
          if (this.pendingSync > 0 && navigator.onLine) void this.syncNow();
        }, 20_000);
        return () => window.clearInterval(t);
      });

      // 首屏与列表并行：弱网（地铁、电梯）下一个往返就是几百毫秒，
      // 能省一个就省一个。refreshTasks 的同步前缀会读 selection/keyword/sortBy，
      // 若直接调用会把它们挂成依赖、导致首屏加载被反复触发 —— 故走 untrack。
      $effect(() => {
        let alive = true;
        untrack(() => {
          void this.refreshTasks();
        });
        (async () => {
          // 任务列表与首屏数据同时发出。这次拉的是「默认筛选口径」，
          // boot 到达后若设置不同（例如关闭了「显示已完成」），
          // 下面「视图 / 选择变化时拉取任务」的 effect 会自动再拉一次补正。
          try {
            const [b, meta] = await Promise.all([api.bootstrap(), api.repeatMeta()]);
            if (!alive) return;
            this.boot = b;
            this.repeatMeta = meta;
            this.savedFilters = b.savedFilters ?? [];
            this.undo = b.undo ?? null;
            // 未设置过外观时默认「跟随系统」，避免第一次打开就与系统主题相逆。
            const stored = b.settings ?? {};
            const theme: ThemeMode =
              stored.theme === 'dark' || stored.theme === 'light' || stored.theme === 'auto'
                ? stored.theme
                : 'auto';
            this.settings = { ...stored, theme, accent: stored.accent || 'seal' };
          } catch (e) {
            if (alive) this.handleError(e, '无法连接到服务');
          } finally {
            if (alive) this.loading = false;
          }
        })();
        return () => {
          alive = false;
        };
      });

      // 视图 / 选择变化时拉取任务。
      // React 版 refreshTasks 的 useCallback 依赖是 [selection, keyword, sortBy,
      // showCompleted, localTasks, handleError]，effect 靠 refreshTasks 引用变化触发。
      // Svelte 版必须在任何提前返回之前把同一批变化源读齐：firstTasksFetched 门闩若
      // 先返回，selection/keyword/sortBy 就没进依赖，视图切换永远不会重拉——刷新后
      // 切视图会把上一次查询的数据当新视图显示（冒烟「重新加载后顺序已落库」失败）。
      $effect(() => {
        void this.showCompleted;
        void this.localTasks;
        void this.selection;
        void this.keyword;
        void this.sortBy;
        if (this.loading) return;
        // 首屏那次已经在加载阶段并行发过了，这里不要再打第二次。
        if (!this.firstTasksFetched) {
          this.firstTasksFetched = true;
          return;
        }
        void this.refreshTasks();
      });

      // 推送里的深链：服务端推出的消息带 /?remind=<任务 id>，
      // 点开就直达那一条，而不是让人自己在列表里找。参数随即从地址栏抹掉，
      // 免得刷新或转发时又把这条旧参数带出去。
      $effect(() => {
        if (this.loading) return;
        const params = new SvelteURLSearchParams(window.location.search);
        const raw = params.get('remind');
        if (!raw) return;
        const id = Number(raw);
        if (Number.isFinite(id) && id > 0) this.selectedTaskId = id;
        params.delete('remind');
        const q = params.toString();
        window.history.replaceState(null, '', window.location.pathname + (q ? '?' + q : ''));
      });

      // 快捷入口：/?add=明天下午3点交材料 —— 把这句话填进快速添加框并聚焦。
      // iOS 的「快捷指令」与小组件只能打开一个 URL，这条深链就是它们与慎始的接口。
      $effect(() => {
        if (this.loading) return;
        const params = new SvelteURLSearchParams(window.location.search);
        const raw = params.get('add') ?? params.get('text');
        if (!raw) return;
        this.quickAddSeed = raw;
        params.delete('add');
        params.delete('text');
        const q = params.toString();
        window.history.replaceState(null, '', window.location.pathname + (q ? '?' + q : ''));
      });

      // 跨设备实时通道：服务端一有变更就推一条，本机立刻对账。
      // 此前只能等轮询（角标 5 分钟、提醒 30 秒），手机上等同于「另一个设备上做的事看不见」。
      $effect(() => {
        if (this.loading) return;
        if (typeof EventSource === 'undefined') return;
        let es: EventSource | null = null;
        let retry = 0;
        let timer = 0;
        const connect = () => {
          es = new EventSource('/api/stream');
          es.onopen = () => {
            retry = 0;
          };
          // reconcile 在嵌套回调里读：不成为依赖，也不会因它变化而重连。
          es.onmessage = () => this.reconcile();
          es.onerror = () => {
            // 断线自己退避重连；离线时不重试，等 online 事件再来接上。
            es?.close();
            es = null;
            if (!navigator.onLine) return;
            retry = Math.min(retry + 1, 5);
            timer = window.setTimeout(connect, 1000 * 2 ** (retry - 1));
          };
        };
        connect();
        const onOnline = () => {
          if (es) return;
          retry = 0;
          connect();
        };
        window.addEventListener('online', onOnline);
        return () => {
          window.clearTimeout(timer);
          window.removeEventListener('online', onOnline);
          es?.close();
        };
      });

      // 系统外观变化时实时同步（macOS 的「自动」切换日落模式、定时切换都走这里）。
      $effect(() => {
        const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
        if (!mq) return;
        const onChange = (e: MediaQueryListEvent) => {
          this.systemDark = e.matches;
        };
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
      });

      // 主题与外观
      $effect(() => {
        const resolved = this.resolvedTheme;
        const accent = this.settings.accent;
        const root = document.documentElement;
        root.dataset.theme = resolved;
        root.dataset.accent = accent || 'seal';
        root.style.colorScheme = resolved;
        // theme-color 有深浅两条（带 media），这里一律写成当前生效的那一色：
        // 只改第一条的话，系统处于深色时浏览器读的是第二条，改了等于没改。
        const color = resolved === 'dark' ? '#171513' : '#faf7f2';
        document
          .querySelectorAll('meta[name="theme-color"]')
          .forEach((m) => m.setAttribute('content', color));
      });

      // 界面字号：改根元素 font-size，正文与间距一起缩放。
      // 用百分比而不是 px，这样浏览器自身的「默认字号」偏好仍然生效。
      $effect(() => {
        const scale = fontScaleOf(this.settings.fontScale);
        const root = document.documentElement;
        if (scale === 1) root.style.removeProperty('font-size');
        else root.style.fontSize = `${Math.round(scale * 100)}%`;
      });

      // 周期刷新角标，让「今天 / 最近7天」的计数不因跨天而失真
      $effect(() => {
        const t = window.setInterval(() => void this.refreshBoot(), 5 * 60 * 1000);
        return () => window.clearInterval(t);
      });

      // 提醒轮询：每 30 秒问一次服务端「现在该提醒什么」。
      // 口径：服务端集合为准全量对齐本地状态——改期/完成/别的标签页处理过的旧 hit
      // 自动消失，刷新后未处理的自动回来；「收到即回执」改成了「用户处理时才回执」，
      // 否则「稍后提醒」到期后服务端已永久静默，永远弹不回来。
      //
      // 桌面通知只对 fireAt 已到的那几条弹（服务端 lookahead 会提前两小时把提醒送进来，
      // 那是给提醒中心列「即将」用的，不是催办）。去重键落在 localStorage：
      // 只记在内存里，刷新一次就等于把未处理的提醒重新弹一遍。
      $effect(() => {
        if (this.loading) return;
        const soundOn = this.settings.soundOn;
        const poll = async () => {
          try {
            const r = await api.dueReminders(120);
            const hits = r.reminders;
            // 去重与回执统一用 ackId（子任务为负数）：用 task.id 会让所有子任务提醒
            // 挤在「0|fireAt」一个键上互相过滤，且 ack 传 0 必被服务端拒绝。
            const due = hits.filter((h) => h.overdue);
            const fresh = due.filter((h) => !notified().has(`${h.ackId}|${h.fireAt}`));
            const freshKeys = fresh.map((h) => `${h.ackId}|${h.fireAt}`);
            rememberNotified(freshKeys);
            for (const h of fresh) {
              const name = h.subtask ? `${h.task.title} · ${h.subtask.title}` : h.task.title;
              pushNotification(`慎始 · ${name}`, `${h.dueLabel}（已到时间）`);
            }
            if (fresh.length) {
              if (soundOn !== '0') playChime();
              // 先到的标签页「认领」这些键，后到的不再重复弹通知。
              this.remindChannel?.postMessage({ type: 'seen', keys: freshKeys });
            }
            this.reminders = hits;
          } catch {
            /* 轮询失败静默，下个周期再试 */
          }
        };
        void poll();
        const t = window.setInterval(() => void poll(), 30_000);
        return () => window.clearInterval(t);
      });

      // 跨标签页同步：dismiss/snooze 一发生，其它标签页立刻跟进，
      // 不必等下一个 30 秒轮询周期。
      $effect(() => {
        if (typeof BroadcastChannel === 'undefined') return;
        const ch = new BroadcastChannel('shenshi-reminders');
        ch.onmessage = (ev: MessageEvent) => {
          const msg = ev.data as { type?: string; key?: string; keys?: string[] };
          if (!msg?.type) return;
          const drop = (keys: string[]) => {
            const set = new Set(keys);
            this.reminders = this.reminders.filter((h) => !set.has(`${h.ackId}|${h.fireAt}`));
          };
          if (msg.type === 'dismiss' && msg.key) {
            drop([msg.key]);
            // 对方已落回执：本页也记下「弹过了」，防 stale 轮询把它带回来再弹一次。
            rememberNotified([msg.key]);
          } else if (msg.type === 'snooze' && msg.key) {
            drop([msg.key]);
            // 抹掉记号：推迟到期后应当重新弹一次。
            forgetNotified(msg.key);
          } else if (msg.type === 'seen' && msg.keys) {
            rememberNotified(msg.keys);
          }
        };
        this.remindChannel = ch;
        return () => {
          this.remindChannel = null;
          ch.close();
        };
      });

      // 撤销槽位带时效（10 分钟），提示条亮着的时候隔一会儿问一次，过期就自己收起来。
      $effect(() => {
        if (!this.undo?.available) return;
        const t = window.setInterval(() => {
          void api
            .undoState()
            .then((u) => {
              this.undo = u;
            })
            .catch(() => undefined);
        }, 30_000);
        return () => window.clearInterval(t);
      });

      // 浏览器在线状态：只作提示，判定失败是否该排队看的是请求本身。
      $effect(() => {
        const up = () => {
          this.online = true;
        };
        const down = () => {
          this.online = false;
        };
        window.addEventListener('online', up);
        window.addEventListener('offline', down);
        return () => {
          window.removeEventListener('online', up);
          window.removeEventListener('offline', down);
        };
      });

      // 注册 SW 并盯住「有新版本」这件事。
      //
      // 关键在于**不自动 skipWaiting**：直接换掉正在用的页面，用户正在编辑的备注就没了。
      // 这里只把新版本标记成「可更新」，由用户点一下再切。
      $effect(() => {
        if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
        // file:// 下没有 SW，也不该有。
        if (
          location.protocol !== 'https:' &&
          location.hostname !== 'localhost' &&
          location.hostname !== '127.0.0.1'
        ) {
          return;
        }

        let disposed = false;

        const track = (reg: ServiceWorkerRegistration) => {
          this.swReg = reg;
          if (disposed) return;
          // 已经有人在等更新了（上次没点「更新」就关了页面）。
          if (reg.waiting && navigator.serviceWorker.controller) {
            this.updateReady = true;
            this.updateKey = reg.waiting.scriptURL;
          }

          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              // controller 有值说明不是首次安装，而是「新版本替换旧版本」。
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                this.updateReady = true;
                this.updateKey = installing.scriptURL;
              }
            });
          });
        };

        navigator.serviceWorker
          .register('/sw.js', { scope: '/', updateViaCache: 'none' })
          .then((reg) => {
            if (disposed) return;
            track(reg);
            // 每次打开都主动问一次有没有新版。Safari 对 SW 的检查相当保守，
            // 光靠浏览器的后台更新，用户往往隔很久都看不到新版本。
            reg.update().catch(() => undefined);
          })
          .catch(() => undefined);

        const onControllerChange = () => {
          this.offlineReady = true;
        };
        navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

        return () => {
          disposed = true;
          navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
        };
      });
    });
  }
}

export const store = new AppStore();

/**
 * 取全局 store。**不要解构状态字段**（`const { tasks } = useStore()` 会把
 * 响应式读取降成一次性取值，界面从此不再更新）；方法可以放心调用。
 * 模板与 $derived 里一律写 `store.xxx`。
 */
export function useStore(): StoreShape {
  return store;
}
