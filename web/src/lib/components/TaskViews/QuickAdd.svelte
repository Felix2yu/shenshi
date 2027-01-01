<script lang="ts">
  import { addDays, todayStr } from '../../../lib/date';
  import { createIMEGuard } from '../../../lib/ime';
  import { parseQuickAdd, QUICK_ADD_HINTS, type Chip } from '../../../lib/nlp';
  import { useStore } from '../../../store/AppStore.svelte';
  import type { TaskPatch } from '../../../types';
  import {
    IconClock,
    IconFlag,
    IconList,
    IconPlus,
    IconRepeat,
    IconSparkle,
    IconTag,
    IconX
  } from '../icons';
  import { Popover, cx } from '../ui';
  import { buildSuggestions, detectToken, type IconCmp, type Sug } from './shared';

  let {
    autoFocus,
    placeholder,
    defaults
  }: {
    autoFocus?: boolean;
    placeholder?: string;
    /** 预填字段（列头新建用）。标题解析出的显式条件优先于 defaults。 */
    defaults?: TaskPatch;
  } = $props();

  const store = useStore();
  const ime = createIMEGuard();
  let text = $state('');
  let expanded = $state(false);
  // 外部塞进来的草稿（快捷指令 / 分享的 ?add= 深链）：打开应用时已经把话写好，
  // 人只需看一眼解析结果再回车 —— 不替他直接落库，那是一条没有回退的写操作。
  let caret = $state(0);
  let activeIndex = $state(0);
  let suppress = $state(false);
  let inputEl = $state<HTMLInputElement | null>(null);

  // autoFocus 打开时聚焦（原 autofocus 属性，改为编程式聚焦）
  $effect(() => {
    if (autoFocus) inputEl?.focus();
  });
  let pendingCaret: number | null = null;

  $effect(() => {
    if (!store.quickAddSeed) return;
    text = store.quickAddSeed;
    expanded = true;
    store.consumeQuickAddSeed();
    // 等输入框渲染出来再聚焦；移动端顺带把键盘叫起来。
    window.setTimeout(() => inputEl?.focus(), 60);
  });

  const parsed = $derived(
    parseQuickAdd(text, { lists: store.lists.map((l) => ({ id: l.id, name: l.name })) })
  );

  // 当前光标处是否处于符号补全语境（# 标签 / ! 优先级 / / 清单）。
  const token = $derived(detectToken(text, caret));
  const tokenKey = $derived(token ? `${token.start}:${token.trigger}:${token.query}` : '');
  const suggestions = $derived(buildSuggestions(token, store.tags, store.lists, store.folders));
  const showSuggest = $derived(token !== null && suggestions.length > 0 && !suppress);

  // 每次进入新的补全语境都回到首项并解除抑制。
  $effect(() => {
    void tokenKey;
    activeIndex = 0;
    suppress = false;
  });

  // 程序化改写文本后，把光标复位到插入点。
  $effect(() => {
    void text;
    if (pendingCaret != null && inputEl) {
      inputEl.setSelectionRange(pendingCaret, pendingCaret);
      pendingCaret = null;
    }
  });

  const syncCaret = (e: Event) => {
    // apply 已程序化移动光标并写入 pendingCaret，跳过紧随的 keyup/click 同步，避免回写脏值。
    if (pendingCaret != null) return;
    const el = e.currentTarget as HTMLInputElement;
    const pos = el.selectionStart;
    if (pos != null) caret = pos;
  };

  const apply = (item: Sug) => {
    const t = token;
    if (!t) return;
    const before = text.slice(0, t.start);
    const after = text.slice(t.end);
    let insert = '';
    if (item.kind === 'priority') insert = `!${item.value} `;
    else if (item.kind === 'tag' || item.kind === 'newTag') insert = `#${item.value} `;
    else if (item.kind === 'list') insert = `/${item.value} `;
    const newCaret = before.length + insert.length;
    text = before + insert + after;
    caret = newCaret;
    pendingCaret = newCaret;
    suppress = false;
    activeIndex = 0;
    inputEl?.focus();
  };

  const submit = async () => {
    const title = parsed.title.trim();
    if (!title) {
      // 只敲了「#工作」这类记号、没写标题时，原先按回车毫无反应 —— 说清差什么。
      if (text.trim()) store.toast('还差一个标题', 'info');
      return;
    }
    let tagIds: number[] | undefined;
    if (parsed.tagNames.length) {
      const created = await store.ensureTags(parsed.tagNames);
      if (created === null) return; // 标签没建成：中止建任务，保留输入（错误已 toast）
      tagIds = created.map((t) => t.id);
    }
    // 智能视图兜底日期：在「今天/明天」清单里记的事没写日期就落收集箱、
    // 视图里再也看不见；标题解析与 defaults 都没给时补一个。nodate/其它键不注入。
    const smartDue =
      parsed.dueDate || defaults?.dueDate
        ? undefined
        : store.selection.kind === 'smart' && store.selection.key === 'today'
          ? todayStr()
          : store.selection.kind === 'smart' && store.selection.key === 'tomorrow'
            ? addDays(todayStr(), 1)
            : undefined;
    const t = await store.createTask({
      ...defaults,
      ...(smartDue ? { dueDate: smartDue } : {}),
      title,
      ...(parsed.dueDate ? { dueDate: parsed.dueDate } : {}),
      ...(parsed.dueTime ? { dueTime: parsed.dueTime } : {}),
      ...(parsed.repeatRule ? { repeatRule: parsed.repeatRule } : {}),
      ...(parsed.priority !== null ? { priority: parsed.priority } : {}),
      ...(parsed.important !== null ? { important: parsed.important } : {}),
      ...(parsed.urgent !== null ? { urgent: parsed.urgent } : {}),
      ...(parsed.listId !== null ? { listId: parsed.listId } : {}),
      ...(tagIds ? { tagIds } : {})
    });
    if (!t) return; // 创建失败：保留输入与光标，别让用户重敲一遍
    text = '';
    caret = 0;
    inputEl?.focus();
  };

  const chipIcon: Record<Chip['kind'], IconCmp> = {
    date: IconClock,
    time: IconClock,
    repeat: IconRepeat,
    priority: IconFlag,
    tag: IconTag,
    list: IconList,
    quadrant: IconSparkle
  };

  const targetName = $derived.by(() => {
    const sel = store.selection;
    return sel.kind === 'list'
      ? (store.lists.find((l) => l.id === sel.id)?.name ?? '清单')
      : '收集箱';
  });
</script>

<div class="relative">
  <div
    class={cx(
      'flex items-center gap-2 rounded-xl border bg-surface px-3 py-2 transition-all',
      expanded ? 'border-seal/45 shadow-[var(--shadow-sm)]' : 'border-line hover:border-line-strong'
    )}
  >
    <IconPlus size={15} class="shrink-0 text-ink-3" />
    <input
      bind:this={inputEl}
      id="shenshi-quickadd"
      oncompositionstart={ime.start}
      oncompositionend={ime.end}
      value={text}
      oninput={(e) => {
        text = (e.currentTarget as HTMLInputElement).value;
        syncCaret(e);
      }}
      onfocus={() => (expanded = true)}
      onblur={() => window.setTimeout(() => (expanded = false), 160)}
      onkeyup={syncCaret}
      onclick={syncCaret}
      onkeydown={(e) => {
        // 输入法组合期间（选词/取消候选），Enter 与 Esc 属于 IME，不触发提交或清空。
        if (ime.isComposing(e)) return;
        if (showSuggest) {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            activeIndex = Math.min(activeIndex + 1, suggestions.length - 1);
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            activeIndex = Math.max(activeIndex - 1, 0);
            return;
          }
          if (e.key === 'Enter' || e.key === 'Tab') {
            // 查询已与某条建议完全一致：符号已经写完整了（如「!高」「#工作」），
            // Enter 的语义是「记下这件事」，而不是再补一个空格关掉弹层——
            // 否则用户要按两次 Enter 才能建任务。Tab 与部分匹配仍走补全。
            const q = token?.query.toLowerCase() ?? '';
            const complete =
              e.key === 'Enter' && q !== '' && suggestions.some((s) => s.value.toLowerCase() === q);
            if (!complete) {
              e.preventDefault();
              const it = suggestions[activeIndex];
              if (it) apply(it);
              return;
            }
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            suppress = true;
            return;
          }
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          void submit();
        }
        if (e.key === 'Escape') {
          text = '';
          caret = 0;
          inputEl?.blur();
        }
      }}
      placeholder={placeholder ?? '记下一件事… 试试「明天下午3点交材料 #工作 !高 /项目推进」'}
      class="min-w-0 flex-1 bg-transparent text-[0.84375rem] outline-none placeholder:text-ink-3"
    />
    {#if text}
      <button
        type="button"
        onclick={() => (text = '')}
        class="shrink-0 text-ink-3 transition-colors hover:text-ink"
        aria-label="清空"
      >
        <IconX size={14} />
      </button>
    {:else}
      <kbd
        class="hidden shrink-0 rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[0.625rem] text-ink-3 sm:block"
      >
        Enter
      </kbd>
    {/if}
  </div>

  <!-- 空输入聚焦时的语法提示：把可用的符号语法直接摆出来，解决「不知道能输入哪些」 -->
  {#if expanded && !text}
    <div
      class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[0.6875rem] text-ink-3"
    >
      {#each QUICK_ADD_HINTS.filter((h) => /^[#/!@＃！／]/.test(h.syntax)) as h (h.syntax)}
        <span class="inline-flex items-center gap-1">
          <code
            class="rounded border border-line bg-surface-2 px-1 py-px font-mono text-[0.625rem] text-ink-2"
          >
            {h.syntax}
          </code>
          <span>{h.desc}</span>
        </span>
      {/each}
    </div>
  {/if}

  <!-- 符号触发的自动建议 -->
  {#if showSuggest}
    <Popover
      open={showSuggest}
      onClose={() => (suppress = true)}
      align="left"
      side="bottom"
      width={320}
      className="max-w-[88vw]"
    >
      <div class="max-h-64 overflow-y-auto py-1">
        {#each suggestions as s, i (s.key)}
          <button
            type="button"
            onmouseenter={() => (activeIndex = i)}
            onmousedown={(e) => {
              e.preventDefault();
              apply(s);
            }}
            class={cx(
              'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[0.8125rem] transition-colors',
              i === activeIndex ? 'bg-seal/10 text-seal' : 'text-ink hover:bg-surface-2'
            )}
          >
            {#if s.kind === 'tag' || s.kind === 'list'}
              <span class="h-2.5 w-2.5 shrink-0 rounded-full" style="background: {s.color}"></span>
            {:else if s.kind === 'priority'}
              <IconFlag
                size={14}
                class="shrink-0"
                style="color: {s.priority === 3
                  ? 'var(--p-high)'
                  : s.priority === 2
                    ? 'var(--p-mid)'
                    : 'var(--p-low)'}"
              />
            {:else}
              <IconPlus size={14} class="shrink-0 text-ink-3" />
            {/if}
            <span class="flex-1 truncate">
              {s.kind === 'newTag'
                ? `#${s.label}`
                : s.kind === 'priority'
                  ? `!${s.label}`
                  : s.kind === 'list'
                    ? `/${s.label}`
                    : s.label}
            </span>
            {#if s.kind === 'priority'}
              <span class="shrink-0 text-[0.6875rem] text-ink-3">{s.desc}</span>
            {:else if s.kind === 'list' && s.folderName}
              <span class="shrink-0 truncate text-[0.6875rem] text-ink-3">{s.folderName}</span>
            {:else if s.kind === 'newTag'}
              <span class="shrink-0 text-[0.6875rem] text-ink-3">新建标签</span>
            {/if}
          </button>
        {/each}
      </div>
    </Popover>
  {/if}

  <!-- 识别结果预览 -->
  {#if text && (parsed.chips.length > 0 || parsed.title) && !showSuggest}
    <!-- 解析结果（标签/日期/归入哪张清单）过去只有视觉呈现，读屏用户完全不知道 -->
    <div role="status" aria-live="polite" class="mt-1.5 flex flex-wrap items-center gap-1.5 px-1">
      {#each parsed.chips as c, i (`${c.kind}-${i}`)}
        {const Icon = $derived(chipIcon[c.kind])}
        <span
          class="inline-flex items-center gap-1 rounded-md border border-seal/30 bg-seal/8 px-1.5 py-0.5 text-[0.71875rem] text-seal"
        >
          <Icon size={11} />
          {c.label}
        </span>
      {/each}
      {#if parsed.title}
        <span class="text-[0.71875rem] text-ink-3">标题：{parsed.title}</span>
      {:else}
        <span class="text-[0.71875rem] text-ink-3">还差一个标题</span>
      {/if}
      <span class="ml-auto hidden text-[0.6875rem] text-ink-3 sm:block">
        放入「{targetName}」
      </span>
    </div>
  {/if}
</div>
