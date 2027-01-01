<script lang="ts">
  import { api } from '../../../api/client';
  import { todayStr } from '../../../lib/date';
  import { reviewLine } from '../../../lib/quotes';
  import { useStore } from '../../../store/AppStore.svelte';
  import { IconBook, IconCheck } from '../icons';
  import { Button, Modal, cx } from '../ui';
  import ReviewField from './ReviewField.svelte';
  import Stat from './Stat.svelte';

  let { open, onClose }: { open: boolean; onClose: () => void } = $props();

  const store = useStore();
  let date = $state(todayStr());
  let mood = $state('');
  let wins = $state('');
  let blockers = $state('');
  let tomorrow = $state('');
  let busy = $state(false);
  const dateId = 'shenshi-review-date';

  // 打开时定格在「今天」，并预取概览数据
  $effect(() => {
    if (!open) return;
    date = todayStr();
    void store.loadStats(7);
  });

  // 复盘内容跟着日期走：页脚承诺「可随时补写或修改」，那就得真能翻到往日。
  // alive 守卫避免快速切换日期时旧响应盖掉新内容。
  $effect(() => {
    if (!open) return;
    const d = date;
    let alive = true;
    api
      .getReview(d)
      .then((r) => {
        if (!alive) return;
        mood = r.mood;
        wins = r.wins;
        blockers = r.blockers;
        tomorrow = r.tomorrow;
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  });

  const submit = async () => {
    busy = true;
    try {
      await api.saveReview({ date, mood, wins, blockers, tomorrow });
      await store.saveSettings({ reviewDone: todayStr() });
      onClose();
    } catch (e) {
      // 以前这里只有 finally：保存失败时弹窗原地不动、没有任何提示，
      // 而 busy 被复位后按钮看起来还能点，用户会以为"已经存上了"。
      store.toast(e instanceof Error && e.message ? e.message : '日省保存失败，请重试', 'error');
    } finally {
      busy = false;
    }
  };

  const done = $derived(store.stats?.doneToday ?? 0);
  const open_ = $derived(store.stats ? store.stats.dueToday - store.stats.dueTodayDone : 0);
</script>

<Modal {open} {onClose} subtitle="善始者众，克终者寡 —— 花两分钟把今天收好" width={560}>
  {#snippet title()}
    <span class="inline-flex items-center gap-2">
      <IconBook size={17} class="text-seal" />
      日省 · {date}
    </span>
  {/snippet}
  {#snippet footer()}
    <span class="mr-auto text-[0.71875rem] text-ink-3"> 复盘只对自己可见，可随时补写或修改 </span>
    <Button variant="ghost" onclick={onClose}>稍后</Button>
    <Button variant="primary" icon={IconCheck} onclick={submit} disabled={busy}>
      {date === todayStr() ? '存下今天' : '存下这一天'}
    </Button>
  {/snippet}
  <div class="space-y-4">
    <!-- 页脚写着「可随时补写或修改」，这里就得有翻日期的入口，否则只能写今天 -->
    <div class="flex flex-wrap items-center gap-2">
      <label for={dateId} class="text-[0.71875rem] text-ink-3"> 复盘日期 </label>
      <input
        id={dateId}
        type="date"
        value={date}
        max={todayStr()}
        onchange={(e) => (date = (e.currentTarget as HTMLInputElement).value || todayStr())}
        class="rounded-lg border border-control-line bg-surface px-2 py-1 text-[0.75rem] text-ink tabular-nums outline-none focus:border-seal"
      />
      {#if date !== todayStr()}
        <button
          type="button"
          onclick={() => (date = todayStr())}
          class="rounded-md px-1.5 py-0.5 text-[0.6875rem] text-seal transition-colors hover:bg-seal/10"
        >
          回到今天
        </button>
      {/if}
    </div>

    <div class="grid grid-cols-3 gap-3">
      <Stat label="今日完成" value={done} tone="accent" />
      <Stat label="尚未了结" value={Math.max(0, open_)} />
      <Stat label="连续完成" value="{store.stats?.streakDays ?? 0} 天" />
    </div>

    {#if date !== todayStr()}
      <p class="text-[0.6875rem] text-ink-3">
        上方三项与结语始终是「今天」的口径，不随复盘日期变化。
      </p>
    {/if}

    <p
      class="brand-serif rounded-xl border border-line bg-surface-2/50 px-3.5 py-2.5 text-[0.8125rem] leading-relaxed text-ink-2"
    >
      {reviewLine(done, Math.max(0, open_))}
    </p>

    <div>
      <span class="mb-1.5 block text-[0.71875rem] font-medium tracking-wide text-ink-3">
        今日状态
      </span>
      <div class="flex flex-wrap gap-1.5">
        {#each ['稳', '顺', '疲', '滞', '躁'] as m (m)}
          <button
            type="button"
            aria-pressed={mood === m}
            onclick={() => (mood = mood === m ? '' : m)}
            class={cx(
              'brand-serif h-9 w-9 rounded-lg border text-[0.875rem] transition-colors',
              mood === m
                ? 'border-seal bg-seal/10 text-seal'
                : 'border-line text-ink-2 hover:bg-surface-2'
            )}
          >
            {m}
          </button>
        {/each}
      </div>
    </div>

    <ReviewField
      label="今日成了什么"
      value={wins}
      onChange={(v) => (wins = v)}
      placeholder="哪怕只是一件小事，写下来才算真的完成。"
    />
    <ReviewField
      label="什么阻碍了进度"
      value={blockers}
      onChange={(v) => (blockers = v)}
      placeholder="写清楚卡在哪里，明天才不必重新摸索。"
    />
    <ReviewField
      label="明日的首要之事"
      value={tomorrow}
      onChange={(v) => (tomorrow = v)}
      placeholder="只写一件 —— 慎始的诀窍在于收敛。"
    />
  </div>
</Modal>
