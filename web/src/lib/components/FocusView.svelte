<script lang="ts">
  /* ============================================================
     专注页（番茄钟）——独立功能视图
     原先是藏在浮层里的 Modal（任务详情 / 侧栏按钮唤起），现提升为
     与日历/看板并列的视图页。计时状态在 store 里全局存活：
     切走再回来、任务详情里快速开始，都不停摆。
     ============================================================ */
  import { QUOTES } from '../../lib/quotes';
  import { useStore } from '../../store/AppStore.svelte';
  import { IconCheck, IconTimer } from './icons';
  import { Button, ProgressRing, cx, inputClass } from './ui';

  const FOCUS_PRESETS = [
    { minutes: 25, label: '25 分钟 · 一番茄' },
    { minutes: 45, label: '45 分钟 · 深度一段' },
    { minutes: 15, label: '15 分钟 · 启动一下' }
  ];

  const store = useStore();
  let taskId = $state<number | ''>('');
  let minutes = $state(25);
  let custom = $state(40);

  $effect(() => {
    if (store.focus.running && store.focus.taskId) taskId = store.focus.taskId;
  });

  const mm = $derived(String(Math.floor(store.focus.remaining / 60)).padStart(2, '0'));
  const ss = $derived(String(store.focus.remaining % 60).padStart(2, '0'));
  const progress = $derived(
    store.focus.running ? 1 - store.focus.remaining / (store.focus.minutes * 60) : 0
  );
  const current = $derived(
    store.tasks.find((t) => t.id === store.focus.taskId) ?? store.tasks.find((t) => t.id === taskId)
  );
  const openTasks = $derived(store.tasks.filter((t) => t.status !== 'done'));
</script>

<div class="flex h-full justify-center overflow-y-auto px-4 py-8">
  <div class="flex w-full max-w-[26rem] flex-col items-center gap-5">
    <ProgressRing value={progress} size={180} stroke={10}>
      <div class="text-center">
        <div class="brand-serif text-[2rem] leading-none font-semibold text-ink tabular-nums">
          {mm}:{ss}
        </div>
        <div class="mt-1.5 text-[0.6875rem] text-ink-3">
          {store.focus.running ? `共 ${store.focus.minutes} 分钟` : '待开始'}
        </div>
      </div>
    </ProgressRing>

    <p class="max-w-[18rem] text-center text-[0.8125rem] leading-relaxed text-ink-2">
      {store.focus.running
        ? current
          ? `正在专注：${current.title}`
          : '未关联任务，专注时间仍会记录。'
        : '选一段时长、标注一件事，开始一段只属于自己的时间。'}
    </p>

    {#if store.focus.running}
      <div class="flex gap-2">
        <Button variant="ghost" onclick={() => void store.stopFocus(false)}>放弃本次</Button>
        <Button variant="primary" icon={IconCheck} onclick={() => void store.stopFocus(true)}>
          提前结束并记录
        </Button>
      </div>
      <p class="text-[0.71875rem] text-ink-3">
        倒计时结束会自动记录时长并提示；切到别的视图计时不停。
      </p>
    {:else}
      <div class="w-full space-y-1.5">
        {#each FOCUS_PRESETS as p (p.minutes)}
          <button
            type="button"
            onclick={() => (minutes = p.minutes)}
            class={cx(
              'flex w-full items-center justify-between rounded-lg border px-3 py-2 text-[0.8125rem] transition-colors',
              minutes === p.minutes
                ? 'border-seal bg-seal/10 text-seal'
                : 'border-line text-ink-2 hover:bg-surface-2'
            )}
          >
            {p.label}
            {#if minutes === p.minutes}<IconCheck size={14} />{/if}
          </button>
        {/each}
      </div>

      <label
        class="flex w-full items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-[0.8125rem] text-ink-2"
      >
        <span>自定义时长（5–180 分钟）</span>
        <span class="flex items-center gap-1.5">
          <input
            type="number"
            min="5"
            max="180"
            value={custom}
            aria-label="自定义专注分钟数"
            oninput={(e) => {
              const v = Number((e.currentTarget as HTMLInputElement).value);
              custom = v;
              if (Number.isFinite(v) && v >= 5 && v <= 180) minutes = v;
            }}
            class={cx(inputClass, 'w-20 text-right')}
          />
          <span class="text-ink-3">分钟</span>
        </span>
      </label>

      <div class="w-full">
        <span class="mb-1.5 block text-[0.71875rem] font-medium tracking-wide text-ink-3">
          关联任务（可选）
        </span>
        <select
          class={inputClass}
          aria-label="关联任务"
          value={taskId}
          onchange={(e) =>
            (taskId = (e.currentTarget as HTMLSelectElement).value
              ? Number((e.currentTarget as HTMLSelectElement).value)
              : '')}
        >
          <option value="">不关联</option>
          {#each openTasks.slice(0, 60) as t (t.id)}
            <option value={t.id}>{t.title}</option>
          {/each}
        </select>
        {#if openTasks.length > 60}
          <p class="mt-1 text-[0.6875rem] text-ink-3">
            仅列出前 60 项未完成任务；先在列表里搜索可缩小范围
          </p>
        {/if}
      </div>

      <Button
        variant="primary"
        icon={IconTimer}
        onclick={() => store.startFocus(typeof taskId === 'number' ? taskId : null, minutes)}
      >
        开始专注
      </Button>
    {/if}

    <p class="text-[0.75rem] text-ink-3">
      {QUOTES.focus.text + ' —— ' + QUOTES.focus.source}
    </p>
    {#if store.stats && store.stats.focusMinutes > 0}
      <p class="text-[0.75rem] text-ink-3">近期已专注 {store.stats.focusMinutes} 分钟</p>
    {/if}
  </div>
</div>
