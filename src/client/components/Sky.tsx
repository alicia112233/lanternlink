import { useMemo } from 'react';
import { mulberry32 } from '../../shared/engine';

/** Twinkling stars and drifting fireflies behind everything. Pure CSS animation. */
export const Sky = ({ seed = 7, stars = 60, motes = 14 }: { seed?: number; stars?: number; motes?: number }) => {
  const items = useMemo(() => {
    const r = mulberry32(seed);
    return {
      stars: Array.from({ length: stars }, () => ({
        x: r() * 100,
        y: r() * 100,
        s: 0.6 + r() * 1.6,
        d: r() * 4,
        t: 2 + r() * 4,
      })),
      motes: Array.from({ length: motes }, () => ({
        x: r() * 100,
        y: 40 + r() * 60,
        d: r() * 10,
        t: 9 + r() * 10,
      })),
    };
  }, [seed, stars, motes]);

  return (
    <div className="ll-sky" aria-hidden="true">
      {items.stars.map((s, i) => (
        <span
          key={`s${i}`}
          className="ll-star"
          style={{
            left: `${s.x}%`,
            top: `${s.y}%`,
            width: s.s,
            height: s.s,
            animationDelay: `${s.d}s`,
            animationDuration: `${s.t}s`,
          }}
        />
      ))}
      {items.motes.map((m, i) => (
        <span
          key={`m${i}`}
          className="ll-mote"
          style={{
            left: `${m.x}%`,
            top: `${m.y}%`,
            animationDelay: `-${m.d}s`,
            animationDuration: `${m.t}s`,
          }}
        />
      ))}
    </div>
  );
};
