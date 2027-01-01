<script lang="ts">
  /**
   * 会话失效后的解锁界面。
   * 与服务端那张独立登录页是一回事：服务端负责「根本没进来」的场景，
   * 这里负责「已经开着页面、中途失效」的场景，两者说辞保持一致。
   */
  import { useStore } from '../../store/AppStore.svelte';
  import { SealLogo } from './icons';
  import Button from './ui/Button.svelte';

  const store = useStore();

  let token = $state('');
  let error = $state('');
  let busy = $state(false);
  let tokenEl = $state<HTMLInputElement | null>(null);

  // 口令框挂载即聚焦（原 autofocus，改为编程式聚焦）
  $effect(() => {
    tokenEl?.focus();
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    const value = token.trim();
    if (!value || busy) return;
    busy = true;
    error = '';
    const ok = await store.unlock(value);
    if (!ok) {
      error = '口令不正确';
      busy = false;
    }
  }
</script>

<div data-lock-screen class="grid h-dvh w-full place-items-center bg-paper px-4 text-ink">
  <form onsubmit={submit} class="w-full max-w-[21rem]">
    <div class="mb-4 flex justify-center">
      <SealLogo size={44} />
    </div>
    <h1 class="brand-serif text-center text-[1.0625rem] font-semibold tracking-[0.14em]">
      慎始而敬终
    </h1>
    <p class="mt-1.5 mb-5 text-center text-[0.78125rem] text-ink-3">访问口令已失效，请重新输入</p>

    <label
      class="mb-1.5 block text-[0.71875rem] font-medium tracking-wide text-ink-3"
      for="shenshi-token"
    >
      访问口令
    </label>
    <input
      id="shenshi-token"
      type="password"
      bind:this={tokenEl}
      autocomplete="current-password"
      bind:value={token}
      class="w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-[0.875rem] text-ink transition-colors outline-none focus:border-seal/60"
    />

    <Button type="submit" variant="primary" disabled={busy || !token.trim()} class="mt-3 w-full">
      {busy ? '正在验证…' : '进入'}
    </Button>
    <p class="mt-2 min-h-[1.2rem] text-center text-[0.75rem] text-p-high">{error}</p>
    <p class="mt-4 text-center text-[0.6875rem] text-ink-3">
      口令由服务端环境变量 SHENSHI_TOKEN 设定
    </p>
  </form>
</div>
