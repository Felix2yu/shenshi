<script lang="ts">
  /**
   * 全局覆盖层集合：晨省、日省、专注、确认框、提醒中心、轻提示。
   * 放在一处便于在页面里一次挂载。
   */
  import { useStore } from '../../store/AppStore.svelte';
  import AutoRituals from './Overlays/AutoRituals.svelte';
  import ConfirmHost from './Overlays/ConfirmHost.svelte';
  import DailyReview from './Overlays/DailyReview.svelte';
  import FocusIndicator from './Overlays/FocusIndicator.svelte';
  import MorningPlan from './Overlays/MorningPlan.svelte';
  import ReminderCenter from './Overlays/ReminderCenter.svelte';
  import ToastHost from './Overlays/ToastHost.svelte';
  import UpdateToast from './Overlays/UpdateToast.svelte';

  const store = useStore();
  let morningOpen = $state(false);
  let reviewOpen = $state(false);

  $effect(() => {
    const onMorning = () => (morningOpen = true);
    const onReview = () => (reviewOpen = true);
    // 专注已是独立视图页（FocusView）：所有「打开专注」的入口统一改为导航过去。
    const onFocus = () => store.setView('focus');
    window.addEventListener('shenshi:morning', onMorning);
    window.addEventListener('shenshi:review', onReview);
    window.addEventListener('shenshi:focus', onFocus);
    return () => {
      window.removeEventListener('shenshi:morning', onMorning);
      window.removeEventListener('shenshi:review', onReview);
      window.removeEventListener('shenshi:focus', onFocus);
    };
  });
</script>

<MorningPlan open={morningOpen} onClose={() => (morningOpen = false)} />
<DailyReview open={reviewOpen} onClose={() => (reviewOpen = false)} />
<FocusIndicator />
<ReminderCenter />
<ConfirmHost />
<UpdateToast />
<ToastHost />
<AutoRituals onMorning={() => (morningOpen = true)} onReview={() => (reviewOpen = true)} />
