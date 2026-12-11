import React from 'react';
import { EASE, EASE_IN, ease, useF } from '../reels/shared';

export const SF = '"Inter", -apple-system, "SF Pro Display", "Helvetica Neue", Arial, sans-serif';

/** Text that fades in word by word (opacity + soft blur + small rise) and fades out the same way.
    Matches the dashboard's social-page caption feel; tweak blur/rise here to change every video at once. */
export const FadeText: React.FC<{
  at: number;
  out?: number;
  children: string;
  style?: React.CSSProperties;
  stagger?: number;
  dur?: number;
  blur?: number;
  rise?: number;
  wordStyle?: (i: number) => React.CSSProperties | undefined;
}> = ({ at, out, children, style, stagger = 3, dur = 17, blur = 10, rise = 16, wordStyle }) => {
  const f = useF();
  if (f < at - 1 || (out !== undefined && f > out + 24)) return null;
  const words = children.split(' ');
  return (
    <div style={style}>
      {words.map((w, i) => {
        const p = ease(f, at + i * stagger, dur, 0, 1, EASE);
        const o = out !== undefined ? ease(f, out + i * stagger * 0.4, 12, 0, 1, EASE_IN) : 0;
        const v = p * (1 - o);
        return (
          <span
            key={i}
            style={{
              display: 'inline-block',
              whiteSpace: 'pre',
              opacity: v,
              filter: `blur(${(1 - p) * blur + o * blur * 0.7}px)`,
              transform: `translateY(${(1 - p) * rise - o * rise * 0.6}px)`,
              ...wordStyle?.(i),
            }}
          >
            {w + (i < words.length - 1 ? ' ' : '')}
          </span>
        );
      })}
    </div>
  );
};

export const HMarkSvg: React.FC<{ size: number; color: string; style?: React.CSSProperties }> = ({ size, color, style }) => (
  <svg width={size} height={size * 1.15} viewBox="24 20 52 60" style={{ display: 'block', overflow: 'visible', ...style }}>
    <g fill={color}>
      <polygon points="30,32 46,24 45,46 29,50" />
      <polygon points="29,53 45,49 44,70 27,76" />
      <polygon points="55,32 71,24 70,42 54,46" />
      <polygon points="54,49 70,45 69,70 52,76" />
      <polygon points="44.6,47.2 54.6,44.6 54.6,47.6 44.6,50.2" />
    </g>
  </svg>
);
