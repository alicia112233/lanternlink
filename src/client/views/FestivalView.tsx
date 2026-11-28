import { useState } from 'react';
import type { LanternView, StateResponse } from '../../shared/api';
import { mulberry32 } from '../../shared/engine';
import { Lantern } from '../components/Lantern';

const Tile = ({ icon, value, label }: { icon: string; value: number; label: string }) => (
  <div className="ll-card px-2 py-2.5 text-center">
    <div className="text-lg leading-none">{icon}</div>
    <div className="text-xl font-black mt-1">{value}</div>
    <div className="text-[0.65rem] text-[var(--muted)] leading-tight">{label}</div>
  </div>
);

export const FestivalView = ({ state, onPlay }: { state: StateResponse; onPlay: () => void }) => {
  const { stats, festival, leaders, rare, puzzle } = state;
  const [picked, setPicked] = useState<LanternView | null>(null);
  const rng = mulberry32(state.day * 31);
  const rows = Math.max(2, Math.ceil(festival.length / 5));
  const placements = festival.map((_, i) => ({
    x: 4 + ((i * 37) % 78) + rng() * 4,
    y: 3 + Math.floor(i / 5) * (80 / rows) + rng() * (40 / rows),
    s: 34 + Math.floor(rng() * 16),
    d: 4 + rng() * 3,
    delay: rng() * 3,
  }));

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-4 gap-2">
        <Tile icon="🏮" value={stats.lanterns} label="lanterns lit" />
        <Tile icon="🧑‍🤝‍🧑" value={stats.players} label="players" />
        <Tile icon="🔗" value={stats.strangers} label="stranger links" />
        <Tile icon="🛟" value={stats.rescues} label="rescued" />
      </div>
      {stats.golden > 0 && (
        <div className="text-center text-xs text-[var(--glow)] -mt-1">✨ {stats.golden} golden lantern{stats.golden === 1 ? '' : 's'} lit today</div>
      )}

      <div className="ll-card relative overflow-hidden" style={{ height: `${Math.min(rows * 76 + 40, 440)}px` }}>
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(90% 60% at 50% 100%, color-mix(in srgb, var(--glow) 28%, transparent), transparent 70%)',
          }}
        />
        {festival.length === 0 ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
            <div className="text-4xl">🌙</div>
            <p className="text-sm text-[var(--muted)]">
              The sky is still dark. Light the first lantern of the day and it will float up here for everyone to see.
            </p>
            <button className="ll-btn ll-btn-primary px-5 py-2 text-sm" onClick={onPlay}>
              Light the first lantern
            </button>
          </div>
        ) : (
          festival.map((l, i) => {
            const pl = placements[i]!;
            return (
              <button
                key={l.id}
                className="absolute ll-rise"
                style={{ left: `${pl.x}%`, top: `${pl.y}%`, animationDelay: `${i * 0.05}s` }}
                onClick={() => setPicked(l)}
                aria-label={`Lantern by ${l.a.name} and ${l.b.name}`}
              >
                <div className="ll-float" style={{ animationDuration: `${pl.d}s`, animationDelay: `${pl.delay}s` }}>
                  <Lantern
                    cols={puzzle.w + 1}
                    a={l.a.path}
                    b={l.b.path}
                    golden={l.golden}
                    seed={l.id}
                    size={pl.s}
                    dim={!!l.b.keeper}
                  />
                </div>
              </button>
            );
          })
        )}
        {picked && (
          <div className="absolute z-10 left-3 right-3 bottom-3 ll-card px-3 py-2 text-sm flex items-center justify-between gap-2 ll-fade-in" style={{ background: "rgba(12,14,32,0.92)" }}>
            <span className="truncate">
              🏮 <b>u/{picked.a.name}</b> + {picked.b.keeper ? <i>{picked.b.name}</i> : <b>u/{picked.b.name}</b>}
              {picked.b.rescue && " 🛟"}
              {picked.golden && " ✨"}
            </span>
            <button className="text-[var(--muted)] px-1" onClick={() => setPicked(null)} aria-label="Close">
              ✕
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="ll-card p-3">
          <div className="text-xs uppercase tracking-wider text-[var(--muted)] mb-2">🌟 Master connectors</div>
          {leaders.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">Nobody yet.</p>
          ) : (
            <ol className="flex flex-col gap-1.5">
              {leaders.map((l, i) => (
                <li key={`${l.name}-${i}`} className="flex items-center justify-between text-sm gap-2">
                  <span className="truncate">
                    <span className="text-[var(--muted)] mr-1">{i + 1}.</span>u/{l.name}
                  </span>
                  <b className="shrink-0">{l.compat}</b>
                </li>
              ))}
            </ol>
          )}
        </div>
        <div className="ll-card p-3">
          <div className="text-xs uppercase tracking-wider text-[var(--muted)] mb-2">💎 Rare connections</div>
          {rare.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">No half has exactly one match yet.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {rare.map((l, i) => (
                <li key={`${l.name}-${i}`} className="text-sm truncate">
                  u/{l.name}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <p className="text-center text-xs text-[var(--muted)] px-6">
        Every pair of halves that fits becomes a lantern. A recap of today’s festival is posted in the comments after
        midnight UTC.
      </p>
    </div>
  );
};
