<script lang="ts">
  import {
    SEARCH_HINT,
    describeOperator,
    isQueryOperator,
    removeToken,
    splitQueryTokens
  } from '../../../lib/query';
  import { createIMEGuard } from '../../../lib/ime';
  import { useStore } from '../../../store/AppStore.svelte';
  import { IconSearch, IconX } from '../icons';
  import { cx } from '../ui';

  let { className, autoFocus }: { className?: string; autoFocus?: boolean } = $props();

  const store = useStore();
  const ime = createIMEGuard();
  // 本地草稿 + 250ms 防抖：每敲一个字就打一次请求会让搜索明显发顿，
  // 响应乱序时结果还会串台（store 侧另有请求序号兜底，这里是第一道闸）。
  // 外部改动关键词（清空、切换清单、快捷键）时同步回输入框：
  // 可写 $derived —— 打字时就地赋值，store.keyword 一变即重新推导（原 React 的同步 effect）。
  let draft = $derived(store.keyword);
  let timer: number | null = null;
  let inputEl = $state<HTMLInputElement | null>(null);

  // autoFocus 打开时聚焦（原 autofocus 属性，改为编程式聚焦）
  $effect(() => {
    if (autoFocus) inputEl?.focus();
  });

  $effect(() => () => {
    if (timer !== null) window.clearTimeout(timer);
  });

  const queue = (value: string) => {
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => store.setKeyword(value), 250);
  };

  const clear = () => {
    if (timer !== null) window.clearTimeout(timer);
    draft = '';
    store.setKeyword('');
  };

  // 识别出的算子（含在原串中的下标，点 × 时据此删除）。
  // 与后端 query.go 同规则：识别不出的词一律不当算子。
  const ops = $derived(
    splitQueryTokens(draft)
      .map((t, index) => ({ ...t, index }))
      .filter((t) => isQueryOperator(t.text, t.quoted))
  );
</script>

<div
  class={cx(
    'relative flex h-8 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 focus-within:border-seal/50',
    className
  )}
>
  <IconSearch size={14} class="shrink-0 text-ink-3" />
  <!-- 移动档（搜索展开行）随容器伸展；桌面端保持定宽 + 聚焦加宽的原有行为。 -->
  <input
    id="shenshi-search"
    bind:this={inputEl}
    oncompositionstart={ime.start}
    oncompositionend={ime.end}
    value={draft}
    aria-label="搜索任务与备注"
    oninput={(e) => {
      const el = e.currentTarget as HTMLInputElement;
      draft = el.value;
      // 输入法组合中先不提交：此刻的 value 还是拼音串
      if (!(e as unknown as InputEvent).isComposing) queue(el.value);
    }}
    onkeydown={(e) => {
      if (ime.isComposing(e)) return;
      if (e.key === 'Escape') {
        clear();
        (e.currentTarget as HTMLInputElement).blur();
      }
    }}
    placeholder={SEARCH_HINT}
    class="min-w-0 flex-1 bg-transparent text-[0.8125rem] transition-all outline-none placeholder:text-ink-3 lg:w-40 lg:flex-none lg:focus:w-56"
  />
  {#if draft}
    <button type="button" aria-label="清空搜索" class="text-ink-3 hover:text-ink" onclick={clear}>
      <IconX size={13} />
    </button>
  {/if}
  <!-- 算子提示：把识别成筛选条件的词显式摊开，用户才知道这句话被怎么理解了。
      走文档流而非浮层——搜索框宽度随档位变化（移动档满宽、桌面定宽），
      内联渲染天然跟随，也躲开了「祖先 backdrop-blur 让 fixed 偏移」那个坑。 -->
  {#if ops.length > 0}
    <div
      class="absolute top-[calc(100%+0.375rem)] left-0 z-30 flex max-w-[min(100%,28rem)] flex-wrap items-center gap-1 rounded-lg border border-line bg-surface px-1.5 py-1 shadow-[0_4px_12px_rgba(0,0,0,0.08)]"
    >
      {#each ops as op (op.index)}
        <span
          title={describeOperator(op.text)}
          class="flex shrink-0 items-center gap-0.5 rounded-md bg-surface-2 py-0.5 pr-0.5 pl-1.5 text-[0.6875rem] text-ink-2"
        >
          <span class="max-w-[9rem] truncate whitespace-nowrap">{op.text}</span>
          <button
            type="button"
            aria-label="去掉条件 {op.text}"
            class="shrink-0 rounded p-0.5 text-ink-3 hover:bg-surface hover:text-ink"
            onclick={() => {
              const next = removeToken(draft, op.index);
              draft = next;
              store.setKeyword(next);
            }}
          >
            <IconX size={10} />
          </button>
        </span>
      {/each}
    </div>
  {/if}
</div>
