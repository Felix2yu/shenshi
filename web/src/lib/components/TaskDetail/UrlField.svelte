<script lang="ts">
  import { createIMEGuard } from '../../../lib/ime';
  import { inputClass } from '../ui';

  let {
    value,
    onSave
  }: {
    value: string;
    onSave: (url: string) => void;
  } = $props();

  const ime = createIMEGuard();
  // 一次性快照：本地编辑态只在挂载时取一次 prop，之后不跟随 prop 变化
  // （与 $state 初值语义相同；包一层箭头让编译器确认这是初值读取，不触发
  //  state_referenced_locally 警告）
  const initialValue = (() => value)();
  let draft = $state(initialValue);
  let editing = $state(false);
  let inputEl = $state<HTMLInputElement | null>(null);

  // 进入编辑态即聚焦（原 autofocus，改为编程式聚焦）
  $effect(() => {
    if (editing) inputEl?.focus();
  });

  // 远端值变化时同步草稿；正在编辑则忽略，避免打断输入。
  $effect(() => {
    void value;
    if (!editing) draft = value;
  });

  const commit = () => {
    editing = false;
    const next = draft.trim();
    if (next !== value) onSave(next);
  };
</script>

<!-- 链接输入：失焦或回车才落库，避免每敲一个字符打一次接口。 -->
{#if !editing && !value}
  <button
    type="button"
    onclick={() => (editing = true)}
    class="rounded-lg border border-dashed border-line px-2 py-1 text-[0.75rem] text-ink-3 transition-colors hover:border-seal/40 hover:text-seal"
  >
    添加链接
  </button>
{:else}
  <div class="flex items-center gap-1.5">
    <input
      bind:this={inputEl}
      value={draft}
      oncompositionstart={ime.start}
      oncompositionend={ime.end}
      oninput={(e) => {
        draft = (e.currentTarget as HTMLInputElement).value;
        editing = true;
      }}
      onblur={commit}
      onkeydown={(e) => {
        if (ime.isComposing(e)) return;
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') {
          draft = value;
          editing = false;
        }
      }}
      placeholder="https://…"
      class={inputClass}
    />
    {#if value && !editing}
      <!-- eslint-disable svelte/no-navigation-without-resolve -->
      <a
        href={value}
        target="_blank"
        rel="noreferrer noopener"
        onclick={(e) => e.stopPropagation()}
        class="rounded-md border border-line px-1.5 py-1 text-[0.71875rem] text-seal transition-colors hover:bg-seal/10"
      >
        打开
      </a>
      <button
        type="button"
        onclick={() => {
          draft = '';
          onSave('');
        }}
        class="rounded-md border border-line px-1.5 py-1 text-[0.71875rem] text-ink-3 transition-colors hover:border-p-high/40 hover:text-p-high"
      >
        清除
      </button>
    {/if}
  </div>
{/if}
