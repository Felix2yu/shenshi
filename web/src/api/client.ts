/** 极简 API 客户端：只做 fetch 的包装、错误规整与类型标注。 */

import type {
  Activity,
  Attachment,
  BackupStatus,
  BatchAction,
  Bootstrap,
  CalendarMeta,
  FocusSession,
  Habit,
  HabitBoard,
  HabitLog,
  HabitPatch,
  List,
  Folder,
  ReminderHit,
  Review,
  RepeatMeta,
  PushTestResult,
  PushStatus,
  SavedFilter,
  Stats,
  Tag,
  Task,
  TaskLink,
  TaskPatch,
  TaskTemplate,
  TemplatePatch,
  ToggleResult,
  UndoState,
  Webhook,
  WebhookDelivery,
  WebPushStatus,
  WebPushSubscription
} from '../types';
import { newClientId } from '../lib/offline';
import { ApiError as HttpApiError, createHttpClient, type ResponseContext } from './http-client';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/**
 * 请求是否「根本没送到服务端」——断网、服务没起、或被中途取消。
 * 离线能力靠它分流：status 0 才值得排进离线队列等联网重放，
 * 4xx/5xx 是服务端给的明确答复，排队只会把错误推迟，不会消失。
 */
export function isNetworkError(e: unknown): e is ApiError {
  return e instanceof ApiError && e.status === 0;
}

/**
 * 401 的统一出口。服务端启用访问口令后，会话可能在页面开着的时候失效
 * （Cookie 过期、服务重启换口令），这时不该只在角上弹一条错误，而应直接请用户重新输入。
 */
let onUnauthorized: (() => void) | null = null;

export function setUnauthorizedHandler(fn: (() => void) | null): void {
  onUnauthorized = fn;
}

function resolveErrorMessage(ctx: ResponseContext): string | undefined {
  const body = ctx.json;
  if (body && typeof body === 'object' && 'error' in body) {
    const message = (body as { error?: unknown }).error;
    if (typeof message === 'string' && message) return message;
  }
  // 旧实现会把非 JSON 错误正文包成 { error: text }，这里保持同一兜底文案来源。
  if (!ctx.jsonOk && ctx.text) return ctx.text;
  return undefined;
}

function normalizeResponse<T>(ctx: ResponseContext): T {
  if (ctx.text === '') return null as T;
  // 旧实现对非法 JSON 成功响应也返回 { error: text }，保留这个容错契约。
  return (ctx.jsonOk ? ctx.json : { error: ctx.text }) as T;
}

const clientOptions = {
  // 统一超时：弱网/TCP 挂起时不能让启动流程无限停在加载态。
  // 15s 覆盖常规 API；大文件上传单独放宽（见 uploadHttpClient）。
  timeoutMs: 15_000,
  credentials: 'same-origin' as RequestCredentials,
  onUnauthorized: () => onUnauthorized?.(),
  resolveErrorMessage,
  normalize: normalizeResponse
};

const jsonHttpClient = createHttpClient({
  ...clientOptions,
  fallbackErrorMessage: ({ status }) => `请求失败（${status}）`
});

const uploadHttpClient = createHttpClient({
  ...clientOptions,
  timeoutMs: 120_000,
  fallbackErrorMessage: ({ status }) => `上传失败（${status}）`
});

function toLocalError(error: unknown): unknown {
  if (error instanceof HttpApiError) {
    if (error.status === 0) {
      return new ApiError('无法连接到服务，请确认「慎始」服务正在运行', 0);
    }
    return new ApiError(error.message, error.status);
  }
  return error;
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  signal?: AbortSignal,
  /** 额外的请求头。并发保护用它带 If-Match（见 api.updateTask）。 */
  headers?: Record<string, string>
): Promise<T> {
  try {
    return await jsonHttpClient.request<T>(path, {
      method,
      signal,
      headers: {
        Accept: 'application/json',
        ...(headers ?? {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {})
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch (error) {
    throw toLocalError(error);
  }
}

/** multipart 上传（备份导入、第三方导入）复用同一套错误解析与 401 处理。 */
async function formRequest<T>(path: string, form: FormData): Promise<T> {
  try {
    return await jsonHttpClient.request<T>(path, { method: 'POST', body: form });
  } catch (error) {
    throw toLocalError(error);
  }
}

function qs(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export interface TaskQuery {
  smart?: string;
  listId?: number;
  folderId?: number;
  tagId?: number;
  status?: 'todo' | 'done' | 'all';
  date?: string;
  from?: string;
  to?: string;
  priority?: number;
  quadrant?: string;
  q?: string;
  /** archived=1 只看已归档任务（侧栏恢复区）；缺省为默认口径（排除已归档）。 */
  archived?: '0' | '1';
  sortBy?: TaskSort;
  limit?: number;
}

/**
 * 列表排序方式。smart 让到期日与优先级主导；manual 才由拖拽出的 sort_order 决定。
 * 带 `_asc` / `_desc` 后缀的是**反向**变体：基础值即该列的默认读法
 * （优先级与更新时间默认降序，标题与到期日默认升序），列头再点一下切到反向。
 */
export type TaskSort =
  | 'smart'
  | 'manual'
  | 'priority'
  | 'priority_asc'
  | 'due'
  | 'due_desc'
  | 'created'
  | 'updated'
  | 'updated_asc'
  | 'completed'
  | 'title'
  | 'title_desc';

/** 导入方式：merge 追加为副本，replace 清空后重建。 */
export type ImportMode = 'merge' | 'replace';

export interface ImportResult {
  mode: string;
  folders: number;
  lists: number;
  tasks: number;
  tags: number;
  reviews: number;
  focus: number;
  /** 随备份一起恢复出来的附件数。 */
  attachments?: number;
  /** 备份里有记录、但这次没有带来文件的附件数（裸 JSON 导入时常见）。 */
  attachmentsMissed?: number;
}

/**
 * 第三方格式导入的预览。
 * 用户在按确定之前必须看清会进来多少、以及哪些东西不会跟过来 ——
 * 循环规则与提醒不迁移，不提前说清，用户事后才发现就会以为慎始弄丢了数据。
 */
export interface ThirdPartyPreview {
  /** todoist-csv / ics */
  format: string;
  tasks: number;
  completed: number;
  /** 会新建的清单名。 */
  lists: string[];
  /** 会新建的标签名。 */
  tags: string[];
  /** 不会迁移的内容说明。 */
  notes?: string[];
  /** 前几条任务标题，用来确认解析对了而不是解析出一堆乱码。 */
  firstTitles?: string[];
}

/** 导出接口的下载地址，直接交给浏览器以附件形式下载。 */
export const EXPORT_URLS = {
  zip: '/api/export/zip',
  json: '/api/export',
  csv: '/api/export/csv'
} as const;

export const api = {
  bootstrap: () => request<Bootstrap>('GET', '/api/bootstrap'),

  listTasks: (query: TaskQuery, signal?: AbortSignal) =>
    request<{ tasks: Task[]; count: number }>(
      'GET',
      `/api/tasks${qs(query as Record<string, string | number>)}`,
      undefined,
      signal
    ),

  getTask: (id: number) => request<Task>('GET', `/api/tasks/${id}`),
  /** 依赖阻塞状态：blocked_by 且对端未完成时给出阻塞者清单。 */
  taskBlocked: (id: number) =>
    request<{ blocked: boolean; blockers: Task[] }>('GET', `/api/tasks/${id}/blocked`),
  /** 新建。clientId 是幂等键：网络抖动导致的重复提交会被服务端判重挡下。 */
  createTask: (patch: TaskPatch) =>
    request<Task>('POST', '/api/tasks', { ...patch, clientId: newClientId() }),
  /** 局部更新。ifMatch 传本机看到的 updatedAt，服务端对不上会回 409（并发保护）。 */
  updateTask: (id: number, patch: TaskPatch, ifMatch?: string) =>
    request<Task>(
      'PATCH',
      `/api/tasks/${id}`,
      patch,
      undefined,
      ifMatch ? { 'If-Match': ifMatch } : undefined
    ),
  deleteTask: (id: number) => request<{ ok: boolean }>('DELETE', `/api/tasks/${id}`),
  toggleTask: (id: number) => request<ToggleResult>('POST', `/api/tasks/${id}/toggle`),
  /**
   * 幂等地把任务置为完成 / 恢复未完成。
   * 与 toggle 的区别：toggle 是「翻转」，done 是「置位」——
   * 离线队列隔一段时间重放时，服务端状态可能早被别的入口改过，只有置位才靠得住。
   */
  setTaskDone: (id: number, completed: boolean) =>
    request<ToggleResult>('POST', `/api/tasks/${id}/done`, { completed }),
  /** 跳过重复任务的本次发生：只推进到下一次，不记为完成。 */
  skipTask: (id: number) => request<Task>('POST', `/api/tasks/${id}/skip`),
  moveTask: (
    id: number,
    body: { listId?: number; dueDate?: string | null; dueTime?: string | null }
  ) => request<Task>('POST', `/api/tasks/${id}/move`, body),
  /** 复制任务：结构照搬，状态归零。 */
  duplicateTask: (id: number) => request<Task>('POST', `/api/tasks/${id}/duplicate`),
  batch: (ids: number[], action: BatchAction, extra?: { listId?: number; dueDate?: string }) =>
    request<{ ok: boolean; affected: number }>('POST', '/api/tasks/batch', {
      ids,
      action,
      ...extra
    }),
  /** 清空已完成任务；传 listId 表示只清该清单内的。 */
  purgeCompleted: (listId?: number) =>
    request<{ ok: boolean; affected: number }>(
      'POST',
      '/api/tasks/purge',
      listId ? { listId } : {}
    ),
  reorderTasks: (ids: number[]) =>
    request<{ ok: boolean; count: number }>('POST', '/api/tasks/reorder', { ids }),

  // ---- 撤销与操作历史 ----
  /** 最近一次删除是否还可以挽回。 */
  undoState: () => request<UndoState>('GET', '/api/undo'),
  /** 恢复最近一次删除掉的任务。 */
  undo: () => request<{ ok: boolean; restored: number }>('POST', '/api/undo'),
  /** 放弃撤销机会（附件此刻才真正从磁盘删除）。 */
  dropUndo: () => request<{ ok: boolean }>('DELETE', '/api/undo'),
  listActivities: (limit = 120) =>
    request<{ activities: Activity[] }>('GET', `/api/activities?limit=${limit}`),
  clearActivities: () => request<{ ok: boolean }>('DELETE', '/api/activities'),

  // ---- 保存的筛选条件 ----
  listSavedFilters: () => request<{ savedFilters: SavedFilter[] }>('GET', '/api/saved-filters'),
  createSavedFilter: (body: { name: string; query: string; sortOrder?: number }) =>
    request<SavedFilter>('POST', '/api/saved-filters', body),
  updateSavedFilter: (
    id: number,
    body: Partial<{ name: string; query: string; sortOrder: number }>
  ) => request<{ ok: boolean }>('PATCH', `/api/saved-filters/${id}`, body),
  deleteSavedFilter: (id: number) => request<{ ok: boolean }>('DELETE', `/api/saved-filters/${id}`),

  addSubtask: (
    taskId: number,
    title: string,
    opts: { parentId?: number; dueDate?: string | null } = {}
  ) => request<{ id: number }>('POST', `/api/tasks/${taskId}/subtasks`, { title, ...opts }),
  updateSubtask: (
    id: number,
    patch: {
      title?: string;
      done?: boolean;
      sortOrder?: number;
      dueDate?: string | null;
      reminders?: number[];
    }
  ) => request<{ ok: boolean }>('PATCH', `/api/subtasks/${id}`, patch),
  deleteSubtask: (id: number) => request<{ ok: boolean }>('DELETE', `/api/subtasks/${id}`),

  // ---- 任务间关联 / 依赖 ----
  addTaskLink: (taskId: number, linkedTaskId: number, kind: 'related' | 'blocked_by') =>
    request<TaskLink>('POST', `/api/tasks/${taskId}/links`, { linkedTaskId, kind }),
  deleteTaskLink: (id: number) => request<{ ok: boolean }>('DELETE', `/api/task-links/${id}`),

  listFolders: () => request<{ folders: Folder[] }>('GET', '/api/folders'),
  createFolder: (body: { name: string; color?: string; icon?: string; parentId?: number }) =>
    request<Folder>('POST', '/api/folders', body),
  updateFolder: (
    id: number,
    body: Partial<{
      name: string;
      color: string;
      icon: string;
      sortOrder: number;
      collapsed: boolean;
      archived: boolean;
      parentId: number | null;
      moveToRoot: boolean;
    }>
  ) => request<{ ok: boolean }>('PATCH', `/api/folders/${id}`, body),
  deleteFolder: (id: number) => request<{ ok: boolean }>('DELETE', `/api/folders/${id}`),
  reorderFolders: (ids: number[]) =>
    request<{ ok: boolean; count: number }>('PUT', '/api/folders/reorder', { ids }),

  listLists: () => request<{ lists: List[] }>('GET', '/api/lists'),
  createList: (body: { name: string; color?: string; icon?: string; folderId?: number }) =>
    request<List>('POST', '/api/lists', body),
  updateList: (
    id: number,
    body: Partial<{
      name: string;
      color: string;
      icon: string;
      sortOrder: number;
      folderId: number;
      moveToRoot: boolean;
      archived: boolean;
      starred: boolean;
    }>
  ) => request<{ ok: boolean }>('PATCH', `/api/lists/${id}`, body),
  deleteList: (id: number) => request<{ ok: boolean }>('DELETE', `/api/lists/${id}`),
  reorderLists: (ids: number[]) =>
    request<{ ok: boolean; count: number }>('PUT', '/api/lists/reorder', { ids }),

  listTags: () => request<{ tags: Tag[] }>('GET', '/api/tags'),
  createTag: (body: { name: string; color?: string }) => request<Tag>('POST', '/api/tags', body),
  ensureTags: (names: string[]) =>
    request<{ ids: number[]; tags: Tag[] }>('POST', '/api/tags/ensure', { names }),
  updateTag: (id: number, body: { name?: string; color?: string }) =>
    request<{ ok: boolean }>('PATCH', `/api/tags/${id}`, body),
  deleteTag: (id: number) => request<{ ok: boolean }>('DELETE', `/api/tags/${id}`),

  getSettings: () => request<Record<string, string>>('GET', '/api/settings'),
  saveSettings: (kv: Record<string, string>) =>
    request<Record<string, string>>('PUT', '/api/settings', kv),

  /** 习惯看板：习惯 + 区间打卡流水 + 统计一次取回，默认区间为最近 12 周；includeArchived=1 连同已归档习惯一并返回。 */
  listHabits: (query: { from?: string; to?: string; includeArchived?: '1' } = {}) =>
    request<HabitBoard>('GET', `/api/habits${qs(query)}`),
  createHabit: (patch: HabitPatch) => request<Habit>('POST', '/api/habits', patch),
  updateHabit: (id: number, patch: HabitPatch) =>
    request<Habit>('PATCH', `/api/habits/${id}`, patch),
  deleteHabit: (id: number) => request<{ ok: boolean }>('DELETE', `/api/habits/${id}`),
  reorderHabits: (ids: number[]) =>
    request<{ updated: number }>('PUT', '/api/habits/reorder', { ids }),
  /** 打卡；不传 count 表示加一次，传 0 即撤销当天记录。 */
  checkHabit: (id: number, body: { day?: string; count?: number; note?: string } = {}) =>
    request<{ log: HabitLog | null }>('POST', `/api/habits/${id}/check`, body),
  uncheckHabit: (id: number, day: string) =>
    request<{ day: string }>('DELETE', `/api/habits/${id}/check${qs({ day })}`),

  /** 导出走浏览器直接下载（见 EXPORT_URLS），这里只提供导入。 */
  importBackup: (bundle: unknown, mode: 'merge' | 'replace') =>
    request<ImportResult>('POST', `/api/import?mode=${mode}`, bundle),
  /**
   * 上传备份文件导入：可以是裸 JSON，也可以是导出接口产出的压缩包（含附件）。
   * 走 multipart 而不是塞进 JSON —— 附件是字节流，base64 会白白膨胀三分之一。
   */
  importBackupFile: (file: File, mode: 'merge' | 'replace') => {
    const fd = new FormData();
    fd.append('file', file);
    return formRequest<ImportResult>(`/api/import/file?mode=${mode}`, fd);
  },

  /**
   * 第三方格式导入：先预览再执行。
   *
   * 分两步不是为了多一次请求，而是导入是唯一「会凭空多出很多条数据」的操作——
   * 用户在按确定之前必须看清会进来多少、丢些什么（循环规则、提醒都不迁移）。
   */
  previewThirdParty: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return formRequest<ThirdPartyPreview>('/api/import/third-party/preview', fd);
  },

  importThirdParty: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return formRequest<{ result: ImportResult; preview: ThirdPartyPreview }>(
      '/api/import/third-party',
      fd
    );
  },

  stats: (days = 30) => request<Stats>('GET', `/api/stats?days=${days}`),
  listReviews: (limit = 30) => request<{ reviews: Review[] }>('GET', `/api/reviews?limit=${limit}`),
  getReview: (date: string) => request<Review>('GET', `/api/reviews/${date}`),
  saveReview: (body: {
    date: string;
    mood: string;
    wins: string;
    blockers: string;
    tomorrow: string;
  }) => request<Review>('PUT', '/api/reviews', body),

  listFocus: (limit = 20) =>
    request<{ sessions: FocusSession[] }>('GET', `/api/focus?limit=${limit}`),
  addFocus: (body: {
    taskId?: number | null;
    minutes: number;
    startedAt?: string;
    endedAt?: string;
  }) => request<FocusSession>('POST', '/api/focus', body),

  dueReminders: (lookahead = 120) =>
    request<{ reminders: ReminderHit[]; serverTime: string }>(
      'GET',
      `/api/reminders/due?lookahead=${lookahead}`
    ),
  ackReminder: (taskId: number, fireAt: string) =>
    request<{ ok: boolean }>('POST', '/api/reminders/ack', { taskId, fireAt }),
  /** 稍后提醒：服务端记录推迟窗口，到期后经轮询重新投递（刷新/跨标签页都不丢）。 */
  snoozeReminder: (taskId: number, fireAt: string, minutes: number) =>
    request<{ ok: boolean; until: string }>('POST', '/api/reminders/snooze', {
      taskId,
      fireAt,
      minutes
    }),
  resetReminders: (taskId?: number) =>
    request<{ ok: boolean }>('POST', '/api/reminders/reset', taskId ? { taskId } : {}),

  /** 服务端推送（Apprise）：向推送渠道发一条测试消息。urls 省略时用已保存的配置。 */
  pushTest: (urls?: string[]) =>
    request<{ results: PushTestResult[] }>('POST', '/api/push/test', urls ? { urls } : {}),

  /** 推送自检：开关、渠道条数与最近几条投递结果，用于排查「为什么没收到」。 */
  pushStatus: () => request<PushStatus>('GET', '/api/push/status'),

  // ---- Web Push（iOS 16.4+，需先添加到主屏幕）----

  /** 保存订阅。必须由用户手势触发后调用：iOS 不允许在启动流程里申请权限。 */
  subscribePush: (sub: WebPushSubscription) =>
    request<{ ok: boolean }>('POST', '/api/push/subscribe', sub),

  /** 取消订阅（用户关掉本站通知权限时调用）。 */
  unsubscribePush: (endpoint: string) =>
    request<{ ok: boolean }>('POST', '/api/push/unsubscribe', { endpoint }),

  /** Web Push 通道状态：配没配、有几台设备、上次送到没有。 */
  webPushStatus: () => request<WebPushStatus>('GET', '/api/push/webpush/status'),

  /** 生成 VAPID 密钥对。只回给页面，不落库——由设置面板决定写不写。 */
  webPushKeys: () =>
    request<{ privateKey: string; publicKey: string }>('POST', '/api/push/webpush/keys'),

  /** 立刻往全部订阅发一条测试通知，用来确认「到底能不能收到」。 */
  webPushTest: () =>
    request<{ ok: number; failed: number; error?: string }>('POST', '/api/push/webpush/test'),

  /** 今天有几件事逾期。按钮上要说明「这会动多少条」，不能让人盲按。 */
  overdueCount: () => request<{ overdue: number }>('GET', '/api/overdue/count'),

  /** 把逾期未完成的任务改到今天（to 省略即今天）。破坏性操作，由用户显式触发。 */
  rollOverdue: (to?: string) =>
    request<{ rolled: number }>('POST', '/api/overdue/roll-over', to ? { to } : {}),

  repeatMeta: () => request<RepeatMeta>('GET', '/api/meta/repeat'),
  calendarMeta: (from: string, to: string) =>
    request<CalendarMeta>('GET', `/api/meta/calendar?from=${from}&to=${to}`),

  // ---- 附件 ----
  listAttachments: (taskId: number) =>
    request<Attachment[]>('GET', `/api/tasks/${taskId}/attachments`),
  /** 上传走 multipart，不能复用 JSON 的 request 封装。 */
  uploadAttachment: async (taskId: number, file: File): Promise<Attachment> => {
    const form = new FormData();
    form.append('file', file);
    try {
      return await uploadHttpClient.request<Attachment>(`/api/tasks/${taskId}/attachments`, {
        method: 'POST',
        body: form
      });
    } catch (error) {
      throw toLocalError(error);
    }
  },
  /** 附件下载地址：交给浏览器直接下载，便于大文件走流式。 */
  attachmentURL: (id: number) => `/api/attachments/${id}`,
  deleteAttachment: (id: number) =>
    request<{ ok: boolean; id: number }>('DELETE', `/api/attachments/${id}`),

  // ---- 出站 Webhook ----
  listWebhooks: () => request<Webhook[]>('GET', '/api/webhooks'),
  createWebhook: (body: {
    name?: string;
    url: string;
    secret?: string;
    events?: string[];
    enabled?: boolean;
  }) => request<Webhook>('POST', '/api/webhooks', body),
  updateWebhook: (
    id: number,
    body: Partial<{ name: string; url: string; secret: string; events: string[]; enabled: boolean }>
  ) => request<Webhook>('PATCH', `/api/webhooks/${id}`, body),
  deleteWebhook: (id: number) => request<{ ok: boolean }>('DELETE', `/api/webhooks/${id}`),
  testWebhook: (id: number) => request<{ ok: boolean }>('POST', `/api/webhooks/${id}/test`),
  listDeliveries: (id: number) =>
    request<WebhookDelivery[]>('GET', `/api/webhooks/${id}/deliveries`),

  // ---- 模板任务 ----
  listTemplates: () => request<TaskTemplate[]>('GET', '/api/templates'),
  createTemplate: (patch: TemplatePatch) => request<TaskTemplate>('POST', '/api/templates', patch),
  updateTemplate: (id: number, patch: TemplatePatch) =>
    request<TaskTemplate>('PATCH', `/api/templates/${id}`, patch),
  deleteTemplate: (id: number) => request<{ ok: boolean }>('DELETE', `/api/templates/${id}`),
  instantiateTemplate: (id: number, body: { listId?: number; dueDate?: string } = {}) =>
    request<Task>('POST', `/api/templates/${id}/instantiate`, body),

  // ---- 自动备份 ----
  backupStatus: () => request<BackupStatus>('GET', '/api/backups'),
  runBackup: (keep?: number) =>
    request<{ ok: boolean; file: string }>('POST', `/api/backups/run${qs({ keep })}`),

  /** 鉴权状态：是否需要口令、当前是否已通过。未启用口令时 authenticated 为 false。 */
  authStatus: () =>
    request<{ required: boolean; authenticated: boolean }>('GET', '/api/auth/status'),
  login: (token: string) => request<{ ok: boolean }>('POST', '/api/auth/login', { token }),
  logout: () => request<{ ok: boolean }>('POST', '/api/auth/logout')
};
