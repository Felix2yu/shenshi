<script lang="ts">
  /**
   * 外观与设置弹窗。
   */
  import { EXPORT_URLS, api, type ImportMode, type ThirdPartyPreview } from '../../../api/client';
  import {
    diagnoseNotifications,
    notifyDiagnosis,
    pushNotification,
    requestNotifyPermission
  } from '../../../lib/notify.svelte';
  import { ACCENTS } from '../../../lib/palette';
  import { FONT_SCALES, fontScaleOf } from '../../../types';
  import { isStandalone, resetInstallPrompt, subscribeInstallPrompt } from '../../../lib/pwa';
  import { useStore } from '../../../store/AppStore.svelte';
  import { Button, Field, Modal, cx } from '../ui';
  import IntegrationsDialog from '../IntegrationsDialog.svelte';
  import PushNotifyField from './PushNotifyField.svelte';
  import WebPushField from './WebPushField.svelte';
  import { NOTIFY_LABEL, THEME_CHOICES, downloadExport } from './shared';

  let { open, onClose }: { open: boolean; onClose: () => void } = $props();

  const store = useStore();
  // 权限状态跟着浏览器实时走：用户在站点设置里改过之后，这里的文案不会再停留在旧值。
  const diag = $derived(notifyDiagnosis());
  const request = requestNotifyPermission;
  let installed = $state(isStandalone());
  // 装好之后（或引导被重新打开时）立刻反映到状态行，不必等下次进入设置。
  $effect(() => {
    const update = () => (installed = isStandalone());
    const off = subscribeInstallPrompt(update);
    const mq = window.matchMedia('(display-mode: standalone)');
    mq.addEventListener('change', update);
    return () => {
      off();
      mq.removeEventListener('change', update);
    };
  });
  const scale = $derived(fontScaleOf(store.settings.fontScale));
  let fileEl: HTMLInputElement | null = null;
  let integrationsOpen = $state(false);
  // 文件选择框无法回传「用户点了哪个按钮」，记住本次导入的意图。
  let pendingMode: ImportMode = 'merge';

  /** 申请通知权限。授权成功后顺手发一条测试通知——它能一次性暴露「浏览器给了权限但系统级别拦着」的情况。 */
  const askNotification = async () => {
    const r = await request();
    if (r === 'granted') {
      const shown = pushNotification(
        '慎始 · 通知已开启',
        '这是一条测试通知。若它没有出现在 macOS 通知中心，请检查「系统设置 → 通知」里该浏览器是否被允许。'
      );
      store.toast(
        shown
          ? '桌面通知已开启，并发送了一条测试通知'
          : '已授权，但通知未能发出，请检查系统通知设置',
        shown ? 'ok' : 'info'
      );
    } else {
      store.toast(`未能开启桌面通知：${diagnoseNotifications().label}`, 'info');
    }
  };

  const pickFile = (mode: ImportMode) => {
    pendingMode = mode;
    if (!fileEl) return;
    fileEl.value = ''; // 允许连续选择同一个文件
    fileEl.click();
  };

  const handleFile = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    // 先清空 value：同一个文件再选一次要能重新触发 change，否则用户导完一个
    // 想换另一个会发现「没反应」——这是 file input 最常见的一个坑。
    input.value = '';
    if (!file) return;

    // 第三方格式（Todoist CSV / .ics）走另一条路：只增不改，且先预览。
    // 它们不是慎始的备份，结构与语义都不同，套用备份那套「追加/覆盖」是错的。
    if (/\.(csv|ics)$/i.test(file.name)) {
      await handleThirdPartyFile(file);
      return;
    }

    const mode = pendingMode;
    const isZip = /\.zip$/i.test(file.name);

    // 压缩包交给服务端解：附件是字节流，前端拆开再拼回 multipart 没有意义。
    let bundle: unknown = null;
    if (!isZip) {
      try {
        bundle = JSON.parse(await file.text());
      } catch {
        store.toast('这个文件不是有效的 JSON 备份', 'error');
        return;
      }
    }

    const ok = await store.confirm({
      title: mode === 'replace' ? '覆盖导入' : '追加导入',
      message:
        mode === 'replace'
          ? `将清空现有全部数据，并用「${file.name}」重建。此操作不可撤销。`
          : `将把「${file.name}」作为副本追加进来，现有数据不会被动到。`,
      confirmText: mode === 'replace' ? '清空并导入' : '追加导入',
      danger: mode === 'replace'
    });
    if (!ok) return;
    try {
      const res = isZip
        ? await api.importBackupFile(file, mode)
        : await api.importBackup(bundle as object, mode);
      const missing = res.attachmentsMissed ?? 0;
      store.toast(
        `导入完成：${res.tasks} 件任务、${res.lists} 个清单` +
          (res.attachments ? `、${res.attachments} 个附件` : '') +
          (missing ? `（${missing} 个附件没带来文件，未恢复）` : ''),
        missing ? 'info' : 'ok'
      );
      onClose();
      // 备份可能替换了清单与设置，整页重载最稳妥。
      window.setTimeout(() => window.location.reload(), 500);
    } catch (err) {
      store.toast(err instanceof Error ? err.message : '导入失败', 'error');
    }
  };

  /**
   * 第三方格式导入：先预览，再确认，最后才落库。
   *
   * 预览不是多余的客套：这是唯一一个会凭空多出成百上千条数据的入口，
   * 而循环规则与提醒都不会跟过来。用户不先看清就按确定，事后只会觉得「慎始弄丢了我的数据」。
   */
  const handleThirdPartyFile = async (file: File) => {
    let prev: ThirdPartyPreview;
    try {
      prev = await api.previewThirdParty(file);
    } catch (err) {
      store.toast(err instanceof Error ? err.message : '读取文件失败', 'error');
      return;
    }
    const lines = [
      `将导入 ${prev.tasks} 件任务${prev.completed ? `（其中 ${prev.completed} 件已完成）` : ''}。`,
      prev.lists.length ? `新建清单：${prev.lists.join('、')}。` : '',
      prev.tags.length ? `新建标签：${prev.tags.join('、')}。` : '',
      ...(prev.notes ?? []),
      '只增不改：现有数据不会被覆盖。'
    ].filter(Boolean);
    const ok = await store.confirm({
      title: '导入第三方数据',
      message: lines.join('\n'),
      confirmText: '开始导入'
    });
    if (!ok) return;
    try {
      const res = await api.importThirdParty(file);
      store.toast(`导入完成：${res.result.tasks} 件任务、${res.result.lists} 个清单`);
      onClose();
      // 新建的清单与标签要出现在侧栏，整页重载最稳妥。
      window.setTimeout(() => window.location.reload(), 500);
    } catch (err) {
      store.toast(err instanceof Error ? err.message : '导入失败', 'error');
    }
  };
</script>

<Modal {open} {onClose} title="外观与设置" width={900}>
  <div class="space-y-4">
    <!-- 两栏排布：常用项并排，弹窗本身也能占满可用高度，多数情况下不必滚动。 -->
    <div class="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      <div class="space-y-4">
        <Field
          label="明暗"
          hint={store.themeMode === 'auto'
            ? `跟随系统，当前为${store.resolvedTheme === 'dark' ? '深色' : '浅色'}`
            : undefined}
        >
          <div class="grid grid-cols-3 gap-2">
            {#each THEME_CHOICES as t (t.value)}
              <button
                type="button"
                data-theme-choice={t.value}
                onclick={() => void store.saveSettings({ theme: t.value })}
                class={cx(
                  'rounded-lg border px-2 py-2 text-[0.8125rem] transition-colors',
                  store.themeMode === t.value
                    ? 'border-seal bg-seal/10 text-seal'
                    : 'border-line text-ink-2 hover:bg-surface-2'
                )}
              >
                {t.label}
              </button>
            {/each}
          </div>
        </Field>

        <Field label="界面字号" hint="正文与间距一起缩放，立即生效。">
          <div class="grid grid-cols-4 gap-2">
            {#each FONT_SCALES as s (s.value)}
              <button
                type="button"
                data-font-scale={s.value}
                onclick={() => void store.saveSettings({ fontScale: s.value })}
                class={cx(
                  'rounded-lg border px-1 py-1.5 transition-colors',
                  scale === fontScaleOf(s.value)
                    ? 'border-seal bg-seal/10 text-seal'
                    : 'border-line text-ink-2 hover:bg-surface-2'
                )}
              >
                <span class="block text-[0.78125rem]">{s.label}</span>
                <span class="block text-[0.65625rem] text-ink-3">{s.percent}</span>
              </button>
            {/each}
          </div>
        </Field>
      </div>

      <div class="space-y-4">
        <Field label="印章色" hint="影响按钮、选中态与强调色，不改动结构。">
          <div class="flex flex-wrap gap-2">
            {#each ACCENTS as a (a.value)}
              <button
                type="button"
                onclick={() => void store.saveSettings({ accent: a.value })}
                class={cx(
                  'flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[0.78125rem] transition-colors',
                  (store.settings.accent ?? 'seal') === a.value
                    ? 'border-seal bg-seal/10 text-ink'
                    : 'border-line text-ink-2 hover:bg-surface-2'
                )}
              >
                <span class="h-3.5 w-3.5 rounded-full" style="background: {a.color}"></span>
                {a.label}
              </button>
            {/each}
          </div>
        </Field>

        <Field label="任务列表" hint="归档的任务收进侧栏「已归档」，随时可恢复。">
          <div class="space-y-2">
            <label class="flex items-center gap-2 text-[0.78125rem] text-ink-2">
              <input
                type="checkbox"
                class="h-3.5 w-3.5 accent-[var(--seal)]"
                checked={store.settings.showCompleted !== '0'}
                onchange={(e) =>
                  void store.saveSettings({
                    showCompleted: (e.currentTarget as HTMLInputElement).checked ? '1' : '0'
                  })}
              />
              显示已完成任务
            </label>
            <p class="text-[0.6875rem] leading-relaxed text-ink-3">
              关闭后日常视图只看未完成的事；「已完成 / 最近完成」清单不受影响。
            </p>
          </div>
        </Field>

        <Field label="提醒与提示音">
          <div class="space-y-2">
            <label class="flex items-center gap-2 text-[0.78125rem] text-ink-2">
              <input
                type="checkbox"
                class="h-3.5 w-3.5 accent-[var(--seal)]"
                checked={store.settings.soundOn !== '0'}
                onchange={(e) =>
                  void store.saveSettings({
                    soundOn: (e.currentTarget as HTMLInputElement).checked ? '1' : '0'
                  })}
              />
              提醒时播放提示音
            </label>
            <div class="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={diag.state === 'granted'}
                onclick={() => void askNotification()}
              >
                {diag.state === 'granted' ? '桌面通知已开启' : '申请桌面通知权限'}
              </Button>
              <span
                class={cx(
                  'text-[0.71875rem]',
                  diag.state === 'granted' ? 'text-jade' : 'text-ink-3'
                )}
              >
                当前：{NOTIFY_LABEL[diag.state]}
              </span>
              {#if diag.state === 'framed'}
                <Button
                  variant="outline"
                  size="sm"
                  onclick={() => window.open(window.location.href, '_blank', 'noopener')}
                >
                  在新窗口打开
                </Button>
              {/if}
            </div>
            <!-- 权限一旦被浏览器记成拒绝，网页就再也弹不出授权框。把原因和改法写在面板上，别让用户反复点。 -->
            <p class="text-[0.6875rem] leading-relaxed text-ink-3">
              {diag.state === 'granted' ? '提醒会同时出现在系统通知中心。' : diag.label}{diag.advice
                ? ` ${diag.advice}`
                : ''}
            </p>
          </div>
        </Field>
      </div>
    </div>

    <!-- 服务端推送：手机等外部渠道的兜底通知，页面没开也能收到。 -->
    <PushNotifyField />
    <WebPushField />

    <!-- 底部四块两栏排布：数据｜集成 / 快捷键｜重置提醒，压缩整体高度。 -->
    <div class="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      <Field label="数据" hint="备份是自洽的：清单、标签、子任务、复盘、专注记录都在其中。">
        <div class="space-y-2">
          <div class="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              data-export-zip
              onclick={() => downloadExport(EXPORT_URLS.zip)}
            >
              导出完整备份 ZIP
            </Button>
            <Button variant="outline" size="sm" onclick={() => downloadExport(EXPORT_URLS.json)}>
              仅 JSON
            </Button>
            <Button variant="outline" size="sm" onclick={() => downloadExport(EXPORT_URLS.csv)}>
              导出任务表 CSV
            </Button>
            <Button variant="outline" size="sm" onclick={() => pickFile('merge')}>
              导入（追加）
            </Button>
            <Button
              variant="outline"
              size="sm"
              class="text-p-high"
              onclick={() => pickFile('replace')}
            >
              导入（覆盖）
            </Button>
          </div>
          <p class="text-[0.6875rem] leading-relaxed text-ink-3">
            ZIP 是完整备份：JSON 加上任务附件，一份就能还原全部。CSV
            只含任务表，便于在表格软件里查阅。 「追加」保留现有数据，「覆盖」会先清空再重建。 选
            .csv / .ics 文件则按第三方格式导入（Todoist 等），只增不改，导入前会先给预览。
          </p>
        </div>
        <input
          bind:this={fileEl}
          type="file"
          data-import-input
          accept=".zip,.json,.csv,.ics,application/zip,application/json,text/csv,text/calendar"
          class="hidden"
          onchange={(e) => void handleFile(e)}
        />
      </Field>

      <Field label="离线与更新" hint="装到主屏幕后可断网查看与记事，恢复联网自动同步。">
        <div class="space-y-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class={cx('text-[0.71875rem]', installed ? 'text-jade' : 'text-ink-3')}>
              {installed ? '已装为应用' : '在浏览器中打开'}
            </span>
            <span class={cx('text-[0.71875rem]', store.offlineReady ? 'text-jade' : 'text-ink-3')}>
              离线能力：{store.offlineReady ? '已就绪' : '未启用（需 HTTPS）'}
            </span>
            <span class={cx('text-[0.71875rem]', store.online ? 'text-ink-3' : 'text-p-high')}>
              {store.online ? '网络正常' : '当前离线'}
            </span>
            {#if store.pendingSync > 0}
              <span class="text-[0.71875rem] text-p-high">{store.pendingSync} 项待同步</span>
            {/if}
          </div>
          <div class="flex flex-wrap gap-2">
            {#if !installed}
              <Button variant="outline" size="sm" onclick={resetInstallPrompt}>装到主屏幕</Button>
            {/if}
            {#if store.updateReady}
              <Button variant="primary" size="sm" onclick={() => void store.applyUpdate()}>
                有新版，更新并重新加载
              </Button>
            {/if}
            {#if store.pendingSync > 0 && store.online}
              <Button variant="outline" size="sm" onclick={() => void store.syncNow()}>
                立即同步待办
              </Button>
            {/if}
            <Button
              variant="outline"
              size="sm"
              class="text-p-high"
              onclick={() =>
                void (async () => {
                  const ok = await store.confirm({
                    title: '彻底清除本地缓存',
                    message:
                      '将清空本机缓存的离线数据，并注销 Service Worker 后重新加载。' +
                      (store.pendingSync > 0
                        ? `\n\n注意：还有 ${store.pendingSync} 项没有同步，这部分会一并丢失，无法找回。`
                        : '\n\n适用于「更新后界面还是旧的」这类缓存残留的情况。'),
                    confirmText: '清除并重新加载',
                    danger: true
                  });
                  if (ok) await store.hardReset();
                })()}
            >
              彻底清除缓存并重载
            </Button>
          </div>
          <p class="text-[0.6875rem] leading-relaxed text-ink-3">
            离线时可以查看、新建、完成与编辑，联网后自动补交；重复任务的下一次安排也会一并补上。
            附件、导出、批量操作与子任务仍需联网。
            平时新版本会自动在后台准备就绪，顶部出现提示后点一下即可切换。
          </p>
        </div>
      </Field>

      <Field label="快捷键">
        <div class="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[0.75rem] text-ink-2">
          {#each [['N', '新建任务'], ['/', '搜索'], ['T', '今天'], ['I', '收集箱'], ['C', '日历'], ['Q', '四象限'], ['B', '看板'], ['H', '习惯打卡'], ['S', '统计与复盘'], ['Esc', '关闭面板 / 取消']] as [k, v] (k)}
            <div class="flex items-center gap-2">
              <kbd
                class="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[0.65625rem] text-ink-3"
              >
                {k}
              </kbd>
              <span>{v}</span>
            </div>
          {/each}
        </div>
      </Field>

      <div class="flex items-center justify-between gap-4">
        <span class="text-[0.75rem] leading-relaxed text-ink-3">
          模板任务、Webhook、自动备份与 CalDAV 订阅。
        </span>
        <Button
          variant="outline"
          size="sm"
          class="shrink-0 whitespace-nowrap"
          data-open-integrations
          onclick={() => (integrationsOpen = true)}
        >
          集成与自动化
        </Button>
      </div>

      <div class="flex items-center justify-between gap-4">
        <span class="text-[0.75rem] leading-relaxed text-ink-3">
          清空提醒台账后，已提醒过的事项会重新参与提醒。
        </span>
        <Button
          variant="outline"
          size="sm"
          class="shrink-0 whitespace-nowrap"
          onclick={async () => {
            const ok = await store.confirm({
              title: '重置提醒台账',
              message: '已提醒过的事项会重新参与提醒，可能立刻收到一批通知。',
              confirmText: '重置',
              danger: true
            });
            if (!ok) return;
            try {
              await api.resetReminders();
              store.toast('提醒台账已重置');
            } catch (e) {
              // 原先没有 catch：失败时按钮静默无反应，用户会反复点
              store.toast(e instanceof Error ? e.message : '重置失败，请稍后重试', 'error');
            }
          }}
        >
          重置提醒
        </Button>
      </div>
    </div>

    <IntegrationsDialog open={integrationsOpen} onClose={() => (integrationsOpen = false)} />
  </div>
</Modal>
