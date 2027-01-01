<script lang="ts">
  import { useStore } from '../../../store/AppStore.svelte';
  import { Button, Modal } from '../ui';

  const store = useStore();
  // 取到局部 const：{#if} 对 store 属性的收窄在 snippet 作用域里会丢，局部 const 不会。
  const cs = $derived(store.confirmState);
</script>

{#if cs}
  <!-- 危险操作的初始焦点必须落在「取消」上：否则焦点留在触发按钮上，
       用户顺手再按一次 Enter 就把刚弹出的确认框直接确认掉了。 -->
  <!-- 确认框原为 400：标题（常含任务名）稍长就折行、正文也挤。440 让常见文案单行容得下。 -->
  <Modal
    open={true}
    role="alertdialog"
    onClose={() => store.resolveConfirm(false)}
    title={cs.title}
    width={440}
  >
    {#snippet footer()}
      <Button
        variant="ghost"
        data-autofocus={cs.danger || undefined}
        onclick={() => store.resolveConfirm(false)}
      >
        取消
      </Button>
      <Button
        variant={cs.danger ? 'danger' : 'primary'}
        data-autofocus={cs.danger ? undefined : true}
        onclick={() => store.resolveConfirm(true)}
      >
        {cs.confirmText}
      </Button>
    {/snippet}
    <!-- 消息里的 \n 真的换行：多处确认（导入预览、顺延影响面）要分条说明，
         全塞进一个段落会挤成一坨，用户反而读不下去。 -->
    {#if cs.message.includes('\n')}
      {#each cs.message.split('\n') as line, i (i)}
        <p class="text-[0.8125rem] leading-relaxed text-ink-2">{line}</p>
      {/each}
    {:else}
      <p class="text-[0.8125rem] leading-relaxed text-ink-2">{cs.message}</p>
    {/if}
  </Modal>
{/if}
