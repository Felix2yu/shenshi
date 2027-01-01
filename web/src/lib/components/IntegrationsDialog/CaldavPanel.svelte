<script lang="ts">
  import { api } from '../../../api/client';
  import { IconPlug } from '../icons';
  import { cx } from '../ui';

  let copied = $state('');
  // 是否启用了访问口令：决定客户端要不要填密码。
  let authRequired = $state(false);
  $effect(() => {
    void (async () => {
      try {
        const s = await api.authStatus();
        authRequired = s.required;
      } catch {
        /* 查不到就当作未启用，提示里不会误导太多 */
      }
    })();
  });

  const base = typeof window === 'undefined' ? '' : window.location.origin;
  const principal = `${base}/caldav/user/`;
  const calendar = `${base}/caldav/user/calendars/shenshi/`;
  const tasks = `${base}/caldav/user/calendars/shenshi-tasks/`;

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      copied = key;
      window.setTimeout(() => (copied = ''), 1600);
    } catch {
      copied = '';
    }
  };

  const rows = [
    {
      key: 'principal',
      label: '账户根地址',
      value: principal,
      hint: '在系统日历里添加账户时填这个'
    },
    { key: 'calendar', label: '日程集合', value: calendar, hint: '有日期的任务，只读' },
    { key: 'tasks', label: '提醒事项集合', value: tasks, hint: '全部任务，可在手机上勾选完成' }
  ];
</script>

<div class="space-y-4" data-panel="caldav">
  <p class="text-[0.71875rem] leading-relaxed text-ink-3">
    用系统自带的日历 / 提醒事项订阅「慎始」的日程与任务。日程集合是只读的；
    提醒事项集合里勾选完成会同步回服务端——方向反过来时，服务端始终是权威。
  </p>

  <div class="space-y-2">
    {#each rows as r (r.key)}
      <div class="rounded-xl border border-line bg-surface-2/40 p-3">
        <div class="flex items-center gap-2">
          <IconPlug size={13} class="shrink-0 text-ink-3" />
          <span class="text-[0.75rem] text-ink-2">{r.label}</span>
          <button
            type="button"
            onclick={() => void copy(r.value, r.key)}
            class={cx(
              'ml-auto shrink-0 rounded px-1.5 py-0.5 text-[0.6875rem] transition-colors',
              copied === r.key ? 'text-jade' : 'text-seal hover:bg-seal/10'
            )}
          >
            {copied === r.key ? '已复制' : '复制'}
          </button>
        </div>
        <code class="mt-1 block text-[0.71875rem] break-all text-ink-3">{r.value}</code>
        <div class="mt-0.5 text-[0.6875rem] text-ink-3">{r.hint}</div>
      </div>
    {/each}
  </div>

  <div
    class="rounded-xl border border-line bg-surface-2/40 p-3 text-[0.71875rem] leading-relaxed text-ink-2"
  >
    <div class="mb-1 font-medium text-ink">在 Apple 设备上</div>
    系统设置 → 日历 → 账户 → 添加账户 → 其他 → 添加 CalDAV 账户。 服务器填账户根地址，用户名任意，<strong>
      密码填访问口令
    </strong>（用户名会被忽略）。
    {authRequired
      ? ' 当前服务已启用访问口令。'
      : ' 当前服务未启用访问口令，连接时留空即可——只在可信内网里才该这样。'}
  </div>

  <div class="space-y-1 text-[0.71875rem] leading-relaxed text-ink-3">
    <div>· 勾选提醒事项会写回服务端；在客户端删除或改标题不会被接受。</div>
    <div>· 同步依赖服务端常驻运行，进程退出时系统日历会显示连接失败。</div>
    <div>· 已针对 Apple 客户端做过兼容：不支持的方法返回 403 而非 501。</div>
  </div>
</div>
