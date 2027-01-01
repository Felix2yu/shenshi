<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path
    d="M12 3.5a8.5 8.5 0 0 0 0 17c1.2 0 1.9-.8 1.9-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.1 0-.9.8-1.7 1.7-1.7h1.5a4.4 4.4 0 0 0 4.4-4.4c0-3.8-3.8-6.9-8.5-6.9z"
  />
  <circle cx="7.8" cy="11.5" r="1.1" fill="currentColor" stroke="none" />
  <circle cx="11" cy="7.8" r="1.1" fill="currentColor" stroke="none" />
  <circle cx="15.6" cy="9.4" r="1.1" fill="currentColor" stroke="none" />
</Base>
