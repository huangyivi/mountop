import { useLayoutEffect, useRef, useState } from 'react';
import type { Appearance } from '../../../server/types';
import { entry, phaseOf, signature, sprite, stamp } from './art';

export function Portrait({ look, pose = 'portrait' }: { look: Appearance; pose?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!,
      start = performance.now();
    let frame = -1,
      raf = 0;
    const animated = pose.startsWith('walk.') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const paint = (time: number) => {
      const next = animated ? phaseOf(pose, time - start) : 0;
      if (next !== frame) {
        frame = next;
        const image = sprite(look, pose, next);
        node.width = image.width;
        node.height = image.height;
        node.getContext('2d')!.drawImage(image, 0, 0);
      }
      if (animated) raf = requestAnimationFrame(paint);
    };
    paint(start);
    return () => cancelAnimationFrame(raf);
  }, [look, pose]);
  return (
    <canvas
      className={pose === 'portrait' ? 'portrait' : 'figure'}
      data-look={signature(look)}
      ref={ref}
      aria-hidden
    />
  );
}

const directions = ['south', 'west', 'north', 'east'];
export function Turnaround({ look }: { look: Appearance }) {
  const [direction, setDirection] = useState(-1);
  return (
    <button
      className="turnaround"
      title="点击预览四向行走，再点一次回到待机"
      aria-label="切换角色方向"
      onClick={() => setDirection(direction === 3 ? -1 : direction + 1)}
    >
      <Portrait look={look} pose={direction < 0 ? 'idle.south' : `walk.${directions[direction]}`} />
      <small>{['转向预览', '正面', '左侧', '背面', '右侧'][direction + 1]} ↻</small>
    </button>
  );
}

export function Icon({ name }: { name: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!,
      { rect, anchor } = entry('ui', name);
    node.width = rect[2];
    node.height = rect[3];
    stamp(node.getContext('2d')!, 'ui', name, anchor[0], anchor[1]);
  }, [name]);
  return <canvas className="icon" ref={ref} aria-hidden />;
}
