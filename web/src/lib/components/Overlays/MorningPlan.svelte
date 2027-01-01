<script lang="ts">
  import { untrack } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';

  import { api } from '../../../api/client';
  import { addDays, fullDate, todayStr } from '../../../lib/date';
  import { QUOTES, morningLine } from '../../../lib/quotes';
  import { useStore } from '../../../store/AppStore.svelte';
  import type { Task } from '../../../types';
  import { IconCheck, IconSunrise } from '../icons';
  import { Button, Modal } from '../ui';
  import MiniButton from './MiniButton.svelte';
  import PlanRow from './PlanRow.svelte';
  import Section from './Section.svelte';

  let { open, onClose }: { open: boolean; onClose: () => void } = $props();

  const store = useStore();
  let overdue = $state<Task[]>([]);
  let today = $state<Task[]>([]);
  let inbox = $state<Task[]>([]);
  let picked = $state<number[]>([]);
  let busy = $state(false);
  /** 批量顺延进行中：进行中禁用按钮，避免重复提交同一批改期。 */
  let rolling = $state(false);
  /** 在途写操作的行 id：防止请求未归档时再点一次把刚完成的任务翻回未完成。 */
  const acting = new SvelteSet<number>();

  // 面板里的三份列表是**打开时的快照**：store 的 tasks 只含当前视图，
  // 完成/移动这类写操作不会回写到这里。不显式重拉，勾选后行就停在原状，
  // 用户再点一次「完成」等于向服务端再发一次翻转 —— 已完成的事反被勾回未完成。
  const reload = async () => {
    try {
      const [o, t, i] = await Promise.all([
        api.listTasks({ smart: 'overdue' }),
        api.listTasks({ smart: 'today' }),
        api.listTasks({ smart: 'inbox' }).catch(() => ({ tasks: [] as Task[], count: 0 }))
      ]);
      overdue = o.tasks;
      today = t.tasks;
      inbox = i.tasks;
      // 把快照任务并入全量索引，今日重点才能按 id 反查到真实标题
      // （这些任务不经过主界面 tasks，否则焦点任务标题会缺失）。
      store.registerTasks([...o.tasks, ...t.tasks, ...i.tasks]);
    } catch {
      store.toast('晨省列表刷新失败');
    }
  };

  /** 面板内写操作的统一收尾：重拉快照，并挡住同一行的重复点击。 */
  const run = async (id: number, op: () => Promise<unknown>) => {
    if (acting.has(id)) return;
    acting.add(id);
    try {
      await op();
      await reload();
    } finally {
      acting.delete(id);
    }
  };

  $effect(() => {
    if (!open) return;
    // 读 todayFocusIds 会把 effect 变成「跟随勾选重跑」——原 React 版 deps 只有 open，
    // 快照语义要求只在打开瞬间取值，故走 untrack。
    picked = untrack(() => store.todayFocusIds);
    void reload();
  });

  // 智能清单默认带「今日已完成」的留存，但晨省是排程面板：
  // 已完成的事不在「逾期未了 / 待澄清」里继续占位，只在问候语里计入完成数。
  const overdueOpen = $derived(overdue.filter((t) => t.status !== 'done'));
  const inboxOpen = $derived(inbox.filter((t) => t.status !== 'done'));
  const doneToday = $derived(today.filter((t) => t.status === 'done').length);
  const pending = $derived(today.filter((t) => t.status !== 'done').length);
  const line = $derived(morningLine(pending, overdueOpen.length, doneToday));

  const togglePick = (id: number) => {
    let next: number[];
    if (picked.includes(id)) {
      next = picked.filter((x) => x !== id);
    } else {
      if (picked.length >= 3) {
        // 上限提示：静默忽略会让用户以为点击没生效。
        store.toast('今日重点最多 3 件，先放下一件再选');
        return;
      }
      next = [...picked, id];
    }
    picked = next;
    // 勾选即生效：不必等「开始今日」，关闭面板（稍后/X）也不会丢失已选。
    void store.setTodayFocus(next);
  };

  const start = async () => {
    busy = true;
    try {
      await store.setTodayFocus(picked);
      await store.saveSettings({ morningPlanDone: todayStr() });
      onClose();
    } finally {
      busy = false;
    }
  };

  const inboxOf = (id: number) => {
    const l = store.lists.find((x) => x.id === id);
    return l?.name ?? '收集箱';
  };

  /**
   * 把所有逾期未完成的任务改到今天。
   * 一次改很多条日期，不算可撤销的小操作——先确认，再动手。
   */
  const rollAllOverdue = async () => {
    const n = overdueOpen.length;
    if (!n || rolling) return;
    const ok = await store.confirm({
      title: `把 ${n} 件逾期的事移到今天`,
      message: '它们的到期日都会改成今天。已完成和已归档的事不动。',
      confirmText: '全部移到今天'
    });
    if (!ok) return;
    rolling = true;
    try {
      const res = await api.rollOverdue();
      await reload();
      store.toast(`已把 ${res.rolled} 件事移到今天`);
    } catch {
      store.toast('顺延失败，请稍后再试', 'error');
    } finally {
      rolling = false;
    }
  };
</script>

<Modal {open} {onClose} subtitle="先定今日之重，再谈其余" width={620}>
  {#snippet title()}
    <span class="inline-flex items-center gap-2">
      <IconSunrise size={17} class="text-seal" />
      晨省 · {fullDate(todayStr())}
    </span>
  {/snippet}
  {#snippet footer()}
    <span class="mr-auto text-[0.71875rem] text-ink-3">
      已选 {picked.length}/3 件为今日重点
    </span>
    <Button variant="ghost" onclick={onClose}>稍后</Button>
    <Button variant="primary" icon={IconCheck} onclick={start} disabled={busy}>开始今日</Button>
  {/snippet}
  <div class="space-y-5">
    <div class="rounded-xl border border-seal/25 bg-seal/6 px-3.5 py-3">
      <p class="brand-serif text-[0.84375rem] leading-relaxed text-ink">{line}</p>
      <p class="mt-1 text-[0.71875rem] text-ink-3">
        {QUOTES.morning.text} —— {QUOTES.morning.source}
      </p>
    </div>

    <!-- 逾期 -->
    {#if overdueOpen.length > 0}
      <Section
        title="逾期未了"
        count={overdueOpen.length}
        tone="danger"
        note="逐条安排：移回今天，或承认它需要更晚。"
      >
        {#snippet action()}
          <MiniButton
            onClick={() => void rollAllOverdue()}
            disabled={rolling}
            title="把这 {overdueOpen.length} 件未完成的事改到今天"
          >
            {rolling ? '顺延中…' : `全部移到今天`}
          </MiniButton>
        {/snippet}
        {#each overdueOpen as t (t.id)}
          <PlanRow
            task={t}
            listName={inboxOf(t.listId)}
            picked={picked.includes(t.id)}
            onPick={() => togglePick(t.id)}
          >
            {#snippet actions()}
              <MiniButton
                onClick={() => void run(t.id, () => store.moveTask(t.id, { dueDate: todayStr() }))}
              >
                移到今天
              </MiniButton>
              <MiniButton
                onClick={() =>
                  void run(t.id, () => store.moveTask(t.id, { dueDate: addDays(todayStr(), 1) }))}
              >
                明天
              </MiniButton>
              <MiniButton onClick={() => void run(t.id, () => store.toggleTask(t.id))}>
                完成
              </MiniButton>
            {/snippet}
          </PlanRow>
        {/each}
      </Section>
    {/if}

    <!-- 今日 -->
    <Section title="今日到期" count={today.filter((t) => t.status !== 'done').length} tone="accent">
      {#if today.filter((t) => t.status !== 'done').length === 0}
        <p class="px-1 py-2 text-[0.78125rem] text-ink-3">今日无排定事项，可补充一件要务。</p>
      {:else}
        {#each today.filter((t) => t.status !== 'done') as t (t.id)}
          <PlanRow
            task={t}
            listName={inboxOf(t.listId)}
            picked={picked.includes(t.id)}
            onPick={() => togglePick(t.id)}
          >
            {#snippet actions()}
              <MiniButton
                onClick={() =>
                  void run(t.id, () => store.moveTask(t.id, { dueDate: addDays(todayStr(), 1) }))}
              >
                顺延
              </MiniButton>
              <MiniButton onClick={() => void run(t.id, () => store.toggleTask(t.id))}>
                完成
              </MiniButton>
            {/snippet}
          </PlanRow>
        {/each}
      {/if}
    </Section>

    <!-- 收集箱 -->
    {#if inboxOpen.length > 0}
      <Section
        title="收集箱待澄清"
        count={inboxOpen.length}
        note="先决定它们属于哪一天，或哪一份清单。"
      >
        {#each inboxOpen.slice(0, 6) as t (t.id)}
          <PlanRow
            task={t}
            listName={inboxOf(t.listId)}
            picked={picked.includes(t.id)}
            onPick={() => togglePick(t.id)}
          >
            {#snippet actions()}
              <MiniButton
                onClick={() => void run(t.id, () => store.moveTask(t.id, { dueDate: todayStr() }))}
              >
                今天
              </MiniButton>
              <MiniButton
                onClick={() =>
                  void run(t.id, () => store.moveTask(t.id, { dueDate: addDays(todayStr(), 1) }))}
              >
                明天
              </MiniButton>
              <select
                class="h-6 rounded-md border border-line bg-surface px-1 text-[0.71875rem]"
                value=""
                onchange={(e) => {
                  const el = e.currentTarget as HTMLSelectElement;
                  if (!el.value) return;
                  const listId = Number(el.value);
                  el.value = '';
                  void run(t.id, () => store.updateTask(t.id, { listId }));
                }}
              >
                <option value="">移入清单…</option>
                {#each store.lists as l (l.id)}
                  <option value={l.id}>{l.name}</option>
                {/each}
              </select>
            {/snippet}
          </PlanRow>
        {/each}
        {#if inboxOpen.length > 6}
          <p class="px-1 pt-1 text-[0.71875rem] text-ink-3">
            另有 {inboxOpen.length - 6} 项，稍后处理。
          </p>
        {/if}
      </Section>
    {/if}

    <!-- 只有真的一无所有（连今日已完成都没有）才给空白文案；都完成了由问候语负责。 -->
    {#if overdueOpen.length === 0 && pending === 0 && inboxOpen.length === 0 && doneToday === 0}
      <p class="py-6 text-center text-[0.78125rem] text-ink-3">
        今日一片空白。空白也是一种安排 —— 若真要添一件，现在就是最好的时机。
      </p>
    {/if}
  </div>
</Modal>
