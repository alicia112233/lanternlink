import { useId, useMemo } from 'react';
import { hashString, loopOf, type Path } from '../../shared/engine';

type Props = {
  cols: number;
  a: Path;
  b: Path;
  golden?: boolean;
  seed?: string;
  size?: number;
  dim?: boolean;
  className?: string;
};

/** A finished lantern drawn from the two halves, as a little floating paper lantern. */
export const Lantern = ({ cols, a, b, golden = false, seed = '', size = 64, dim = false, className = '' }: Props) => {
  const uid = useId().replace(/:/g, '');
  const geo = useMemo(() => {
    const loop = loopOf(a, b);
    const xs = loop.map((v) => v % cols);
    const ys = loop.map((v) => Math.floor(v / cols));
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const span = Math.max(maxX - minX, maxY - minY, 1);
    const s = 1 / span;
    const ox = (1 - (maxX - minX) * s) / 2;
    const oy = (1 - (maxY - minY) * s) / 2;
    const pts = loop
      .map((v) => {
        const x = ((v % cols) - minX) * s + ox;
        const y = (Math.floor(v / cols) - minY) * s + oy;
        return `${(0.2 + x * 0.6).toFixed(3)},${(0.3 + y * 0.6).toFixed(3)}`;
      })
      .join(' ');
    const top = 0.3 + oy * 0.6;
    const bottom = 0.3 + (oy + (maxY - minY) * s) * 0.6;
    return { pts, top, bottom };
  }, [a, b, cols]);

  const hue = golden ? 45 : [28, 36, 18, 330, 12, 44, 190, 300][hashString(seed) % 8]!;
  const light = `hsl(${hue} 100% 82%)`;
  const mid = `hsl(${hue} 95% 62%)`;
  const deep = `hsl(${hue} 85% 45%)`;

  return (
    <svg
      viewBox="0 0 1 1.15"
      width={size}
      height={size * 1.15}
      className={`ll-mini ${golden ? 'll-mini-golden' : ''} ${className}`}
      style={{ opacity: dim ? 0.6 : 1, ['--glow' as string]: mid }}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`g-${uid}`} cx="50%" cy="50%" r="60%">
          <stop offset="0%" stopColor="#fffbe8" />
          <stop offset="40%" stopColor={light} />
          <stop offset="100%" stopColor={deep} />
        </radialGradient>
      </defs>
      <line x1={0.5} y1={0} x2={0.5} y2={geo.top} stroke={light} strokeWidth={0.012} opacity={0.6} />
      <rect x={0.42} y={geo.top - 0.05} width={0.16} height={0.05} rx={0.015} fill={deep} />
      <polygon
        points={geo.pts}
        fill={`url(#g-${uid})`}
        stroke={light}
        strokeWidth={0.035}
        strokeLinejoin="round"
      />
      <rect x={0.44} y={geo.bottom} width={0.12} height={0.04} rx={0.012} fill={deep} />
      <line x1={0.5} y1={geo.bottom + 0.04} x2={0.5} y2={geo.bottom + 0.16} stroke={mid} strokeWidth={0.02} strokeLinecap="round" />
      {golden && (
        <circle cx={0.5} cy={(geo.top + geo.bottom) / 2} r={0.06} fill="#fff" opacity={0.9} />
      )}
    </svg>
  );
};
