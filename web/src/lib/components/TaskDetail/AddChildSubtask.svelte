<script lang="ts">
  import { createIMEGuard } from '../../../lib/ime';
  import { IconPlus } from '../icons';

  let {
    show,
    value,
    onChange,
    onClose,
    onSubmit
  }: {
    show: boolean;
    value: string;
    onChange: (v: string) => void;
    onClose: () => void;
    onSubmit: () => Promise<void>;
  } = $props();

  const ime = createIMEGuard();
  let inputEl = $state<HTMLInputElement | null>(null);

  // 行内输入展开即聚焦（原 autofocus，改为编程式聚焦）
  $effect(() => {
    if (show) inputEl?.focus();
  });
</script>

<!-- 「添加下级子任务」的行内输入：点 + 号展开，回车提交，失焦或空值时收起。 -->
{#if show}
  <form
    class="ml-4 flex items-center gap-2 border-l border-line pl-2"
    onsubmit={(e) => {
      e.preventDefault();
      void onSubmit();
    }}
  >
    <IconPlus size={13} class="shrink-0 text-ink-3" />
    <input
      bind:this={inputEl}
      oncompositionstart={ime.start}
      oncompositionend={ime.end}
      {value}
      oninput={(e) => onChange((e.currentTarget as HTMLInputElement).value)}
      onkeydown={(e) => {
        if (ime.isComposing(e)) e.preventDefault();
      }}
      onblur={() => {
        if (!value.trim()) onClose();
      }}
      placeholder="添加下级子任务"
      class="min-w-0 flex-1 bg-transparent py-1 text-[0.78125rem] outline-none placeholder:text-ink-3"
    />
  </form>
{/if}
