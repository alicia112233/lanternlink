import { useId, useMemo, useRef, type PointerEvent } from 'react';
import {
  cellsInside,
  isAdjacent,
  loopOf,
  type Board as BoardT,
  type Path,
} from '../../shared/engine';
import { THEMES } from '../../shared/themes';
import { haptic, pluck, unpluck } from '../lib/sound';

const M = 0.6; // margin around the lattice, in cell units

type Props = {
  board: BoardT;
  path: Path;
  onPathChange?: (p: Path) => void;
  partner?: Path | null;
  ghost?: Path | null;
  lit?: boolean;
  golden?: boolean;
  /** draw the partner as a failed match (red) */
  bad?: boolean;
  /** vertices the player may not draw through (e.g. a stranger's string) */
  blocked?: Set<number> | null;
  /** changing this replays the reveal animation */
  revealKey?: string | number;
  compact?: boolean;
  className?: string;
};

export const Board = ({
  board,
  path,
  onPathChange,
  partner = null,
  ghost = null,
  lit = false,
  golden = false,
  bad = false,
  blocked = null,
  revealKey,
  compact = false,
  className = '',
}: Props) => {
  const p = board.p;
  const theme = THEMES[p.theme];
  const uid = useId().replace(/:/g, '');
  const svgRef = useRef<SVGSVGElement | null>(null);
  const drawing = useRef(false);
  const W = p.w + 2 * M;
  const H = p.h + 2 * M;
  const interactive = !!onPathChange;

  const X = (id: number) => (id % board.cols) + M;
  const Y = (id: number) => Math.floor(id / board.cols) + M;
  const CX = (c: number) => (c % p.w) + 0.5 + M;
  const CY = (c: number) => Math.floor(c / p.w) + 0.5 + M;
  const pts = (ps: Path) => ps.map((v) => `${X(v).toFixed(3)},${Y(v).toFixed(3)}`).join(' ');

  const loop = useMemo(() => (partner ? loopOf(path, partner) : null), [partner, path]);
  const inside = useMemo(() => (loop ? cellsInside(board, loop) : null), [board, loop]);

  const gridEdges = useMemo(() => {
    const out: [number, number][] = [];
    for (let v = 0; v < board.V; v++) for (const n of board.adj[v]!) if (n > v) out.push([v, n]);
    return out;
  }, [board]);

  const crackEdges = useMemo(
    () =>
      p.cracks.map((k) => {
        const u = Math.floor(k / board.V);
        const v = k % board.V;
        return [u, v] as const;
      }),
    [p.cracks, board.V]
  );

  const last = path[path.length - 1];
  const finished = last === p.b;
  const movesLeft = p.budget - (path.length - 1);
  const onPath = useMemo(() => new Set(path), [path]);
  const candidates = useMemo(() => {
    if (!interactive || finished || last === undefined || movesLeft <= 0) return new Set<number>();
    return new Set(board.adj[last]!.filter((n) => !onPath.has(n) && !blocked?.has(n)));
  }, [interactive, finished, last, movesLeft, board, onPath, blocked]);

  // ------------------------------------------------------------ input

  const toLocal = (e: PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: pt.x - M, y: pt.y - M };
  };

  const nearest = (x: number, y: number, radius: number) => {
    const gx = Math.round(x);
    const gy = Math.round(y);
    if (gx < 0 || gy < 0 || gx > p.w || gy > p.h) return null;
    if (Math.hypot(x - gx, y - gy) > radius) return null;
    return gy * board.cols + gx;
  };

  const extend = (cur: Path, v: number): Path | null => {
    const tail = cur[cur.length - 1]!;
    if (v === tail) return null;
    // step back
    if (cur.length >= 2 && v === cur[cur.length - 2]) {
      unpluck();
      return cur.slice(0, -1);
    }
    if (tail === p.b) return null;
    if (cur.length - 1 >= p.budget) return null;
    if (cur.includes(v) || blocked?.has(v)) return null;
    if (isAdjacent(board, tail, v)) {
      pluck(cur.length);
      haptic();
      return [...cur, v];
    }
    // fast drags can skip vertices along a straight line: fill them in
    const tx = tail % board.cols;
    const ty = Math.floor(tail / board.cols);
    const vxx = v % board.cols;
    const vyy = Math.floor(v / board.cols);
    if (tx !== vxx && ty !== vyy) return null;
    const step = tx === vxx ? (vyy > ty ? board.cols : -board.cols) : vxx > tx ? 1 : -1;
    const next = [...cur];
    let at = tail;
    while (at !== v) {
      const n = at + step;
      if (!isAdjacent(board, at, n) || next.includes(n) || blocked?.has(n) || next.length - 1 >= p.budget) return null;
      next.push(n);
      at = n;
      if (n === p.b && n !== v) return null;
    }
    pluck(next.length);
    haptic();
    return next;
  };

  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    if (!interactive) return;
    const l = toLocal(e);
    if (!l) return;
    const v = nearest(l.x, l.y, 0.45);
    if (v === null) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const idx = path.indexOf(v);
    if (idx >= 0) {
      // grab the string anywhere along it: rewind to that point
      drawing.current = true;
      if (idx < path.length - 1) {
        unpluck();
        onPathChange!(path.slice(0, idx + 1));
      }
      return;
    }
    const next = extend(path, v);
    if (next) {
      drawing.current = true;
      onPathChange!(next);
    }
  };

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!interactive || !drawing.current) return;
    const l = toLocal(e);
    if (!l) return;
    const v = nearest(l.x, l.y, 0.38);
    if (v === null) return;
    const next = extend(path, v);
    if (next) onPathChange!(next);
  };

  const onUp = () => {
    drawing.current = false;
  };

  // ------------------------------------------------------------ render

  const glow = golden ? '#ffd94a' : theme.glow;
  const dotR = compact ? 0.06 : 0.075;
  const loopPts = loop ? pts(loop) : '';

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${W} ${H}`}
      className={`ll-board ${interactive ? 'touch-none select-none cursor-crosshair' : ''} ${className}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={onUp}
      role={interactive ? 'application' : 'img'}
      aria-label={
        interactive
          ? `Puzzle board. Drag from anchor A to anchor B. ${movesLeft} moves left.`
          : 'LanternLink puzzle board'
      }
    >
      <defs>
        <radialGradient id={`fill-${uid}`} cx="50%" cy="45%" r="65%">
          <stop offset="0%" stopColor="#fff6d6" stopOpacity="0.95" />
          <stop offset="45%" stopColor={glow} stopOpacity="0.75" />
          <stop offset="100%" stopColor={golden ? '#ff9d00' : '#ff7a3d'} stopOpacity="0.45" />
        </radialGradient>
        <filter id={`blur-${uid}`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="0.12" />
        </filter>
        <filter id={`soft-${uid}`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="0.05" />
        </filter>
      </defs>

      {/* lattice */}
      <g stroke={theme.grid} strokeWidth={0.025} strokeLinecap="round" opacity={0.7}>
        {gridEdges.map(([u, v]) => (
          <line key={`${u}-${v}`} x1={X(u)} y1={Y(u)} x2={X(v)} y2={Y(v)} />
        ))}
      </g>

      {/* cracked ice */}
      {crackEdges.map(([u, v]) => {
        const x1 = X(u);
        const y1 = Y(u);
        const x2 = X(v);
        const y2 = Y(v);
        const horiz = y1 === y2;
        const d = horiz
          ? `M${x1},${y1} L${x1 + 0.25},${y1 - 0.09} L${x1 + 0.45},${y1 + 0.08} L${x1 + 0.62},${y1 - 0.07} L${x1 + 0.8},${y1 + 0.06} L${x2},${y2}`
          : `M${x1},${y1} L${x1 - 0.09},${y1 + 0.25} L${x1 + 0.08},${y1 + 0.45} L${x1 - 0.07},${y1 + 0.62} L${x1 + 0.06},${y1 + 0.8} L${x2},${y2}`;
        return (
          <path
            key={`c${u}-${v}`}
            d={d}
            fill="none"
            stroke="#dff7ff"
            strokeWidth={0.04}
            strokeLinejoin="round"
            opacity={0.85}
          />
        );
      })}

      {/* the lantern */}
      {loop && lit && (
        <g key={`lit-${revealKey ?? ''}`} className="ll-lantern-fill">
          <polygon
            points={loopPts}
            fill={glow}
            opacity={0.55}
            filter={`url(#blur-${uid})`}
            stroke={glow}
            strokeWidth={0.4}
            strokeLinejoin="round"
          />
          <polygon
            points={loopPts}
            fill={`url(#fill-${uid})`}
            stroke="#fff3c4"
            strokeWidth={0.06}
            strokeLinejoin="round"
          />
        </g>
      )}

      {/* thorns */}
      {p.thorns.map((c) => (
        <g key={`t${c}`} className={inside?.has(c) ? 'll-thorn-bad' : ''}>
          <circle cx={CX(c)} cy={CY(c)} r={0.3} fill="#ff4d6d" opacity={0.12} />
          <text
            x={CX(c)}
            y={CY(c)}
            fontSize={0.42}
            textAnchor="middle"
            dominantBaseline="central"
            opacity={loop && lit ? 0.55 : 0.95}
          >
            {theme.thornEmoji}
          </text>
        </g>
      ))}

      {/* fireflies */}
      {p.fireflies.map((c, i) => {
        const caught = lit && inside?.has(c);
        return (
          <g
            key={`f${c}`}
            className={caught ? 'll-firefly-caught' : 'll-firefly'}
            style={{ animationDelay: `${(i * 0.37) % 2}s`, transformOrigin: `${CX(c)}px ${CY(c)}px` }}
          >
            <circle cx={CX(c)} cy={CY(c)} r={0.26} fill="#fff27a" opacity={0.25} filter={`url(#blur-${uid})`} />
            <circle cx={CX(c)} cy={CY(c)} r={0.1} fill="#fffbd1" />
            <circle cx={CX(c)} cy={CY(c)} r={0.16} fill="none" stroke="#ffe55c" strokeWidth={0.03} opacity={0.8} />
          </g>
        );
      })}

      {/* golden firefly */}
      {p.golden.map((c) => (
        <g key={`g${c}`} className={lit && inside?.has(c) ? 'll-firefly-caught' : 'll-golden'} style={{ transformOrigin: `${CX(c)}px ${CY(c)}px` }}>
          <circle cx={CX(c)} cy={CY(c)} r={0.32} fill="#ffc533" opacity={0.3} filter={`url(#blur-${uid})`} />
          <path
            d={star(CX(c), CY(c), 0.22, 0.09)}
            fill="#ffd94a"
            stroke="#fff6c2"
            strokeWidth={0.02}
          />
        </g>
      ))}

      {/* stones */}
      {p.stones.map((v) => (
        <g key={`s${v}`}>
          <circle cx={X(v)} cy={Y(v)} r={0.2} fill="#0a0d1a" stroke={theme.grid} strokeWidth={0.04} />
          <circle cx={X(v) - 0.05} cy={Y(v) - 0.06} r={0.06} fill={theme.grid} opacity={0.6} />
        </g>
      ))}

      {/* ghost suggestion */}
      {ghost && !partner && (
        <polyline
          points={pts(ghost)}
          fill="none"
          stroke="#c9d6ff"
          strokeWidth={0.06}
          strokeDasharray="0.12 0.14"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={0.55}
        />
      )}

      {/* partner half */}
      {partner && (
        <g key={`p-${revealKey ?? ''}`}>
          <polyline
            points={pts(partner)}
            fill="none"
            stroke={bad ? "#ff8a8a" : "#9fd8ff"}
            strokeWidth={0.22}
            opacity={0.35}
            strokeLinecap="round"
            strokeLinejoin="round"
            filter={`url(#soft-${uid})`}
          />
          <polyline
            className="ll-draw"
            pathLength={1}
            points={pts(partner)}
            fill="none"
            stroke={bad ? "#ffb3b3" : "#d5efff"}
            strokeWidth={0.09}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )}

      {/* my half */}
      {path.length > 1 && (
        <g>
          <polyline
            points={pts(path)}
            fill="none"
            stroke={glow}
            strokeWidth={0.26}
            opacity={0.35}
            strokeLinecap="round"
            strokeLinejoin="round"
            filter={`url(#soft-${uid})`}
          />
          <polyline
            points={pts(path)}
            fill="none"
            stroke="#fff3c4"
            strokeWidth={0.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )}

      {/* lattice dots */}
      <g>
        {Array.from({ length: board.V }, (_, v) => {
          if (board.stone[v] || v === p.a || v === p.b) return null;
          const cand = candidates.has(v);
          return (
            <circle
              key={`d${v}`}
              cx={X(v)}
              cy={Y(v)}
              r={cand ? 0.11 : onPath.has(v) ? 0.07 : dotR}
              fill={cand ? '#ffffff' : onPath.has(v) ? '#fff3c4' : theme.dot}
              opacity={cand ? 0.9 : onPath.has(v) ? 1 : 0.55}
              className={cand ? 'll-cand' : ''}
              style={cand ? { transformOrigin: `${X(v)}px ${Y(v)}px` } : undefined}
            />
          );
        })}
      </g>

      {/* anchors */}
      {[p.a, p.b].map((v, i) => (
        <g key={`a${v}`}>
          <circle cx={X(v)} cy={Y(v)} r={0.3} fill={glow} opacity={0.25} filter={`url(#blur-${uid})`} />
          <circle cx={X(v)} cy={Y(v)} r={0.2} fill="#1b1430" stroke={glow} strokeWidth={0.06} />
          <text
            x={X(v)}
            y={Y(v) + 0.01}
            fontSize={0.22}
            fontWeight={700}
            textAnchor="middle"
            dominantBaseline="central"
            fill="#fff3c4"
            fontFamily="ui-sans-serif, system-ui"
          >
            {i === 0 ? 'A' : 'B'}
          </text>
        </g>
      ))}

      {/* string head */}
      {interactive && last !== undefined && !finished && path.length > 0 && (
        <circle
          cx={X(last)}
          cy={Y(last)}
          r={0.13}
          fill="#fffbe6"
          className="ll-head"
          style={{ transformOrigin: `${X(last)}px ${Y(last)}px` }}
        />
      )}
    </svg>
  );
};

const star = (cx: number, cy: number, R: number, r: number) => {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? R : r;
    d += `${i === 0 ? 'M' : 'L'}${(cx + Math.cos(ang) * rad).toFixed(3)},${(cy + Math.sin(ang) * rad).toFixed(3)}`;
  }
  return `${d}Z`;
};
