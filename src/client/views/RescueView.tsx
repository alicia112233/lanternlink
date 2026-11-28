import { useEffect, useMemo, useState } from 'react';
import {
  cellsInside,
  complete,
  loopOf,
  pathMask,
  type Board as BoardT,
  type Path,
} from '../../shared/engine';
import { THEMES } from '../../shared/themes';
import type { RescueTarget, StateResponse } from '../../shared/api';
import { Board } from '../components/Board';
import { fetchRescueTarget, sendRescue } from '../lib/api';
import { buzz, chime } from '../lib/sound';

type Props = {
  state: StateResponse;
  board: BoardT;
  onState: (s: StateResponse) => void;
  onBack: () => void;
};

type Done = { name: string; golden: boolean };

/**
 * "Rescue a lonely lantern": complete a real stranger's half that nobody has
 * matched yet. Their string is fixed on the board; yours must close it.
 */
export const RescueView = ({ state, board, onState, onBack }: Props) => {
  const { puzzle } = state;
  const theme = THEMES[puzzle.theme];
  const [target, setTarget] = useState<RescueTarget | null>(null);
  const [left, setLeft] = useState(state.me.rescuesLeft);
  const [loading, setLoading] = useState(true);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [path, setPath] = useState<Path>([puzzle.a]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [revealKey, setRevealKey] = useState(0);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    fetchRescueTarget(skipped)
      .then((r) => {
        if (!alive) return;
        setTarget(r.target);
        setLeft(r.left);
        setPath([puzzle.a]);
        setError(null);
        setRevealKey(Date.now());
        setLoading(false);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setError(e instanceof Error ? e.message : 'Could not find a lonely lantern.');
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [skipped, nonce, puzzle.a]);

  const blocked = useMemo(() => (target ? new Set(target.path.slice(1, -1)) : null), [target]);
  const finished = path[path.length - 1] === puzzle.b;
  const used = path.length - 1;

  // live check: does my string close their half into a valid lantern?
  const check = useMemo(() => {
    if (!target || !finished) return null;
    const c = complete(board, path, pathMask(board, path), target.path, pathMask(board, target.path));
    if (c.ok) return { ok: true as const, golden: c.golden, escaped: 0, trapped: 0 };
    const inside = cellsInside(board, loopOf(path, target.path));
    return {
      ok: false as const,
      golden: false,
      escaped: puzzle.fireflies.filter((f) => !inside.has(f)).length,
      trapped: puzzle.thorns.filter((t) => inside.has(t)).length,
    };
  }, [target, finished, board, path, puzzle.fireflies, puzzle.thorns]);

  const next = () => {
    setDone(null);
    setLoading(true);
    setNonce((n) => n + 1);
  };

  const skip = () => {
    if (!target) return;
    setLoading(true);
    setSkipped((s) => [...s, target.id]);
  };

  const submit = async () => {
    if (!target || !check?.ok) return;
    setBusy(true);
    setError(null);
    try {
      const r = await sendRescue(target.id, path);
      onState(r.state);
      setLeft(r.state.me.rescuesLeft);
      setDone({ name: r.targetName, golden: r.golden });
      setTimeout(() => chime(r.golden), 200);
    } catch (e) {
      buzz();
      setError(e instanceof Error ? e.message : 'The rescue failed.');
    } finally {
      setBusy(false);
    }
  };

  // ------------------------------------------------------------ render

  if (loading) {
    return (
      <div className="flex flex-col items-center gap-3 mt-20 text-sm text-[var(--muted)]">
        <div className="text-4xl ll-float">🛟</div>
        Looking for a lonely lantern…
      </div>
    );
  }

  if (!target) {
    return (
      <div className="ll-card p-6 mt-6 flex flex-col items-center gap-3 text-center ll-fade-in">
        <div className="text-4xl">{left === 0 ? '🌙' : '🎉'}</div>
        <p className="text-sm text-[var(--muted)]">
          {left === 0
            ? 'You have rescued all the lanterns you can today. Thank you, lamplighter!'
            : error ?? 'Every half has found a partner right now. Check back later as more Redditors play.'}
        </p>
        <button className="ll-btn ll-btn-primary px-5 py-2 text-sm" onClick={onBack}>
          Back to my lantern
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <button className="ll-btn ll-btn-ghost px-3 py-1.5 text-xs" onClick={onBack}>
          ← My lantern
        </button>
        <span className="ll-chip">🛟 {left} rescue{left === 1 ? '' : 's'} left today</span>
      </div>

      <div className="text-center px-2">
        <div className="ll-title text-lg font-bold leading-snug">
          {done ? (
            <>
              You rescued <span className="text-[var(--glow)]">u/{done.name}</span>’s lantern!
            </>
          ) : (
            <>
              Complete <span className="text-[#9fd8ff]">u/{target.name}</span>’s half
            </>
          )}
        </div>
        {!done && (
          <p className="text-xs text-[var(--muted)] mt-1">
            {target.compat === 0
              ? 'Nobody has matched this half yet. Their string is fixed in blue: draw yours from A to B to close the lantern.'
              : `Their string is fixed in blue. ${target.compat} stranger${target.compat === 1 ? '' : 's'} already fit it. Can you?`}
          </p>
        )}
      </div>

      <div className={`ll-board-wrap mx-auto w-full max-w-[420px] ${done ? 'll-lifted' : ''}`}>
        <Board
          board={board}
          path={path}
          {...(done ? {} : { onPathChange: (p: Path) => { setPath(p); setError(null); } })}
          partner={target.path}
          blocked={blocked}
          lit={!!check?.ok}
          golden={check?.golden ?? false}
          revealKey={`${revealKey}-${check?.ok ? 'lit' : 'dark'}`}
        />
      </div>

      {done ? (
        <div className="ll-card p-4 flex flex-col gap-3 ll-fade-in" style={{ animationDelay: '0.8s' }}>
          <p className="text-sm text-center">
            {done.golden ? '✨ A golden lantern! ' : '🏮 '}u/{done.name} will see that a stranger lit their lantern the
            next time they visit.
          </p>
          <div className="flex gap-2">
            {left > 0 && (
              <button className="ll-btn ll-btn-primary flex-1 py-2.5 text-sm" onClick={next}>
                Rescue another ({left} left)
              </button>
            )}
            <button className="ll-btn ll-btn-ghost flex-1 py-2.5 text-sm" onClick={onBack}>
              Back to my lantern
            </button>
          </div>
        </div>
      ) : (
        <div className="ll-card p-3 flex flex-col gap-2.5">
          <div className="flex items-center gap-3">
            <div className="text-xs text-[var(--muted)] w-24 shrink-0">
              String <b className="text-[var(--ink)]">{used}</b>/{puzzle.budget}
            </div>
            <div className={`ll-meter flex-1 ${used > puzzle.budget - 2 ? 'll-meter-warn' : ''}`}>
              <span style={{ width: `${(used / puzzle.budget) * 100}%` }} />
            </div>
          </div>
          <div className="min-h-[2.4rem] text-sm text-center flex items-center justify-center" aria-live="polite">
            {!finished ? (
              <span className="text-[var(--muted)]">You can’t cross their string. Meet it only at A and B.</span>
            ) : check?.ok ? (
              <span className="text-[var(--glow)] font-semibold">It glows! Send it up for them.</span>
            ) : check ? (
              <span className="text-[#ffb3a1]">
                Not yet:{' '}
                {[
                  check.escaped ? `${check.escaped} firefl${check.escaped === 1 ? 'y escapes' : 'ies escape'}` : '',
                  check.trapped ? `${check.trapped} ${theme.thornName}${check.trapped === 1 ? ' is' : 's are'} trapped` : '',
                ]
                  .filter(Boolean)
                  .join(' and ')}
                .
              </span>
            ) : null}
          </div>
          {error && <div className="text-sm text-center text-[#ffb3a1]">{error}</div>}
          <div className="flex gap-2">
            <button
              className="ll-btn ll-btn-ghost px-3 py-2.5 text-sm"
              onClick={() => setPath((p) => (p.length > 1 ? p.slice(0, -1) : p))}
              disabled={path.length <= 1 || busy}
              aria-label="Undo last move"
            >
              ↶
            </button>
            <button className="ll-btn ll-btn-ghost px-3 py-2.5 text-sm" onClick={skip} disabled={busy}>
              Skip
            </button>
            <button
              className="ll-btn ll-btn-primary flex-1 py-2.5 text-sm"
              onClick={submit}
              disabled={!check?.ok || busy}
            >
              {busy ? 'Lighting…' : 'Light it for them 🛟'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
