<script lang="ts">
  import { IconFolder, IconPlus } from '../icons';
  import { IconButton } from '../ui';

  let {
    label,
    onAdd,
    addLabel,
    onAddSecondary,
    addLabelSecondary
  }: {
    label: string;
    onAdd: () => void;
    addLabel: string;
    /** 第二个新建入口。分组与清单同处一棵树，标题行要能分别新建两者。 */
    onAddSecondary?: () => void;
    addLabelSecondary?: string;
  } = $props();
</script>

<div class="flex items-center justify-between px-2 pt-3 pb-1">
  <span class="text-[0.65625rem] font-semibold tracking-[0.14em] text-ink-3 uppercase">
    {label}
  </span>
  <div class="flex items-center gap-0.5">
    {#if onAddSecondary}
      <IconButton
        icon={IconFolder}
        label={addLabelSecondary ?? '新建'}
        size={13}
        onclick={onAddSecondary}
      />
    {/if}
    <IconButton icon={IconPlus} label={addLabel} size={13} onclick={onAdd} />
  </div>
</div>
