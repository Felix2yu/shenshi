<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { IconProps } from './types';

  let { size = 16, children, ...rest }: { children: Snippet } & IconProps = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.7"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
  {...rest}
>
  {@render children()}
</svg>
