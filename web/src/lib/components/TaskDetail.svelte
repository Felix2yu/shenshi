<script lang="ts">
  /**
   * 任务详情面板（右栏 / 窄屏整屏浮层）。
   */
  import { api } from '../../api/client';
  import { fromAction } from 'svelte/attachments';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import { calendarInfo, describeDay, labelClass } from '../../lib/calendar.svelte';
  import {
    addDays,
    addMonths,
    dayDiff,
    fromDateTimeLocal,
    fullDate,
    relativeTime,
    toDateTimeLocal,
    todayStr
  } from '../../lib/date';
  import { renderMarkdown } from '../../lib/markdown';
  import { describeRepeat } from '../../lib/nlp';
  import { createIMEGuard } from '../../lib/ime';
  import { useStore } from '../../store/AppStore.svelte';
  import type { Attachment, Priority, Task } from '../../types';
  import {
    IconAlert,
    IconArchive,
    IconBell,
    IconCalendar,
    IconCalendarRange,
    IconCheck,
    IconClock,
    IconCopy,
    IconDownload,
    IconEye,
    IconFlag,
    IconLink,
    IconList,
    IconMore,
    IconNote,
    IconPaperclip,
    IconPin,
    IconPlus,
    IconRepeat,
    IconSparkle,
    IconStar,
    IconSubtask,
    IconTag,
    IconTemplate,
    IconTimer,
    IconTrash,
    IconX
  } from './icons';
  import {
    DraftInput,
    IconButton,
    Popover,
    ProgressRing,
    RoundCheck,
    autoGrow,
    cx,
    inputClass,
    useDebouncedCallback
  } from './ui';
  import QuickDateButtons from './TaskDetail/QuickDateButtons.svelte';
  import Row from './TaskDetail/Row.svelte';
  import SubtaskItem from './TaskDetail/SubtaskItem.svelte';
  import UrlField from './TaskDetail/UrlField.svelte';
  import {
    FALLBACK_REPEAT_OPTIONS,
    PRIORITY_OPTIONS,
    REMINDER_OPTIONS,
    flexDateInputClass,
    formatSize,
    nextWeekday
  } from './TaskDetail/shared';

  let { taskId, onClose }: { taskId: number; onClose: () => void } = $props();

  // Popover 内的两个输入框：浮层打开即聚焦（原 autofocus，改为编程式聚焦）
  let tagInputEl = $state<HTMLInputElement | null>(null);
  let linkInputEl = $state<HTMLInputElement | null>(null);
  $effect(() => {
    if (tagPopover) tagInputEl?.focus();
  });
  $effect(() => {
    if (linkPopover) linkInputEl?.focus();
  });

  const store = useStore();
  const ime = createIMEGuard();

  const task = $derived(store.tasks.find((t) => t.id === taskId) ?? null);

  // 依赖阻塞：单独拉一次 /blocked，不依赖列表接口是否附带 links。
  let blockers = $state<Task[]>([]);
  // 依赖只放 id / status，不放 task 对象本身：后者每次对账都是新引用，
  // 会让这条请求跟着所有写操作重发一遍 —— 原版 deps 里带 version，
  // 写操作对账后本来就会重拉，这里保持同一节奏。
  $effect(() => {
    const id = task?.id ?? null;
    const status = task?.status ?? null;
    void store.version;
    if (id == null || status === 'done') {
      blockers = [];
      return;
    }
    let alive = true;
    void api
      .taskBlocked(id)
      .then((r) => {
        if (alive) blockers = r.blockers;
      })
      .catch(() => {
        if (alive) blockers = [];
      });
    return () => {
      alive = false;
    };
  });

  // 一次性快照：本地编辑态只在挂载时取一次 prop，之后不跟随 prop 变化
  // （与 $state 初值语义相同；包一层箭头让编译器确认这是初值读取，不触发
  //  state_referenced_locally 警告）
  const initialTask = (() => task)();
  let title = $state(initialTask?.title ?? '');
  let notes = $state(initialTask?.notes ?? '');
  // 远端 → 本地的同步守卫。无条件同步会在两条常见路径下丢字：
  //   ① 打字停顿触发防抖提交 → 继续输入 → 响应/对账带回旧值，把新输入吃掉；
  //   ② 改完标题 450ms 内操作其他字段 → 响应携带旧标题，把刚改的整段还原。
  // 规则：远端值与本地一致 → 无事；等于"我们刚提交的值" → 是服务端确认，忽略；
  //      两者都不是时，正在聚焦则忽略（不打断输入），否则视为外部变更（如撤销）接受。
  let titleSent: string | null = null;
  let notesSent: string | null = null;
  let titleFocus = false;
  let notesFocus = false;
  let lastTaskId: number | null = null;
  // 预计时长与进度：拖动/逐格输入期间不落库，防抖一次写入，避免请求队列把滑块弹回旧值。
  let estimateDraft = $state<number | null>(null);
  let progressDraft = $state<number | null>(null);
  const commitEstimate = useDebouncedCallback((v: number) => {
    if (task) void store.updateTask(task.id, { estimateMinutes: v });
  }, 450);
  const commitProgress = useDebouncedCallback((v: number) => {
    if (task) void store.updateTask(task.id, { progress: v });
  }, 450);
  const commitTitle = useDebouncedCallback((value: string) => {
    if (!task || !value.trim() || value === task.title) return;
    titleSent = value.trim();
    void store.updateTask(task.id, { title: value.trim() });
  }, 450);

  const commitNotes = useDebouncedCallback((value: string) => {
    if (!task || value === task.notes) return;
    notesSent = value;
    void store.updateTask(task.id, { notes: value });
  }, 550);
  let subInput = $state('');
  let tagInput = $state('');
  let tagPopover = $state(false);
  let repeatPopover = $state(false);
  let remindPopover = $state(false);
  let datePopover = $state(false);
  let listPopover = $state(false);
  let moreOpen = $state(false);
  let linkPopover = $state(false);
  let linkQuery = $state('');
  let linkResults = $state<Task[]>([]);
  // 备注默认就是编辑态；有 Markdown 语法时进详情直接看到渲染结果更有用。
  let notesMode = $state<'edit' | 'preview'>('edit');
  let notesEl = $state<HTMLTextAreaElement | null>(null);
  // eslint-disable-next-line svelte/prefer-writable-derived -- 附件还要合并本机上传结果，不能做成派生值
  let attachments = $state<Attachment[]>(initialTask?.attachments ?? []);
  let uploading = $state(false);
  let fileEl = $state<HTMLInputElement | null>(null);

  // 面板内的 Esc 关面板。监听用 addEventListener 挂在 <aside> 根上：aside 是地标
  // （非交互元素），写在标记里的 onkeydown 会触发 a11y_no_noninteractive_element_interactions。
  // 语义与原来完全一致 —— 子树内按键冒泡到面板根；输入中的 Esc 归输入组件自己处理
  //（清空/还原草稿），与页面全局口径一致；这里若直接关面板，
  // 标题/备注在防抖窗口内的输入会被卸载丢掉。
  let panelEl = $state<HTMLElement | null>(null);

  function onPanelKeydown(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    const t = e.target as HTMLElement | null;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    if (typing) return;
    // stopPropagation 阻断冒泡，避免再触发全局上下文动作。
    e.preventDefault();
    e.stopPropagation();
    commitTitle.flush();
    commitNotes.flush();
    onClose();
  }

  $effect(() => {
    const el = panelEl;
    if (!el) return;
    el.addEventListener('keydown', onPanelKeydown);
    return () => el.removeEventListener('keydown', onPanelKeydown);
  });

  // 切换任务：先把还在防抖窗口里的标题/备注提交给**旧**任务（flush 执行的是调用
  // 时刻记录的闭包，捕获的仍是旧 task —— 这正是不能用最新闭包的原因），再丢草稿。
  $effect(() => {
    const t = task;
    const id = t?.id ?? null;
    if (id === lastTaskId) return;
    lastTaskId = id;
    commitTitle.flush();
    commitNotes.flush();
    titleSent = null;
    notesSent = null;
    title = t?.title ?? '';
    notes = t?.notes ?? '';
    // 未提交的「添加子任务」草稿跟着任务走：不清会把上一个任务的半截输入
    // 回车加到新任务上（与标题/备注草稿同一处理）。
    subInput = '';
    // 切换任务时清掉未提交的草稿，防止上一个任务的值串到下一个。
    estimateDraft = null;
    progressDraft = null;
  });

  // 卸载（关面板 / 任务被移出视图）兜底：防抖窗口内的最后编辑必须落库，
  // 否则"改完标题 450ms 内点关闭"这段输入会被静默丢掉。
  $effect(() => () => {
    commitTitle.flush();
    commitNotes.flush();
    commitEstimate.flush();
    commitProgress.flush();
  });

  $effect(() => {
    const remote = task?.title ?? '';
    if (remote === title) return;
    if (titleSent !== null && remote === titleSent) {
      titleSent = null;
      return;
    }
    if (titleFocus) return;
    title = remote;
  });

  $effect(() => {
    const remote = task?.notes ?? '';
    if (remote === notes) return;
    if (notesSent !== null && remote === notesSent) {
      notesSent = null;
      return;
    }
    if (notesFocus) return;
    notes = remote;
  });

  // 附件以服务端为准：任务被刷新（对账、改别的字段）时同步回来。
  $effect(() => {
    attachments = task?.attachments ?? [];
  });

  /** 失焦时立即落库，不等防抖 —— 否则"改完标题马上点别的字段"这段仍有被旧值覆盖的窗口。 */
  const flushTitle = () => {
    if (!task) return;
    const next = title.trim();
    if (!next || next === task.title) return;
    titleSent = next;
    void store.updateTask(task.id, { title: next });
  };

  const flushNotes = () => {
    if (!task || notes === task.notes) return;
    notesSent = notes;
    void store.updateTask(task.id, { notes });
  };

  const setDue = async (dueDate: string | null, dueTime?: string | null) => {
    if (!task) return;
    const patch: Record<string, unknown> = { dueDate };
    if (dueTime !== undefined) patch.dueTime = dueTime;
    if (dueDate === null) {
      // 清日期必须同时清时刻，否则会留下"没有到期日、却还挂着 09:00"的脏数据，
      // 而且此后任何一次"设日期"都会让那个旧时刻悄然复活。
      patch.dueTime = null;
    } else if (dueTime === undefined && !task.dueTime) {
      // 有日期没时刻时补一个默认值（提醒与日历定位都需要它），
      // 但要说一声 —— 静默地把「今天」变成「今天 09:00」属于替用户做决定。
      patch.dueTime = '09:00';
      store.toast('已顺带设为 09:00，可在「提醒」里调整或清除', 'info');
    }
    await store.updateTask(task.id, patch as never);
  };

  /** 关联候选搜索：跨清单找任务，排除自己与已关联的。 */
  const searchLinkTargets = async (q: string, selfId: number) => {
    if (!q.trim()) {
      linkResults = [];
      return;
    }
    try {
      const r = await api.listTasks({ q: q.trim(), limit: 8 });
      const linked = new SvelteSet([selfId]);
      for (const t of store.tasks)
        if (t.id === selfId) t.links?.forEach((l) => linked.add(l.linkedTaskId));
      linkResults = r.tasks.filter((t) => !linked.has(t.id));
    } catch {
      linkResults = [];
    }
  };

  /** 在备注光标处插入 GFM 检查清单模板。 */
  const insertChecklist = () => {
    const el = notesEl;
    const tpl = '- [ ] 第一步\n- [ ] 第二步\n- [ ] 第三步';
    if (!el) {
      notes = notes ? `${notes}\n${tpl}` : tpl;
      commitNotes(notes ? `${notes}\n${tpl}` : tpl);
      return;
    }
    const start = el.selectionStart ?? notes.length;
    const end = el.selectionEnd ?? notes.length;
    const head = notes.slice(0, start);
    const tail = notes.slice(end);
    const sep = head && !head.endsWith('\n') ? '\n' : '';
    const next = `${head}${sep}${tpl}${tail && !tail.startsWith('\n') ? '\n' : ''}${tail}`;
    notes = next;
    commitNotes(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = (head + sep + tpl).length;
      el.setSelectionRange(pos, pos);
    });
  };

  const repeatOptions = $derived(store.repeatMeta?.presets ?? FALLBACK_REPEAT_OPTIONS);
  // 到期日的农历与节假日：只取这一天，缓存命中后翻其他任务不再打接口。
  const dueDayInfo = $derived.by(() => {
    const d = task?.dueDate;
    return d ? calendarInfo([d]).get(d) : undefined;
  });
  // 按 group 分组并保持出现顺序：下拉不再逐行塞分组标签（既挤空间又逼长标签折行），
  // 改为每组一个小标题，横向空间释放后「每月最后一个工作日」这类长标签可单行容纳。
  const repeatGroups = $derived.by(() => {
    const map = new SvelteMap<string, typeof repeatOptions>();
    for (const o of repeatOptions) {
      const arr = map.get(o.group) ?? [];
      arr.push(o);
      map.set(o.group, arr);
    }
    return [...map.entries()];
  });

  const done = $derived(task?.status === 'done');
  // 完成度按全树计（后端装配的 subtaskDone/Open 已含各层嵌套）。
  const subDone = $derived(task?.subtaskDone ?? 0);
  const subTotal = $derived((task?.subtaskDone ?? 0) + (task?.subtaskOpen ?? 0));
  const tagOptions = $derived(
    task ? store.tags.filter((t) => !task.tags.some((x) => x.id === t.id)) : []
  );

  const addTagByName = async (name: string) => {
    if (!task) return;
    const clean = name.trim().replace(/^#/, '');
    if (!clean) return;
    const created = await store.createTag(clean);
    if (created) {
      await store.updateTask(task.id, { tagIds: [...task.tags.map((t) => t.id), created.id] });
    }
    tagInput = '';
  };

  const toggleTag = async (id: number) => {
    if (!task) return;
    const has = task.tags.some((t) => t.id === id);
    const next = has
      ? task.tags.filter((t) => t.id !== id).map((t) => t.id)
      : [...task.tags.map((t) => t.id), id];
    await store.updateTask(task.id, { tagIds: next });
  };

  const toggleReminder = async (value: number) => {
    if (!task) return;
    const has = task.reminders.includes(value);
    const next = has
      ? task.reminders.filter((r) => r !== value)
      : [...task.reminders, value].sort((a, b) => a - b);
    await store.updateTask(task.id, { reminders: next });
  };

  const uploadFiles = async (files: FileList | null) => {
    if (!task || !files || files.length === 0) return;
    uploading = true;
    let ok = 0;
    try {
      for (const file of Array.from(files)) {
        const a = await api.uploadAttachment(task.id, file);
        attachments = attachments.some((x) => x.id === a.id) ? attachments : [...attachments, a];
        ok++;
      }
      if (ok > 0) store.toast(ok > 1 ? `已添加 ${ok} 个附件` : '附件已添加');
    } catch (err) {
      store.toast(err instanceof Error ? err.message : '上传失败', 'error');
    } finally {
      uploading = false;
      if (fileEl) fileEl.value = '';
    }
  };

  const removeAttachment = async (a: Attachment) => {
    const confirmed = await store.confirm({
      title: '删除附件',
      message: `将删除「${a.name}」，文件会从服务端移除，此操作不可撤销。`,
      confirmText: '删除',
      danger: true
    });
    if (!confirmed) return;
    try {
      await api.deleteAttachment(a.id);
      attachments = attachments.filter((x) => x.id !== a.id);
    } catch (err) {
      store.toast(err instanceof Error ? err.message : '删除失败', 'error');
    }
  };

  /** 存为模板：把当前任务的结构抄一份底稿，日后一键铺开。 */
  const saveAsTemplate = async () => {
    if (!task) return;
    try {
      await api.createTemplate({
        name: task.title,
        title: task.title,
        notes: task.notes,
        listId: task.listId,
        priority: task.priority,
        reminders: task.reminders,
        repeatRule: task.repeatRule,
        important: task.important,
        urgent: task.urgent,
        tagIds: task.tags.map((t) => t.id),
        subtasks: task.subtasks.map((s) => s.title)
      });
      // 模板里的子任务只存标题（后端的 Subtasks 就是 []string），
      // 说清楚这一点，免得日后按模板铺开时才发现日期与提醒没跟过来。
      store.toast('已存为模板（子任务仅保留标题），可在「集成与自动化」里调整');
    } catch (err) {
      store.toast(err instanceof Error ? err.message : '保存模板失败', 'error');
    }
  };
</script>

{#if task}
  <aside
    aria-label="任务详情"
    bind:this={panelEl}
    class="flex h-full w-[22.25rem] max-w-full shrink-0 animate-slide-left flex-col border-l border-line bg-surface"
  >
    <!-- 头部 -->
    <header class="flex items-center gap-1 border-b border-line px-3 py-2">
      <RoundCheck checked={done} onChange={() => void store.toggleTask(task.id)} size={18} />
      <span class="ml-1 flex-1 truncate text-[0.75rem] text-ink-3">
        {done
          ? `完成于 ${relativeTime(task.completedAt)}`
          : `创建于 ${relativeTime(task.createdAt)}`}
      </span>
      <IconButton
        icon={IconPin}
        label={task.pinned ? '取消置顶' : '置顶'}
        active={task.pinned}
        onclick={() => void store.updateTask(task.id, { pinned: !task.pinned })}
      />
      <IconButton
        icon={IconStar}
        label={task.starred ? '取消收藏' : '收藏'}
        active={task.starred}
        onclick={() => void store.updateTask(task.id, { starred: !task.starred })}
      />
      <IconButton
        icon={IconTimer}
        label="开始专注 25 分钟"
        onclick={() => {
          store.startFocus(task.id, 25);
          store.toast('已开始 25 分钟专注');
          // 顺手打开专注面板，让计时可见——否则开始后界面毫无反馈。
          window.dispatchEvent(new CustomEvent('shenshi:focus'));
        }}
      />
      <div class="relative">
        <IconButton icon={IconMore} label="更多" onclick={() => (moreOpen = !moreOpen)} />
        <Popover open={moreOpen} onClose={() => (moreOpen = false)} align="right" width={190}>
          <button
            type="button"
            class="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[0.78125rem] text-ink hover:bg-surface-2"
            onclick={async () => {
              await store.updateTask(task.id, { important: !task.important, urgent: !task.urgent });
              moreOpen = false;
            }}
          >
            <IconSparkle size={13} class="text-ink-3" />
            {task.important && task.urgent ? '取消重要与紧急' : '标为重要且紧急'}
          </button>
          <button
            type="button"
            class="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[0.78125rem] text-ink hover:bg-surface-2"
            onclick={async () => {
              await store.toggleTask(task.id);
              moreOpen = false;
            }}
          >
            <IconCheck size={13} class="text-ink-3" />
            {done ? '标记为未完成' : '标记为已完成'}
          </button>
          {#if task.repeatRule && !done}
            <button
              type="button"
              class="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[0.78125rem] text-ink hover:bg-surface-2"
              onclick={async () => {
                moreOpen = false;
                await store.skipTask(task.id);
              }}
            >
              <IconRepeat size={13} class="text-ink-3" />
              跳过本次
            </button>
          {/if}
          <button
            type="button"
            class="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[0.78125rem] text-ink hover:bg-surface-2"
            onclick={async () => {
              moreOpen = false;
              const copy = await store.duplicateTask(task.id);
              if (copy) store.setSelectedTask(copy.id);
            }}
          >
            <IconCopy size={13} class="text-ink-3" />
            复制
          </button>
          <button
            type="button"
            class="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[0.78125rem] text-ink hover:bg-surface-2"
            onclick={async () => {
              moreOpen = false;
              const updated = await store.updateTask(task.id, { archived: !task.archived });
              if (updated) {
                store.toast(task.archived ? '已恢复到日常视图' : '已归档，侧栏「已归档」可找回');
                // 归档会改变任务在哪些视图出现，关掉详情让列表刷新后的口径说话。
                onClose();
              }
            }}
          >
            <IconArchive size={13} class="text-ink-3" />
            {task.archived ? '取消归档' : '归档'}
          </button>
          <div class="my-1 border-t border-line"></div>
          <button
            type="button"
            class="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[0.78125rem] text-p-high hover:bg-p-high/10"
            onclick={async () => {
              moreOpen = false;
              const ok = await store.confirm({
                title: `删除「${task.title}」`,
                message: '删除后可在底部状态栏撤销，超过 10 分钟才彻底消失。',
                confirmText: '删除',
                danger: true
              });
              if (ok) {
                await store.deleteTask(task.id);
                onClose();
              }
            }}
          >
            <IconTrash size={13} />
            删除任务
          </button>
        </Popover>
      </div>
      <IconButton icon={IconX} label="关闭详情" onclick={onClose} />
    </header>

    <!-- 依赖阻塞提示：先完成前置任务，再动这一件 -->
    {#if blockers.length > 0}
      <div
        class="flex items-start gap-2 border-b border-p-mid/30 bg-p-mid/8 px-3 py-1.5 text-[0.71875rem] text-p-mid"
      >
        <IconAlert size={13} class="mt-0.5 shrink-0" />
        <span class="min-w-0">
          被「{blockers.map((b) => b.title).join('、')}」挡着 —— 先完成前置任务再开工
        </span>
      </div>
    {/if}

    <div class="flex-1 overflow-y-auto px-4 pt-3 pb-8">
      <!-- 标题 -->
      <textarea
        value={title}
        aria-label="任务标题"
        oninput={(e) => {
          title = (e.currentTarget as HTMLTextAreaElement).value;
          commitTitle(title);
        }}
        onfocus={() => {
          titleFocus = true;
        }}
        onblur={() => {
          titleFocus = false;
          flushTitle();
        }}
        rows="2"
        placeholder="任务标题"
        class={cx(
          'w-full resize-none bg-transparent text-[0.96875rem] leading-6 font-medium outline-none placeholder:text-ink-3',
          done && 'text-ink-3 line-through'
        )}></textarea>

      <!-- 子任务 -->
      <div class="mt-4">
        <div
          class="mb-1.5 flex items-center gap-2 text-[0.71875rem] font-medium tracking-wide text-ink-3"
        >
          <IconSubtask size={13} />
          <span>子任务</span>
          {#if subTotal > 0}
            <span class="tabular-nums">
              {subDone}/{subTotal}
            </span>
            <span class="ml-1 h-1 flex-1 overflow-hidden rounded-full bg-line">
              <span
                class="block h-full rounded-full bg-jade transition-[width] duration-300"
                style="width: {(subDone / subTotal) * 100}%"
              ></span>
            </span>
          {/if}
        </div>

        <div class="space-y-0.5">
          {#each task.subtasks as s (s.id)}
            <SubtaskItem sub={s} depth={0} />
          {/each}
        </div>

        <form
          class="mt-0.5 flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-surface-2"
          onsubmit={async (e) => {
            e.preventDefault();
            const v = subInput.trim();
            if (!v) return;
            subInput = '';
            await store.addSubtask(task.id, v);
          }}
        >
          <IconPlus size={14} class="shrink-0 text-ink-3" />
          <input
            oncompositionstart={ime.start}
            oncompositionend={ime.end}
            value={subInput}
            oninput={(e) => (subInput = (e.currentTarget as HTMLInputElement).value)}
            onkeydown={(e) => {
              // 输入法选词的 Enter 属于组合过程，必须阻止默认行为，否则会提前提交表单。
              if (ime.isComposing(e)) e.preventDefault();
            }}
            placeholder="添加子任务"
            class="min-w-0 flex-1 bg-transparent text-[0.8125rem] outline-none placeholder:text-ink-3"
          />
        </form>
      </div>

      <!-- 属性区 -->
      <div class="mt-4 space-y-2.5 border-t border-line pt-4">
        <!-- 状态：未开始 / 进行中 / 已完成 三态。进行中是执行层的表态。 -->
        <Row label="状态" icon={IconSparkle}>
          <div class="flex gap-1">
            {#each [{ v: 'todo', label: '未开始' }, { v: 'in_progress', label: '进行中' }, { v: 'done', label: '已完成' }] as s (s.v)}
              <button
                type="button"
                aria-pressed={task.status === s.v}
                onclick={() => {
                  // 完成走 toggle：重复任务在服务端统一续期，也会给出「下一次安排」反馈；
                  // 恢复（含改为进行中）仍走 PATCH。
                  if (s.v === 'done' && task.status !== 'done') void store.toggleTask(task.id);
                  else if (s.v !== task.status)
                    void store.updateTask(task.id, { status: s.v as Task['status'] });
                }}
                class={cx(
                  'rounded-lg border px-2.5 py-1 text-[0.78125rem] transition-colors',
                  s.v === 'in_progress'
                    ? task.status === s.v
                      ? 'border-transparent bg-jade/15 font-medium text-jade'
                      : 'border-line text-ink-2 hover:bg-surface-2'
                    : task.status === s.v
                      ? 'border-transparent bg-seal/10 font-medium text-seal'
                      : 'border-line text-ink-2 hover:bg-surface-2'
                )}
              >
                {s.label}
              </button>
            {/each}
          </div>
        </Row>

        <!-- 预计时长：做事前先掂量分量，专注计时记录的则是事后实际值 -->
        <Row label="预计" icon={IconClock}>
          <div class="flex flex-wrap items-center gap-1.5">
            {#each [15, 30, 45, 60, 120] as m (m)}
              <button
                type="button"
                aria-pressed={task.estimateMinutes === m}
                onclick={() =>
                  void store.updateTask(task.id, {
                    estimateMinutes: task.estimateMinutes === m ? 0 : m
                  })}
                class={cx(
                  'rounded-lg border px-2 py-1 text-[0.75rem] transition-colors',
                  task.estimateMinutes === m
                    ? 'border-seal/45 bg-seal/10 font-medium text-seal'
                    : 'border-line text-ink-2 hover:bg-surface-2'
                )}
              >
                {m}分
              </button>
            {/each}
            <input
              type="number"
              min="0"
              max="1440"
              step="5"
              value={estimateDraft ?? (task.estimateMinutes || '')}
              oninput={(e) => {
                const v = Math.max(0, Number((e.currentTarget as HTMLInputElement).value) || 0);
                estimateDraft = v;
                commitEstimate(v);
              }}
              onblur={() => (estimateDraft = null)}
              placeholder="自定义"
              aria-label="预计时长（分钟），留空表示未估"
              title="预计时长（分钟），留空表示未估"
              class="w-16 rounded-md border border-control-line bg-surface px-1.5 py-1 text-[0.75rem] tabular-nums outline-none focus:border-seal"
            />
            <span class="text-[0.71875rem] text-ink-3">分钟</span>
          </div>
        </Row>

        <!-- 进度：无子任务也能标百分比；有子任务时与其完成度互为印证 -->
        <Row label="进度" icon={IconFlag}>
          <div class="flex items-center gap-2">
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              value={progressDraft ?? task.progress}
              oninput={(e) => {
                const v = Number((e.currentTarget as HTMLInputElement).value);
                progressDraft = v;
                commitProgress(v);
              }}
              onpointerup={() => (progressDraft = null)}
              onkeyup={() => (progressDraft = null)}
              class="h-1 flex-1 accent-[var(--jade)]"
            />
            <span class="w-9 text-right text-[0.75rem] text-ink-2 tabular-nums">
              {progressDraft ?? task.progress}%
            </span>
          </div>
          {#if subTotal > 0}
            <p class="mt-0.5 text-[0.6875rem] text-ink-3">
              子任务完成度 {Math.round((subDone / subTotal) * 100)}%，可作参照
            </p>
          {/if}
        </Row>

        <!-- 开始日期：只表明「打算从哪天动手」，不参与逾期判定 -->
        <Row label="开始" icon={IconCalendarRange}>
          <div class="flex flex-wrap items-center gap-1.5">
            <DraftInput
              type="date"
              className={inputClass}
              value={task.startDate ?? ''}
              onCommit={(v) => void store.updateTask(task.id, { startDate: v || null })}
            />
            {#if task.startDate}
              <span class="text-[0.71875rem] text-ink-3">
                {task.startDate <= todayStr()
                  ? '已到动手日'
                  : `还有 ${dayDiff(task.startDate, todayStr())} 天`}
              </span>
              <button
                type="button"
                onclick={() => void store.updateTask(task.id, { startDate: null })}
                class="rounded-md border border-line px-2 py-1 text-[0.75rem] text-ink-2 transition-colors hover:border-p-high/40 hover:text-p-high"
              >
                清除
              </button>
            {:else}
              <span class="text-[0.71875rem] text-ink-3">未定动手日</span>
            {/if}
          </div>
        </Row>

        <!-- 日期与时间 -->
        <div class="relative">
          <Row label="日期" icon={IconCalendar}>
            <div class="flex flex-wrap items-center gap-1.5">
              <QuickDateButtons {task} onPick={(d) => void setDue(d)} />
              <button
                type="button"
                onclick={() => (datePopover = !datePopover)}
                class={cx(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[0.78125rem] transition-colors',
                  task.dueDate
                    ? 'border-control-line text-ink'
                    : 'border-line text-ink-2 hover:bg-surface-2'
                )}
              >
                <IconClock size={12} />
                {task.dueDate
                  ? `${fullDate(task.dueDate)}${task.dueTime ? ` ${task.dueTime}` : ''}`
                  : '选择日期'}
              </button>
              {#if dueDayInfo}
                <span class={cx('text-[0.6875rem]', labelClass(dueDayInfo))}>
                  {describeDay(dueDayInfo)}
                </span>
              {/if}
            </div>
            <Popover
              open={datePopover}
              onClose={() => (datePopover = false)}
              align="left"
              width={300}
              side="top"
            >
              <div class="space-y-2.5 p-1">
                <!-- 日期+时间并排：原生控件随字号放大。两个控件以各自固有宽度作 flex 基准
                     （basis-auto + grow，且不设 w-full），常规字号下并排、并排放不下时 flex-wrap 自动换行堆叠，
                     既不裁切日期文字、也不溢出弹层（同类于 Overlays 的「宁换行不可挤压」）。 -->
                <div class="flex flex-wrap items-stretch gap-2">
                  <DraftInput
                    type="date"
                    className={flexDateInputClass}
                    value={task.dueDate ?? ''}
                    onCommit={(v) => void setDue(v || null)}
                  />
                  <DraftInput
                    type="time"
                    className={flexDateInputClass}
                    value={task.dueTime ?? ''}
                    onCommit={(v) => void setDue(task.dueDate ?? todayStr(), v || null)}
                  />
                </div>
                <div
                  class="flex flex-wrap items-center justify-between gap-2 text-[0.75rem] text-ink-3"
                >
                  <span>结束时间</span>
                  <DraftInput
                    type="time"
                    className="rounded-md border border-line bg-surface px-2 py-1 text-[0.78125rem]"
                    value={task.endTime ?? ''}
                    onCommit={(v) => void store.updateTask(task.id, { endTime: v || null })}
                  />
                </div>
                <div class="flex flex-wrap gap-1.5 border-t border-line pt-2">
                  {#each [['今天', todayStr()], ['明天', addDays(todayStr(), 1)], ['后天', addDays(todayStr(), 2)], ['周日', nextWeekday(0)], ['下周一', nextWeekday(1)], ['下月', addMonths(todayStr(), 1)]] as [label, date] (label)}
                    <button
                      type="button"
                      onclick={() => void setDue(date)}
                      class="rounded-md border border-line px-2 py-1 text-[0.75rem] text-ink-2 transition-colors hover:border-seal/40 hover:text-seal"
                    >
                      {label}
                    </button>
                  {/each}
                  <button
                    type="button"
                    onclick={() => void setDue(null, null)}
                    class="rounded-md border border-line px-2 py-1 text-[0.75rem] text-ink-2 transition-colors hover:border-p-high/40 hover:text-p-high"
                  >
                    清除
                  </button>
                </div>
              </div>
            </Popover>
          </Row>
        </div>

        <!-- 链接：会议地址、工单、文档，与附件分开存放 -->
        <Row label="链接" icon={IconLink}>
          <UrlField value={task.url} onSave={(url) => void store.updateTask(task.id, { url })} />
        </Row>

        <!-- 提醒 -->
        <div class="relative">
          <Row label="提醒" icon={IconBell}>
            <button
              type="button"
              disabled={!task.dueDate}
              aria-haspopup="true"
              aria-expanded={task.dueDate ? remindPopover : undefined}
              onclick={() => (remindPopover = !remindPopover)}
              class={cx(
                'inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[0.78125rem] transition-colors',
                task.dueDate
                  ? 'border-control-line text-ink hover:bg-surface-2'
                  : 'border-line text-ink-3'
              )}
            >
              {!task.dueDate
                ? '需先设置日期'
                : task.reminders.length === 0
                  ? '不提醒'
                  : task.reminders
                      .map((r) =>
                        r === 0
                          ? '准点'
                          : `${r >= 1440 ? r / 1440 + '天' : r >= 60 ? r / 60 + '小时' : r + '分'}前`
                      )
                      .join('、')}
            </button>
            <Popover
              open={remindPopover}
              onClose={() => (remindPopover = false)}
              align="left"
              width={200}
              side="top"
            >
              <div class="py-1">
                {#each REMINDER_OPTIONS as o (o.value)}
                  <button
                    type="button"
                    aria-pressed={task.reminders.includes(o.value)}
                    onclick={() => void toggleReminder(o.value)}
                    class="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[0.78125rem] text-ink hover:bg-surface-2"
                  >
                    <span
                      class={cx(
                        'grid h-4 w-4 place-items-center rounded-[5px] border',
                        task.reminders.includes(o.value)
                          ? 'border-seal bg-seal text-white'
                          : 'border-control-line'
                      )}
                    >
                      {#if task.reminders.includes(o.value)}
                        <IconCheck size={11} stroke-width={3} />
                      {/if}
                    </span>
                    {o.label}
                  </button>
                {/each}
                <p
                  class="border-t border-line px-2.5 pt-2 pb-1 text-[0.6875rem] leading-relaxed text-ink-3"
                >
                  未指定时间时按当天 09:00 起算。提醒需要保持页面打开。
                </p>
              </div>
            </Popover>
          </Row>
        </div>

        <!-- 指定时刻提醒：与到期日无关的那一种，例如「今晚九点半提醒我复盘」 -->
        <Row label="指定时刻" icon={IconClock}>
          <input
            type="datetime-local"
            aria-label="指定时刻提醒"
            value={toDateTimeLocal(task.remindAt)}
            onchange={(e) =>
              void store.updateTask(task.id, {
                remindAt: fromDateTimeLocal((e.currentTarget as HTMLInputElement).value)
              })}
            class="rounded-lg border border-control-line bg-surface px-2 py-1 text-[0.78125rem] text-ink transition-colors outline-none focus:border-seal/60"
          />
          {#if task.remindAt}
            <button
              type="button"
              onclick={() => void store.updateTask(task.id, { remindAt: null })}
              class="ml-1.5 text-[0.6875rem] text-ink-3 underline decoration-dotted underline-offset-2 hover:text-p-high"
            >
              清除
            </button>
          {/if}
        </Row>

        <!-- 重复 -->
        <div class="relative">
          <Row label="重复" icon={IconRepeat}>
            <button
              type="button"
              aria-haspopup="true"
              aria-expanded={repeatPopover}
              onclick={() => (repeatPopover = !repeatPopover)}
              class="inline-flex items-center gap-1.5 rounded-lg border border-control-line px-2 py-1 text-[0.78125rem] text-ink transition-colors hover:bg-surface-2"
            >
              {describeRepeat(task.repeatRule)}
            </button>
            <Popover
              open={repeatPopover}
              onClose={() => (repeatPopover = false)}
              align="left"
              width={264}
              side="top"
            >
              <!-- 字号/行高设在分组容器（<div>）上：index.css 里未分层的 `button { font: inherit }`
                   会让按钮继承父级字号，而写在按钮自身的 text-[…] / leading-… 会被那条规则盖掉。 -->
              <div class="py-1">
                {#each repeatGroups as [group, items] (group)}
                  <div class="text-[0.78125rem] leading-snug">
                    <div
                      class="px-2.5 pt-1.5 pb-0.5 text-[0.625rem] font-medium tracking-wide text-ink-3"
                    >
                      {group}
                    </div>
                    {#each items as o (o.value || 'none')}
                      <button
                        type="button"
                        aria-current={(task.repeatRule ?? '') === o.value ? 'true' : undefined}
                        onclick={async () => {
                          await store.updateTask(task.id, { repeatRule: o.value || null });
                          repeatPopover = false;
                        }}
                        class={cx(
                          'flex w-full items-center gap-2 rounded-lg px-2.5 py-1 text-left text-[0.78125rem] transition-colors',
                          (task.repeatRule ?? '') === o.value
                            ? 'bg-seal/10 text-seal'
                            : 'text-ink hover:bg-surface-2'
                        )}
                      >
                        <IconRepeat size={12} class="shrink-0 text-ink-3" />
                        <span class="flex-1 truncate">{o.label}</span>
                      </button>
                    {/each}
                  </div>
                {/each}
                {#if task.repeatRule}
                  <div class="border-t border-line px-2.5 pt-2 pb-1">
                    <div class="pb-1 text-[0.6875rem] tracking-wide text-ink-3">下一次从哪天算</div>
                    <div class="flex gap-1">
                      {#each [{ v: 'due', l: '从原到期日', h: '节奏固定，不看实际完成时间' }, { v: 'done', l: '从完成日', h: '按实际完成时间往后排' }] as o (o.v)}
                        <button
                          type="button"
                          title={o.h}
                          onclick={() =>
                            void store.updateTask(task.id, {
                              repeatFrom: o.v as 'due' | 'done'
                            })}
                          class={cx(
                            'flex-1 rounded-md border px-2 py-1 text-[0.71875rem] transition-colors',
                            task.repeatFrom === o.v
                              ? 'border-seal/45 bg-seal/10 font-medium text-seal'
                              : 'border-line text-ink-2 hover:bg-surface-2'
                          )}
                        >
                          {o.l}
                        </button>
                      {/each}
                    </div>
                    <p class="pt-1.5 text-[0.6875rem] leading-relaxed text-ink-3">
                      {task.repeatFrom === 'done'
                        ? '完成时才排下一次，适合「隔多久做一次」的事。'
                        : '一到日子就推下一个周期，适合固定日子的例事。'}
                    </p>
                  </div>
                {/if}
                <!-- 仅在选中艾宾浩斯时给间隔说明：常驻会在本已很长的菜单里白占一行。 -->
                {#if task.repeatRule?.startsWith('ebbinghaus') && store.repeatMeta?.ebbinghausOffsets.length}
                  <p
                    class="border-t border-line px-2.5 pt-2 pb-1 text-[0.6875rem] leading-relaxed text-ink-3"
                  >
                    艾宾浩斯复习间隔（天）：{store.repeatMeta.ebbinghausOffsets.join(' / ')}
                  </p>
                {/if}
              </div>
            </Popover>
          </Row>
        </div>

        <!-- 优先级 -->
        <Row label="优先级" icon={IconFlag}>
          <div class="flex gap-1">
            {#each PRIORITY_OPTIONS as p (p.value)}
              <button
                type="button"
                aria-pressed={task.priority === p.value}
                onclick={() => void store.updateTask(task.id, { priority: p.value as Priority })}
                class={cx(
                  'rounded-lg border px-2.5 py-1 text-[0.78125rem] transition-colors',
                  task.priority === p.value
                    ? 'border-transparent font-medium'
                    : 'border-line text-ink-2 hover:bg-surface-2'
                )}
                style={task.priority === p.value
                  ? `color: ${p.color}; background: color-mix(in oklab, ${p.color} 13%, transparent)`
                  : undefined}
              >
                {p.label}
              </button>
            {/each}
          </div>
        </Row>

        <!-- 四象限 -->
        <Row label="四象限" icon={IconSparkle}>
          <div class="flex gap-1.5">
            {#each [{ key: 'important', label: '重要', on: task.important }, { key: 'urgent', label: '紧急', on: task.urgent }] as q (q.key)}
              <button
                type="button"
                aria-pressed={q.on}
                onclick={() => void store.updateTask(task.id, { [q.key]: !q.on } as never)}
                class={cx(
                  'rounded-lg border px-2.5 py-1 text-[0.78125rem] transition-colors',
                  q.on
                    ? 'border-seal/45 bg-seal/10 font-medium text-seal'
                    : 'border-line text-ink-2 hover:bg-surface-2'
                )}
              >
                {q.label}
              </button>
            {/each}
            <span class="self-center text-[0.6875rem] text-ink-3">
              {task.important && task.urgent
                ? '立即做'
                : task.important
                  ? '计划做'
                  : task.urgent
                    ? '尽快处理'
                    : '不紧急'}
            </span>
          </div>
        </Row>

        <!-- 清单 -->
        <div class="relative">
          <Row label="清单" icon={IconList}>
            <button
              type="button"
              aria-haspopup="true"
              aria-expanded={listPopover}
              aria-label="所属清单：{task.listName}"
              onclick={() => (listPopover = !listPopover)}
              class="inline-flex items-center gap-1.5 rounded-lg border border-control-line px-2 py-1 text-[0.78125rem] text-ink transition-colors hover:bg-surface-2"
            >
              <span class="h-2 w-2 rounded-full" style="background: {task.listColor}"></span>
              {task.listName}
            </button>
            <Popover
              open={listPopover}
              onClose={() => (listPopover = false)}
              align="left"
              width={200}
              side="top"
            >
              <div class="max-h-64 overflow-y-auto py-1">
                {#each store.lists as l (l.id)}
                  <button
                    type="button"
                    aria-current={l.id === task.listId ? 'true' : undefined}
                    onclick={async () => {
                      await store.updateTask(task.id, { listId: l.id });
                      listPopover = false;
                    }}
                    class={cx(
                      'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[0.78125rem] transition-colors',
                      l.id === task.listId ? 'bg-seal/10 text-seal' : 'text-ink hover:bg-surface-2'
                    )}
                  >
                    <span class="h-2 w-2 rounded-full" style="background: {l.color}"></span>
                    <span class="flex-1 truncate">{l.name}</span>
                    {#if l.id === task.listId}<IconCheck size={12} />{/if}
                  </button>
                {/each}
              </div>
            </Popover>
          </Row>
        </div>

        <!-- 标签 -->
        <div class="relative">
          <Row label="标签" icon={IconTag}>
            <div class="flex flex-wrap items-center gap-1.5">
              {#each task.tags as t (t.id)}
                <span
                  class="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[0.75rem]"
                  style="color: {t.color}; border-color: color-mix(in oklab, {t.color} 40%, transparent)"
                >
                  #{t.name}
                  <button
                    type="button"
                    aria-label="移除标签「{t.name}」"
                    onclick={() => void toggleTag(t.id)}
                  >
                    <IconX size={11} />
                  </button>
                </span>
              {/each}
              <button
                type="button"
                onclick={() => (tagPopover = !tagPopover)}
                aria-haspopup="true"
                aria-expanded={tagPopover}
                class="inline-flex items-center gap-1 rounded-md border border-dashed border-control-line px-1.5 py-0.5 text-[0.75rem] text-ink-3 transition-colors hover:border-seal/40 hover:text-seal"
              >
                <IconPlus size={11} />
                添加
              </button>
            </div>
            <Popover
              open={tagPopover}
              onClose={() => (tagPopover = false)}
              align="left"
              width={216}
              side="top"
            >
              <div class="p-1">
                <input
                  bind:this={tagInputEl}
                  oncompositionstart={ime.start}
                  oncompositionend={ime.end}
                  bind:value={tagInput}
                  onkeydown={(e) => {
                    if (ime.isComposing(e)) return;
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void addTagByName(tagInput);
                    }
                  }}
                  aria-label="标签名"
                  placeholder="输入标签名，回车新建"
                  class="mb-1 w-full rounded-lg border border-control-line bg-surface px-2 py-1.5 text-[0.78125rem] outline-none focus:border-seal"
                />
                <div class="max-h-52 overflow-y-auto">
                  {#if tagOptions.length === 0 && !tagInput}
                    <p class="px-2 py-1.5 text-[0.71875rem] text-ink-3">没有更多可选标签</p>
                  {/if}
                  {#each tagOptions as t (t.id)}
                    <button
                      type="button"
                      onclick={() => void toggleTag(t.id)}
                      class="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[0.78125rem] text-ink hover:bg-surface-2"
                    >
                      <span class="h-2 w-2 rounded-full" style="background: {t.color}"></span>
                      {t.name}
                    </button>
                  {/each}
                </div>
                {#if tagInput}
                  <button
                    type="button"
                    onclick={() => void addTagByName(tagInput)}
                    class="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[0.78125rem] text-seal hover:bg-seal/8"
                  >
                    <IconPlus size={12} />
                    新建「{tagInput.replace(/^#/, '')}」
                  </button>
                {/if}
              </div>
            </Popover>
          </Row>
        </div>
      </div>

      <!-- 关联与依赖 -->
      <div class="mt-5 border-t border-line pt-4">
        <div
          class="mb-1.5 flex items-center gap-2 text-[0.71875rem] font-medium tracking-wide text-ink-3"
        >
          <IconLink size={13} />
          关联与依赖
          {#if task.links.length > 0}
            <span class="tabular-nums">{task.links.length}</span>
          {/if}
          <button
            type="button"
            aria-haspopup="true"
            aria-expanded={linkPopover}
            aria-label="添加关联或依赖"
            onclick={() => (linkPopover = !linkPopover)}
            class="ml-auto rounded px-1.5 py-0.5 text-[0.6875rem] text-seal transition-colors hover:bg-seal/10"
          >
            添加
          </button>
        </div>
        {#if task.links.length === 0}
          <p class="text-[0.71875rem] leading-relaxed text-ink-3">
            关联相关任务，或声明依赖：被阻塞的事在对方完成前不宜开工。
          </p>
        {:else}
          <ul class="space-y-1">
            {#each task.links as l (l.id)}
              {const ldone = $derived(l.status === 'done')}
              <li
                class="flex items-center gap-2 rounded-lg border border-line bg-surface-2/50 px-2.5 py-1.5"
              >
                <span
                  class={cx(
                    'shrink-0 rounded px-1.5 py-0.5 text-[0.65625rem] font-medium',
                    l.kind === 'blocked_by' && !ldone
                      ? 'bg-p-high/12 text-p-high'
                      : l.kind === 'blocks'
                        ? 'bg-seal/10 text-seal'
                        : 'bg-surface-2 text-ink-3'
                  )}
                >
                  {l.kind === 'blocked_by' ? '依赖' : l.kind === 'blocks' ? '阻塞着' : '关联'}
                </span>
                <span
                  class={cx(
                    'min-w-0 flex-1 truncate text-[0.78125rem]',
                    ldone ? 'text-ink-3 line-through' : 'text-ink'
                  )}
                >
                  {l.title}
                </span>
                {#if l.kind === 'blocked_by' && !ldone}
                  <span class="shrink-0 text-[0.65625rem] text-p-high">未完成</span>
                {:else if ldone}
                  <IconCheck size={12} class="shrink-0 text-jade" />
                {/if}
                <button
                  type="button"
                  onclick={() => void store.removeTaskLink(l.id)}
                  aria-label="移除与「{l.title}」的关联"
                  title="移除关联"
                  class="shrink-0 rounded p-0.5 text-ink-3 transition-colors hover:text-p-high"
                >
                  <IconX size={12} />
                </button>
              </li>
            {/each}
          </ul>
        {/if}
        <Popover
          open={linkPopover}
          onClose={() => (linkPopover = false)}
          align="left"
          width={280}
          side="top"
        >
          <div class="p-1">
            <input
              bind:this={linkInputEl}
              oncompositionstart={ime.start}
              oncompositionend={ime.end}
              bind:value={linkQuery}
              oninput={(e) => {
                linkQuery = (e.currentTarget as HTMLInputElement).value;
                void searchLinkTargets(linkQuery, task.id);
              }}
              aria-label="搜索要关联的任务标题"
              placeholder="搜任务标题，建立关联"
              class="mb-1 w-full rounded-lg border border-control-line bg-surface px-2 py-1.5 text-[0.78125rem] outline-none focus:border-seal"
            />
            <div class="max-h-56 overflow-y-auto">
              {#each linkResults as t (t.id)}
                <div class="flex items-center gap-1 rounded-lg px-1 hover:bg-surface-2">
                  <button
                    type="button"
                    onclick={async () => {
                      await store.addTaskLink(task.id, t.id, 'related');
                      linkQuery = '';
                      linkResults = [];
                      linkPopover = false;
                    }}
                    class="min-w-0 flex-1 truncate py-1.5 text-left text-[0.78125rem] text-ink"
                  >
                    {t.title}
                    <span class="ml-1.5 text-[0.65625rem] text-ink-3">{t.listName}</span>
                  </button>
                  <button
                    type="button"
                    title="设为依赖：它不完成，本任务被阻塞"
                    onclick={async () => {
                      await store.addTaskLink(task.id, t.id, 'blocked_by');
                      linkQuery = '';
                      linkResults = [];
                      linkPopover = false;
                    }}
                    class="shrink-0 rounded px-1.5 py-0.5 text-[0.65625rem] text-p-high hover:bg-p-high/10"
                  >
                    依赖
                  </button>
                </div>
              {/each}
              {#if linkQuery.trim() && linkResults.length === 0}
                <p class="px-2 py-1.5 text-[0.71875rem] text-ink-3">没有匹配的任务</p>
              {/if}
            </div>
          </div>
        </Popover>
      </div>

      <!-- 备注：支持 Markdown，编辑与预览两态 -->
      <div class="mt-5 border-t border-line pt-4">
        <div
          class="mb-1.5 flex items-center gap-2 text-[0.71875rem] font-medium tracking-wide text-ink-3"
        >
          <IconNote size={13} />
          备注
          <span class="ml-auto flex items-center gap-0.5">
            {#if notesMode === 'edit'}
              <button
                type="button"
                data-notes-checklist
                onclick={insertChecklist}
                title="在光标处插入检查清单（- [ ] 行）"
                class="flex items-center gap-1 rounded px-1.5 py-0.5 text-[0.6875rem] text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
              >
                <IconCheck size={11} />
                插入检查清单
              </button>
            {/if}
            <button
              type="button"
              data-notes-mode="edit"
              onclick={() => (notesMode = 'edit')}
              class={cx(
                'rounded px-1.5 py-0.5 text-[0.6875rem] transition-colors',
                notesMode === 'edit' ? 'bg-surface-2 text-ink' : 'text-ink-3 hover:text-ink-2'
              )}
            >
              编辑
            </button>
            <button
              type="button"
              data-notes-mode="preview"
              onclick={() => (notesMode = 'preview')}
              class={cx(
                'flex items-center gap-1 rounded px-1.5 py-0.5 text-[0.6875rem] transition-colors',
                notesMode === 'preview' ? 'bg-surface-2 text-ink' : 'text-ink-3 hover:text-ink-2'
              )}
            >
              <IconEye size={11} />
              预览
            </button>
          </span>
        </div>
        {#if notesMode === 'edit'}
          <textarea
            bind:this={notesEl}
            {@attach fromAction(autoGrow, () => ({ text: notes, max: 360 }))}
            value={notes}
            data-notes-input
            aria-label="任务备注"
            oninput={(e) => {
              notes = (e.currentTarget as HTMLTextAreaElement).value;
              commitNotes(notes);
            }}
            onfocus={() => {
              notesFocus = true;
            }}
            onblur={() => {
              notesFocus = false;
              flushNotes();
            }}
            placeholder="补充背景、链接、验收标准… 支持 Markdown：# 标题、- 列表、**重点**、`代码`"
            class="w-full resize-none rounded-lg border border-line bg-surface-2/50 px-2.5 py-2 text-[0.8125rem] leading-6 transition-colors outline-none placeholder:text-ink-3 focus:border-seal/50 focus:bg-surface"
            rows="3"></textarea>
        {:else}
          <div
            data-notes-preview
            class="markdown min-h-[68px] rounded-lg border border-line bg-surface-2/40 px-2.5 py-2 text-[0.8125rem] leading-6"
          >
            {#if notes.trim()}
              <!-- eslint-disable-next-line svelte/no-at-html-tags -->
              <div>{@html renderMarkdown(notes)}</div>
            {:else}
              <span class="text-ink-3">还没有备注。</span>
            {/if}
          </div>
        {/if}
      </div>

      <!-- 附件 -->
      <div class="mt-5 border-t border-line pt-4">
        <div
          class="mb-1.5 flex items-center gap-2 text-[0.71875rem] font-medium tracking-wide text-ink-3"
        >
          <IconPaperclip size={13} />
          附件
          {#if attachments.length > 0}
            <span class="tabular-nums">{attachments.length}</span>
          {/if}
          <button
            type="button"
            data-attachment-add
            onclick={() => fileEl?.click()}
            disabled={uploading}
            class="ml-auto rounded px-1.5 py-0.5 text-[0.6875rem] text-seal transition-colors hover:bg-seal/10 disabled:opacity-50"
          >
            {uploading ? '上传中…' : '添加'}
          </button>
        </div>
        <input
          bind:this={fileEl}
          type="file"
          multiple
          data-attachment-input
          class="hidden"
          onchange={(e) => void uploadFiles((e.currentTarget as HTMLInputElement).files)}
        />
        {#if attachments.length === 0}
          <p class="text-[0.71875rem] leading-relaxed text-ink-3">
            可附上截图、单据或资料，单个文件最大 32MB。
          </p>
        {:else}
          <ul class="space-y-1">
            {#each attachments as a (a.id)}
              <li
                data-attachment-row={a.id}
                class="flex items-center gap-2 rounded-lg border border-line bg-surface-2/50 px-2.5 py-1.5"
              >
                <IconPaperclip size={12} class="shrink-0 text-ink-3" />
                <span class="min-w-0 flex-1 truncate text-[0.78125rem] text-ink" title={a.name}>
                  {a.name}
                </span>
                <span class="shrink-0 text-[0.6875rem] text-ink-3 tabular-nums">
                  {formatSize(a.size)}
                </span>
                <!-- eslint-disable svelte/no-navigation-without-resolve -->
                <a
                  href={api.attachmentURL(a.id)}
                  download={a.name}
                  title="下载"
                  class="shrink-0 rounded p-0.5 text-ink-3 transition-colors hover:text-seal"
                >
                  <IconDownload size={13} />
                </a>
                <button
                  type="button"
                  onclick={() => void removeAttachment(a)}
                  title="删除附件"
                  class="shrink-0 rounded p-0.5 text-ink-3 transition-colors hover:text-p-high"
                >
                  <IconTrash size={13} />
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </div>

      <!-- 完成度 -->
      {#if subTotal > 0}
        <div
          class="mt-5 flex items-center gap-3 rounded-xl border border-line bg-surface-2/50 px-3 py-2.5"
        >
          <ProgressRing value={subDone / subTotal} size={40} stroke={3} color="var(--jade)">
            <span class="text-[0.6875rem] text-ink-2 tabular-nums">
              {Math.round((subDone / subTotal) * 100)}%
            </span>
          </ProgressRing>
          <div class="text-[0.75rem] leading-relaxed text-ink-2">
            <div>子任务已完成 {subDone} 项</div>
            <div class="text-ink-3">
              {subDone === subTotal ? '枝节已尽，可以收束了。' : `还剩 ${subTotal - subDone} 项`}
            </div>
          </div>
        </div>
      {/if}

      <div class="mt-5 flex items-end justify-between gap-3">
        <div class="space-y-0.5 text-[0.6875rem] text-ink-3">
          <div>更新于 {relativeTime(task.updatedAt)}</div>
          {#if task.dueDate}<div>计划：{fullDate(task.dueDate)}</div>{/if}
        </div>
        <button
          type="button"
          data-save-template
          onclick={() => void saveAsTemplate()}
          title="把这条任务的结构存成模板"
          class="flex shrink-0 items-center gap-1 rounded-lg border border-line px-2 py-1 text-[0.6875rem] text-ink-2 transition-colors hover:border-seal/40 hover:text-seal"
        >
          <IconTemplate size={12} />
          存为模板
        </button>
      </div>
    </div>
  </aside>
{:else}
  <div
    class="flex h-full w-[22.25rem] max-w-full shrink-0 items-center justify-center border-l border-line bg-surface text-[0.8125rem] text-ink-3"
  >
    任务已不存在
  </div>
{/if}
