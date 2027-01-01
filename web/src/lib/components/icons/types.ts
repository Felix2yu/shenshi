import type { SVGAttributes } from 'svelte/elements';

/** 图标组件的公共入参：尺寸 + 透传给 <svg> 的其余属性（class、stroke-width 等）。 */
export interface IconProps extends Omit<SVGAttributes<SVGSVGElement>, 'children'> {
  size?: number;
}
