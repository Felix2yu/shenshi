<script lang="ts">
  import { todayStr } from '../../../lib/date';
  import { useStore } from '../../../store/AppStore.svelte';

  let { onMorning, onReview }: { onMorning: () => void; onReview: () => void } = $props();

  const store = useStore();

  /** 每日首次打开时引导晨省；晚间首次打开时引导日省。各自每天只出现一次。
   *  判定以服务端 settings 为准，另用 localStorage 记「今天已弹过」作兜底：
   *  即便保存接口失败（后端未起、断网等），也不会在当天反复打扰。 */
  $effect(() => {
    if (!store.loading) return;
    const today = todayStr();
    // 延后一拍再弹，避免与首屏数据加载抢占注意力。
    const timer = window.setTimeout(() => {
      // settings / 回调都在定时器里读：不进 effect 依赖，与原 React 版
      // 「deps 只有 loading、闭包取当时值」的口径一致。
      const settings = store.settings;
      const shownToday = (key: string) => {
        try {
          return localStorage.getItem(key) === today;
        } catch {
          return false;
        }
      };
      const markShown = (key: string) => {
        try {
          localStorage.setItem(key, today);
        } catch {
          /* 隐私模式等场景下静默跳过，仅依赖服务端记录 */
        }
      };
      if (settings.morningPlanDone !== today && !shownToday('shenshi.morningPlanShown')) {
        onMorning();
        markShown('shenshi.morningPlanShown');
        // 只记「今天弹过」，不写 morningPlanDone：用户可能直接关掉面板，
        // 把「弹过」当成「做过」会让完成率统计说谎。真正完成由 MorningPlan.start 保存。
        return;
      }
      if (
        settings.reviewDone !== today &&
        !shownToday('shenshi.reviewShown') &&
        new Date().getHours() >= 20
      ) {
        onReview();
        markShown('shenshi.reviewShown');
      }
    }, 900);
    return () => window.clearTimeout(timer);
  });
</script>
