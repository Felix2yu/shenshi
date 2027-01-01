<script lang="ts">
  import '../index.css';
  // 安装事件必须尽早监听：beforeinstallprompt 只在页面早期派发，
  // 等组件挂载再挂监听常常已经错过。
  import { captureInstallPrompt } from '../lib/pwa';

  captureInstallPrompt();

  let { children } = $props();
</script>

{@render children()}
